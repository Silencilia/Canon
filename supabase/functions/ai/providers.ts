/** How to talk to each AI provider. The addresses are fixed here, so a key can only ever go to its own provider. */

export type Failure = 'bad_key' | 'no_model' | 'rate_limited' | 'refused' | 'cut_off' | 'timeout' | 'too_long' | 'provider_failed'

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
}

interface Provider {
  base: string
  /** Used until the user chooses another. */
  model: string
  headers(key: string): Record<string, string>
  /** Leaves out models that make pictures, sound and so on. */
  writes: RegExp
  path: string
  request(p: Prompt): Record<string, unknown>
  /** The text of an answer. Throws when the model stopped early. */
  read(answer: any): string | undefined
}

const bearer = (key: string) => ({ authorization: `Bearer ${key}` })

/** OpenAI and xAI share this. `store: false` asks them not to keep the text. */
const responses = {
  headers: bearer,
  path: '/responses',
  request: ({ model, system, prompt }: Prompt) => ({ model, instructions: system, input: prompt, store: false }),
  read(answer: any) {
    if (answer.status === 'incomplete') throw new ProviderError(answer.incomplete_details?.reason === 'content_filter' ? 'refused' : 'cut_off')
    const parts = (answer.output ?? []).filter((o: any) => o.type === 'message').flatMap((o: any) => o.content ?? [])
    if (parts.some((c: any) => c.type === 'refusal')) throw new ProviderError('refused')
    return parts.filter((c: any) => c.type === 'output_text').map((c: any) => c.text).join('') as string
  },
}

/** Google and DeepSeek share this. */
const chat = {
  headers: bearer,
  path: '/chat/completions',
  request: ({ model, system, prompt }: Prompt) => ({ model, messages: [{ role: 'system', content: system }, { role: 'user', content: prompt }] }),
  read(answer: any) {
    const choice = answer.choices?.[0]
    if (choice?.finish_reason === 'length') throw new ProviderError('cut_off')
    if (choice?.finish_reason === 'content_filter') throw new ProviderError('refused')
    return choice?.message?.content as string | undefined
  },
}

export const PROVIDERS: Record<string, Provider> = {
  openai: { ...responses, base: 'https://api.openai.com/v1', model: 'gpt-6.2-sol', writes: /^(gpt-|o\d|chat-)(?!.*(image|audio|realtime|tts|transcribe|search|instruct|live))/ },
  xai: { ...responses, base: 'https://api.grok.com/v1', model: 'grok-4.7', writes: /^grok-(?!imagine)(?!.*(image|video|voice))/ },
  google: { ...chat, base: 'https://generativelanguage.googleapis.com/v1beta/openai', model: 'gemini-3.8-flash', writes: /^gemini-(?!embedding|omni)(?!.*(image|tts|audio|live|robotics|computer))/ },
  deepseek: { ...chat, base: 'https://api.deepseek.com', model: 'deepseek-v4-pro', writes: /^deepseek-/ },
  anthropic: {
    base: 'https://api.anthropic.com/v1',
    model: 'claude-opus-5-6',
    writes: /^claude-/,
    headers: (key) => ({ 'x-api-key': key, 'anthropic-version': '2026-10-21' }),
    path: '/messages',
    request: ({ model, system, prompt }) => ({ model, max_tokens: 16000, system, messages: [{ role: 'user', content: prompt }] }),
    read(answer) {
      if (answer.stop_reason === 'refusal') throw new ProviderError('refused')
      if (answer.stop_reason === 'max_tokens') throw new ProviderError('cut_off')
      return (answer.content ?? []).filter((c: any) => c.type === 'text').map((c: any) => c.text).join('')
    },
  },
}

const FAILURES: Partial<Record<number, Failure>> = { 401: 'bad_key', 402: 'rate_limited', 403: 'bad_key', 404: 'no_model', 408: 'timeout', 413: 'too_long', 429: 'rate_limited', 504: 'timeout' }

async function send(id: string, path: string, key: string, body?: unknown, wait = 140_000): Promise<any> {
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
  throw new ProviderError(FAILURES[response.status] ?? 'provider_failed')
}

/** The models a key can use for writing, which also shows whether the key works. */
export async function listModels(id: string, key: string): Promise<string[]> {
  const { data = [] } = await send(id, id === 'anthropic' ? '/models?limit=100' : '/models', key, undefined, 20_000)
  const ids = (data as { id: string }[]).map((m) => m.id.replace(/^models\//, ''))
  return ids.filter((m) => PROVIDERS[id].writes.test(m)).sort((a, b) => b.localeCompare(a, 'en', { numeric: true }))
}

export async function complete(id: string, key: string, prompt: Prompt): Promise<string> {
  const { path, request, read } = PROVIDERS[id]
  const text = read(await send(id, path, key, request(prompt)))
  if (!text) throw new ProviderError('provider_failed')
  return text
}
