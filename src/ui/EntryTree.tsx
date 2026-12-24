import { useMemo, useState, type DragEvent } from 'react'
import { CLASSES, type ClassId, type EntryTypeDef } from '../data/taxonomy'
import { inListOrder, isNote, mainName, type Entry, type Folder } from '../data/types'
import { fold } from '../linking/match'
import { useCanon, usePreference } from './context'
import { Icon } from './Icon'

const DRAG = 'application/x-canon-entry'

/** Entries by class and type, with folders inside the types. Everything folds. */
export function EntryTree({ currentId, classes }: { currentId?: string; classes: ClassId[] }) {
  const { store, world, go } = useCanon()
  const [filter, setFilter] = useState('')
  const [folded, setFolded] = usePreference<string[]>('folded', [])
  const [renaming, setRenaming] = useState<string | null>(null)
  const [removing, setRemoving] = useState<string | null>(null)
  const [dropOn, setDropOn] = useState<string | null>(null)
  /** The entry that a dropped one would go before or after. */
  const [dropAt, setDropAt] = useState<{ id: string; after: boolean } | null>(null)
  const [dragging, setDragging] = useState<Entry | null>(null)

  const q = fold(filter.trim())
  const types = world.types.filter((t) => classes.includes(t.classId))
  const visible = useMemo(() => {
    const mine = new Set(world.types.filter((t) => classes.includes(t.classId)).map((t) => t.id))
    return world.entries
      .filter((e) => (mine.has(e.typeId) || (isNote(e) && !classes.includes('event'))) && (!q || e.names.some((n) => fold(n.text).includes(q))))
      .sort(inListOrder)
  }, [world.entries, world.types, classes, q])

  const isOpen = (key: string) => !!q || !folded.includes(key)
  const toggle = (key: string) => setFolded(folded.includes(key) ? folded.filter((k) => k !== key) : [...folded, key])
  const unfold = (key: string) => folded.includes(key) && setFolded(folded.filter((k) => k !== key))

  const newEntry = (type: EntryTypeDef, folderId?: string) => {
    unfold(folderId ?? type.id)
    const entry = store.createEntry(type.classId === 'event' ? 'New event' : 'New entry', type.id, { folderId })
    go({ entryId: entry.id })
  }
  const newFolder = (typeId: string, parentId?: string) => {
    unfold(parentId ?? typeId)
    setRenaming(store.createFolder(typeId, parentId).id)
  }
  const newType = (classId: ClassId) => {
    unfold(classId)
    setRenaming(store.createType(classId, 'New type').id)
  }

  /** Dropping an entry on a type or a folder moves it there. Entries never become events, or events entries. */
  const dropTarget = (typeId: string, folderId?: string) => {
    const key = folderId ?? typeId
    return {
      'data-drop': dropOn === key || undefined,
      onDragOver: (e: DragEvent) => {
        if (!dragging) return
        e.preventDefault()
        e.stopPropagation()
        setDropOn(key)
      },
      onDragLeave: () => setDropOn((k) => (k === key ? null : k)),
      onDrop: (e: DragEvent) => {
        if (!dragging) return
        e.preventDefault()
        e.stopPropagation()
        if (dragging.typeId !== typeId || dragging.folderId !== folderId) store.updateEntry(dragging.id, { typeId, folderId, order: undefined })
        setDropOn(null)
        setDragging(null)
      },
    }
  }

  // Only part of a list shows during a search, so entries can't be placed in it then.
  const canPlace = (entry: Entry) => !q && !isNote(entry)
  const listOf = (entry: Entry) => visible.filter((e) => e.typeId === entry.typeId && e.folderId === entry.folderId)
  const place = (id: string, next: Entry, after: boolean) => {
    const list = listOf(next).filter((e) => e.id !== id)
    store.placeEntry(id, next.typeId, next.folderId, after ? list[list.indexOf(next) + 1]?.id : next.id)
  }
  const rowTarget = (entry: Entry) => ({
    'data-drop-at': dropAt?.id === entry.id ? (dropAt.after ? 'after' : 'before') : undefined,
    onDragOver: (e: DragEvent) => {
      if (!dragging || !canPlace(entry)) return
      e.preventDefault()
      e.stopPropagation()
      const box = e.currentTarget.getBoundingClientRect()
      const after = e.clientY > box.top + box.height / 2
      setDropOn(null)
      if (entry.id === dragging.id) setDropAt(null)
      else if (dropAt?.id !== entry.id || dropAt.after !== after) setDropAt({ id: entry.id, after })
    },
    onDragLeave: () => setDropAt((d) => (d?.id === entry.id ? null : d)),
    onDrop: (e: DragEvent) => {
      if (!dragging || !canPlace(entry)) return
      e.preventDefault()
      e.stopPropagation()
      if (dropAt && entry.id !== dragging.id) place(dragging.id, entry, dropAt.after)
      setDropAt(null)
      setDragging(null)
    },
  })

  const row = (entry: Entry) => (
    <button
      key={entry.id}
      className="item"
      aria-current={entry.id === currentId || undefined}
      draggable={!isNote(entry)}
      onDragStart={(e) => {
        e.dataTransfer.setData(DRAG, entry.id)
        e.dataTransfer.effectAllowed = 'move'
        setDragging(entry)
      }}
      onDragEnd={() => {
        setDragging(null)
        setDropOn(null)
        setDropAt(null)
      }}
      {...rowTarget(entry)}
      onKeyDown={(e) => {
        const step = e.key === 'ArrowDown' ? 1 : e.key === 'ArrowUp' ? -1 : 0
        if (!step || !e.altKey || !canPlace(entry)) return
        e.preventDefault()
        const list = listOf(entry)
        const next = list[list.indexOf(entry) + step]
        if (next) place(entry.id, next, step > 0)
      }}
      onClick={() => go({ entryId: entry.id })}
    >
      {mainName(entry)}
      {entry.unique && <small title="One of a kind">unique</small>}
    </button>
  )

  /** A name that turns into a box while it is being changed. */
  const head = (key: string, name: string, count: number, onName: (name: string) => void) =>
    renaming === key ? (
      <input
        autoFocus
        aria-label="Name"
        defaultValue={name}
        onFocus={(e) => e.target.select()}
        onKeyDown={(e) => {
          if (e.nativeEvent.isComposing) return
          if (e.key === 'Enter') e.currentTarget.blur()
          if (e.key === 'Escape') setRenaming(null)
        }}
        onBlur={(e) => {
          const next = e.target.value.trim()
          if (next && next !== name) onName(next)
          setRenaming(null)
        }}
      />
    ) : (
      <button className="fold" aria-expanded={isOpen(key)} onClick={() => toggle(key)}>
        <Icon name="chevron" size={14} />
        <span>{name}</span>
        <small>{count || ''}</small>
      </button>
    )

  const tool = (icon: 'plus' | 'sort' | 'folder' | 'pencil' | 'close', label: string, act: () => void) => (
    <button title={label} aria-label={label} onClick={act}>
      <Icon name={icon} size={14} />
    </button>
  )

  /** Offered only once the user has put entries in an order of their own. */
  const sortTool = (name: string, typeId: string, folderId?: string) =>
    world.entries.some((e) => e.typeId === typeId && e.folderId === folderId && e.order !== undefined) && tool('sort', `Sort ${name} by name`, () => store.sortByName(typeId, folderId))

  const countIn = (folder: Folder): number =>
    visible.filter((e) => e.folderId === folder.id).length + world.folders.filter((f) => f.parentId === folder.id).reduce((n, f) => n + countIn(f), 0)

  const folderNode = (folder: Folder, type: EntryTypeDef) => {
    const count = countIn(folder)
    if (q && !count) return null
    return (
      <div key={folder.id} className="folder" {...dropTarget(type.id, folder.id)}>
        <div className="folder-head">
          {head(folder.id, folder.name, count, (name) => store.patch('folders', folder.id, { name }))}
          <span className="tools">
            {tool('plus', `New entry in ${folder.name}`, () => newEntry(type, folder.id))}
            {tool('folder', `New folder in ${folder.name}`, () => newFolder(type.id, folder.id))}
            {sortTool(folder.name, type.id, folder.id)}
            {tool('pencil', `Rename ${folder.name}`, () => setRenaming(folder.id))}
            {tool('close', `Remove ${folder.name} and keep its entries`, () => store.deleteFolder(folder))}
          </span>
        </div>
        {isOpen(folder.id) && (
          <div className="children">
            {world.folders.filter((f) => f.parentId === folder.id).map((f) => folderNode(f, type))}
            {visible.filter((e) => e.folderId === folder.id).map(row)}
            {!count && <p className="quiet">Drag entries here.</p>}
          </div>
        )}
      </div>
    )
  }

  const typeNode = (type: EntryTypeDef) => {
    const entries = visible.filter((e) => e.typeId === type.id)
    const siblings = types.filter((t) => t.classId === type.classId && t.id !== type.id)
    if (q && !entries.length) return null
    const remove = () => {
      // Asking where things go only makes sense when there is something to move.
      if (world.entries.some((e) => e.typeId === type.id)) setRemoving(removing === type.id ? null : type.id)
      else store.deleteType(type, siblings[0].id)
    }
    return (
      <div key={type.id} className="entry-type" data-type-id={type.id} {...dropTarget(type.id)}>
        <div className="folder-head">
          {head(type.id, type.name, entries.length, (name) => store.patch('types', type.id, { name }))}
          <span className="tools">
            {tool('plus', `New ${type.name}`, () => newEntry(type))}
            {tool('folder', `New folder in ${type.name}`, () => newFolder(type.id))}
            {sortTool(type.name, type.id)}
            {tool('pencil', `Rename the type ${type.name}`, () => setRenaming(type.id))}
            {siblings.length > 0 && tool('close', `Remove the type ${type.name}`, remove)}
          </span>
        </div>
        {removing === type.id && (
          <form
            className="remove-type"
            onSubmit={(e) => {
              e.preventDefault()
              store.deleteType(type, new FormData(e.currentTarget).get('to') as string)
              setRemoving(null)
            }}
          >
            <label>
              Move its entries to{' '}
              <select name="to">
                {siblings.map((t) => (
                  <option key={t.id} value={t.id}>{t.name}</option>
                ))}
              </select>
            </label>
            <button type="submit">Remove type</button>
            <button type="button" className="text" onClick={() => setRemoving(null)}>Cancel</button>
          </form>
        )}
        {isOpen(type.id) && (
          <div className="children">
            {world.folders.filter((f) => f.typeId === type.id && !f.parentId).map((f) => folderNode(f, type))}
            {entries.filter((e) => !e.folderId).map(row)}
          </div>
        )}
      </div>
    )
  }

  return (
    <>
      <input type="search" placeholder={classes.includes('event') ? 'Find an event' : 'Find an entry'} aria-label="Find" value={filter} onChange={(e) => setFilter(e.target.value)} />
      {visible.filter(isNote).map(row)}
      {classes.map((classId) => {
        const mine = types.filter((t) => t.classId === classId)
        const count = visible.filter((e) => mine.some((t) => t.id === e.typeId)).length
        if (q && !count) return null
        const { name, singular, about } = CLASSES[classId]
        return (
          <section key={classId} data-class={classId}>
            <div className="class-head" title={about}>
              <button className="fold" aria-expanded={isOpen(classId)} onClick={() => toggle(classId)}>
                <Icon name="chevron" size={14} />
                <i className="dot" />
                <span>{name}</span>
                <small>{count || ''}</small>
              </button>
              <span className="tools">
                <button className="text" aria-label={`New type of ${singular}`} onClick={() => newType(classId)}>New type</button>
              </span>
            </div>
            {isOpen(classId) && <div className="children">{mine.map(typeNode)}</div>}
          </section>
        )
      })}
      {!!q && !visible.length && <p className="quiet">Nothing has that name.</p>}
    </>
  )
}
