import type { ReactNode } from 'react'
import { t } from '../i18n'
import { primaryArt } from '../data/art'
import { langFor, textIn } from '../data/text'
import type { Entry } from '../data/types'
import { classOf, mainName, typeName } from '../data/types'
import { Avatar } from './Avatar'
import { Connections } from './Connections'
import { useCanon, useImageUrl } from './context'
import { EntryFacts } from './EntryFacts'
import { Icon } from './Icon'
import { TitleField } from './Writing'

/** The selected entry, shown beside the timeline and the maps. */
export function Peek({ entry, children }: { entry: Entry; children?: ReactNode }) {
  const { world, lang, go } = useCanon()
  const url = useImageUrl(primaryArt(entry))
  const summaryLang = langFor(entry, lang, 'summary')
  const { summary } = textIn(entry, summaryLang)
  return (
    <aside className="peek" aria-label={mainName(entry, lang)}>
      <button className="close" aria-label={t('Clear the selection')} onClick={() => go({ entryId: undefined })}>
        <Icon name="close" size={16} />
      </button>
      {url && <img className="peek-image" src={url} alt="" />}
      <p className="type" data-class={classOf(world, entry)}>
        <i className="dot" />
        {typeName(world, entry)}
      </p>
      <div className="title-line">
        <Avatar entry={entry} />
        <TitleField of={entry} in="entries" className="peek-title" label={t('Main name')} />
      </div>
      {summary && <p className={`summary${summaryLang === lang ? '' : ' ghost'}`} lang={summaryLang}>{summary}</p>}
      <button className="text" onClick={() => go({ view: 'entries', entryId: entry.id })}>
        {t('Open the full entry')}
      </button>
      {classOf(world, entry) !== 'place' && (
        <div className="fields">
          <EntryFacts entry={entry} />
        </div>
      )}
      {children}
      <Connections entry={entry} />
    </aside>
  )
}
