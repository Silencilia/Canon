import { useState, type ReactNode } from 'react'
import { CLASSES, ENTITY_CLASSES, type ClassId } from '../data/taxonomy'
import { langOf, textIn } from '../data/text'
import { allNames, classOf, isParticular, withUnique, type AliasKind, type Entry, type Folder } from '../data/types'
import { known, t } from '../i18n'
import { AvatarField } from './Avatar'
import { useCanon } from './context'
import { Icon } from './Icon'
import { languageName, SummaryField, TitleField, WritingBar } from './Writing'

const EVENT_CLASS: ClassId[] = ['event']

/** A folder's name with its parents, such as "North / Miners". */
function folderPath(folder: Folder, folders: Folder[]): string {
  const parent = folders.find((f) => f.id === folder.parentId)
  return parent ? `${folderPath(parent, folders)} / ${folder.name}` : folder.name
}

/** What stands at the top of every entry, place and event: its type, names and summary. `children` go at the end of the first line. */
export function EntryHead({ entry, children }: { entry: Entry; children?: ReactNode }) {
  const { store, world } = useCanon()
  const folders = world.folders.filter((f) => f.typeId === entry.typeId)
  const classId = classOf(world, entry)
  return (
    <>
      <WritingBar target={{ key: 'entries', id: entry.id }} />
      <div className="type" data-class={classId}>
        <i className="dot" />
        <select aria-label={t('Type')} value={entry.typeId} onChange={(e) => store.setType(entry.id, e.target.value)}>
          {(classId === 'event' ? EVENT_CLASS : ENTITY_CLASSES).map((c) => (
            <optgroup key={c} label={t(CLASSES[c].name)}>
              {world.types.filter((t) => t.classId === c).map((t) => (
                <option key={t.id} value={t.id}>{known(t.name)}</option>
              ))}
            </optgroup>
          ))}
        </select>
        {(classId === 'artifact' || classId === 'character') && (
          <label
            className="check"
            title={classId === 'artifact' ? t('Only one of it exists. Unique artifacts appear on the relations map.') : t('There is only one. Turn this off for one of many, such as a foot soldier. Those can be in a place several times, and are not on the relations map.')}
          >
            <input type="checkbox" checked={isParticular(world, entry)} onChange={(e) => store.updateEntry(entry.id, withUnique(world, entry, e.target.checked))} />
            {t('Unique')}
          </label>
        )}
        {folders.length > 0 && (
          <select aria-label={t('Folder')} value={entry.folderId ?? ''} onChange={(e) => store.updateEntry(entry.id, { folderId: e.target.value || undefined, order: undefined })}>
            <option value="">{t('No folder')}</option>
            {folders.map((f) => (
              <option key={f.id} value={f.id}>{folderPath(f, world.folders)}</option>
            ))}
          </select>
        )}
        <span className="spacer" />
        {children}
      </div>
      <div className="title-line">
        <AvatarField entry={entry} />
        <TitleField of={entry} in="entries" className="title" label={t('Main name')} />
      </div>
      <OtherNames entry={entry} />
      <SummaryField of={entry} />
    </>
  )
}

/** Every name the entry goes by, whatever language is being written in. */
function OtherNames({ entry }: { entry: Entry }) {
  const { store, lang } = useCanon()
  const [adding, setAdding] = useState(false)
  const [draft, setDraft] = useState('')
  const [kind, setKind] = useState<AliasKind>('alias')
  const names = allNames(entry)
  const add = () => {
    const text = draft.trim()
    if (text && !names.some((n) => n.text === text)) store.updateEntry(entry.id, { aliases: [...entry.aliases, { text, kind }] })
    setDraft('')
  }
  // An alias may already be this language's name for the entry, only not marked as its main one.
  const candidates = textIn(entry, lang).title.trim() ? [] : entry.aliases.filter((a) => langOf(a.text) === lang)
  return (
    <>
      {candidates.length > 0 && (
        <p className="promote">
          {t('Use as the {language} name:', { language: languageName(lang) })}{' '}
          {candidates.map((a) => (
            <button key={a.text} lang={lang} onClick={() => store.promoteAlias(entry.id, a.text)}>{a.text}</button>
          ))}
        </p>
      )}
      <div className="names">
        {names.filter((n) => n.kind === 'main' && n.lang !== lang).map((n) => (
          <span key={n.lang} className="name" lang={n.lang}>
            {n.text}
            <em>{t('{language} name', { language: languageName(n.lang) })}</em>
          </span>
        ))}
        {entry.aliases.map((n) => (
          <span key={n.text} className="name">
            {n.text}
            {n.kind !== 'alias' && <em>{n.kind === 'former' ? t('former') : t('assumed')}</em>}
            <button aria-label={t('Remove {name}', { name: n.text })} onClick={() => store.updateEntry(entry.id, { aliases: entry.aliases.filter((x) => x !== n) })}>
              <Icon name="close" size={11} />
            </button>
          </span>
        ))}
        {adding ? (
          <form
            onSubmit={(e) => {
              e.preventDefault()
              add()
            }}
          >
            <input autoFocus aria-label={t('Another name')} placeholder={t('Another name')} value={draft} onChange={(e) => setDraft(e.target.value)} />
            <select aria-label={t('Kind of name')} value={kind} onChange={(e) => setKind(e.target.value as AliasKind)}>
              <option value="alias">{t('alias')}</option>
              <option value="former">{t('former')}</option>
              <option value="assumed">{t('assumed')}</option>
            </select>
            <button type="submit">{t('Add')}</button>
            <button type="button" className="text" onClick={() => setAdding(false)}>
              {t('Done')}
            </button>
          </form>
        ) : (
          <button className="text" onClick={() => setAdding(true)}>
            {t('Add a name')}
          </button>
        )}
      </div>
    </>
  )
}
