/** How to talk to each AI provider. The addresses are fixed here, so a key can only ever go to its own provider. */

export type Failure = 'bad_key' | 'no_model' | 'rate_limited' | 'refused' | 'cut_off' | 'no_level' | 'no_format' | 'bad_format' | 'busy' | 'timeout' | 'too_long' | 'provider_failed'

/** Only the code goes any further. What a provider says can quote the key or the text. */
export class ProviderError extends Error {
  constructor(readonly code: Failure) {
    super(code)
  }
}

interface Prompt {
  model: string
  system: string
  prompt: string
  /** The only form the answer may take. Without one, it is plain text. */
  schema?: object
  /** One of the model's own thinking levels. Without it, the model thinks as much as it does by itself. */
  level?: string
}

interface Provider {
  base: string
  /** Used until the user chooses another. */
  model: string
  headers(key: string): Record<string, string>
  /** Leaves out models that make pictures, sound and so on. */
  writes: RegExp
  models: string
  /** The thinking levels a model takes, from least to most. `about` is its place in the provider's list, for those that say. */
  levels(model: string, about: any): string[]
  path(model: string): string
  request(p: Prompt): Record<string, unknown>
  /** The text of an answer. Throws when the model stopped early. */
  read(answer: any): string | undefined
}

/** OpenAI, xAI and DeepSeek share this. `store: false` asks them not to keep the text. */
const responses = {
  headers: (key: string) => ({ authorization: `Bearer ${key}` }),
  models: '/models',
  path: () => '/responses',
  request: ({ model, system, prompt, schema, level }: Prompt) => ({
    model, instructions: system, input: prompt, store: false,
    ...(level && { reasoning: { effort: level } }),
    ...(schema && { text: { format: { type: 'json_schema', name: 'translation', strict: true, schema } } }),
  }),
  read(answer: any) {
    if (answer.status === 'incomplete') throw new ProviderError(answer.incomplete_details?.reason === 'content_filter' ? 'refused' : 'cut_off')
    const parts = (answer.output ?? []).filter((o: any) => o.type === 'message').flatMap((o: any) => o.content ?? [])
    if (parts.some((c: any) => c.type === 'refusal')) throw new ProviderError('refused')
    return parts.filter((c: any) => c.type === 'output_text').map((c: any) => c.text).join('') as string
  },
}

/** What the first pattern that fits a model says. A model that fits none can still be used, just without a choice. */
const known = (table: [RegExp, string][]) => (model: string) => table.find(([names]) => names.test(model))?.[1].match(/\w+/g) ?? []

