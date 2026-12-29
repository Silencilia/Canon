import type { JSONContent } from '@tiptap/core'
import { known, t } from '../i18n'
import { featureText, shownWord } from './forms'
import { descriptionOf, formOf, groupAt, stagedIn } from './staging'
import { shown, textIn, type Lang } from './text'
import { mainName, typeOf, type Entry, type Form, type StagedGroup, type World } from './types'

/**
 * Entries as plain text, to hand over to an artist or an image model. Headings, lists
 * and quotations keep their shape as Markdown, which those models read well. What is
 * blank is left out, and what is blank in one language comes from the other.
 */

/** The words of a body. `level` is that of the heading it stands under, and `mark` adds something after a link. */
export function bodyText(world: World, item: Entry, lang: Lang, level: number, mark: (id: string, group: string | undefined) => string = () => ''): string {
  const { from, body } = descriptionOf(item, lang)
  const byId = new Map(world.entries.map((e) => [e.id, e]))
  const inline = (nodes: JSONContent[] = []) =>
    nodes
      .map((n) => {
        if (n.type === 'hardBreak') return '\n'
        if (n.type !== 'entryLink') return n.text ?? ''
        const entry = byId.get(n.attrs?.id)
        return ((n.attrs?.follow && entry && textIn(entry, from).title) || String(n.attrs?.label ?? '')) + (entry ? mark(entry.id, n.attrs?.group) : '')
      })
      .join('')
  const blocks = (nodes: JSONContent[] = [], between = '\n\n'): string => nodes.map(block).filter((b) => b.trim()).join(between)
  const listItem = (node: JSONContent, bullet: string) => bullet + blocks(node.content, '\n').replaceAll('\n', `\n${' '.repeat(bullet.length)}`)
  const block = (node: JSONContent): string => {
    switch (node.type) {
      case 'heading': {
        const text = inline(node.content).trim()
        // In the editor, 1 and 2 are both a heading, and 3 is a subheading.
        return text && `${'#'.repeat(Math.min(6, level + (node.attrs?.level === 3 ? 2 : 1)))} ${text}`
      }
      case 'bulletList': return (node.content ?? []).map((n) => listItem(n, '- ')).join('\n')
      case 'orderedList': return (node.content ?? []).map((n, i) => listItem(n, `${(node.attrs?.start ?? 1) + i}. `)).join('\n')
      case 'blockquote': return blocks(node.content).split('\n').map((line) => `> ${line}`.trimEnd()).join('\n')
      case 'horizontalRule': return '---'
      default: return inline(node.content)
    }
  }
  return blocks(body?.content).trim()
}

const line = (label: string, value: string | undefined, lang: Lang) => (value?.trim() ? t('{label}: {value}', { label, value: value.trim() }, lang) : '')
const join = (parts: (string | false | undefined)[]) => parts.filter(Boolean).join('\n\n')
const section = (level: number, title: string, text: string) => text && `${'#'.repeat(level)} ${title}\n\n${text}`

/** How something stands in a place, when it is copied along with it. */
interface Role {
  ref: number
  number: string
  /** The number of the group that already has the description, so that it is not said twice. */
  sameAs?: number
}

/** A character in one of its forms, or a thing: name, summary, form, description and features, in that order. */
export function entryText(world: World, entry: Entry, form: Form | undefined, lang: Lang, level = 1, role?: Role): string {
  const name = mainName(entry, lang)
  return join([
    `${'#'.repeat(level)} ${role ? `[${role.ref}] ` : ''}${name}`,
    role && line(t('Number in this place', {}, lang), role.number, lang),
    role?.sameAs === undefined && String(shown(entry, lang, 'summary')).trim(),
    form && line(t('Form', {}, lang), shownWord(form, lang, 'title'), lang),
    role?.sameAs === undefined
      ? section(level + 1, t('Description', {}, lang), bodyText(world, entry, lang, level + 1))
      : t('The summary and description are the same as for [{n}].', { n: role.sameAs }, lang),
    form && section(level + 1, t('Features', {}, lang), featureText(form, lang)),
  ])
}

const numberText = ({ count = 1 }: StagedGroup, lang: Lang) => (count === 'plural' ? t('several, no exact number', {}, lang) : String(count))

/**
 * A place, and on request everyone and everything in it. Each link in the description then
 * carries the number of the group it stands for, so that it stays clear who is doing what.
 */
export function placeText(world: World, place: Entry, lang: Lang, include: { characters: boolean; items: boolean }): string {
  const refs = new Map<string, number>()
  let last = 0
  const parts = ([['character', include.characters], ['artifact', include.items]] as const).map(([classId, wanted]) =>
    (wanted ? stagedIn(world, place, classId, lang) : []).flatMap(({ entry, groups, mentions }) => {
      // A group that no link stands for is still in the place, so it is described all the same.
      const own = groups.map((group) => ({ group, ref: ++last }))
      for (const { group, ref } of own) refs.set(`${entry.id}/${group.id}`, ref)
      for (const m of mentions) refs.set(`${entry.id}/${m.group ?? ''}`, refs.get(`${entry.id}/${groupAt(groups, m.group).id}`)!)
      return own.map(({ group, ref }, i) => entryText(world, entry, classId === 'character' ? formOf(entry, group) : undefined, lang, 3, { ref, number: numberText(group, lang), ...(i > 0 && { sameAs: own[0].ref }) }))
    }),
  )
  const [characters, items] = parts
  const space = lang === 'zh' ? '' : ' '
  const description = bodyText(world, place, lang, 2, (id, group) => {
    const ref = refs.get(`${id}/${group ?? ''}`)
    return ref ? `${space}[${ref}]` : ''
  })
  const see = characters.length && items.length
    ? t('See the descriptions of the involved characters and items below.', {}, lang)
    : characters.length ? t('See the descriptions of the involved characters below.', {}, lang) : t('See the descriptions of the items below.', {}, lang)
  const type = typeOf(world, place)?.name ?? ''
  return join([
    `# ${mainName(place, lang)}`,
    line(t('Kind of place', {}, lang), known(type, lang), lang),
    String(shown(place, lang, 'summary')).trim(),
    section(2, t('Description', {}, lang), description),
    last > 0 && `${see}${space}${t('A number in brackets, such as [1], shows which of them the text means. The numbers are only references and must not appear in the picture.', {}, lang)}`,
    section(2, t('Characters in this place', {}, lang), characters.join('\n\n')),
    section(2, t('Items in this place', {}, lang), items.join('\n\n')),
  ])
}
