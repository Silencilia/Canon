import { useState, type DragEvent } from 'react'
import { formatDate } from '../data/dates'
import { castOf, continuityIssues, sceneDate, sceneRange, scenesInOrder, timeJump, type PlacedScene } from '../data/derive'
import { classOf, mainName, type Chapter, type Scene, type SceneStatus } from '../data/types'
import { LinkedEditor } from '../editor/EntryEditor'
import { useCanon } from './context'
import { Icon } from './Icon'
import { DateField, EntryChip, EntryPicker } from './pickers'

export function StoryView() {
  const { store, world, place, go } = useCanon()
  const open = world.scenes.find((s) => s.id === place.sceneId)
  const [chosenLine, setChosenLine] = useState<string | null>(null)
  const lineOfOpen = world.chapters.find((c) => c.id === open?.chapterId)?.storylineId
  const lineId = chosenLine ?? lineOfOpen ?? world.storylines[0]?.id
  const line = world.storylines.find((s) => s.id === lineId) ?? world.storylines[0]
  const scenes = line ? scenesInOrder(world, line.id) : []
  const scene = open && lineOfOpen === line?.id ? open : scenes[0]?.scene
  const position = scenes.findIndex((s) => s.scene.id === scene?.id)

  const newLine = () => {
    const storyline = { id: crypto.randomUUID(), title: 'New storyline' }
    store.change((w) => ({
      ...w,
      storylines: [...w.storylines, storyline],
      chapters: [...w.chapters, { id: crypto.randomUUID(), storylineId: storyline.id, title: 'Chapter 1' }],
    }))
    setChosenLine(storyline.id)
  }

  return (
    <div className="story">
      <nav className="outline" aria-label="Story outline">
        <div className="lines">
          <select
            aria-label="Storyline"
            value={line?.id ?? ''}
            onChange={(e) => setChosenLine(e.target.value)}
          >
            {world.storylines.map((s) => (
              <option key={s.id} value={s.id}>{s.title}</option>
            ))}
          </select>
          <button className="text" onClick={newLine}>New storyline</button>
        </div>
        {line && (
          <>
            <input className="line-title" aria-label="Storyline name" value={line.title} onChange={(e) => store.patch('storylines', line.id, { title: e.target.value })} />
            <Outline lineId={line.id} scenes={scenes} currentId={scene?.id} onOpen={(sceneId) => { setChosenLine(null); go({ sceneId }) }} />
          </>
        )}
      </nav>
      {scene ? (
        <>
          <main className="page" key={scene.id}>
            <article className="scene">
              <p className="type">Scene {scenes[position]?.number}</p>
              <input className="title" aria-label="Scene title" value={scene.title} onFocus={(e) => e.target.value === 'New scene' && e.target.select()} onChange={(e) => store.patch('scenes', scene.id, { title: e.target.value })} />
              <LinkedEditor
                docId={`${scene.id}-${store.generation}`}
                label={`Text of ${scene.title}`}
                placeholder="Write the scene. Characters you link here join its cast."
                body={scene.body}
                onBody={(body) => store.patch('scenes', scene.id, { body })}
                store={store}
                onOpen={(entryId) => go({ view: 'entries', entryId })}
              />
            </article>
          </main>
          <SceneDetails scene={scene} />
        </>
      ) : (
        <main className="page">
          <p className="quiet">Add a scene to start writing.</p>
        </main>
      )}
    </div>
  )
}

function Outline({ lineId, scenes, currentId, onOpen }: { lineId: string; scenes: PlacedScene[]; currentId?: string; onOpen(id: string): void }) {
  const { store, world, place } = useCanon()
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
            <input aria-label="Chapter title" value={chapter.title} onChange={(e) => store.patch('chapters', chapter.id, { title: e.target.value })} />
            <span className="tools">
              <button aria-label={`New scene in ${chapter.title}`} title="New scene" onClick={() => onOpen(store.createScene(chapter.id).id)}>
                <Icon name="plus" size={14} />
              </button>
              <button aria-label={`Delete ${chapter.title}`} title="Delete chapter" onClick={() => store.deleteChapter(chapter)}>
                <Icon name="close" size={14} />
              </button>
            </span>
          </div>
          {scenes.map(({ scene, number }, i) => {
            if (scene.chapterId !== chapter.id) return null
            const date = sceneDate(scene, world)
            const jump = timeJump(scenes, i, world)
            const issues = continuityIssues(scene, world)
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
                  e.dataTransfer.setData('text/plain', scene.title)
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
                  {scene.title}
                  {features && <i className="dot" data-class={classOf(world, selected)} title={`${mainName(selected)} is in this scene`} />}
                </span>
                <small>
                  {date ? formatDate(date, world.calendars) : 'No date'}
                  {jump?.back && <em>{jump.years ? `${jump.years} years earlier` : 'earlier'}</em>}
                  {issues.length > 0 && <em className="warn">Check continuity</em>}
                </small>
              </button>
            )
          })}
        </section>
      ))}
      <button className="text" onClick={() => store.createChapter(lineId, `Chapter ${chapters.length + 1}`)}>
        New chapter
      </button>
    </>
  )
}

