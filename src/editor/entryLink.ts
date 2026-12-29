import { mergeAttributes, Node } from '@tiptap/core'
import { textIn, type Lang } from '../data/text'
import type { CodexStore } from '../data/store'
import { isUnwritten } from '../data/types'

/**
 * A link to an entry. It stores the entry's id, so renaming never breaks it.
 * With `follow` on, it always shows the entry's current main name
 * in the language of the text it stands in.
 * Otherwise it keeps the wording that was typed, such as an alias.
 */
export const EntryLink = Node.create<{ store: CodexStore; lang: Lang }>({
  name: 'entryLink',
  group: 'inline',
  inline: true,
  atom: true,
  selectable: false,

  addAttributes() {
    return {
      id: { default: null, parseHTML: (el) => el.getAttribute('data-entry-id'), renderHTML: (a) => ({ 'data-entry-id': a.id }) },
      label: { default: '', parseHTML: (el) => el.getAttribute('data-label') ?? el.textContent, renderHTML: (a) => ({ 'data-label': a.label }) },
      follow: { default: false, parseHTML: (el) => el.hasAttribute('data-follow'), renderHTML: (a) => (a.follow ? { 'data-follow': '' } : {}) },
      /** In the description of a place, which of the entry's groups there this stands for. */
      group: { default: null, parseHTML: (el) => el.getAttribute('data-group'), renderHTML: (a) => (a.group ? { 'data-group': a.group } : {}) },
    }
  },

  parseHTML() {
    return [{ tag: 'span[data-entry-id]' }]
  },

  renderHTML({ node, HTMLAttributes }) {
    return ['span', mergeAttributes({ class: 'entry-link' }, HTMLAttributes), linkText(this.options, node.attrs)]
  },

  renderText({ node }) {
    return linkText(this.options, node.attrs)
  },

  addNodeView() {
    const { options } = this
    const { store } = options
    return ({ node }) => {
      const dom = document.createElement('span')
      dom.dataset.entryId = node.attrs.id
      const draw = () => {
        const text = linkText(options, node.attrs)
        if (dom.textContent !== text) dom.textContent = text
        const entry = store.get(node.attrs.id)
        dom.className = !entry ? 'entry-link missing' : isUnwritten(entry) ? 'entry-link unwritten' : 'entry-link'
      }
      draw()
      return { dom, destroy: store.subscribe(draw), ignoreMutation: () => true }
    }
  },

  addKeyboardShortcuts() {
    return {
      // The first Backspace after a link turns it back into plain text.
      Backspace: ({ editor }) => {
        const { $from, empty } = editor.state.selection
        const before = $from.nodeBefore
        if (!empty || before?.type.name !== this.name) return false
        const text = linkText(this.options, before.attrs)
        return editor.commands.command(({ tr }) => {
          tr.insertText(text, $from.pos - before.nodeSize, $from.pos)
          return true
        })
      },
    }
  },
})

function linkText({ store, lang }: { store: CodexStore; lang: Lang }, attrs: Record<string, unknown>): string {
  const entry = store.get(String(attrs.id))
  const title = attrs.follow && entry ? textIn(entry, lang).title : ''
  return title || String(attrs.label)
}

/** `entryMainName` is the entry's name in the language of the text, which may be empty. */
export function linkAttrs(entryMainName: string, id: string, label: string) {
  return { id, label, follow: label === entryMainName }
}
