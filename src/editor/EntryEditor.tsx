import { t } from '../i18n'
import { EditorContent, useEditor, useEditorState } from '@tiptap/react'
import StarterKit from '@tiptap/starter-kit'
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import type { JSONContent } from '@tiptap/core'
import type { CodexStore } from '../data/store'
import { textIn, shown, type Lang } from '../data/text'
import { mainName, typeName } from '../data/types'
import { searchNames, suggest, type Suggestion } from '../linking/match'
import { EntryLink, linkAttrs } from './entryLink'
import { SuggestPlugin, type SuggestHandlers, type TypingContext } from './suggestPlugin'
import { findUnlinked, linkAll } from './unlinked'

type Item = { kind: 'entry'; suggestion: Suggestion } | { kind: 'create'; name: string; length: number }

interface Popup {
  items: Item[]
  selected: number
  explicit: boolean
  cursor: number
  left: number
  top: number
  bottom: number
}

interface Props {
  /** Which text this is. A new value loads a new document. */
  docId: string
  /** The entry the text belongs to, which is never offered as a link to itself. */
  selfId?: string
  label: string
  /** The language the text is in. */
  lang: Lang
  placeholder?: string
  body: JSONContent | null
  onBody(body: JSONContent): void
  store: CodexStore
  onOpen(id: string): void
}

export function LinkedEditor({ docId, selfId, label, lang, placeholder, body, onBody, store, onOpen }: Props) {
  const [popup, setPopup] = useState<Popup | null>(null)
  // The editor's plugin outlives any one render, so it reads the current popup from here.
  const popupRef = useRef<Popup | null>(null)
  const dismissed = useRef<string | null>(null)
  const show = (next: Popup | null) => {
    popupRef.current = next
    setPopup(next)
  }

  const onBodyRef = useRef(onBody)
  onBodyRef.current = onBody
  const handlers = useMemo<SuggestHandlers>(
    () => ({
      onContext(context, view) {
        const items = context ? itemsFor(context, store, selfId, lang) : []
        if (!context || !items.length) {
          dismissed.current = null
          return show(null)
        }
        // After Escape, stay closed until this stretch of matching text ends.
        if (dismissed.current !== null && context.textBefore.startsWith(dismissed.current)) return show(null)
        dismissed.current = null
        const at = view.coordsAtPos(context.cursor)
        show({ items, selected: 0, explicit: context.at !== null, cursor: context.cursor, left: at.left, top: at.top, bottom: at.bottom })
      },
      onKey(event) {
        const open = popupRef.current
        if (!open || event.ctrlKey || event.metaKey || event.altKey) return false
        const step = event.key === 'ArrowDown' ? 1 : event.key === 'ArrowUp' ? -1 : 0
        if (step) {
          show({ ...open, selected: (open.selected + step + open.items.length) % open.items.length })
          return true
        }
        if (event.key === 'Escape') {
          const { $from } = editorRef.current!.state.selection
          dismissed.current = $from.parent.textBetween(0, $from.parentOffset, undefined, '\n').split('\n').at(-1) ?? ''
          show(null)
          return true
        }
        // Enter only accepts after an @, where a link was asked for.
        if ((event.key === 'Tab' && !event.shiftKey) || (event.key === 'Enter' && open.explicit)) {
          accept(open, open.items[open.selected])
          return true
        }
        return false
      },
    }),
    [store, selfId, lang],
  )

  const editor = useEditor(
    {
      extensions: [StarterKit.configure({ link: false }), EntryLink.configure({ store, lang }), SuggestPlugin.configure({ handlers })],
      content: body ?? '',
      editorProps: { attributes: { class: 'prose', 'aria-label': label, lang, spellcheck: 'false' } },
      onUpdate: ({ editor }) => onBodyRef.current(editor.getJSON()),
    },
    [docId],
  )
  const editorRef = useRef(editor)
  editorRef.current = editor

  function accept(from: Popup, item: Item) {
    const target = item.kind === 'create' ? store.createEntry(item.name) : item.suggestion.entry
    const label = item.kind === 'create' ? item.name : item.suggestion.name
    const length = item.kind === 'create' ? item.length : item.suggestion.length
    show(null)
    editorRef.current
      ?.chain()
      .focus()
      .insertContentAt(
        { from: from.cursor - length, to: from.cursor },
        { type: 'entryLink', attrs: linkAttrs(textIn(target, lang).title, target.id, label) },
      )
      .run()
  }

  // Scrolling moves the text away from the dropdown, so close it.
  useEffect(() => {
    const close = () => popupRef.current && show(null)
    window.addEventListener('scroll', close, true)
    return () => window.removeEventListener('scroll', close, true)
  }, [])

  const doc = useEditorState({ editor, selector: ({ editor }) => editor?.state.doc })
  const unlinked = useMemo(() => (doc ? findUnlinked(doc, store.index, selfId) : []), [doc, store.index, selfId])

  return (
    <div className="writing">
      {placeholder && editor?.isEmpty && <p className="placeholder">{placeholder}</p>}
      <EditorContent
        editor={editor}
        onClick={(e) => {
          const id = (e.target as HTMLElement).closest<HTMLElement>('.entry-link')?.dataset.entryId
          if (id && store.get(id)) onOpen(id)
        }}
      />
      {popup && <Dropdown popup={popup} store={store} lang={lang} onPick={(item) => accept(popup, item)} />}
      {editor && unlinked.length > 0 && !popup && (
        <div className="unlinked">
          <span>
            {unlinked.length === 1 ? t('1 name is not linked:') : t('{n} names are not linked:', { n: unlinked.length })}{' '}
            {[...new Set(unlinked.map((u) => u.name))].slice(0, 6).join(t(', '))}
          </span>
          <button onClick={() => linkAll(editor, unlinked, lang)}>{unlinked.length === 1 ? t('Link it') : t('Link all')}</button>
        </div>
      )}
    </div>
  )
}

