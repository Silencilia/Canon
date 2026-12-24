import type { Entry } from '../data/types'
import { classOf, mainName, typeOf } from '../data/types'
import { Connections } from './Connections'
import { useCanon, useImageUrl } from './context'
import { EntryFacts } from './EntryFacts'
import { Icon } from './Icon'

/** The selected entry, shown beside the timeline and the relations map. */
export function Peek({ entry }: { entry: Entry }) {
  const { store, world, go } = useCanon()
  const url = useImageUrl(entry.imageId)
  return (
    <aside className="peek" aria-label={mainName(entry)}>
      <button className="close" aria-label="Clear the selection" onClick={() => go({ entryId: undefined })}>
        <Icon name="close" size={16} />
      </button>
      {url && <img className="peek-image" src={url} alt="" />}
      <p className="type" data-class={classOf(world, entry)}>
        <i className="dot" />
        {typeOf(world, entry)?.name}
      </p>
      <input
        className="peek-title"
        aria-label="Main name"
        value={entry.names.find((n) => n.kind === 'main')?.text ?? ''}
        onChange={(e) => store.updateEntry(entry.id, { names: entry.names.map((n) => (n.kind === 'main' ? { ...n, text: e.target.value } : n)) })}
      />
      {entry.summary && <p className="summary">{entry.summary}</p>}
      <button className="text" onClick={() => go({ view: 'entries', entryId: entry.id })}>
        Open the full entry
      </button>
      <div className="fields">
        <EntryFacts entry={entry} />
      </div>
      <Connections entry={entry} />
    </aside>
  )
}
