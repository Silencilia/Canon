import { PGlite } from '@electric-sql/pglite'
import type { SupabaseClient } from '@supabase/supabase-js'
import { readdirSync, readFileSync } from 'node:fs'
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { artOf } from '../src/data/art'
import { cloudRepository } from '../src/data/cloud'
import { migrate } from '../src/data/migrate'
import { changesBetween } from '../src/data/rows'
import { lanternCoast } from './lanternCoast'
import { sampleWorld } from '../src/data/sample'
import { CodexStore } from '../src/data/store'

/** The real migration on a real Postgres, with stand-ins for the parts Supabase adds. */
const SUPABASE = `
  create role anon; create role authenticated; create role service_role bypassrls;
  grant usage on schema public to anon, authenticated, service_role;
  create schema auth; grant usage on schema auth to authenticated;
  create table auth.users (id uuid primary key);
  create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('test.uid', true), '')::uuid $$;
  create schema vault;
  create table vault.secrets (id uuid primary key default gen_random_uuid(), name text unique, secret text);
  create view vault.decrypted_secrets as select id, name, secret as decrypted_secret from vault.secrets;
  create function vault.create_secret(s text, n text) returns uuid language sql as $$ insert into vault.secrets (secret, name) values (s, n) returning id $$;
  create function vault.update_secret(i uuid, s text) returns void language sql as $$ update vault.secrets set secret = s where id = i $$;
  create schema storage;
  create table storage.buckets (id text, name text, public boolean, file_size_limit bigint, allowed_mime_types text[]);
  create table storage.objects (bucket_id text, name text);
  create function storage.foldername(name text) returns text[] language sql as $$ select string_to_array(name, '/') $$;
`
const ANN = '00000000-0000-4000-8000-000000000001'
const BO = '00000000-0000-4000-8000-000000000002'
const CY = '00000000-0000-4000-8000-000000000003'
/** A world and the rows it was saved as, both made by the version before texts had languages. */
const old = JSON.parse(readFileSync(new URL('./world-v3.json', import.meta.url), 'utf8'))

let db: PGlite
let sent: Record<string, unknown>[] = []

const as = (user: string | null) => db.exec(`reset role; set test.uid = '${user ?? ''}'; set role ${user ? 'authenticated' : 'anon'}`)

function client(user: string): SupabaseClient {
  const run = async (sql: string, values: unknown[]) => {
    await as(user)
    try {
      const { rows } = await db.query<{ value: unknown }>(sql, values)
      return { data: rows, error: null }
    } catch (e) {
      return { data: null, error: e as Error & { code: string } }
    }
  }
  return {
    rpc: async (name: string, args: Record<string, unknown>) => {
      if (name === 'save_world') sent.push(args.p_changes as never)
      const names = Object.keys(args)
      const { data, error } = await run(`select public.${name}(${names.map((n, i) => `${n} => $${i + 1}`).join(', ')}) as value`, Object.values(args))
      return { data: data && (data[0] as { value: unknown }).value, error }
    },
    from: () => ({
      select: () => ({ order: () => run('select id, name, updated_at from public.worlds order by updated_at desc', []) }),
      delete: () => ({ eq: (_: string, id: string) => run('delete from public.worlds where id = $1', [id]) }),
    }),
  } as unknown as SupabaseClient
}

beforeAll(async () => {
  db = new PGlite()
  await db.exec(SUPABASE)
  const migrations = new URL('../supabase/migrations/', import.meta.url)
  await db.exec(`insert into auth.users values ('${ANN}'), ('${BO}'), ('${CY}')`)
  for (const file of readdirSync(migrations).sort()) {
    // A world saved by the version before, to see it come through.
    if (file.includes('_texts')) {
      await as(CY)
      await db.query('select public.save_world($1, $2, $3, 0, $4)', [old.world.id, old.world.name, old.world.positions, old.changes])
      await db.exec('reset role')
    }
    await db.exec(readFileSync(new URL(file, migrations), 'utf8'))
  }
}, 60_000)

beforeEach(() => {
  const kept = new Map<string, string>()
  vi.stubGlobal('localStorage', { getItem: (k: string) => kept.get(k) ?? null, setItem: (k: string, v: string) => void kept.set(k, v), removeItem: (k: string) => void kept.delete(k) })
  sent = []
})

