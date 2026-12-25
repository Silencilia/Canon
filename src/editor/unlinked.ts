import type { Editor } from '@tiptap/core'
import type { Node as ProseNode } from '@tiptap/pm/model'
import { textIn, type Lang } from '../data/text'
import { findNames, type FoundName, type IndexedName } from '../linking/match'
import { linkAttrs } from './entryLink'

/** Names in the document that are still plain text, with document positions. */
export function findUnlinked(doc: ProseNode, index: IndexedName[], selfId: string | undefined): FoundName[] {
  const others = index.filter((n) => n.entry.id !== selfId)
  const found: FoundName[] = []
  doc.descendants((node, pos, parent) => {
    if (!node.isText || parent?.type.spec.code) return
    for (const f of findNames(others, node.text ?? '')) found.push({ ...f, from: pos + f.from, to: pos + f.to })
  })
  return found
}

export function linkAll(editor: Editor, names: FoundName[], lang: Lang) {
  const { tr, schema, doc } = editor.state
  // Last first, so that earlier positions stay correct.
  for (const f of [...names].sort((a, b) => b.from - a.from)) {
    const written = doc.textBetween(f.from, f.to)
    tr.replaceWith(f.from, f.to, schema.nodes.entryLink.create(linkAttrs(textIn(f.entry, lang).title, f.entry.id, written), null, doc.nodeAt(f.from)?.marks))
  }
  editor.view.dispatch(tr)
}
