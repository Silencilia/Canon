import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { fromMarkup, linksIn, toMarkup } from '../src/ai/markup'
import { fieldsToFill, prepare, promptFor, translate } from '../src/ai/translate'
import { summarize } from '../src/ai/summarize'
import { cloudAi, type AiService } from '../src/ai/service'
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
const store = (translate: AiService['translate'], w = world()) => new CodexStore({ save: async () => {}, ai: { translate } } as unknown as Repository, w, 'zh')
const duel = { key: 'entries' as const, id: 'duel' }
const go = (s: CodexStore) => translate(s, duel, 'en', 'zh', undefined, () => {})

const GOOD = ['决斗', '卢西恩败北。', '随后，<x2>卢西恩</x2><b>拔剑</b>指向<x3>诺克提斯</x3>，&amp; 倒下了。', '血 &lt; 酒']

describe('summarizing', () => {
  it('writes one line from the text, which can be undone', async () => {
    const asked: string[] = []
    const s = store(async (system, prompt) => (asked.push(system, prompt), [' 决斗中\n卢西恩落败。 ']))
    await summarize(s, 'duel', 'zh', undefined)
    expect(asked[0]).toContain('Simplified Chinese')
    expect(asked[1]).toContain('- Blood &lt; wine')
    expect(asked[1]).not.toContain('Lucien loses.')
    expect(s.get('duel')!.texts.zh!.summary).toBe('决斗中 卢西恩落败。')
    expect(s.get('duel')!.texts.en).toBe(DUEL.texts.en)
    s.undoLast()
    expect(s.get('duel')).toBe(DUEL)
  })
  it('leaves a summary alone that was written in the meantime', async () => {
    const s = store(async () => {
      s.write('entries', 'duel', { summary: '我写的' })
      return ['别的']
    })
    await expect(summarize(s, 'duel', 'zh', undefined)).rejects.toThrow('in the meantime')
    expect(s.get('duel')!.texts.zh!.summary).toBe('我写的')
  })
})