describe('the database', () => {
  it('gives back exactly the world that was saved', async () => {
    const sample = lanternCoast()
    const months = { months: 2, monthDays: [30, 31], monthNames: ['Thaw', '霜月'] }
    const world = { ...sample, positions: { mara: { x: 1.5, y: -2 } }, calendars: sample.calendars.map((c, i) => (i ? { ...c, ...months } : c)) }
    await cloudRepository(client(ANN), ANN).save(world)
    expect(await cloudRepository(client(ANN), ANN).load(world.id)).toEqual(world)
  })

  it('takes the sample world that new users start with', async () => {
    const world = sampleWorld()
    await cloudRepository(client(ANN), ANN).save(world)
    expect(await cloudRepository(client(ANN), ANN).load(world.id)).toEqual(world)
  })

  it('sends only what changed, and keeps up with every kind of edit', async () => {
    const repository = cloudRepository(client(ANN), ANN)
    const store = new CodexStore(repository, lanternCoast())
    await store.flush()
    sent = []
    store.updateEntry('mara', { unique: true })
    await store.flush()
    expect(sent).toHaveLength(1)
    expect(Object.keys(sent[0])).toEqual(['entries'])
    expect((sent[0].entries as { upsert: { id: string }[] }).upsert.map((r) => r.id)).toEqual(['mara'])

    store.deleteEntry('ilse', '')
    store.deleteType(store.world.types.find((t) => t.id === 'human')!, 'deity')
    store.deleteCalendar('kings', 'lamps')
    store.deleteRelationType('friend')
    const type = store.createType('character', 'Eelfolk')
    const folder = store.createFolder(type.id)
    store.createEntry('Nix', type.id, { folderId: folder.id })
    store.moveScene('sc-bell', 'ch-1', 'sc-dark')
    store.placeType(type.id, 'deity')
    store.placeFolder(folder.id, 'deity', undefined)
    store.placeEntry('tobin', store.world.entries.find((e) => e.id === 'mara')!.typeId, undefined, 'mara')
    store.change((w) => ({ ...w, name: '海岸' }))
    await store.flush()
    expect(store.saveError).toBeNull()
    expect(await cloudRepository(client(ANN), ANN).load(store.world.id)).toEqual(JSON.parse(JSON.stringify(store.world)))
  })

  it('saves one language without touching the other', async () => {
    const repository = cloudRepository(client(ANN), ANN)
    const store = new CodexStore(repository, lanternCoast())
    await store.flush()
    const english = store.get('tobin')!.texts.en
    sent = []
    store.write('entries', 'tobin', { summary: '改了' }, 'zh')
    await store.flush()
    expect(Object.keys(sent[0])).toEqual(['texts'])
    expect((sent[0].texts as { upsert: { id: string; lang: string }[] }).upsert).toMatchObject([{ id: 'entry_id:tobin:zh', lang: 'zh' }])
    const loaded = await repository.load(store.world.id)
    expect(loaded.entries.find((e) => e.id === 'tobin')!.texts).toEqual({ en: english, zh: { title: '', summary: '改了', body: null } })
    // Emptied again, the language is gone and not left blank.
    store.write('entries', 'tobin', { summary: '' }, 'zh')
    await store.flush()
    expect((await repository.load(store.world.id)).entries.find((e) => e.id === 'tobin')!.texts).toEqual({ en: english })
  })

  it('brings a world from the version before along, just as a backup of it is read', async () => {
    const loaded = await cloudRepository(client(CY), CY).load(old.world.id)
    expect(loaded).toEqual(migrate(old.world))
    const entry = (id: string) => loaded.entries.find((e) => e.id === id)!
    expect(entry('zh')).toMatchObject({ texts: { zh: { title: '卢西恩' } }, aliases: [{ text: 'Lucien', kind: 'alias' }, { text: 'Lu', kind: 'former' }] })
    expect(Object.keys(entry('mixed').texts)).toEqual(['en', 'zh'])
    expect(entry('blank').texts).toEqual({})
  })

  it('refuses a copy of the app from before texts had languages', async () => {
    const { rpc } = client(ANN)
    const args = { p_id: old.world.id, p_name: 'x', p_positions: {}, p_revision: 0, p_changes: {} }
    expect((await rpc('save_world', args)).error).toBeTruthy()
    expect((await rpc('save_world', { ...args, p_format: 3 })).error).toMatchObject({ code: 'PT426' })
    expect((await rpc('load_world', { p_id: old.world.id })).error).toBeTruthy()
  })

  it('lets in a copy from before versions of concept art, which can’t clear them', async () => {
    const world = lanternCoast()
    const art = [{ imageId: 'young', name: 'Aged 12' }, { imageId: 'old', name: '' }]
    const store = new CodexStore(cloudRepository(client(ANN), ANN), world)
    store.updateEntry('mara', { imageId: 'old', art })
    await store.flush()
    const repository = cloudRepository(client(ANN), ANN)
    expect((await repository.load(world.id)).entries.find((e) => e.id === 'mara')).toMatchObject({ imageId: 'old', art })
    const { rpc } = client(ANN)
    const { data } = await rpc('load_world', { p_id: world.id, p_format: 5 })
    const { art: _, ...row } = (data as { entries: Record<string, unknown>[] }).entries.find((e) => e.id === 'mara')!
    const args = { p_id: world.id, p_name: 'x', p_positions: {}, p_changes: { entries: { upsert: [{ ...row, image_id: 'new', avatar_id: 'face' }], delete: [] } } }
    expect((await rpc('save_world', { ...args, p_revision: (data as { revision: number }).revision, p_format: 5 })).error).toBeNull()
    const mara = (await repository.load(world.id)).entries.find((e) => e.id === 'mara')!
    expect(mara).toMatchObject({ imageId: 'new', avatarId: 'face', art })
    // The picture the older copy set is one more version.
    expect(artOf(mara).map((v) => v.imageId)).toEqual(['new', 'young', 'old'])
  })

  it('lets in a copy from before forms, which can’t clear them', async () => {
    const world = sampleWorld()
    const repository = cloudRepository(client(ANN), ANN)
    await repository.save(world)
    const { rpc } = client(ANN)
    const { data } = await rpc('load_world', { p_id: world.id, p_format: 6 })
    const { forms, ...row } = (data as { entries: Record<string, unknown>[] }).entries.find((e) => e.id === 'casimir')!
    expect(forms).toHaveLength(2)
    const args = { p_id: world.id, p_name: 'x', p_positions: {}, p_revision: (data as { revision: number }).revision, p_format: 6 }
    expect((await rpc('save_world', { ...args, p_changes: { entries: { upsert: [{ ...row, is_unique: true }], delete: [] } } })).error).toBeNull()
    const casimir = (await repository.load(world.id)).entries.find((e) => e.id === 'casimir')!
    expect(casimir).toMatchObject({ unique: true, forms })
    // This version can.
    const store = new CodexStore(repository, await repository.load(world.id))
    store.updateEntry('casimir', { forms: undefined })
    await store.flush()
    expect((await repository.load(world.id)).entries.find((e) => e.id === 'casimir')).not.toHaveProperty('forms')
  })

  it('lets in a copy from before places had a board, which can’t clear it', async () => {
    const world = sampleWorld()
    const repository = cloudRepository(client(ANN), ANN)
    await repository.save(world)
    const { rpc } = client(ANN)
    const { data } = await rpc('load_world', { p_id: world.id, p_format: 7 })
    const rows = (data as { entries: Record<string, unknown>[] }).entries.filter((e) => e.id === 'cutter' || e.id === 'shelf')
    // A copy that knows nothing of the new columns can change these two, and make another.
    const upsert = [...rows.map(({ is_generic: _, staged: __, ...row }) => ({ ...row, image_id: 'new' })), { ...rows[0], id: 'later', is_generic: undefined, staged: undefined }]
    const args = { p_id: world.id, p_name: 'x', p_positions: {}, p_revision: (data as { revision: number }).revision, p_format: 7 }
    expect((await rpc('save_world', { ...args, p_changes: { entries: { upsert, delete: [] } } })).error).toBeNull()
    const now = (await repository.load(world.id)).entries
    const find = (id: string) => now.find((e) => e.id === id)
    expect(find('cutter')).toMatchObject({ imageId: 'new', generic: true })
    expect(find('shelf')).toMatchObject({ imageId: 'new', staged: world.entries.find((e) => e.id === 'shelf')!.staged })
    expect(find('later')).not.toHaveProperty('generic')
  })

  it('lets in a copy from before maps, which leaves them alone', async () => {
    const world = sampleWorld()
    const repository = cloudRepository(client(ANN), ANN)
    await repository.save(world)
    const { rpc } = client(ANN)
    const { data } = await rpc('load_world', { p_id: world.id, p_format: 8 })
    const args = { p_id: world.id, p_name: 'x', p_positions: {}, p_changes: {}, p_revision: (data as { revision: number }).revision, p_format: 8 }
    expect((await rpc('save_world', args)).error).toBeNull()
    expect((await repository.load(world.id)).maps).toEqual(world.maps)
    // This version changes only the map that changed, and can take it away.
    const store = new CodexStore(repository, await repository.load(world.id))
    store.patch('maps', world.maps[0].id, { name: '北境', scale: undefined })
    sent = []
    await store.flush()
    expect(Object.keys(sent[0])).toEqual(['maps'])
    expect((await repository.load(world.id)).maps[0]).toMatchObject({ name: '北境' })
    expect((await repository.load(world.id)).maps[0]).not.toHaveProperty('scale')
    store.change((w) => ({ ...w, maps: [] }))
    await store.flush()
    expect((await repository.load(world.id)).maps).toEqual([])
  })

  it('lets in a copy from before avatars, which can’t clear one', async () => {
    const world = lanternCoast()
    const store = new CodexStore(cloudRepository(client(ANN), ANN), world)
    store.updateEntry('mara', { imageId: 'art', avatarId: 'face' })
    await store.flush()
    const { rpc } = client(ANN)
    const { data } = await rpc('load_world', { p_id: world.id, p_format: 4 })
    const { avatar_id: avatar, ...row } = (data as { entries: Record<string, unknown>[] }).entries.find((e) => e.id === 'mara')!
    expect(avatar).toBe('face')
    const args = { p_id: world.id, p_name: 'x', p_positions: {}, p_changes: { entries: { upsert: [{ ...row, image_id: null, is_unique: true }], delete: [] } } }
    const saved = await rpc('save_world', { ...args, p_revision: (data as { revision: number }).revision, p_format: 4 })
    expect(saved.error).toBeNull()
    const repository = cloudRepository(client(ANN), ANN)
    const mara = (await repository.load(world.id)).entries.find((e) => e.id === 'mara')!
    expect(mara).toMatchObject({ unique: true, avatarId: 'face' })
    expect(mara.imageId).toBeUndefined()
    // This version can.
    const now = new CodexStore(repository, await repository.load(world.id))
    now.updateEntry('mara', { avatarId: undefined })
    await now.flush()
    expect((await repository.load(world.id)).entries.find((e) => e.id === 'mara')!.avatarId).toBeUndefined()
  })

  it('has nothing to send when nothing changed', () => {
    const world = lanternCoast()
    expect(changesBetween(world, { ...world })).toEqual({})
  })

  it('refuses a save that would lose someone else’s, and keeps both versions', async () => {
    const world = lanternCoast()
    const first = cloudRepository(client(ANN), ANN)
    const second = cloudRepository(client(ANN), ANN)
    await first.save(world)
    const other = await second.load(world.id)
    await second.save({ ...other, name: 'Second' })
    const mine = { ...world, name: 'First' }
    await expect(first.save(mine)).rejects.toThrow('changed in another window')
    first.saveOnExit(mine)
    const copy = await cloudRepository(client(ANN), ANN).load()
    expect(copy.name).toBe('First (unsaved copy)')
    expect((await second.load(world.id)).name).toBe('Second')
  })

  it('sends changes left over when the page closed', async () => {
    const world = lanternCoast()
    const repository = cloudRepository(client(ANN), ANN)
    await repository.save(world)
    repository.saveOnExit({ ...world, name: 'Kept' })
    expect((await cloudRepository(client(ANN), ANN).load()).name).toBe('Kept')
    expect((await repository.load(world.id)).name).toBe('Kept')
  })

  it('saves everything or nothing', async () => {
    const world = lanternCoast()
    const repository = cloudRepository(client(ANN), ANN)
    await repository.save(world)
    await expect(repository.save({ ...world, name: 'Broken', relations: [{ id: 'bad', from: 'mara', to: 'nobody', typeId: 'friend' }] })).rejects.toThrow()
    expect(await repository.load(world.id)).toEqual(world)
  })

  it('does not count opening a world, or showing it in the other language, as a change', async () => {
    const store = new CodexStore(cloudRepository(client(ANN), ANN), lanternCoast())
    await store.flush()
    await store.openWorld(store.world.id)
    sent = []
    store.setLang('zh')
    await store.flush()
    expect(sent).toEqual([])
    store.updateEntry('mara', { unique: true })
    await store.flush()
    expect(sent).toHaveLength(1)
    expect((await store.repository.worlds())[0].id).toBe(store.world.id)
  })

  it('keeps the open world open while its last changes can’t be saved', async () => {
    const repository = cloudRepository(client(ANN), ANN)
    const other = { ...lanternCoast(), id: crypto.randomUUID() }
    await repository.save(other)
    const store = new CodexStore({ ...repository, save: () => Promise.reject(new Error('offline')) }, lanternCoast())
    const { world } = store
    await expect(store.openWorld(other.id)).rejects.toThrow('offline')
    expect(store.world.id).toBe(world.id)
    await expect(store.addWorld(other)).rejects.toThrow('offline')
    expect(store.world.id).toBe(world.id)
    store.flushOnExit()
  })

  it('keeps one person’s worlds from everyone else', async () => {
    const world = lanternCoast()
    await cloudRepository(client(ANN), ANN).save(world)
    const bo = cloudRepository(client(BO), BO)
    expect(await bo.worlds()).toEqual([])
    await expect(bo.load(world.id)).rejects.toThrow()
    await expect(bo.save(world)).rejects.toThrow()
    await bo.deleteWorld(world.id)
    await as(BO)
    const forge = db.query("insert into public.storylines (world_id, id, sort) values ($1, 'x', 0)", [world.id])
    await expect(forge).rejects.toThrow('row-level security')
    for (const t of ['worlds', 'entries', 'texts', 'relations', 'scenes', 'maps']) {
      await as(BO)
      expect((await db.query(`select 1 from public.${t}`)).rows).toEqual([])
      await as(null)
      await expect(db.query(`select 1 from public.${t}`)).rejects.toThrow('permission denied')
    }
    expect(await cloudRepository(client(ANN), ANN).load(world.id)).toEqual(world)
  })
})