function SceneDetails({ scene }: { scene: Scene }) {
  const { store, world, go, setAsOf } = useCanon()
  const patch = (p: Partial<Scene>) => store.patch('scenes', scene.id, p)
  const events = scene.eventIds.flatMap((id) => store.get(id) ?? [])
  const pov = store.get(scene.povId)
  const setting = store.get(scene.placeId)
  const cast = castOf(scene, world)
  const range = sceneRange(scene, world)
  const issues = continuityIssues(scene, world)
  const missing = [...new Set(events.flatMap((e) => e.involved ?? []))].flatMap((id) => {
    const e = store.get(id)
    return e && classOf(world, e) === 'character' && !cast.includes(e) ? [e] : []
  })
  const openEntry = (entryId: string) => () => go({ view: 'entries', entryId })
  const dated = events.some((e) => e.start)

  return (
    <aside className="scene-side" aria-label="Scene details">
      {issues.length > 0 && (
        <div className="issues" role="status">
          {issues.map((i) => (
            <p key={i}>{i}</p>
          ))}
        </div>
      )}
      <section>
        <h3>Events shown</h3>
        <div className="chips">
          {events.map((e) => (
            <EntryChip key={e.id} entry={e} onOpen={() => go({ view: 'timeline', entryId: e.id })} onRemove={() => patch({ eventIds: scene.eventIds.filter((id) => id !== e.id) })} />
          ))}
        </div>
        <EntryPicker label="Add an event to this scene" placeholder="Add an event" classes={['event']} exclude={scene.eventIds} onPick={(e) => patch({ eventIds: [...scene.eventIds, e.id] })} />
      </section>
      <section>
        <h3>When</h3>
        {dated ? (
          <p>
            {formatDate(sceneDate(scene, world)!, world.calendars)} <small className="quiet">from its event</small>
          </p>
        ) : (
          <DateField label="Scene date" value={scene.date} onChange={(date) => patch({ date })} />
        )}
        {range && (
          <button
            className="text"
            onClick={() => {
              setAsOf(range.from)
              go({ view: 'relations', entryId: pov?.id })
            }}
          >
            See relations at this time
          </button>
        )}
      </section>
      <section>
        <h3>Point of view</h3>
        {pov ? (
          <EntryChip entry={pov} onOpen={openEntry(pov.id)} onRemove={() => patch({ povId: undefined })} />
        ) : (
          <EntryPicker label="Point of view" placeholder="Choose a character" classes={['character']} onPick={(e) => patch({ povId: e.id })} />
        )}
      </section>
      <section>
        <h3>Setting</h3>
        {setting ? (
          <EntryChip entry={setting} onOpen={openEntry(setting.id)} onRemove={() => patch({ placeId: undefined })} />
        ) : (
          <EntryPicker label="Setting" placeholder="Choose a place" classes={['place', 'group']} createIn={['place']} onPick={(e) => patch({ placeId: e.id })} />
        )}
      </section>
      <section>
        <h3>Cast</h3>
        <div className="chips">
          {cast.map((e) => (
            <EntryChip key={e.id} entry={e} onOpen={openEntry(e.id)} />
          ))}
        </div>
        {!cast.length && <p className="quiet">Characters you link in the text appear here.</p>}
        {missing.length > 0 && <p className="quiet">Also at these events: {missing.map(mainName).join(', ')}.</p>}
      </section>
      <section>
        <h3>Status</h3>
        <select aria-label="Status" value={scene.status} onChange={(e) => patch({ status: e.target.value as SceneStatus })}>
          <option>Idea</option>
          <option>Draft</option>
          <option>Done</option>
        </select>
      </section>
      <button className="text danger" onClick={() => store.deleteScene(scene)}>Delete this scene</button>
    </aside>
  )
}
