import { PGlite } from '@electric-sql/pglite'
import type { SupabaseClient } from '@supabase/supabase-js'
import { readdirSync, readFileSync } from 'node:fs'
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { cloudRepository } from '../src/data/cloud'
import { changesBetween } from '../src/data/rows'
import { sampleWorld } from '../src/data/sample'
import { CodexStore } from '../src/data/store'

/** The real migration on a real Postgres, with stand-ins for the parts Supabase adds. */
const SUPABASE = `
  create role anon; create role authenticated;
  grant usage on schema public to anon, authenticated;
  create schema auth; grant usage on schema auth to authenticated;
  create table auth.users (id uuid primary key);
  create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('test.uid', true), '')::uuid $$;
  create schema storage;
  create table storage.buckets (id text, name text, public boolean, file_size_limit bigint, allowed_mime_types text[]);
  create table storage.objects (bucket_id text, name text);
  create function storage.foldername(name text) returns text[] language sql as $$ select string_to_array(name, '/') $$;
`
const ANN = '00000000-0000-4000-8000-000000000001'
const BO = '00000000-0000-4000-8000-000000000002'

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
      select: () => ({ order: () => run('select id, name from public.worlds order by updated_at desc', []) }),
      delete: () => ({ eq: (_: string, id: string) => run('delete from public.worlds where id = $1', [id]) }),
    }),
  } as unknown as SupabaseClient
}

beforeAll(async () => {
  db = new PGlite()
  await db.exec(SUPABASE)
  const migrations = new URL('../supabase/migrations/', import.meta.url)
  for (const file of readdirSync(migrations).sort()) await db.exec(readFileSync(new URL(file, migrations), 'utf8'))
  await db.exec(`insert into auth.users values ('${ANN}'), ('${BO}')`)
}, 60_000)

beforeEach(() => {
  const kept = new Map<string, string>()
  vi.stubGlobal('localStorage', { getItem: (k: string) => kept.get(k) ?? null, setItem: (k: string, v: string) => void kept.set(k, v), removeItem: (k: string) => void kept.delete(k) })
  sent = []
})

describe('the database', () => {
  it('gives back exactly the world that was saved', async () => {
    const sample = sampleWorld()
    const months = { months: 2, monthDays: [30, 31], monthNames: ['Thaw', '霜月'] }
    const world = { ...sample, positions: { mara: { x: 1.5, y: -2 } }, calendars: sample.calendars.map((c, i) => (i ? { ...c, ...months } : c)) }
    await cloudRepository(client(ANN), ANN).save(world)
    expect(await cloudRepository(client(ANN), ANN).load(world.id)).toEqual(world)
  })

  it('sends only what changed, and keeps up with every kind of edit', async () => {
    const repository = cloudRepository(client(ANN), ANN)
    const store = new CodexStore(repository, sampleWorld())
    await store.flush()
    sent = []
    store.updateEntry('mara', { summary: 'Changed' })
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

  it('has nothing to send when nothing changed', () => {
    const world = sampleWorld()
    expect(changesBetween(world, { ...world })).toEqual({})
  })

  it('refuses a save that would lose someone else’s, and keeps both versions', async () => {
    const world = sampleWorld()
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
    const world = sampleWorld()
    const repository = cloudRepository(client(ANN), ANN)
    await repository.save(world)
    repository.saveOnExit({ ...world, name: 'Kept' })
    expect((await cloudRepository(client(ANN), ANN).load()).name).toBe('Kept')
    expect((await repository.load(world.id)).name).toBe('Kept')
  })

  it('saves everything or nothing', async () => {
    const world = sampleWorld()
    const repository = cloudRepository(client(ANN), ANN)
    await repository.save(world)
    await expect(repository.save({ ...world, name: 'Broken', relations: [{ id: 'bad', from: 'mara', to: 'nobody', typeId: 'friend' }] })).rejects.toThrow()
    expect(await repository.load(world.id)).toEqual(world)
  })

  it('keeps one person’s worlds from everyone else', async () => {
    const world = sampleWorld()
    await cloudRepository(client(ANN), ANN).save(world)
    const bo = cloudRepository(client(BO), BO)
    expect(await bo.worlds()).toEqual([])
    await expect(bo.load(world.id)).rejects.toThrow()
    await expect(bo.save(world)).rejects.toThrow()
    await bo.deleteWorld(world.id)
    await as(BO)
    const forge = db.query("insert into public.storylines (world_id, id, sort, title) values ($1, 'x', 0, 'x')", [world.id])
    await expect(forge).rejects.toThrow('row-level security')
    for (const t of ['worlds', 'entries', 'relations', 'scenes']) {
      await as(BO)
      expect((await db.query(`select 1 from public.${t}`)).rows).toEqual([])
      await as(null)
      await expect(db.query(`select 1 from public.${t}`)).rejects.toThrow('permission denied')
    }
    expect(await cloudRepository(client(ANN), ANN).load(world.id)).toEqual(world)
  })
})
