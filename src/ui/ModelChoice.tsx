import { useEffect, useState } from 'react'
import type { AiService, Models, SavedKey } from '../ai/service'
import { t } from '../i18n'
import { readPreference, usePreference } from './context'

const LEVELS = 'thinking'
const nameOf = ({ provider, model }: SavedKey) => `${provider}/${model}`

/** The thinking level chosen for a model on this device, or none to leave it to the model. */
export const levelFor = (saved: SavedKey): string | undefined => readPreference<Record<string, string>>(LEVELS, {})[nameOf(saved)] || undefined

/** The model that translates and how much it thinks. Both lists come from the provider, so that new models appear by themselves. */
export function ModelChoice({ ai, saved, disabled, onChoose }: { ai: AiService; saved: SavedKey; disabled: boolean; onChoose(model: string): void }) {
  const [list, setList] = useState<Models | null>(null)
  const [error, setError] = useState('')
  const [chosen, setChosen] = usePreference<Record<string, string>>(LEVELS, {})
  useEffect(() => {
    let current = true
    ai.models(saved.provider).then(
      (all) => current && setList(all),
      (e: Error) => current && setError(e.message),
    )
    return () => {
      current = false
    }
  }, [ai, saved.provider, saved.hint])
  const level = chosen[nameOf(saved)] ?? ''
  const levels = list?.levels[saved.model] ?? []
  return (
    <>
      <label>
        {t('Model')}
        <select value={saved.model} disabled={disabled} onChange={(e) => onChoose(e.target.value)}>
          {[...new Set([saved.model, ...(list?.models ?? [])])].map((m) => (
            <option key={m}>{m}</option>
          ))}
        </select>
      </label>
      {(levels.length > 0 || level) && (
        <label title={t('How much the model thinks before it writes. More thinking suits difficult passages, but takes longer and costs more.')}>
          {t('Thinking')}
          <select value={level} disabled={disabled} onChange={(e) => setChosen({ ...chosen, [nameOf(saved)]: e.target.value })}>
            <option value="">{t('Model’s default')}</option>
            {[...new Set([...levels, ...(level ? [level] : [])])].map((l) => (
              <option key={l}>{l}</option>
            ))}
          </select>
        </label>
      )}
      {error && <small className="error">{error}</small>}
    </>
  )
}
