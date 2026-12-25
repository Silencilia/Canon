import { t } from '../i18n'
import { useState, type DragEvent } from 'react'
import { formatDate } from '../data/dates'
import { castOf, continuityIssues, sceneDate, sceneRange, scenesInOrder, timeJump, type PlacedScene } from '../data/derive'
import { classOf, mainName, titleOf, type Chapter, type Scene, type SceneStatus } from '../data/types'
import { useCanon } from './context'
import { Icon } from './Icon'
import { Name } from './Name'
import { BodyField, TitleField, WritingBar } from './Writing'
import { DateField, EntryChip, EntryPicker } from './pickers'

export function StoryView() {
  const { store, world, place, go, lang } = useCanon()
  const open = world.scenes.find((s) => s.id === place.sceneId)
  const [chosenLine, setChosenLine] = useState<string | null>(null)
  const lineOfOpen = world.chapters.find((c) => c.id === open?.chapterId)?.storylineId
  const lineId = chosenLine ?? lineOfOpen ?? world.storylines[0]?.id
  const line = world.storylines.find((s) => s.id === lineId) ?? world.storylines[0]
  const scenes = line ? scenesInOrder(world, line.id) : []
  const scene = open && lineOfOpen === line?.id ? open : scenes[0]?.scene
  const position = scenes.findIndex((s) => s.scene.id === scene?.id)

  return (
    <div className="story">
      <nav className="outline" aria-label={t('Story outline')}>
        <div className="lines">
          <select
            aria-label={t('Storyline')}
            value={line?.id ?? ''}
            onChange={(e) => setChosenLine(e.target.value)}
          >
            {world.storylines.map((s) => (
              <option key={s.id} value={s.id}>{titleOf(s, lang)}</option>
            ))}
          </select>
          <button className="text" onClick={() => setChosenLine(store.createStoryline().id)}>{t('New storyline')}</button>
        </div>
        {line && (
          <>
            <TitleField of={line} in="storylines" className="line-title" label={t('Storyline name')} />
            <Outline lineId={line.id} scenes={scenes} currentId={scene?.id} onOpen={(sceneId) => { setChosenLine(null); go({ sceneId }) }} />
          </>
        )}
      </nav>
      {scene ? (
        <>
          <main className="page" key={scene.id}>
            <article className="scene">
              <WritingBar target={{ key: 'scenes', id: scene.id }} />
              <p className="type">{t('Scene {number}', { number: scenes[position]?.number ?? '' })}</p>
              <TitleField of={scene} in="scenes" className="title" label={t('Scene title')} />
              <BodyField key={lang} of={scene} in="scenes" label={t('Text of {name}', { name: titleOf(scene, lang) })} placeholder={t('Write the scene. Characters you link here join its cast.')} />
            </article>
          </main>
          <SceneDetails scene={scene} />
        </>
      ) : (
        <main className="page">
          <p className="quiet">{t('Add a scene to start writing.')}</p>
        </main>
      )}
    </div>
  )
}

function Outline({ lineId, scenes, currentId, onOpen }: { lineId: string; scenes: PlacedScene[]; currentId?: string; onOpen(id: string): void }) {
  const { store, world, place, lang } = useCanon()
  const [dragged, setDragged] = useState<string | null>(null)
  const [over, setOver] = useState<string | null>(null)
  const selected = store.get(place.entryId)
  const chapters = world.chapters.filter((c) => c.storylineId === lineId)

  const target = (chapter: Chapter, beforeId?: string) => {
    const key = beforeId ?? chapter.id
    return {
      'data-drop': over === key || undefined,
      onDragOver: (e: DragEvent) => {
        if (!dragged) return
        e.preventDefault()
        e.stopPropagation()
        setOver(key)
      },
      onDrop: (e: DragEvent) => {
        if (!dragged) return
        e.preventDefault()
        e.stopPropagation()
        store.moveScene(dragged, chapter.id, beforeId)
        setDragged(null)
        setOver(null)
      },
    }
  }

  return (
    <>
      {chapters.map((chapter) => (
        <section key={chapter.id} {...target(chapter)}>
          <div className="chapter">
            <TitleField of={chapter} in="chapters" label={t('Chapter title')} />
            <span className="tools">
              <button aria-label={t('New scene in {name}', { name: titleOf(chapter, lang) })} title={t('New scene')} onClick={() => onOpen(store.createScene(chapter.id).id)}>
                <Icon name="plus" size={14} />
              </button>
              <button aria-label={t('Delete {name}', { name: titleOf(chapter, lang) })} title={t('Delete chapter')} onClick={() => store.deleteChapter(chapter)}>
                <Icon name="close" size={14} />
              </button>
            </span>
          </div>
          {scenes.map(({ scene, number }, i) => {
            if (scene.chapterId !== chapter.id) return null
            const date = sceneDate(scene, world)
            const jump = timeJump(scenes, i, world)
            const issues = continuityIssues(scene, world, lang)
            const features = selected && (scene.eventIds.includes(selected.id) || castOf(scene, world).some((e) => e.id === selected.id))
            return (
              <button
                key={scene.id}
                className="scene-row"
                data-status={scene.status}
                aria-current={scene.id === currentId || undefined}
                draggable
                onDragStart={(e) => {
                  e.dataTransfer.effectAllowed = 'move'
                  e.dataTransfer.setData('text/plain', titleOf(scene, lang))
                  setDragged(scene.id)
                }}
                onDragEnd={() => {
                  setDragged(null)
                  setOver(null)
                }}
                onClick={() => onOpen(scene.id)}
                {...target(chapter, scene.id)}
              >
                <span className="number">{number}</span>
                <span className="scene-title">
                  <Name of={scene} />
                  {features && <i className="dot" data-class={classOf(world, selected)} title={t('{name} is in this scene', { name: mainName(selected, lang) })} />}
                </span>
                <small>
                  {date ? formatDate(date, world.calendars) : t('No date')}
                  {jump?.back && <em>{jump.years ? t('{n} years earlier', { n: jump.years }) : t('earlier')}</em>}
                  {issues.length > 0 && <em className="warn">{t('Check continuity')}</em>}
                </small>
              </button>
            )
          })}
        </section>
      ))}
      <button className="text" onClick={() => store.createChapter(lineId)}>
        {t('New chapter')}
      </button>
    </>
  )
}