describe('translating', () => {
  it('keeps which group of a place each link stands for', async () => {
    const body = doc(p(link('lucien', 'Lucien'), text(' and '), { type: 'entryLink', attrs: { ...link('lucien', 'Lucien').attrs, group: '2' } }))
    const s = store(async () => ['<x2>卢西恩</x2>和<x2>卢西恩</x2>'], { ...world(), entries: [LUCIEN, { id: 'duel', typeId: 'location', aliases: [], texts: { en: { title: '', summary: '', body } } }] })
    await go(s)
    expect(s.get('duel')!.texts.zh!.body!.content![0].content!.filter((n) => n.type === 'entryLink').map((n) => n.attrs!.group)).toEqual([undefined, '2'])
  })
  it('shows the model every name of the entries that are linked or mentioned', () => {
    const s = store(async () => [])
    const job = prepare(s.world, s.index, [{ target: duel, fields: ['title', 'summary', 'body'] }], 'en', 'zh')
    expect(job.requests).toEqual([[0, 1, 2, 3]])
    const prompt = promptFor(job, job.requests[0], new Map())
    expect(prompt).toContain('卢西恩 (alias); 卢西恩·德·莫里哀 (alias)')
    expect(prompt).toContain('Lucien (main name); Lucien de Moliere (alias)')
    expect(prompt).toMatch(/<p3 kind="text">Then <x2>Lucien<\/x2><b> drew<\/b> on <x3>Noctis<\/x3> &amp; fell\.<\/p3>/)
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
      const s = store(async () => GOOD.map((x) => x.replace('<x2>卢西恩</x2>', `<x2>${said}</x2>`)))
      await go(s)
      const content = s.get('duel')!.texts.zh!.body!.content![0].content!
      expect(content.find((n) => n.attrs?.id === 'lucien')!.attrs!.label).toBe(label)
      expect(content[0].text).toBe(`随后，${before}`)
    }
  })
  it('names an entry with an alias it already has', async () => {
    const s = store(async () => ['路西安', '一位公爵。'])
    await translate(s, { key: 'entries', id: 'lucien' }, 'en', 'zh', undefined, () => {})
    expect(s.get('lucien')!.texts.zh).toEqual({ title: '卢西恩', summary: '一位公爵。', body: null })
    expect(s.get('lucien')!.aliases.map((a) => a.text)).toEqual(['Lucien de Moliere', '卢西恩·德·莫里哀'])
  })
  it('fills only what is blank', async () => {
    const w = world()
    w.entries[2] = { ...DUEL, texts: { ...DUEL.texts, zh: { title: '我的标题', summary: '', body: null } } }
    expect(fieldsToFill(w, duel, 'en', 'zh')).toEqual({ fields: ['summary', 'body'], replaces: false })
    const s = store(async () => ['败。', '<x2>甲</x2><x3>乙</x3>', '丙'], w)
    await go(s)
    expect(s.get('duel')!.texts.zh).toMatchObject({ title: '我的标题', summary: '败。' })
  })
  it('asks again only for the parts that came back wrong, and says what was wrong', async () => {
    const answers = [['决斗', '', '随后，<x2>卢西恩</x2>拔剑。', '血'], ['卢西恩败北。', GOOD[2]]]
    const ask = vi.fn(async (_system: string, _prompt: string, _count: number) => answers.shift()!)
    const s = store(ask)
    await go(s)
    expect(ask.mock.calls.map((c) => c[2])).toEqual([4, 2])
    expect(ask.mock.calls[1][1]).toContain('p1: the translation was missing.\np2: the link <x3> was left out.')
    expect(ask.mock.calls[1][1]).not.toContain('<p3')
    expect(s.get('duel')!.texts.zh).toMatchObject({ title: '决斗', summary: '卢西恩败北。' })
  })
  it('changes nothing when a part keeps coming back wrong', async () => {
    const wrong = ['', '随后。', GOOD[2].replace('</b>', ''), GOOD[2].replaceAll('x3', 'x9'), GOOD[2].replaceAll('x3', 'p3'), `${GOOD[2]}<x1>决斗</x1>`, `<script>${GOOD[2]}</script>`]
    for (const bad of wrong) {
      const ask = vi.fn(async (_system: string, _prompt: string, count: number) => (count === 4 ? GOOD.with(2, bad) : [bad]))
      const s = store(ask)
      await expect(go(s)).rejects.toThrow('kept leaving out')
      expect(ask).toHaveBeenCalledTimes(3)
      expect(s.get('duel')).toBe(DUEL)
    }
  })
  it('keeps the format of a link', () => {
    const marks = [{ type: 'bold' }, { type: 'italic' }]
    const content = [{ type: 'text', text: 'Then ', marks }, { ...link('lucien', 'Lucien'), marks }, { type: 'text', text: ' fell.' }]
    const markup = toMarkup(content, () => ({ number: 2, label: 'Lucien' }))
    expect(markup).toBe('<b><i>Then </i></b><b><i><x2>Lucien</x2></i></b> fell.')
    expect(linksIn(markup)).toEqual(new Set([2]))
    expect(fromMarkup(markup, (_, label) => [link('lucien', label)])).toEqual(content)
  })
  it('knows sound tags from broken ones', () => {
    expect(linksIn('a <b>b <x2>c</x2></b><br/> 1 < 2')).toEqual(new Set([2]))
    for (const bad of ['<b>', '</b>', '<b><i></b></i>', '<x>a</x>', '<x1>a</x2>', '<x1><x2>a</x2></x1>', '<x1/>', '<b2>a</b2>', '<x id="1">a</x>', '<p1>a</p1>', '<img src=x>']) expect(linksIn(bad)).toBeNull()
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
    const s = store(async () => [], w)
    const job = prepare(w, s.index, [{ target: duel, fields: ['title', 'body'] }], 'en', 'zh')
    expect(job.requests.length).toBeGreaterThan(3)
    expect(job.requests.flat()).toEqual(job.segments.map((_, i) => i))
  })
})

const KEY = 'sk-very-secret-key-000000001234'
afterEach(() => void vi.unstubAllGlobals())

