import type { JSONContent } from '@tiptap/core'

/**
 * Text as it is sent to the model and read back: the words of one paragraph, with
 * small tags for formatting, and <x3>name</x3> for a link. Paragraphs,
 * headings and lists are never sent, so the model cannot change them.
 */

const TAGS: Record<string, string> = { bold: 'b', italic: 'i', strike: 's', underline: 'u', code: 'c' }
const MARKS = Object.fromEntries(Object.entries(TAGS).map(([mark, tag]) => [tag, mark]))

export const escapeText = (text: string) => text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
const unescape = (text: string) => text.replace(/&(lt|gt|quot|apos|amp);/g, (_, name: string) => ({ lt: '<', gt: '>', quot: '"', apos: "'", amp: '&' })[name]!)

export interface Link {
  number: number
  label: string
}

/** The tagged text of one paragraph. `link` gives each link its number and wording. */
export function toMarkup(content: JSONContent[], link: (node: JSONContent) => Link): string {
  return content
    .map((node) => {
      if (node.type === 'hardBreak') return '<br/>'
      if (node.type === 'entryLink') {
        const { number, label } = link(node)
        return `<x${number}>${escapeText(label)}</x${number}>`
      }
      const tags = (node.marks ?? []).flatMap((m) => TAGS[m.type] ?? [])
      return tags.map((x) => `<${x}>`).join('') + escapeText(node.text ?? '') + tags.toReversed().map((x) => `</${x}>`).join('')
    })
    .join('')
}

const TAG = /^<(\/?)([a-z]+)(\d*)\s*(\/?)>$/

/** Which links tagged text has, or null if its tags are not exactly the ones above, each closed in its turn. */
export function linksIn(text: string): Set<number> | null {
  const links = new Set<number>()
  const open: string[] = []
  for (const [part] of text.matchAll(/<[^<>]*>/g)) {
    const [, closing, name, id, alone] = TAG.exec(part) ?? []
    if (name === 'br' && !id && !closing) continue
    if (alone || !(name === 'x' ? id : name in MARKS && !id)) return null
    if (closing) {
      if (open.pop() !== name + id) return null
    } else {
      if (name === 'x') {
        if (open.some((tag) => tag.startsWith('x'))) return null
        links.add(Number(id))
      }
      open.push(name + id)
    }
  }
  return open.length ? null : links
}

/** Reads tagged text back. Any tag that is not known is dropped, and its words are kept. */
export function fromMarkup(text: string, link: (number: number, label: string) => JSONContent[]): JSONContent[] {
  const nodes: JSONContent[] = []
  const open: string[] = []
  let inLink: { number: number; label: string } | null = null
  const marked = (node: JSONContent): JSONContent => (open.length ? { ...node, marks: open.map((tag) => ({ type: MARKS[tag] })) } : node)
  const add = (words: string) => {
    if (!words) return
    if (inLink) inLink.label += words
    else nodes.push(marked({ type: 'text', text: words }))
  }
  const closeLink = () => {
    if (inLink?.label.trim()) nodes.push(...link(inLink.number, inLink.label.trim()).map((n) => (n.type === 'text' ? marked(n) : n)))
    inLink = null
  }
  for (const part of text.split(/(<[^<>]*>)/)) {
    const tag = TAG.exec(part)
    if (!tag) {
      if (!/^<.*>$/s.test(part)) add(unescape(part))
      continue
    }
    const [, closing, name, id] = tag
    if (name === 'br') {
      if (!closing) nodes.push({ type: 'hardBreak' })
    } else if (name === 'x') {
      closeLink()
      if (!closing) inLink = { number: Number(id), label: '' }
    } else if (name in MARKS) {
      if (!closing && !open.includes(name)) open.push(name)
      else if (closing && open.includes(name)) open.splice(open.indexOf(name), 1)
    }
  }
  closeLink()
  return joined(nodes)
}

/** The editor expects neighbouring words with the same formatting to be one piece. */
function joined(nodes: JSONContent[]): JSONContent[] {
  const out: JSONContent[] = []
  for (const node of nodes) {
    const last = out.at(-1)
    if (node.type === 'text' && last?.type === 'text' && JSON.stringify(last.marks) === JSON.stringify(node.marks)) out[out.length - 1] = { ...last, text: last.text! + node.text! }
    else out.push(node)
  }
  return out
}
