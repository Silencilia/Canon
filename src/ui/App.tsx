import { appLang, setAppLang, t } from '../i18n'
import { useEffect, useMemo, useRef, useState } from 'react'
import type { CodexStore } from '../data/store'
import type { Lang } from '../data/text'
import { classOf } from '../data/types'
import { CanonContext, useCanon, usePlace, VIEWS, type View } from './context'
import { BookMark } from './BookMark'
import { EntriesView, EventsView } from './EntriesView'
import { Icon } from './Icon'
import { LinkPreview } from './LinkPreview'
import { RelationsView } from './RelationsView'
import { SettingsView } from './SettingsView'
import { StoryView } from './StoryView'
import { TimelineView } from './TimelineView'
import { Worlds } from './Worlds'

const TITLES = { entries: 'Entries', events: 'Events', timeline: 'Timeline', relations: 'Relations', story: 'Story', settings: 'Settings' }
const SCREENS = { entries: EntriesView, events: EventsView, timeline: TimelineView, relations: RelationsView, story: StoryView, settings: SettingsView }

export function App({ store }: { store: CodexStore }) {
  const [place, go] = usePlace()
  const [asOf, setAsOf] = useState<number | null>(null)

  useEffect(() => {
    const leave = () => store.flushOnExit()
    window.addEventListener('pagehide', leave)
    return () => window.removeEventListener('pagehide', leave)
  }, [store])

  // Events have a tab of their own, so a link to one from an entry moves there, and the other way round.
  const shown = store.get(place.entryId)
  const onPage = place.view === 'entries' || place.view === 'events'
  const view: View = onPage && shown ? (classOf(store.world, shown) === 'event' ? 'events' : 'entries') : place.view
  const [language, setLanguage] = useState(appLang)
  useEffect(() => {
    document.documentElement.lang = language === 'zh' ? 'zh-Hans' : 'en'
  }, [language])
  const canon = useMemo(
    () => ({
      store,
      place: { ...place, view },
      go,
      asOf,
      setAsOf,
      setAppLang: (lang: Lang) => {
        setAppLang(lang)
        setLanguage(lang)
      },
    }),
    [store, place, view, asOf],
  )
  const Screen = SCREENS[view]
  return (
    <CanonContext value={canon}>
      {/* The words on the screen are looked up as it is drawn, so a new language draws all of it again. */}
      <div className="layout" key={language}>
        <Rail />
        <Screen />
      </div>
      <LinkPreview />
      <Notices />
    </CanonContext>
  )
}

function Rail() {
  const { store, world, place, go } = useCanon()
  const [worlds, setWorlds] = useState(false)
  // Coming back to entries or events returns to the last one open there.
  const last = useRef<{ entries?: string; events?: string }>({})
  if (place.view === 'entries' || place.view === 'events') last.current[place.view] = place.entryId
  const open = (view: View) => {
    const entry = store.get(place.entryId)
    const kind = entry && (classOf(world, entry) === 'event' ? 'events' : 'entries')
    const elsewhere = (view === 'entries' || view === 'events') && kind !== view
    go(elsewhere ? { view, entryId: store.get(last.current[view])?.id } : { view })
  }
  const tab = (v: View) => (
    <button key={v} aria-current={place.view === v ? 'page' : undefined} onClick={() => open(v)}>
      <Icon name={v} size={22} />
      {t(TITLES[v])}
    </button>
  )
  return (
    <>
      <nav className="rail" aria-label={t('Systems')}>
        <strong className="wordmark">
          <BookMark width={38} />
          {t('Canon')}
        </strong>
        {VIEWS.filter((v) => v !== 'settings').map(tab)}
        <span className="spacer" />
        {tab('settings')}
        <button className="minor" title={t('Rename, switch, add, export and import worlds')} onClick={() => setWorlds(true)}>
          <span className="world-name">{world.name || t('Untitled world')}</span>
        </button>
      </nav>
      {/* Outside the bar, whose buttons have a look of their own. */}
      {worlds && <Worlds onClose={() => setWorlds(false)} />}
    </>
  )
}

function Notices() {
  const { store } = useCanon()
  const [hidden, setHidden] = useState<object | null>(null)
  const undo = store.undo
  useEffect(() => {
    if (!undo) return
    const timer = setTimeout(() => setHidden(undo), 10_000)
    return () => clearTimeout(timer)
  }, [undo])
  return (
    <div className="notices" role="status">
      {store.saveError && <p className="bad">{t('Your last changes are not saved:')} {store.saveError}</p>}
      {undo && undo !== hidden && (
        <p>
          {undo.label}
          <button className="text" onClick={() => store.undoLast()}>{t('Undo')}</button>
        </p>
      )}
    </div>
  )
}