describe('what the app remembers about keys', () => {
  it('asks once, and again only after a change or a failure', async () => {
    const said = [{ error: new Error('offline') }, { data: { keys: [] } }, { data: { models: [], levels: {} } }, { data: { keys: [{ provider: 'xai', inUse: true }] } }, { data: { models: ['grok-9'], levels: {} } }]
    const invoke = vi.fn(async () => said.shift())
    const ai = cloudAi({ functions: { invoke } } as never)
    await expect(ai.keys()).rejects.toThrow()
    expect(await ai.keys()).toEqual([])
    await ai.keys()
    await ai.models('xai')
    await ai.models('xai')
    expect(invoke).toHaveBeenCalledTimes(3)
    await ai.save('xai', KEY)
    expect(await ai.keys()).toHaveLength(1)
    expect((await ai.models('xai')).models).toEqual(['grok-9'])
    expect(invoke).toHaveBeenCalledTimes(5)
  })
})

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
    vi.stubGlobal('setTimeout', (then: () => void) => void queueMicrotask(then))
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
        for (const body of [{ action: 'translate', system: 's', prompt: 'p', count: 1 }, { action: 'keys' }, { action: 'save', provider: 'openai', key: KEY }, { action: 'models', provider: 'openai' }, { action: 'use', provider: 'openai', model: 'm' }, { action: 'remove', provider: 'openai' }, { action: 'complete', system: 's', prompt: 'p' }, `{"key":"${KEY}"`]) {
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

  const responses = (text: string) => ({ status: 'completed', output: [{ type: 'reasoning' }, { type: 'message', content: [{ type: 'output_text', text }] }] })
  const SAYS: Record<string, (text: string) => object> = {
    openai: responses,
    xai: responses,
    deepseek: responses,
    google: (text) => ({ candidates: [{ finishReason: 'STOP', content: { parts: [{ text: 'Hm', thought: true }, { text }] } }] }),
    anthropic: (text) => ({ stop_reason: 'end_turn', content: [{ type: 'thinking', thinking: '' }, { type: 'text', text }] }),
  }
  const using = (id: string) => ({ ...keys(), read: async () => ({ provider: id, model: 'm', key: KEY }) })
  const TWO = { action: 'translate', system: 's', prompt: 'p', count: 2 }

  it('holds every provider to one text for each segment, with the chosen thinking level or none', async () => {
    const schema = { type: 'object', properties: { p1: { type: 'string' }, p2: { type: 'string' } }, required: ['p1', 'p2'], additionalProperties: false }
    const three = (level?: string) => ({ reasoning: level && { effort: level }, text: { format: { type: 'json_schema', name: 'translation', strict: true, schema } } })
    const form: Record<string, (level?: string) => object> = {
      google: (level) => ({ generationConfig: { thinkingConfig: level && { thinkingLevel: level.toUpperCase() }, responseMimeType: 'application/json', responseJsonSchema: schema } }),
      anthropic: (level) => ({ output_config: { effort: level, format: { type: 'json_schema', schema } } }),
      openai: three,
      xai: three,
      deepseek: three,
    }
    expect(Object.keys(form).sort()).toEqual(Object.keys(PROVIDERS).sort())
    for (const [id, { base }] of Object.entries(PROVIDERS)) for (const level of ['xhigh', undefined]) {
      const fetch = provider(() => Response.json(SAYS[id]('{"p2":"乙","p1":"甲"}')))
      expect((await ask({ ...TWO, level }, using(id))).said).toBe('{"segments":["甲","乙"]}')
      const [url, init] = fetch.mock.calls[0]
      expect(JSON.parse(String(init.body))).toMatchObject(JSON.parse(JSON.stringify(form[id](level))))
      if (!level) expect(init.body).not.toMatch(/effort|thinking/)
      expect(url.startsWith(`${base}/`) && url.startsWith('https://')).toBe(true)
      expect(url).not.toContain(KEY)
      expect(init.body).not.toContain(KEY)
      expect(init.redirect).toBe('error')
    }
  })

  describe('when something goes wrong', () => {
    beforeEach(() => void vi.useFakeTimers())
    afterEach(() => void vi.useRealTimers())
    const settle = async (body: unknown, k = keys()) => {
      const said = ask(body, k)
      await vi.runAllTimersAsync()
      return said
    }

    it('never passes on an answer in another form, whatever the provider promised', async () => {
      for (const bad of ['Here: {"p1":"a","p2":"b"}', '{"p1":"a"}', '{"p1":"a","p2":2}', '{"p1":"a","p2":"b","p3":"c"}', '["a","b"]', 'null', '{"p1":"a","p2']) {
        const fetch = provider(() => Response.json(responses(bad)))
        expect(await settle(TWO)).toEqual({ status: 502, said: '{"error":"bad_format"}' })
        expect(fetch).toHaveBeenCalledTimes(2)
      }
      expect((await settle({ ...TWO, level: 'x"}' })).said).toBe('{"error":"bad_request"}')
      for (const count of [0, 1.5, 1e6, '2', undefined]) expect((await settle({ ...TWO, count })).said).toBe('{"error":"bad_request"}')
    })

    it('tries once more when the trouble is likely to pass', async () => {
      const replies = [new Response('', { status: 503 }), Response.json(responses('{"p1":"a","p2":"b"}'))]
      provider(() => replies.shift()!)
      expect((await settle(TWO)).status).toBe(200)
    })

    it('says why there is no answer', async () => {
      const cases: [() => Response, string, number][] = [
        [() => Response.json({ status: 'incomplete', incomplete_details: { reason: 'max_output_tokens' } }), 'cut_off', 422],
        [() => Response.json({ output: [{ type: 'message', content: [{ type: 'refusal' }] }] }), 'refused', 422],
        [() => new Response('You exceeded your current quota', { status: 429 }), 'rate_limited', 429],
        [() => new Response('no such model', { status: 404 }), 'no_model', 404],
        [() => new Response('Unsupported value: reasoning.effort', { status: 400 }), 'no_level', 422],
        [() => new Response('schema not supported', { status: 400 }), 'no_format', 422],
        [() => new Response('high demand', { status: 503 }), 'busy', 503],
        [() => new Response('', { status: 500 }), 'provider_failed', 502],
      ]
      for (const [reply, code, status] of cases) {
        provider(reply)
        expect(await settle(TWO)).toEqual({ status, said: JSON.stringify({ error: code }) })
      }
    })
  })

  it('still answers copies of the app that ask for plain text', async () => {
    const fetch = provider(() => Response.json(SAYS.google('你好')))
    expect((await ask({ action: 'complete', system: 's', prompt: 'p' }, using('google'))).said).toBe('{"text":"你好"}')
    expect(String(fetch.mock.calls[0][1].body)).not.toContain('responseJsonSchema')
  })

  it('lists the models of each provider, with the thinking levels each one takes', async () => {
    const list = async (id: string, said: object) => {
      provider(() => Response.json(said))
      return JSON.parse((await ask({ action: 'models', provider: id }, using(id))).said)
    }
    const ids = (...names: string[]) => ({ data: names.map((id) => ({ id })) })
    expect(await list('google', { models: ['gemini-4-neon', 'gemini-embedding-2', 'gemini-3.8-flash', 'gemini-2.5-pro'].map((n) => ({ name: `models/${n}` })) })).toEqual({
      models: ['gemini-4-neon', 'gemini-3.8-flash', 'gemini-2.5-pro'],
      levels: { 'gemini-4-neon': ['low', 'medium', 'high', 'xhigh'], 'gemini-3.8-flash': ['low', 'medium', 'high'], 'gemini-2.5-pro': [] },
    })
    const effort = { low: { supported: true }, max: { supported: true }, xhigh: { supported: false } }
    expect((await list('anthropic', { data: [{ id: 'claude-a', capabilities: { effort } }, { id: 'claude-b' }] })).levels).toEqual({ 'claude-a': ['low', 'max'], 'claude-b': [] })
    expect((await list('xai', { data: [{ id: 'grok-9', capabilities: { reasoning_effort: ['low', 'high'] } }, { id: 'grok-4.3' }, { id: 'grok-3' }] })).levels).toEqual({ 'grok-9': ['low', 'high'], 'grok-4.3': ['none', 'low', 'medium'], 'grok-3': [] })
    expect((await list('openai', ids('gpt-6.2-sol', 'gpt-6-sol', 'gpt-5.2-chat-latest', 'gpt-4o'))).levels).toEqual({
      'gpt-6.2-sol': ['low', 'medium', 'high', 'xhigh', 'max'], 'gpt-6-sol': ['none', 'low', 'medium', 'high', 'xhigh', 'max'], 'gpt-5.2-chat-latest': [], 'gpt-4o': [],
    })
    expect((await list('deepseek', ids('deepseek-v4-pro'))).levels).toEqual({ 'deepseek-v4-pro': ['none', 'low', 'high', 'max'] })
  })
})
