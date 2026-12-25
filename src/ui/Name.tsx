import { langFor } from '../data/text'
import type { Written } from '../data/text'
import { titleOf } from '../data/types'
import { useCanon } from './context'

/** What something is called in the language being written in. A name borrowed from the other language is ghosted. */
export function Name({ of }: { of: Written }) {
  const { lang } = useCanon()
  const from = langFor(of, lang, 'title')
  return from === lang ? titleOf(of, lang) : <span className="ghost" lang={from}>{titleOf(of, lang)}</span>
}
