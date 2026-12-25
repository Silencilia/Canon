import { createClient } from 'npm:@supabase/supabase-js@2'
import { handle, type Keys } from './handler.ts'

const named = Deno.env.get('SUPABASE_SECRET_KEYS')
const secret = (named && JSON.parse(named).default) || Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')
const db = createClient(Deno.env.get('SUPABASE_URL')!, secret, { auth: { persistSession: false, autoRefreshToken: false } })

/** The error itself is left out on purpose: it could quote what was sent. */
function must<T>({ data, error }: { data: T; error: unknown }): T {
  if (error) throw new Error('database')
  return data
}

const keys: Keys = {
  async userOf(token) {
    const { data } = await db.auth.getUser(token)
    return data.user?.id ?? null
  },
  list: async (user) => must(await db.from('ai_keys').select('provider, hint, model, in_use').eq('user_id', user)) ?? [],
  read: async (user, provider) => must(await db.rpc('read_ai_key', { p_user: user, p_provider: provider ?? null }))?.[0] ?? null,
  save: async (user, provider, key, model) => void must(await db.rpc('save_ai_key', { p_user: user, p_provider: provider, p_key: key, p_model: model })),
  use: async (user, provider, model) => void must(await db.rpc('use_ai_key', { p_user: user, p_provider: provider, p_model: model })),
  remove: async (user, provider) => void must(await db.from('ai_keys').delete().eq('user_id', user).eq('provider', provider)),
}

Deno.serve((request) => handle(request, keys))
