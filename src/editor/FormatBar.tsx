import type { ChainedCommands, Editor } from '@tiptap/core'
import { useEditorState } from '@tiptap/react'
import { t } from '../i18n'
import { Icon, type IconName } from '../ui/Icon'

interface Format {
  icon: IconName
  label: string
  /** As the editor knows it. `Mod` is Ctrl, or Command on a Mac. */
  keys: string
  isOn(editor: Editor): boolean
  toggle(chain: ChainedCommands): ChainedCommands
}

const MAC = /Mac|iPhone|iPad/.test(globalThis.navigator?.platform ?? '')
const MAC_KEYS: Record<string, string> = { Mod: '⌘', Alt: '⌥', Shift: '⇧' }
const shownKeys = (keys: string) => (MAC ? keys.split('-').map((k) => MAC_KEYS[k] ?? k).join('') : keys.replace('Mod', 'Ctrl').replaceAll('-', '+'))

/** Every format here has to survive a translation, see src/ai/markup.ts. */
const formats = (): Format[][] => [
  [
    {
      icon: 'heading',
      label: t('Heading'),
      keys: 'Mod-Alt-2',
      // Typing `# ` makes a heading of level 1, which looks the same.
      isOn: (e) => e.isActive('heading', { level: 1 }) || e.isActive('heading', { level: 2 }),
      toggle: (c) => c.toggleHeading({ level: 2 }),
    },
    { icon: 'subheading', label: t('Subheading'), keys: 'Mod-Alt-3', isOn: (e) => e.isActive('heading', { level: 3 }), toggle: (c) => c.toggleHeading({ level: 3 }) },
  ],
  [
    { icon: 'bold', label: t('Bold'), keys: 'Mod-B', isOn: (e) => e.isActive('bold'), toggle: (c) => c.toggleBold() },
    { icon: 'italic', label: t('Italic'), keys: 'Mod-I', isOn: (e) => e.isActive('italic'), toggle: (c) => c.toggleItalic() },
  ],
  [
    { icon: 'bullets', label: t('Bulleted list'), keys: 'Mod-Shift-8', isOn: (e) => e.isActive('bulletList'), toggle: (c) => c.toggleBulletList() },
    { icon: 'numbers', label: t('Numbered list'), keys: 'Mod-Shift-7', isOn: (e) => e.isActive('orderedList'), toggle: (c) => c.toggleOrderedList() },
    { icon: 'quote', label: t('Quotation'), keys: 'Mod-Shift-B', isOn: (e) => e.isActive('blockquote'), toggle: (c) => c.toggleBlockquote() },
  ],
]

/** The bar above a text. It stays in view while a long text scrolls. */
export function FormatBar({ editor }: { editor: Editor }) {
  const groups = formats()
  const on = useEditorState({ editor, selector: ({ editor }) => groups.flat().map((f) => f.isOn(editor)) })
  return (
    <div className="format-bar" role="toolbar" aria-label={t('Text format')}>
      {groups.map((group, i) => (
        <span key={i}>
          {group.map((f) => (
            <button
              key={f.icon}
              type="button"
              aria-label={f.label}
              title={`${f.label} (${shownKeys(f.keys)})`}
              aria-pressed={on[groups.flat().findIndex((x) => x.icon === f.icon)]}
              // Pressing the mouse would otherwise take the selection from the text.
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => {
                const chain = editor.chain().focus()
                // A typed `# ` heading is of level 1, and turning it off means plain text, not level 2.
                const plain = f.icon === 'heading' && editor.isActive('heading', { level: 1 })
                ;(plain ? chain.setParagraph() : f.toggle(chain)).run()
              }}
            >
              <Icon name={f.icon} size={17} />
            </button>
          ))}
        </span>
      ))}
    </div>
  )
}