function SceneDetails({ scene }: { scene: Scene }) {
  const { store, world, go, setAsOf, lang } = useCanon()
  const patch = (p: Partial<Scene>) => store.patch('scenes', scene.id, p)
  const events = scene.eventIds.flatMap((id) => store.get(id) ?? [])
  const pov = store.get(scene.povId)
  const setting = store.get(scene.placeId)
  const cast = castOf(scene, world)
  const range = sceneRange(scene, world)
  const issues = continuityIssues(scene, world, lang)
  const missing = [...new Set(events.flatMap((e) => e.involved ?? []))].flatMap((id) => {
    const e = store.get(id)
    return e && classOf(world, e) === 'character' && !cast.includes(e) ? [e] : []
  })
  const openEntry = (entryId: string) => () => go({ view: 'entries', entryId })
  const dated = events.some((e) => e.start)

  return (
    <aside className="scene-side" aria-label={t('Scene details')}>
      {issues.length > 0 && (
        <div className="issues" role="status">
          {issues.map((i) => (
            <p key={i}>{i}</p>
          ))}
        </div>
      )}
      <section>
        <h3>{t('Events shown')}</h3>
        <div className="chips">
          {events.map((e) => (
            <EntryChip key={e.id} entry={e} onOpen={() => go({ view: 'timeline', entryId: e.id })} onRemove={() => patch({ eventIds: scene.eventIds.filter((id) => id !== e.id) })} />
          ))}
        </div>
        <EntryPicker label={t('Add an event to this scene')} placeholder={t('Add an event')} classes={['event']} exclude={scene.eventIds} onPick={(e) => patch({ eventIds: [...scene.eventIds, e.id] })} />
      </section>
      <section>
        <h3>{t('When')}</h3>
        {dated ? (
          <p>
            {formatDate(sceneDate(scene, world)!, world.calendars)} <small className="quiet">{t('from its event')}</small>
          </p>
        ) : (
          <DateField label={t('Scene date')} value={scene.date} onChange={(date) => patch({ date })} />
        )}
        {range && (
          <button
            className="text"
            onClick={() => {
              setAsOf(range.from)
              go({ view: 'relations', entryId: pov?.id })
            }}
          >
            {t('See relations at this time')}
          </button>
        )}
      </section>
      <section>
        <h3>{t('Point of view')}</h3>
        {pov ? (
          <EntryChip entry={pov} onOpen={openEntry(pov.id)} onRemove={() => patch({ povId: undefined })} />
        ) : (
          <EntryPicker label={t('Point of view')} placeholder={t('Choose a character')} classes={['character']} onPick={(e) => patch({ povId: e.id })} />
        )}
      </section>
      <section>
        <h3>{t('Setting')}</h3>
        {setting ? (
          <EntryChip entry={setting} onOpen={openEntry(setting.id)} onRemove={() => patch({ placeId: undefined })} />
        ) : (
          <EntryPicker label={t('Setting')} placeholder={t('Choose a place')} classes={['place', 'group']} createIn={['place']} onPick={(e) => patch({ placeId: e.id })} />
        )}
      </section>
      <section>
        <h3>{t('Cast')}</h3>
        <div className="chips">
          {cast.map((e) => (
            <EntryChip key={e.id} entry={e} onOpen={openEntry(e.id)} />
          ))}
        </div>
        {!cast.length && <p className="quiet">{t('Characters you link in the text appear here.')}</p>}
        {missing.length > 0 && <p className="quiet">{t('Also at these events: {names}.', { names: missing.map((e) => mainName(e, lang)).join(t(', ')) })}</p>}
      </section>
      <section>
        <h3>{t('Status')}</h3>
        <select aria-label={t('Status')} value={scene.status} onChange={(e) => patch({ status: e.target.value as SceneStatus })}>
          <option value="Idea">{t('Idea')}</option>
          <option value="Draft">{t('Draft')}</option>
          <option value="Done">{t('Done')}</option>
        </select>
      </section>
      <button className="text danger" onClick={() => store.deleteScene(scene)}>{t('Delete this scene')}</button>
    </aside>
  )
}
