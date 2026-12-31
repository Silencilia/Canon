import { known, t } from '../i18n'
import { useMemo, useState, type DragEvent, type KeyboardEvent } from 'react'
import { CLASSES, type ClassId, type EntryTypeDef } from '../data/taxonomy'
import { allNames, classOf, inListOrder, isNote, isParticular, type Entry, type Folder } from '../data/types'
import { foldersWithin } from '../data/store'
import { fold } from '../linking/match'
import { useCanon, usePreference } from './context'
import { Avatar } from './Avatar'
import { Icon } from './Icon'
import { Name, UnwrittenMark } from './Name'

/** What a dragged entry is carried as. The map takes places by it. */
export const DRAG = 'application/x-canon-entry'

type Dragged = { kind: 'entry'; item: Entry } | { kind: 'folder'; item: Folder } | { kind: 'type'; item: EntryTypeDef }

/** Entries by class and type, with folders inside the types. Everything folds. */
export function EntryTree({ currentId, classes }: { currentId?: string; classes: ClassId[] }) {
  const { store, world, go, lang } = useCanon()
  const [filter, setFilter] = useState('')
  const [folded, setFolded] = usePreference<string[]>('folded', [])
  const [renaming, setRenaming] = useState<string | null>(null)
  const [removing, setRemoving] = useState<string | null>(null)
  const [dropOn, setDropOn] = useState<string | null>(null)
  /** The entry, folder or type that a dropped one would go before or after. */
  const [dropAt, setDropAt] = useState<{ id: string; after: boolean } | null>(null)
  const [dragging, setDragging] = useState<Dragged | null>(null)

  const q = fold(filter.trim())
  const types = world.types.filter((t) => classes.includes(t.classId))
  const visible = useMemo(() => {
    const mine = new Set(world.types.filter((t) => classes.includes(t.classId)).map((t) => t.id))
    return world.entries
      .filter((e) => (mine.has(e.typeId) || (isNote(e) && classes.includes('character'))) && (!q || allNames(e).some((n) => fold(n.text).includes(q))))
      .sort(inListOrder(lang))
  }, [world.entries, world.types, classes, q, lang])

  const isOpen = (key: string) => !!q || !folded.includes(key)
  const toggle = (key: string) => setFolded(folded.includes(key) ? folded.filter((k) => k !== key) : [...folded, key])
  const unfold = (key: string) => folded.includes(key) && setFolded(folded.filter((k) => k !== key))

  const newEntry = (type: EntryTypeDef, folderId?: string) => {
    unfold(folderId ?? type.id)
    const entry = store.createBlank(type.id, { folderId })
    go({ entryId: entry.id })
  }
  const newFolder = (typeId: string, parentId?: string) => {
    unfold(parentId ?? typeId)
    setRenaming(store.createFolder(typeId, parentId).id)
  }
  const newType = (classId: ClassId) => {
    unfold(classId)
    setRenaming(store.createType(classId, t('New type')).id)
  }

  const endDrag = () => {
    setDropOn(null)
    setDropAt(null)
    setDragging(null)
  }
  const startDrag = (what: Dragged) => (e: DragEvent) => {
    e.dataTransfer.setData(DRAG, what.item.id)
    e.dataTransfer.effectAllowed = 'move'
    setDragging(what)
  }
  const foldersIn = (typeId: string, parentId?: string) => world.folders.filter((f) => f.typeId === typeId && f.parentId === parentId)
  const typesIn = (classId: ClassId) => world.types.filter((t) => t.classId === classId)
  /** What to put something before, so that it lands after `next`. */
  const following = <T extends { id: string }>(list: T[], id: string, next: string) => {
    const rest = list.filter((x) => x.id !== id)
    return rest[rest.findIndex((x) => x.id === next) + 1]?.id
  }
  const placeFolder = (id: string, next: Folder, after: boolean) =>
    store.placeFolder(id, next.typeId, next.parentId, after ? following(foldersIn(next.typeId, next.parentId), id, next.id) : next.id)
  const placeType = (id: string, next: EntryTypeDef, after: boolean) => store.placeType(id, after ? following(typesIn(next.classId), id, next.id) : next.id)

  /**
   * What happens to the thing being dragged over a type or folder: an entry or a
   * folder goes into it, a folder can also go beside another one, and a type goes
   * beside the other types of its class.
   */
  const dropTarget = (type: EntryTypeDef, folder?: Folder) => {
    const key = folder?.id ?? type.id
    const plan = (e: DragEvent): 'into' | 'before' | 'after' | null => {
      if (!dragging) return null
      if (dragging.kind === 'type') {
        if (folder || dragging.item.classId !== type.classId || dragging.item.id === type.id) return null
        const box = e.currentTarget.getBoundingClientRect()
        return e.clientY > box.top + box.height / 2 ? 'after' : 'before'
      }
      if (dragging.kind === 'folder' && folder) {
        if (foldersWithin(world, dragging.item.id).has(folder.id)) return null
        const head = e.currentTarget.querySelector('.folder-head')!.getBoundingClientRect()
        if (e.clientY < head.top + head.height * 0.3) return 'before'
        if (e.clientY < head.bottom && e.clientY > head.top + head.height * 0.7) return 'after'
      }
      return 'into'
    }
    return {
      'data-drop': dropOn === key || undefined,
      'data-drop-at': dropAt?.id === key ? (dropAt.after ? 'after' : 'before') : undefined,
      onDragOver: (e: DragEvent) => {
        // Types are only placed among types, so one dragged over a folder is over the type around it.
        if (!dragging || (dragging.kind === 'type' && folder)) return
        e.stopPropagation()
        const how = plan(e)
        if (how) e.preventDefault()
        setDropOn(how === 'into' ? key : null)
        const after = how === 'after'
        if (how !== 'before' && !after) setDropAt(null)
        else if (dropAt?.id !== key || dropAt.after !== after) setDropAt({ id: key, after })
      },
      onDragLeave: (e: DragEvent) => {
        if (e.currentTarget.contains(e.relatedTarget as Node | null)) return
        setDropOn((k) => (k === key ? null : k))
        setDropAt((d) => (d?.id === key ? null : d))
      },
      onDrop: (e: DragEvent) => {
        if (!dragging || (dragging.kind === 'type' && folder)) return
        e.preventDefault()
        e.stopPropagation()
        const how = plan(e)
        if (dragging.kind === 'type') {
          if (how) placeType(dragging.item.id, type, how === 'after')
        } else if (dragging.kind === 'folder') {
          const { id, typeId, parentId } = dragging.item
          if (folder && (how === 'before' || how === 'after')) placeFolder(id, folder, how === 'after')
          else if (how && (typeId !== type.id || parentId !== folder?.id)) store.placeFolder(id, type.id, folder?.id)
        } else if (dragging.item.typeId !== type.id || dragging.item.folderId !== folder?.id) {
          store.updateEntry(dragging.item.id, { typeId: type.id, folderId: folder?.id, order: undefined })
        }
        endDrag()
      },
    }
  }
  /** Makes the heading of a type or folder movable, by dragging it or with Alt and the arrow keys. */
  const movable = (what: Dragged, move: (step: number) => void) => ({
    draggable: !q && renaming !== what.item.id,
    onDragStart: startDrag(what),
    onDragEnd: endDrag,
    onKeyDown: (e: KeyboardEvent) => {
      const step = e.key === 'ArrowDown' ? 1 : e.key === 'ArrowUp' ? -1 : 0
      if (!step || !e.altKey || q || renaming) return
      e.preventDefault()
      move(step)
    },
  })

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
      if (dragging?.kind !== 'entry' || !canPlace(entry)) return
      e.preventDefault()
      e.stopPropagation()
      const box = e.currentTarget.getBoundingClientRect()
      const after = e.clientY > box.top + box.height / 2
      setDropOn(null)
      if (entry.id === dragging.item.id) setDropAt(null)
      else if (dropAt?.id !== entry.id || dropAt.after !== after) setDropAt({ id: entry.id, after })
    },
    onDragLeave: () => setDropAt((d) => (d?.id === entry.id ? null : d)),
    onDrop: (e: DragEvent) => {
      if (dragging?.kind !== 'entry' || !canPlace(entry)) return
      e.preventDefault()
      e.stopPropagation()
      if (dropAt && entry.id !== dragging.item.id) place(dragging.item.id, entry, dropAt.after)
      endDrag()
    },
  })

  const row = (entry: Entry) => (
    <button
      key={entry.id}
      className="item"
      aria-current={entry.id === currentId || undefined}
      draggable={!isNote(entry)}
      onDragStart={startDrag({ kind: 'entry', item: entry })}
      onDragEnd={endDrag}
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
      <Avatar entry={entry} />
      <Name of={entry} />
      {!isNote(entry) && <UnwrittenMark entry={entry} />}
      {classOf(world, entry) === 'artifact' && isParticular(world, entry) && <small title={t('One of a kind')}>{t('unique')}</small>}
      {classOf(world, entry) === 'character' && !isParticular(world, entry) && <small title={t('One of many')}>{t('generic')}</small>}
    </button>
  )

  /** A name that turns into a box while it is being changed. */
  const head = (key: string, name: string, count: number, onName: (name: string) => void) =>
    renaming === key ? (
      <input
        autoFocus
        aria-label={t('Name')}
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
    world.entries.some((e) => e.typeId === typeId && e.folderId === folderId && e.order !== undefined) && tool('sort', t('Sort {name} by name', { name }), () => store.sortByName(typeId, folderId))

  const countIn = (folder: Folder): number =>
    visible.filter((e) => e.folderId === folder.id).length + world.folders.filter((f) => f.parentId === folder.id).reduce((n, f) => n + countIn(f), 0)

  const folderNode = (folder: Folder, type: EntryTypeDef) => {
    const count = countIn(folder)
    if (q && !count) return null
    return (
      <div key={folder.id} className="folder" {...dropTarget(type, folder)}>
        <div
          className="folder-head"
          {...movable({ kind: 'folder', item: folder }, (step) => {
            const list = foldersIn(folder.typeId, folder.parentId)
            const next = list[list.indexOf(folder) + step]
            if (next) placeFolder(folder.id, next, step > 0)
          })}
        >
          {head(folder.id, folder.name, count, (name) => store.patch('folders', folder.id, { name }))}
          <span className="tools">
            {tool('plus', t('New entry in {name}', { name: folder.name }), () => newEntry(type, folder.id))}
            {tool('folder', t('New folder in {name}', { name: folder.name }), () => newFolder(type.id, folder.id))}
            {sortTool(folder.name, type.id, folder.id)}
            {tool('pencil', t('Rename {name}', { name: folder.name }), () => setRenaming(folder.id))}
            {tool('close', t('Remove {name} and keep its entries', { name: folder.name }), () => store.deleteFolder(folder))}
          </span>
        </div>
        {isOpen(folder.id) && (
          <div className="children">
            {world.folders.filter((f) => f.parentId === folder.id).map((f) => folderNode(f, type))}
            {visible.filter((e) => e.folderId === folder.id).map(row)}
            {!count && !world.folders.some((f) => f.parentId === folder.id) && <p className="quiet">{t('Drag entries here.')}</p>}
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
      <div key={type.id} className="entry-type" data-type-id={type.id} {...dropTarget(type)}>
        <div
          className="folder-head"
          {...movable({ kind: 'type', item: type }, (step) => {
            const list = typesIn(type.classId)
            const next = list[list.indexOf(type) + step]
            if (next) placeType(type.id, next, step > 0)
          })}
        >
          {head(type.id, known(type.name), entries.length, (name) => store.patch('types', type.id, { name }))}
          <span className="tools">
            {tool('plus', t('New {name}', { name: known(type.name) }), () => newEntry(type))}
            {tool('folder', t('New folder in {name}', { name: known(type.name) }), () => newFolder(type.id))}
            {sortTool(known(type.name), type.id)}
            {tool('pencil', t('Rename the type {name}', { name: known(type.name) }), () => setRenaming(type.id))}
            {siblings.length > 0 && tool('close', t('Remove the type {name}', { name: known(type.name) }), remove)}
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
              {t('Move its entries to')}{' '}
              <select name="to">
                {siblings.map((s) => (
                  <option key={s.id} value={s.id}>{known(s.name)}</option>
                ))}
              </select>
            </label>
            <button type="submit">{t('Remove type')}</button>
            <button type="button" className="text" onClick={() => setRemoving(null)}>{t('Cancel')}</button>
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
      <input type="search" placeholder={classes.includes('event') ? t('Find an event') : classes.includes('place') ? t('Find a place') : t('Find an entry')} aria-label={t('Find')} value={filter} onChange={(e) => setFilter(e.target.value)} />
      {visible.filter(isNote).map(row)}
      {classes.map((classId) => {
        const mine = types.filter((t) => t.classId === classId)
        const count = visible.filter((e) => mine.some((t) => t.id === e.typeId)).length
        if (q && !count) return null
        const { name, singular, about } = CLASSES[classId]
        return (
          <section key={classId} data-class={classId}>
            <div className="class-head" title={t(about)}>
              <button className="fold" aria-expanded={isOpen(classId)} onClick={() => toggle(classId)}>
                <Icon name="chevron" size={14} />
                <i className="dot" />
                <span>{t(name)}</span>
                <small>{count || ''}</small>
              </button>
              <span className="tools">
                <button className="text" aria-label={t('New type of {name}', { name: t(singular) })} onClick={() => newType(classId)}>{t('New type')}</button>
              </span>
            </div>
            {isOpen(classId) && <div className="children">{mine.map(typeNode)}</div>}
          </section>
        )
      })}
      {!!q && !visible.length && <p className="quiet">{t('Nothing has that name.')}</p>}
    </>
  )
}