/** A text that is only read, such as the other language's while writing this one. */
export function LinkedText({ docId, label, lang, body, store, onOpen }: Pick<Props, 'docId' | 'label' | 'lang' | 'body' | 'store'> & { onOpen?(id: string): void }) {
  const editor = useEditor(
    {
      extensions: [StarterKit.configure({ link: false }), EntryLink.configure({ store, lang })],
      content: body ?? '',
      editable: false,
      editorProps: { attributes: { class: 'prose ghost', 'aria-label': label, lang } },
    },
    [docId],
  )
  return (
    <EditorContent
      className="linked-text"
      editor={editor}
      onClick={(e) => {
        const id = (e.target as HTMLElement).closest<HTMLElement>('.entry-link')?.dataset.entryId
        if (id && store.get(id)) onOpen?.(id)
      }}
    />
  )
}

function itemsFor(context: TypingContext, store: CodexStore, selfId: string | undefined, lang: Lang): Item[] {
  const index = store.index.filter((n) => n.entry.id !== selfId)
  if (!context.at) return suggest(index, context.textBefore).map((suggestion) => ({ kind: 'entry', suggestion }))
  const found = searchNames(index, context.at, lang)
  const items: Item[] = found.map((suggestion) => ({ kind: 'entry', suggestion }))
  const name = context.at.query.trim()
  // Several words with no match means the writer has moved on from the @.
  if (!found.length && name.split(/\s+/).length > 5) return []
  if (name && !found.some((s) => s.exact)) items.push({ kind: 'create', name, length: context.at.length })
  return items
}

function Dropdown({ popup, store, lang, onPick }: { popup: Popup; store: CodexStore; lang: Lang; onPick(item: Item): void }) {
  const ref = useRef<HTMLDivElement>(null)
  const [place, setPlace] = useState({ left: popup.left, top: popup.bottom + 6 })
  useLayoutEffect(() => {
    const box = ref.current!.getBoundingClientRect()
    const below = popup.bottom + 6
    setPlace({
      left: Math.max(8, Math.min(popup.left, window.innerWidth - box.width - 8)),
      top: below + box.height > window.innerHeight - 8 ? Math.max(8, popup.top - box.height - 6) : below,
    })
  }, [popup])

  return (
    <div ref={ref} className="dropdown" style={place} role="listbox" aria-label={t('Matching entries')}>
      {popup.items.map((item, i) => (
        <div
          key={item.kind === 'create' ? 'create' : `${item.suggestion.entry.id} ${item.suggestion.name}`}
          role="option"
          aria-selected={i === popup.selected}
          className="option"
          // mousedown, because a click would first take focus from the editor
          onMouseDown={(e) => {
            e.preventDefault()
            onPick(item)
          }}
        >
          {item.kind === 'create' ? (
            <span className="option-name">{t('Create “{name}”', { name: item.name })}</span>
          ) : (
            <NameOption suggestion={item.suggestion} items={popup.items} at={i} store={store} lang={lang} />
          )}
        </div>
      ))}
      <div className="hint">
        <kbd>Tab</kbd> {popup.explicit && <>{t('or')} <kbd>Enter</kbd> </>}{t('to link,')} <kbd>Esc</kbd> {t('to dismiss')}
      </div>
    </div>
  )
}

/** One name to link with. The entry's type and summary stand only with the first of its names. */
function NameOption({ suggestion: { entry, name }, items, at, store, lang }: { suggestion: Suggestion; items: Item[]; at: number; store: CodexStore; lang: Lang }) {
  const isSame = (item: Item | undefined) => item?.kind === 'entry' && item.suggestion.entry.id === entry.id
  if (isSame(items[at - 1])) return <span className="option-name">{name}</span>
  const main = mainName(entry, lang)
  const mainListed = items.some((item) => isSame(item) && item.kind === 'entry' && item.suggestion.name === main)
  return (
    <>
      <span className="option-name">
        {name}
        {!mainListed && <em>{main}</em>}
      </span>
      <span className="option-type">{typeName(store.world, entry)}</span>
      <span className="option-summary">{shown(entry, lang, 'summary')}</span>
    </>
  )
}
