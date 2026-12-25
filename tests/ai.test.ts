import { afterEach, describe, expect, it, vi } from 'vitest'
import { fieldsToFill, prepare, translate } from '../src/ai/translate'
import type { AiService } from '../src/ai/service'
import type { Repository } from '../src/data/repository'
import { blankWorld } from '../src/data/sample'
import { CodexStore } from '../src/data/store'
import type { Entry, World } from '../src/data/types'
import { handle, type Keys } from '../supabase/functions/ai/handler'
import { PROVIDERS } from '../supabase/functions/ai/providers'

const link = (id: string, label: string, follow = false) => ({ type: 'entryLink', attrs: { id, label, follow } })
const text = (words: string, ...marks: string[]) => ({ type: 'text', text: words, ...(marks.length && { marks: marks.map((type) => ({ type })) }) })
const doc = (...content: object[]) => ({ type: 'doc', content })
const p = (...content: object[]) => ({ type: 'paragraph', content })

const LUCIEN: Entry = {
  id: 'lucien', typeId: 'human',
  texts: { en: { title: 'Lucien', summary: 'A duke.', body: null } },
  aliases: ['Lucien de Moliere', '卢西恩', '卢西恩·德·莫里哀'].map((t) => ({ text: t, kind: 'alias' })),
}
const NOCTIS: Entry = { id: 'noctis', typeId: 'deity', texts: { en: { title: 'Noctis', summary: '', body: null } }, aliases: [] }
const DUEL: Entry = {
  id: 'duel', typeId: 'conflict', aliases: [],
  texts: { en: { title: 'The Duel', summary: 'Lucien loses.', body: doc(p(text('Then '), link('lucien', 'Lucien', true), text(' drew', 'bold'), text(' on '), link('noctis', 'Noctis'), text(' & fell.')), { type: 'bulletList', content: [{ type: 'listItem', content: [p(text('Blood < wine'))] }] }, p()) } },
}
const world = (): World => ({ ...blankWorld('W'), entries: [LUCIEN, NOCTIS, DUEL] })
const store = (complete: AiService['complete'], w = world()) => new CodexStore({ save: async () => {}, ai: { complete } } as unknown as Repository, w, 'zh')
const duel = { key: 'entries' as const, id: 'duel' }
const go = (s: CodexStore) => translate(s, duel, 'en', 'zh', () => {})

const GOOD = `Here you are:
<seg id="1">决斗</seg>
<seg id="2">卢西恩败北。</seg>
<seg id="3">随后，<x id="2">卢西恩</x><b>拔剑</b>指向<x id="3">诺克提斯</x>，&amp; 倒下了。</seg>
<seg id="4">血 &lt; 酒</seg>`

