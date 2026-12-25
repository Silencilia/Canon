import { langFor } from '../data/text'
import type { Written } from '../data/text'
import { isUnwritten, titleOf, type Entry } from '../data/types'
import { t } from '../i18n'
import { useCanon } from './context'

/** What something is called in the language being written in. A name borrowed from the other language is ghosted. */
export function Name({ of }: { of: Written }) {
  const { lang } = useCanon()
  const from = langFor(of, lang, 'title')
  return from === lang ? titleOf(of, lang) : <span className="ghost" lang={from}>{titleOf(of, lang)}</span>
}

/** Marks an entry in a list that is still only a name. */
export function UnwrittenMark({ entry }: { entry: Entry }) {
  return isUnwritten(entry) ? <i className="unwritten-mark" role="img" aria-label={t('Nothing written yet')} title={t('Nothing written yet')} /> : null
}