describe('AI keys', () => {
  const service = async (sql: string, values: unknown[] = []) => {
    await db.exec('reset role; set role service_role')
    return (await db.query<Record<string, unknown>>(sql, values)).rows
  }
  const save = (user: string, provider: string, key: string) => service('select public.save_ai_key($1, $2, $3, $4)', [user, provider, key, 'model-1'])
  const secrets = async () => {
    await db.exec('reset role')
    return (await db.query<{ secret: string }>('select secret from vault.secrets order by secret')).rows.map((r) => r.secret)
  }

  it('can be read by nobody but the function', async () => {
    await save(ANN, 'openai', 'sk-ann-secret-1234')
    for (const user of [ANN, BO, null]) {
      for (const sql of [
        'select * from public.ai_keys',
        'delete from public.ai_keys',
        `select * from public.read_ai_key('${ANN}')`,
        `select public.save_ai_key('${ANN}', 'xai', 'sk-other', 'm')`,
        `select public.use_ai_key('${ANN}', 'openai', 'm')`,
        'select * from vault.secrets',
        'select * from vault.decrypted_secrets',
      ]) {
        await as(user)
        await expect(db.query(sql), `${user}: ${sql}`).rejects.toThrow('permission denied')
      }
    }
  })

  it('keeps one key in use, and only its last characters outside the vault', async () => {
    await save(ANN, 'openai', 'sk-ann-secret-5678')
    await save(ANN, 'anthropic', 'sk-claude-9999')
    await save(BO, 'openai', 'sk-bo-0000')
    const rows = await service('select * from public.ai_keys where user_id = $1 order by provider', [ANN])
    expect(rows).toMatchObject([{ provider: 'anthropic', hint: '9999', in_use: true }, { provider: 'openai', hint: '5678', in_use: false }])
    expect(JSON.stringify(rows)).not.toContain('secret-')
    expect(await service('select * from public.read_ai_key($1)', [ANN])).toEqual([{ provider: 'anthropic', model: 'model-1', key: 'sk-claude-9999' }])
    await service('select public.use_ai_key($1, $2, $3)', [ANN, 'openai', 'model-2'])
    // A new key keeps the model that was chosen.
    await save(ANN, 'openai', 'sk-ann-secret-7777')
    expect(await service('select * from public.read_ai_key($1)', [ANN])).toEqual([{ provider: 'openai', model: 'model-2', key: 'sk-ann-secret-7777' }])
  })

  it('forgets the secret with the key, and with the account', async () => {
    await service("delete from public.ai_keys where user_id = $1 and provider = 'openai'", [ANN])
    expect(await secrets()).toEqual(['sk-bo-0000', 'sk-claude-9999'])
    await db.query('delete from auth.users where id = $1', [BO])
    expect(await secrets()).toEqual(['sk-claude-9999'])
  })
})
