import { complete, listModels, ProviderError, PROVIDERS, translate, type Care, type Failure } from './providers.ts'

/** What the function needs from Supabase. index.ts connects it to the real one. */
export interface Keys {
  /** Who sent the request, or null if their session is not valid. */
  userOf(token: string): Promise<string | null>
  list(user: string): Promise<{ provider: string; hint: string; model: string; in_use: boolean }[]>
  read(user: string, provider?: string): Promise<{ provider: string; model: string; key: string } | null>
  save(user: string, provider: string, key: string, model: string): Promise<void>
  use(user: string, provider: string, model: string): Promise<void>
  remove(user: string, provider: string): Promise<void>
}

/** Any page may ask, because nothing is answered without a valid session, and those are never sent on their own as cookies are. */
const HEADERS = {
  'access-control-allow-origin': '*',
  'access-control-allow-headers': 'authorization, x-client-info, apikey, content-type, x-supabase-api-version, x-retry-count, traceparent, tracestate, baggage',
  'access-control-allow-methods': 'POST, OPTIONS',
  'cache-control': 'no-store',
}
const LONGEST = 200_000
const MOST = 200

/** Each trouble has its own status, so that Supabase's own request log shows what went wrong without anything being logged here. */
const STATUS: Record<Failure, number> = { bad_key: 403, no_model: 404, rate_limited: 429, refused: 422, cut_off: 422, no_format: 422, bad_format: 502, busy: 503, timeout: 504, too_long: 413, provider_failed: 502 }

const answer = (body: unknown, status = 200) => Response.json(body, { status, headers: HEADERS })
const refuse = (error: string, status = 400) => answer({ error }, status)

/**
 * Keeps people's AI keys, and uses them on their behalf. A key comes in once and
 * never goes out again, except to its own provider.
 *
 * Nothing here may log a request, an answer or an error's message, because any of
 * them could hold a key or somebody's writing.
 */
export async function handle(request: Request, keys: Keys): Promise<Response> {
  if (request.method === 'OPTIONS') return new Response(null, { headers: HEADERS })
  if (request.method !== 'POST') return refuse('bad_request', 405)
  try {
    const token = /^Bearer (.+)$/.exec(request.headers.get('authorization') ?? '')?.[1]
    const user = token ? await keys.userOf(token) : null
    if (!user) return refuse('signed_out', 401)

    const raw = await request.text()
    if (raw.length > LONGEST) return refuse('too_long', 413)
    const { action, provider, key, model, system, prompt, count, care = 'balanced' } = JSON.parse(raw) as Record<string, unknown>
    const mine = async () => answer({ keys: (await keys.list(user)).map(({ in_use, ...k }) => ({ ...k, inUse: in_use })) })

    if (action === 'keys') return await mine()
    if (action === 'complete' || action === 'translate') {
      if (typeof system !== 'string' || typeof prompt !== 'string' || !['quick', 'balanced', 'thorough'].includes(care as string)) return refuse('bad_request')
      const saved = await keys.read(user)
      if (!saved) return refuse('no_key')
      const ask = { model: saved.model, system, prompt, care: care as Care }
      if (action === 'complete') return answer({ text: await complete(saved.provider, saved.key, ask) })
      if (!Number.isInteger(count) || (count as number) < 1 || (count as number) > MOST) return refuse('bad_request')
      return answer({ segments: await translate(saved.provider, saved.key, ask, count as number) })
    }

    if (typeof provider !== 'string' || !Object.hasOwn(PROVIDERS, provider)) return refuse('bad_request')
    switch (action) {
      case 'save': {
        // Only what can stand in a header, so nothing else can be slipped into the request.
        if (typeof key !== 'string' || !/^[\x21-\x7e]{16,400}$/.test(key)) return refuse('malformed_key')
        await listModels(provider, key)
        await keys.save(user, provider, key, PROVIDERS[provider].model)
        return await mine()
      }
      case 'models': {
        const saved = await keys.read(user, provider)
        if (!saved) return refuse('no_key')
        return answer({ models: await listModels(provider, saved.key) })
      }
      case 'use':
        if (typeof model !== 'string' || !/^[\w.:/-]{1,100}$/.test(model)) return refuse('bad_request')
        await keys.use(user, provider, model)
        return await mine()
      case 'remove':
        await keys.remove(user, provider)
        return await mine()
    }
    return refuse('bad_request')
  } catch (e) {
    if (e instanceof ProviderError) return refuse(e.code, STATUS[e.code])
    return refuse('failed', 500)
  }
}
