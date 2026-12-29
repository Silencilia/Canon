const PATHS = {
  entries: 'M5 4.5h11a2.5 2.5 0 0 1 2.5 2.5v12.5H7.5A2.5 2.5 0 0 1 5 17zM5 17a2.5 2.5 0 0 1 2.5-2.5h11M9 8.5h5.5',
  places: 'M12 20.5c4-4.2 6-7.5 6-10.3a6 6 0 1 0-12 0c0 2.8 2 6.1 6 10.3zM14.2 10.2a2.2 2.2 0 1 1-4.4 0 2.2 2.2 0 0 1 4.4 0z',
  events: 'M6 20V4.5h11l-2.5 4 2.5 4H6',
  timeline: 'M3.5 12h17M7 12V7.5M12 12v4.5M17 12V7.5M7 5.5v.01M12 18.5v.01M17 5.5v.01',
  relations: 'M8.2 8.2l3 6.2M15.8 8.2l-3 6.2M9 6.5h6M9 6.5a2 2 0 1 1-4 0 2 2 0 0 1 4 0zM19 6.5a2 2 0 1 1-4 0 2 2 0 0 1 4 0zM14 16.5a2 2 0 1 1-4 0 2 2 0 0 1 4 0z',
  story: 'M12 7c-2-1.6-4.6-2-8-2v12.5c3.4 0 6 .4 8 2 2-1.6 4.6-2 8-2V5c-3.4 0-6 .4-8 2zM12 7v12.5',
  settings: 'M5 7.5h8M17 7.5h2M17 7.5a2 2 0 1 1-4 0 2 2 0 0 1 4 0zM5 16.5h2M11 16.5h8M11 16.5a2 2 0 1 1-4 0 2 2 0 0 1 4 0z',
  star: 'M12 4.5l2.3 4.8 5.2.7-3.8 3.6.9 5.2-4.6-2.5-4.6 2.5.9-5.2L4.5 10l5.2-.7z',
  chevron: 'M9.5 7l5 5-5 5',
  plus: 'M12 6v12M6 12h12',
  folder: 'M4 7.5V18h16V8.5h-8.5L9.5 6H4z',
  sort: 'M8 6v12M5 15l3 3 3-3M14 7h6M14 12h4.5M14 17h3',
  pencil: 'M5 19l1-4L16 5l3 3L9 18z',
  filter: 'M5 7h14M8 12h8M10.5 17h3',
  close: 'M7 7l10 10M17 7L7 17',
  heading: 'M6 5v14M18 5v14M6 12h12',
  subheading: 'M7.5 8v10M16.5 8v10M7.5 13h9',
  bold: 'M7.5 5h5.5a3.4 3.4 0 0 1 0 6.8H7.5zM7.5 11.8h6.3a3.6 3.6 0 0 1 0 7.2H7.5z',
  italic: 'M10.5 5h6M7.5 19h6M13.7 5l-3.4 14',
  bullets: 'M9.5 7H20M9.5 12H20M9.5 17H20M5 7v.01M5 12v.01M5 17v.01',
  numbers: 'M10.5 7H20M10.5 12H20M10.5 17H20M4.5 6L6 5v5M4.3 15.2c.4-1.4 2.7-1.2 2.6.2C6.8 16.6 5 17.4 4.3 19H7',
  quote: 'M10 7c-3 .9-4.5 3-4.5 6v4H10v-4.5H5.5M18.5 7c-3 .9-4.5 3-4.5 6v4h4.5v-4.5H14',
  image: 'M4.5 5.5h15v13h-15zM4.5 15.5l4-4 4 4 2.5-2.5 4.5 4.5M15.5 9v.01',
} as const

export type IconName = keyof typeof PATHS

export function Icon({ name, size = 18 }: { name: IconName; size?: number }) {
  return (
    <svg className={`icon icon-${name}`} width={size} height={size} viewBox="0 0 24 24" aria-hidden="true">
      <path d={PATHS[name]} />
    </svg>
  )
}