describe('translating', () => {
  it('shows the model every name of the entries that are linked or mentioned', () => {
    const s = store(async () => '')
    const job = prepare(s.world, s.index, [{ target: duel, fields: ['title', 'summary', 'body'] }], 'en', 'zh')
    const prompt = job.prompts[0].text
    expect(prompt).toContain('卢西恩 (alias); 卢西恩·德·莫里哀 (alias)')
    expect(prompt).toContain('Lucien (main name); Lucien de Moliere (alias)')
    expect(prompt).toMatch(/Then <x id="\d">Lucien<\/x><b> drew<\/b> on <x id="\d">Noctis<\/x> &amp; fell\./)
    expect(prompt).toContain('Blood &lt; wine')
  })
  it('puts the translation in place, with its links, and leaves the source alone', async () => {
    const s = store(async () => GOOD)
    await go(s)
    const { zh, en } = s.get('duel')!.texts
    expect(en).toBe(DUEL.texts.en)
    expect(zh!.title).toBe('决斗')
    expect(zh!.body).toEqual(doc(
      p(text('随后，'), link('lucien', '卢西恩'), text('拔剑', 'bold'), text('指向'), link('noctis', '诺克提斯'), text('，& 倒下了。')),
      { type: 'bulletList', content: [{ type: 'listItem', content: [p(text('血 < 酒'))] }] },
      p(),
    ))
    s.undoLast()
    expect(s.get('duel')).toBe(DUEL)
  })
  it('only ever words a link with one of the names the entry has', async () => {
    for (const [said, label, before] of [['卢西恩公爵', '卢西恩', ''], ['路西安', '卢西恩', ''], ['老卢西恩·德·莫里哀', '卢西恩·德·莫里哀', '老']]) {
      const s = store(async () => GOOD.replace('<x id="2">卢西恩</x>', `<x id="2">${said}</x>`))
      await go(s)
      const content = s.get('duel')!.texts.zh!.body!.content![0].content!
      expect(content.find((n) => n.attrs?.id === 'lucien')!.attrs!.label).toBe(label)
      expect(content[0].text).toBe(`随后，${before}`)
    }
  })
  it('names an entry with an alias it already has', async () => {
    const s = store(async () => '<seg id="1">路西安</seg><seg id="2">一位公爵。</seg>')
    await translate(s, { key: 'entries', id: 'lucien' }, 'en', 'zh', () => {})
    expect(s.get('lucien')!.texts.zh).toEqual({ title: '卢西恩', summary: '一位公爵。', body: null })
    expect(s.get('lucien')!.aliases.map((a) => a.text)).toEqual(['Lucien de Moliere', '卢西恩·德·莫里哀'])
  })
  it('fills only what is blank', async () => {
    const w = world()
    w.entries[2] = { ...DUEL, texts: { ...DUEL.texts, zh: { title: '我的标题', summary: '', body: null } } }
    expect(fieldsToFill(w, duel, 'en', 'zh')).toEqual({ fields: ['summary', 'body'], replaces: false })
    const s = store(async () => '<seg id="1">败。</seg><seg id="2">甲</seg><seg id="3">乙</seg>', w)
    await go(s)
    expect(s.get('duel')!.texts.zh).toMatchObject({ title: '我的标题', summary: '败。' })
  })
  it('asks once more for what is missing, and then changes nothing', async () => {
    const complete = vi.fn(async () => '<seg id="1">决斗</seg>')
    const s = store(complete)
    await expect(go(s)).rejects.toThrow('left out part')
    expect(complete).toHaveBeenCalledTimes(2)
    expect(s.get('duel')).toBe(DUEL)
  })
  it('never writes over what was typed while it worked', async () => {
    const s = store(async () => {
      s.write('entries', 'duel', { title: '刚写的' }, 'zh')
      return GOOD
    })
    await go(s)
    expect(s.get('duel')!.texts.zh).toMatchObject({ title: '刚写的', summary: '卢西恩败北。' })
  })
  it('sends a long text in parts that each fit in one request', () => {
    const w = world()
    w.entries[2] = { ...DUEL, texts: { en: { title: 'T', summary: '', body: doc(...Array.from({ length: 40 }, (_, i) => p(text(`${i} `.repeat(150))))) } } }
    const s = store(async () => '', w)
    const job = prepare(w, s.index, [{ target: duel, fields: ['title', 'body'] }], 'en', 'zh')
    expect(job.prompts.length).toBeGreaterThan(3)
    expect(job.prompts.flatMap((x) => x.segments)).toEqual(job.segments.map((_, i) => i))
  })
})

const KEY = 'sk-very-secret-key-000000001234'
afterEach(() => void vi.unstubAllGlobals())

