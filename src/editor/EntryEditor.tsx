import { known, t } from '../i18n'
import { EditorContent, useEditor, useEditorState } from '@tiptap/react'
import StarterKit from '@tiptap/starter-kit'
import { Fragment, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import type { JSONContent } from '@tiptap/core'
import type { CodexStore } from '../data/store'
import { CLASSES, type ClassId } from '../data/taxonomy'
import { textIn, shown, type Lang } from '../data/text'
import { mainName, typeName, type Entry } from '../data/types'
import type { Suggestion } from '../linking/match'
import { Avatar } from '../ui/Avatar'
import { EntryLink, linkAttrs } from './entryLink'
import { FormatBar } from './FormatBar'
import { createOptions, optionsForSelection, optionsWhileTyping, readSelection, type Option } from './options'
import { SuggestPlugin, type SuggestHandlers } from './suggestPlugin'
import { findUnlinked, linkAll } from './unlinked'

interface Popup {
  options: Option[]
  selected: number
  /** Whether the user asked for it: with an @, or on selected words. Otherwise it only follows the typing. */
  asked: false | '@' | 'selection'
  /** Where the text that it replaces ends. */
  cursor: number
  left: number
  top: number
  bottom: number
}

/** The class of the last thing made while writing, which is likely to be the next one too. */
let lastClass: ClassId = 'character'

/** What to select first: a stored name if there is one, or else the class that was used last. */
const firstChoice = (options: Option[]) => Math.max(0, options[0]?.kind === 'create' ? options.findIndex((o) => o.kind === 'create' && o.classId === lastClass) : 0)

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
  const handlers = useMemo<SuggestHandlers>(() => {
    const others = () => store.index.filter((n) => n.entry.id !== selfId)
    return {
      onContext(context, view) {
        const options = context ? optionsWhileTyping(context, others(), lang) : []
        if (!context || !options.length) {
          dismissed.current = null
          return show(null)
        }
        // After Escape, stay closed until this stretch of matching text ends.
        if (dismissed.current !== null && context.textBefore.startsWith(dismissed.current)) return show(null)
        dismissed.current = null
        const at = view.coordsAtPos(context.cursor)
        show({ options, selected: firstChoice(options), asked: context.at !== null && '@', cursor: context.cursor, left: at.left, top: at.top, bottom: at.bottom })
      },
      onAsk(view) {
        const words = readSelection(view.state)
        if (!words) return false
        const options = optionsForSelection(words, others(), lang)
        const [start, end] = [view.coordsAtPos(words.cursor - words.length), view.coordsAtPos(words.cursor)]
        show({ options, selected: firstChoice(options), asked: 'selection', cursor: words.cursor, left: start.left, top: start.top, bottom: end.bottom })
        return true
      },
      onKey(event) {
        const open = popupRef.current
        if (!open || event.ctrlKey || event.metaKey || event.altKey) return false
        const step = event.key === 'ArrowDown' ? 1 : event.key === 'ArrowUp' ? -1 : 0
        if (step) {
          show({ ...open, selected: (open.selected + step + open.options.length) % open.options.length })
          return true
        }
        if (event.key === 'Escape') {
          const { $from } = editorRef.current!.state.selection
          if (open.asked !== 'selection') dismissed.current = $from.parent.textBetween(0, $from.parentOffset, undefined, '\n').split('\n').at(-1) ?? ''
          show(null)
          return true
        }
        // Enter only accepts where a link was asked for.
        if ((event.key === 'Tab' && !event.shiftKey) || (event.key === 'Enter' && open.asked)) {
          accept(open, open.options[open.selected])
          return true
        }
        return false
      },
    }
  }, [store, selfId, lang])

  const editor = useEditor(
    {
      extensions: [StarterKit.configure({ link: false }), EntryLink.configure({ store, lang }), SuggestPlugin.configure({ handlers })],
      content: body ?? '',
      editorProps: {
        attributes: { class: 'prose', 'aria-label': label, lang, spellcheck: 'false' },
        // Keeps the line being written out from under the format bar.
        scrollThreshold: { top: 46, bottom: 5, left: 0, right: 0 },
        scrollMargin: { top: 60, bottom: 5, left: 0, right: 0 },
      },
      onUpdate: ({ editor }) => onBodyRef.current(editor.getJSON()),
    },
    [docId],
  )
  const editorRef = useRef(editor)
  editorRef.current = editor

  function accept(from: Popup, option: Option) {
    const editor = editorRef.current
    if (!editor) return
    if (option.kind === 'create-any') {
      const options = createOptions(option.name, option.length)
      return show({ ...from, options, selected: firstChoice(options) })
    }
    show(null)
    if (option.kind === 'edit') {
      editor.view.focus()
      document.execCommand(option.command)
      return
    }
    const link = (target: Entry, label: string, length: number) => {
      const start = from.cursor - length
      // The link takes over the bold or italic of the words it replaces.
      const marks = editor.state.doc.nodeAt(start)?.marks.map((m) => m.toJSON())
      return editor
        .chain()
        .focus()
        .insertContentAt({ from: start, to: from.cursor }, { type: 'entryLink', attrs: linkAttrs(textIn(target, lang).title, target.id, label), marks })
        .run()
    }
    if (option.kind === 'entry') return link(option.suggestion.entry, option.suggestion.name, option.suggestion.length)

    const { name, classId } = option
    lastClass = classId
    const before = store.snapshot()
    link(store.createEntry(name, store.firstType(classId)), name, option.length)
    // One step takes back both the entry and its link.
    store.offerUndo(t('Created “{name}” ({class}).', { name, class: t(CLASSES[classId].singular) }), before)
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
      {editor && <FormatBar editor={editor} />}
      {placeholder && editor?.isEmpty && <p className="placeholder">{placeholder}</p>}
      <EditorContent
        editor={editor}
        onClick={(e) => {
          const id = (e.target as HTMLElement).closest<HTMLElement>('.entry-link')?.dataset.entryId
          if (id && store.get(id)) onOpen(id)
        }}
      />
      {popup && <Dropdown popup={popup} store={store} lang={lang} onPick={(option) => accept(popup, option)} />}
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

function Dropdown({ popup, store, lang, onPick }: { popup: Popup; store: CodexStore; lang: Lang; onPick(option: Option): void }) {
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
      {popup.options.map((option, i) => {
        const previous = popup.options[i - 1]
        return (
          <Fragment key={optionKey(option)}>
            {option.kind === 'create' && previous?.kind !== 'create' && <p className="option-group">{t('Create “{name}” as', { name: option.name })}</p>}
            {option.kind === 'edit' && previous?.kind !== 'edit' && <hr />}
            <div
              role="option"
              aria-selected={i === popup.selected}
              className="option"
              // mousedown, because a click would first take focus from the editor
              onMouseDown={(e) => {
                e.preventDefault()
                onPick(option)
              }}
            >
              {option.kind === 'entry' ? (
                <NameOption suggestion={option.suggestion} options={popup.options} at={i} store={store} lang={lang} />
              ) : option.kind === 'create' ? (
                <>
                  <span className="option-class" data-class={option.classId}>
                    <i className="dot" />
                    <span>{t(CLASSES[option.classId].singular)}</span>
                  </span>
                  <span className="option-type">{known(store.world.types.find((x) => x.id === store.firstType(option.classId))!.name)}</span>
                </>
              ) : (
                <span className="option-name">{option.kind === 'create-any' ? t('Create “{name}”…', { name: option.name }) : option.command === 'cut' ? t('Cut') : t('Copy')}</span>
              )}
            </div>
          </Fragment>
        )
      })}
      <div className="hint">
        <kbd>Tab</kbd> {popup.asked && <>{t('or')} <kbd>Enter</kbd> </>}{t('to link,')} <kbd>Esc</kbd> {t('to dismiss')}
      </div>
    </div>
  )
}

function optionKey(option: Option): string {
  if (option.kind === 'entry') return `${option.suggestion.entry.id} ${option.suggestion.name}`
  return option.kind === 'create' ? option.classId : option.kind === 'edit' ? option.command : option.kind
}

/** One name to link with. The entry's type and summary stand only with the first of its names. */
function NameOption({ suggestion: { entry, name }, options, at, store, lang }: { suggestion: Suggestion; options: Option[]; at: number; store: CodexStore; lang: Lang }) {
  const isSame = (option: Option | undefined) => option?.kind === 'entry' && option.suggestion.entry.id === entry.id
  if (isSame(options[at - 1])) return <span className="option-name">{name}</span>
  const main = mainName(entry, lang)
  const mainListed = options.some((o) => isSame(o) && o.kind === 'entry' && o.suggestion.name === main)
  return (
    <>
      <span className="option-name">
        <Avatar entry={entry} />
        {name}
        {!mainListed && <em>{main}</em>}
      </span>
      <span className="option-type">{typeName(store.world, entry)}</span>
      <span className="option-summary">{shown(entry, lang, 'summary')}</span>
    </>
  )
}
