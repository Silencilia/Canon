import { Extension } from '@tiptap/core'
import { Plugin, PluginKey, type EditorState } from '@tiptap/pm/state'
import type { EditorView } from '@tiptap/pm/view'
import { readAtQuery } from '../linking/match'

/** The text before the cursor that suggestions should be worked out from. */
export interface TypingContext {
  textBefore: string
  /** Set when the text ends in an @ search. */
  at: ReturnType<typeof readAtQuery>
  cursor: number
}

export interface SuggestHandlers {
  onContext(context: TypingContext | null, view: EditorView): void
  /** Returns true if the key was used by the dropdown. */
  onKey(event: KeyboardEvent): boolean
  /** The user asked for the menu on the selected words. Returns false if they can't be a name. */
  onAsk(view: EditorView): boolean
}

const key = new PluginKey<{ typed: boolean }>('canonSuggest')
const RECHECK = 'recheck'

/**
 * Reports typing to the dropdown. It stays silent while an input method such as
 * Pinyin is still composing, and never changes the document itself.
 */
export const SuggestPlugin = Extension.create<{ handlers: SuggestHandlers | null }>({
  name: 'canonSuggest',
  // Run before the default keymap, so Tab and the arrows reach an open dropdown first.
  priority: 1000,
  addOptions: () => ({ handlers: null }),

  addProseMirrorPlugins() {
    const handlers = this.options.handlers
    if (!handlers) return []

    return [
      new Plugin({
        key,
        state: {
          init: () => ({ typed: false }),
          apply(tr, value) {
            if (tr.getMeta(key) === RECHECK) return { typed: true }
            if (tr.docChanged) return { typed: !tr.getMeta('paste') && !tr.getMeta('preventUpdate') }
            return tr.selectionSet ? { typed: false } : value
          },
        },
        view: () => ({
          update(view, prev) {
            const { state } = view
            const same = prev.doc.eq(state.doc) && prev.selection.eq(state.selection) && key.getState(prev) === key.getState(state)
            if (same) return
            const active = key.getState(state)?.typed && !view.composing && view.hasFocus()
            handlers.onContext(active ? readContext(state) : null, view)
          },
        }),
        props: {
          handleKeyDown(view, event) {
            if (event.isComposing || event.keyCode === 229) return false
            const asks = event.key.toLowerCase() === 'k' && (event.ctrlKey || event.metaKey) && !event.shiftKey && !event.altKey
            return asks ? handlers.onAsk(view) : handlers.onKey(event)
          },
          handleDOMEvents: {
            contextmenu(view, event) {
              if (!handlers.onAsk(view)) return false
              event.preventDefault()
              return true
            },
            compositionstart(view) {
              handlers.onContext(null, view)
              return false
            },
            compositionend(view) {
              // ProseMirror settles the committed text shortly after this event.
              setTimeout(() => {
                if (!view.isDestroyed && !view.composing) view.dispatch(view.state.tr.setMeta(key, RECHECK))
              }, 60)
              return false
            },
            blur(view) {
              handlers.onContext(null, view)
              return false
            },
          },
        },
      }),
    ]
  },
})

function readContext(state: EditorState): TypingContext | null {
  const { $from, empty } = state.selection
  if (!empty || !$from.parent.isTextblock || $from.parent.type.spec.code) return null
  // Existing links become a newline, so a match can never reach across one.
  const textBefore = $from.parent.textBetween(0, $from.parentOffset, undefined, '\n').split('\n').at(-1) ?? ''
  if (!textBefore) return null
  return { textBefore, at: readAtQuery(textBefore), cursor: $from.pos }
}