describe('the function that holds the keys', () => {
  const keys = (): Keys & { saved: unknown[] } => {
    const saved: unknown[] = []
    return {
      saved,
      userOf: async (token) => (token === 'good' ? 'ann' : null),
      list: async () => [{ provider: 'openai', hint: '1234', model: 'm', in_use: true }],
      read: async () => ({ provider: 'openai', model: 'm', key: KEY }),
      save: async (...args) => void saved.push(args),
      use: async () => {},
      remove: async () => {},
    }
  }
  const ask = async (body: unknown, k: Keys = keys(), token = 'good') => {
    const response = await handle(new Request('https://x.test/ai', { method: 'POST', body: typeof body === 'string' ? body : JSON.stringify(body), headers: { authorization: `Bearer ${token}` } }), k)
    return { status: response.status, said: await response.text() }
  }
  const provider = (reply: () => Response | Promise<Response>) => {
    const fetch = vi.fn((_url: string, _init: RequestInit) => Promise.resolve().then(reply))
    vi.stubGlobal('fetch', fetch)
    return fetch
  }

  it('answers nobody without a session', async () => {
    const fetch = provider(() => Response.json({}))
    for (const action of ['keys', 'save', 'models', 'use', 'remove', 'complete']) expect(await ask({ action, provider: 'openai', key: KEY }, keys(), 'bad')).toEqual({ status: 401, said: '{"error":"signed_out"}' })
    expect(fetch).not.toHaveBeenCalled()
  })

  it('never sends a key back, whatever happens', async () => {
    const log = ['log', 'info', 'warn', 'error', 'debug'].map((m) => vi.spyOn(console, m as 'log').mockImplementation(() => {}))
    const replies = [
      () => Response.json({ data: [{ id: 'gpt-6' }], output: [{ type: 'message', content: [{ type: 'output_text', text: 'Hi' }] }] }),
      ...[400, 401, 403, 404, 429, 500].map((status) => () => new Response(`Incorrect API key provided: ${KEY}`, { status })),
      () => Promise.reject(new Error(`could not send ${KEY}`)),
      () => new Response(`not json ${KEY}`),
    ]
    const broken = { ...keys(), save: () => Promise.reject(new Error(KEY)) }
    for (const reply of replies) {
      provider(reply)
      for (const k of [keys(), broken]) {
        for (const body of [{ action: 'keys' }, { action: 'save', provider: 'openai', key: KEY }, { action: 'models', provider: 'openai' }, { action: 'use', provider: 'openai', model: 'm' }, { action: 'remove', provider: 'openai' }, { action: 'complete', system: 's', prompt: 'p' }, `{"key":"${KEY}"`]) {
          expect((await ask(body, k)).said).not.toContain('secret')
        }
      }
    }
    for (const spy of log) {
      expect(spy).not.toHaveBeenCalled()
      spy.mockRestore()
    }
  })

  it('checks a key with its provider before keeping it', async () => {
    const k = keys()
    provider(() => new Response('', { status: 401 }))
    expect((await ask({ action: 'save', provider: 'anthropic', key: KEY }, k)).said).toBe('{"error":"bad_key"}')
    expect(k.saved).toEqual([])
    const fetch = provider(() => Response.json({ data: [{ id: 'claude-opus-5-6' }] }))
    expect((await ask({ action: 'save', provider: 'anthropic', key: KEY }, k)).status).toBe(200)
    expect(k.saved).toEqual([['ann', 'anthropic', KEY, 'claude-opus-5-6']])
    expect(fetch.mock.calls[0][0]).toBe('https://api.anthropic.com/v1/models?limit=100')
    for (const bad of ['short', `${KEY}\r\nx: y`, '密'.repeat(20), 'a'.repeat(500), 7]) expect((await ask({ action: 'save', provider: 'openai', key: bad }, k)).said).toBe('{"error":"malformed_key"}')
    expect((await ask({ action: 'save', provider: '__proto__', key: KEY }, k)).status).toBe(400)
  })

  it('gets the answer out of what each provider says', async () => {
    const said: Record<string, object> = {
      openai: { status: 'completed', output: [{ type: 'reasoning' }, { type: 'message', content: [{ type: 'output_text', text: '你好' }] }] },
      google: { choices: [{ finish_reason: 'stop', message: { content: '你好' } }] },
      anthropic: { stop_reason: 'end_turn', content: [{ type: 'thinking', thinking: '' }, { type: 'text', text: '你好' }] },
    }
    said.xai = said.openai
    said.deepseek = said.google
    for (const [id, { base }] of Object.entries(PROVIDERS)) {
      const fetch = provider(() => Response.json(said[id]))
      const k = { ...keys(), read: async () => ({ provider: id, model: 'm', key: KEY }) }
      expect((await ask({ action: 'complete', system: 's', prompt: 'p' }, k)).said).toBe('{"text":"你好"}')
      const [url, init] = fetch.mock.calls[0]
      expect(url.startsWith(`${base}/`) && url.startsWith('https://')).toBe(true)
      expect(url).not.toContain(KEY)
      expect(init.body).not.toContain(KEY)
      expect(init.redirect).toBe('error')
    }
  })

  it('says why there is no answer', async () => {
    const cases: [Response, string][] = [
      [Response.json({ status: 'incomplete', incomplete_details: { reason: 'max_output_tokens' } }), 'cut_off'],
      [Response.json({ output: [{ type: 'message', content: [{ type: 'refusal' }] }] }), 'refused'],
      [new Response('You exceeded your current quota', { status: 429 }), 'rate_limited'],
      [new Response('no such model', { status: 404 }), 'no_model'],
      [new Response('', { status: 503 }), 'provider_failed'],
    ]
    for (const [reply, code] of cases) {
      provider(() => reply)
      expect(await ask({ action: 'complete', system: 's', prompt: 'p' })).toEqual({ status: 502, said: JSON.stringify({ error: code }) })
    }
  })
})