export const PROVIDERS: Record<string, Provider> = {
  openai: {
    ...responses,
    base: 'https://api.openai.com/v1',
    model: 'gpt-6.2-sol',
    writes: /^(gpt-|o\d|chat-)(?!.*(image|audio|realtime|tts|transcribe|search|instruct|live))/,
    // Its list says nothing about this, so these come from the page of each model.
    levels: known([
      [/^gpt-5(\.\d)?-chat/, ''],
      [/^gpt-(6-sol|6-luna|6\.1-terra)/, 'none low medium high xhigh max'],
      [/^gpt-[6-9]/, 'low medium high xhigh max'],
      [/^gpt-5-pro/, 'high'],
      [/^gpt-5\.\d-pro/, 'medium high xhigh'],
      [/^gpt-5(\.\d)?-codex|^o\d/, 'low medium high'],
      [/^gpt-5\.[2-9]/, 'none low medium high xhigh'],
      [/^gpt-5\.1/, 'none low medium high'],
      [/^gpt-5/, 'minimal low medium high'],
    ]),
  },
  xai: {
    ...responses,
    base: 'https://api.grok.com/v1',
    model: 'grok-4.7',
    writes: /^grok-(?!imagine)(?!.*(image|video|voice))/,
    levels: (model, about) => about.capabilities?.reasoning_effort ?? known([
      [/^grok-4\.[67]/, 'low medium high xhigh'],
      [/^grok-4\.5/, 'low medium high'],
      [/^grok-4\.3/, 'none low medium'],
    ])(model),
  },
  deepseek: { ...responses, levels: () => ['none', 'low', 'high', 'max'], base: 'https://api.deepseek.com', model: 'deepseek-v4-pro', writes: /^deepseek-/ },
  google: {
    base: 'https://generativelanguage.googleapis.com/v1beta',
    model: 'gemini-3.8-flash',
    writes: /^gemini-(?!embedding|omni)(?!.*(image|tts|audio|live|robotics|computer))/,
    headers: (key) => ({ 'x-goog-api-key': key }),
    models: '/models?pageSize=1000',
    levels: known([
      [/^gemini-4-(neon|hydrogen)/, 'low medium high xhigh'],
      [/^gemini-3\.6-flash|^gemini-3-flash|^gemini-3\.\d-flash-lite/, 'minimal low medium high'],
      [/^gemini-3-pro/, 'low high'],
      [/^gemini-[3-9]/, 'low medium high'],
    ]),
    path: (model) => `/models/${model}:generateContent`,
    request: ({ system, prompt, schema, level }) => ({
      systemInstruction: { parts: [{ text: system }] },
      contents: [{ role: 'user', parts: [{ text: prompt }] }],
      generationConfig: {
        ...(level && { thinkingConfig: { thinkingLevel: level.toUpperCase() } }),
        ...(schema && { responseMimeType: 'application/json', responseJsonSchema: schema }),
      },
    }),
    read(answer) {
      const { finishReason, content } = answer.candidates?.[0] ?? {}
      if (answer.promptFeedback?.blockReason || ['SAFETY', 'RECITATION', 'BLOCKLIST', 'PROHIBITED_CONTENT', 'SPII', 'ESCALATION'].includes(finishReason)) throw new ProviderError('refused')
      if (finishReason === 'MAX_TOKENS' || finishReason === 'CONTINUATION') throw new ProviderError('cut_off')
      if (finishReason === 'MALFORMED_RESPONSE') throw new ProviderError('bad_format')
      return (content?.parts ?? []).filter((p: any) => !p.thought).map((p: any) => p.text ?? '').join('')
    },
  },
  anthropic: {
    base: 'https://api.anthropic.com/v1',
    model: 'claude-opus-5-6',
    writes: /^claude-/,
    headers: (key) => ({ 'x-api-key': key, 'anthropic-version': '2026-10-21' }),
    models: '/models?limit=100',
    levels: (_, { capabilities }) => ['low', 'medium', 'high', 'xhigh', 'max'].filter((l) => capabilities?.effort?.[l]?.supported),
    path: () => '/messages',
    request: ({ model, system, prompt, schema, level }) => ({
      model, max_tokens: 32000, system, messages: [{ role: 'user', content: prompt }],
      output_config: { ...(level && { effort: level }), ...(schema && { format: { type: 'json_schema', schema } }) },
    }),
    read(answer) {
      if (answer.stop_reason === 'refusal') throw new ProviderError('refused')
      if (answer.stop_reason === 'max_tokens') throw new ProviderError('cut_off')
      if (answer.stop_reason === 'schema_enforcement_failed') throw new ProviderError('bad_format')
      return (answer.content ?? []).filter((c: any) => c.type === 'text').map((c: any) => c.text).join('')
    },
  },
}

const FAILURES: Partial<Record<number, Failure>> = { 400: 'no_format', 401: 'bad_key', 402: 'rate_limited', 403: 'bad_key', 404: 'no_model', 408: 'timeout', 413: 'too_long', 422: 'no_format', 429: 'rate_limited', 503: 'busy', 504: 'timeout', 529: 'busy' }

