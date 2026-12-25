import { appLang, setAppLang, t } from '../i18n'
import { useEffect, useMemo, useRef, useState } from 'react'
import type { CodexStore } from '../data/store'
import type { Lang } from '../data/text'
import { classOf } from '../data/types'
import { CanonContext, useCanon, usePlace, inWorld, WORLD_VIEWS, type View, type WorldView } from './context'
import { EntriesView, EventsView } from './EntriesView'
import { Home } from './Home'
import { Icon } from './Icon'
import { LinkPreview } from './LinkPreview'
import { RelationsView } from './RelationsView'
import { SettingsView } from './SettingsView'
import { StoryView } from './StoryView'
import { TimelineView } from './TimelineView'
import { WorldWindow } from './WorldWindow'

const TITLES = { entries: 'Entries', events: 'Events', timeline: 'Timeline', relations: 'Relations', story: 'Story', settings: 'Settings' }
const SCREENS = { entries: EntriesView, events: EventsView, timeline: TimelineView, relations: RelationsView, story: StoryView, settings: SettingsView, home: Home, 'home-settings': SettingsView }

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
      <div className={inWorld(view) ? 'layout' : 'layout outer'} key={language}>
        {inWorld(view) ? <Rail /> : <TopBar />}
        <Screen />
      </div>
      <LinkPreview />
      <Notices />
    </CanonContext>
  )
}

const HOME = { view: 'home', entryId: undefined, sceneId: undefined } as const

/** Stands in for the side bar where no world is open. */
function TopBar() {
  const { store, place, go } = useCanon()
  const { signOut } = store.repository
  return (
    <header className="top-bar">
      <button className="wordmark" title={t('All worlds')} onClick={() => go(HOME)}>{t('Canon')}</button>
      <span className="spacer" />
      <button className="top-link" aria-current={place.view === 'home-settings' ? 'page' : undefined} onClick={() => go({ ...HOME, view: 'home-settings' })}>
        <Icon name="settings" size={18} />
        {t('Settings')}
      </button>
      {signOut && <button className="top-link" onClick={() => void store.flush().then(signOut)}>{t('Sign out')}</button>}
    </header>
  )
}

function Rail() {
  const { store, world, place, go } = useCanon()
  const [naming, setNaming] = useState(false)
  // Coming back to entries or events returns to the last one open there.
  const last = useRef<{ entries?: string; events?: string }>({})
  if (place.view === 'entries' || place.view === 'events') last.current[place.view] = place.entryId
  const open = (view: WorldView) => {
    const entry = store.get(place.entryId)
    const kind = entry && (classOf(world, entry) === 'event' ? 'events' : 'entries')
    const elsewhere = (view === 'entries' || view === 'events') && kind !== view
    go(elsewhere ? { view, entryId: store.get(last.current[view])?.id } : { view })
  }
  const tab = (v: WorldView) => (
    <button key={v} aria-current={place.view === v ? 'page' : undefined} onClick={() => open(v)}>
      <Icon name={v} size={22} />
      {t(TITLES[v])}
    </button>
  )
  return (
    <>
      <nav className="rail" aria-label={t('Systems')}>
        <button className="wordmark" title={t('All worlds')} onClick={() => go(HOME)}>{t('Canon')}</button>
        {WORLD_VIEWS.filter((v) => v !== 'settings').map(tab)}
        <span className="spacer" />
        {tab('settings')}
        <button className="minor" title={t('Rename or export this world')} onClick={() => setNaming(true)}>
          <span className="world-name">{world.name || t('Untitled world')}</span>
        </button>
      </nav>
      {/* Outside the bar, whose buttons have a look of their own. */}
      {naming && <WorldWindow onClose={() => setNaming(false)} />}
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
