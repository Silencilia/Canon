import type { SupabaseClient } from '@supabase/supabase-js'
import { t } from '../i18n'

export const PROVIDERS = [
  { id: 'openai', name: 'OpenAI', keys: 'https://platform.openai.com/api-keys' },
  { id: 'xai', name: 'Grok', keys: 'https://console.x.ai' },
  { id: 'anthropic', name: 'Claude', keys: 'https://platform.claude.com/settings/keys' },
  { id: 'google', name: 'Gemini', keys: 'https://aistudio.google.com/apikey' },
  { id: 'deepseek', name: 'DeepSeek', keys: 'https://platform.deepseek.com/api_keys' },
] as const
export type ProviderId = (typeof PROVIDERS)[number]['id']

/** How much the model may think: a short wait, or more care with a difficult text. */
export const CARE = ['quick', 'balanced', 'thorough'] as const
export type Care = (typeof CARE)[number]

/** What the app may know about a saved key. The key itself never comes back. */
export interface SavedKey {
  provider: ProviderId
  /** Its last four characters. */
  hint: string
  model: string
  inUse: boolean
}

/** The user's AI provider, reached through the `ai` Edge Function, which holds the key. */
export interface AiService {
  keys(): Promise<SavedKey[]>
  /** Checks the key with its provider before keeping it. */
  save(provider: ProviderId, key: string): Promise<SavedKey[]>
  use(provider: ProviderId, model: string): Promise<SavedKey[]>
  remove(provider: ProviderId): Promise<SavedKey[]>
  models(provider: ProviderId): Promise<string[]>
  /** Translates the numbered segments of a prompt, and answers with exactly that many. */
  translate(system: string, prompt: string, count: number, care: Care): Promise<string[]>
}

const problem = (code: unknown): string => {
  switch (code) {
    case 'signed_out': return t('You are signed out. Sign in again.')
    case 'malformed_key': return t('That does not look like a key. Copy the whole key and try again.')
    case 'bad_key': return t('The provider did not accept this key.')
    case 'no_key': return t('Add a key for an AI provider in Settings first.')
    case 'no_model': return t('The provider does not offer this model to your key. Choose another one in Settings.')
    case 'rate_limited': return t('The provider says you have reached a limit, or are out of credit. Check your account with them, or try again later.')
    case 'refused': return t('The model declined to translate this text.')
    case 'cut_off': return t('The model stopped before it was done. Try again, or choose another model in Settings.')
    case 'no_format': return t('This model cannot answer in the form Canon needs. Choose another one in Settings.')
    case 'bad_format': return t('The model gave a broken answer, so nothing was changed. Try again, or choose another model in Settings.')
    case 'busy': return t('The provider is overloaded. Try again in a moment, or choose another model in Settings.')
    case 'timeout': return t('The model took too long. Try again with less thinking, or choose a faster model in Settings.')
    case 'too_long': return t('This text is too long to send.')
    case 'provider_failed': return t('The provider could not answer. Try again in a moment.')
    default: return t('Canon could not reach its AI service. Check your connection and try again.')
  }
}

export function cloudAi(client: SupabaseClient): AiService {
  const call = async <T>(request: Record<string, unknown>): Promise<T> => {
    const { data, error } = await client.functions.invoke('ai', { body: request })
    if (!error) return data as T
    const answer = await (error.context as Response | undefined)?.json?.().catch(() => null)
    throw new Error(problem(answer?.error))
  }
  const keys = async (request: Record<string, unknown>) => (await call<{ keys: SavedKey[] }>(request)).keys
  return {
    keys: () => keys({ action: 'keys' }),
    save: (provider, key) => keys({ action: 'save', provider, key }),
    use: (provider, model) => keys({ action: 'use', provider, model }),
    remove: (provider) => keys({ action: 'remove', provider }),
    models: async (provider) => (await call<{ models: string[] }>({ action: 'models', provider })).models,
    translate: async (system, prompt, count, care) => (await call<{ segments: string[] }>({ action: 'translate', system, prompt, count, care })).segments,
  }
}