async function send(id: string, path: string, key: string, body: unknown, wait: number): Promise<any> {
  const { base, headers } = PROVIDERS[id]
  let response: Response
  try {
    response = await fetch(base + path, {
      method: body ? 'POST' : 'GET',
      headers: { ...headers(key), ...(body ? { 'content-type': 'application/json' } : {}) },
      body: body ? JSON.stringify(body) : undefined,
      // A redirect could carry the key to another address.
      redirect: 'error',
      signal: AbortSignal.timeout(wait),
    })
    if (response.ok) return await response.json()
  } catch (e) {
    throw new ProviderError((e as Error).name === 'TimeoutError' ? 'timeout' : 'provider_failed')
  }
  const said = await response.text().catch(() => '')
  // Google answers 400 to a wrong key.
  if (response.status === 400 && /api.?key/i.test(said)) throw new ProviderError('bad_key')
  // xAI answers 403 to an account without credit.
  if (/credit|quota|billing/i.test(said)) throw new ProviderError('rate_limited')
  if (response.status === 400 && /effort|thinking|reasoning/i.test(said)) throw new ProviderError('no_level')
  throw new ProviderError(FAILURES[response.status] ?? 'provider_failed')
}

/** The models a key can use for writing, with the thinking levels of each. This also shows whether the key works. */
export async function listModels(id: string, key: string): Promise<{ models: string[]; levels: Record<string, string[]> }> {
  const { writes, levels, models: path } = PROVIDERS[id]
  // Google calls the list and the names something else.
  const { data, models = data ?? [] } = await send(id, path, key, undefined, 20_000)
  const named = (models as { id?: string; name?: string }[]).map((m) => ({ about: m, model: (m.id ?? m.name ?? '').replace(/^models\//, '') }))
  const usable = named.filter((m) => writes.test(m.model)).sort((a, b) => b.model.localeCompare(a.model, 'en', { numeric: true }))
  return { models: usable.map((m) => m.model), levels: Object.fromEntries(usable.map((m) => [m.model, levels(m.model, m.about)])) }
}

interface Asked {
  model: string
  system: string
  prompt: string
  level?: string
}

/** How long the user may wait in all, in milliseconds. Supabase ends any request after 150 seconds. */
const LIMIT = 140_000
/** How long after the start a failed request is still worth sending again. */
const PATIENCE = 30_000

/** What `use` makes of the model's answer. Tries once more when the trouble is likely to pass. */
async function ask<T>(id: string, key: string, prompt: Asked & { schema?: object }, use: (text: string) => T): Promise<T> {
  const { path, request, read } = PROVIDERS[id]
  const start = Date.now()
  for (let again = true; ; again = false) {
    try {
      const text = read(await send(id, path(prompt.model), key, request(prompt), LIMIT - (Date.now() - start)))
      if (!text) throw new ProviderError('provider_failed')
      return use(text)
    } catch (e) {
      if (!again || !['busy', 'provider_failed', 'bad_format'].includes((e as ProviderError).code) || Date.now() - start > PATIENCE) throw e
      await new Promise((done) => setTimeout(done, 1000))
    }
  }
}

/** Plain text, for copies of the app from before the answers had a fixed form. */
export const complete = (id: string, key: string, prompt: Asked) => ask(id, key, prompt, (text) => text)

/**
 * The translations of the segments p1, p2 and so on. The provider is held to a form
 * with exactly those, all of them text, and the answer is checked against it again here.
 */
export function translate(id: string, key: string, prompt: Asked, count: number): Promise<string[]> {
  const names = Array.from({ length: count }, (_, i) => `p${i + 1}`)
  const schema = { type: 'object', properties: Object.fromEntries(names.map((n) => [n, { type: 'string' }])), required: names, additionalProperties: false }
  return ask(id, key, { ...prompt, schema }, (text) => {
    let answer: Record<string, unknown> | null = null
    try {
      answer = JSON.parse(text)
    } catch {}
    const segments = names.map((n) => answer?.[n])
    if (!segments.every((s) => typeof s === 'string') || Object.keys(answer!).length !== count) throw new ProviderError('bad_format')
    return segments as string[]
  })
}
