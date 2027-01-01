import { useEffect, useRef, useState } from 'react'
import { capitalOf, colourOf, distanceText, isSettlement, PLACE_ICONS, regionByRelations, regionsAt, regionsWithin, setCapital, setParent, tierOf, type MapPlace, type MapRegion, type WorldMap } from '../data/atlas'
import { formatRange } from '../data/dates'
import { lengthOf, linkId, networkOf, removeLinks, stretchOf, type Piece } from '../data/roads'
import { langFor, textIn } from '../data/text'
import { classOf, mainName, titleOf, typeName, type Entry } from '../data/types'
import type { ClassId } from '../data/taxonomy'
import { t } from '../i18n'
import { PLACE_NAMES, PlaceSign } from './AtlasMarks'
import { Avatar } from './Avatar'
import { Connections } from './Connections'
import { useCanon } from './context'
import { Icon } from './Icon'
import { Peek } from './Peek'
import { EntryChip, EntryPicker } from './pickers'

/** Something on the map that can be selected. */
export interface Thing {
  kind: 'region' | 'place' | 'road' | 'scale'
  id: string
}

/** Every region with those inside it right below, and how deep each is. */
export function regionTree(map: WorldMap, parentId?: string, tier = 1): { region: MapRegion; tier: number }[] {
  return map.regions.filter((r) => r.parentId === parentId).flatMap((region) => [{ region, tier }, ...regionTree(map, region.id, tier + 1)])
}

/** What a region is called by how deep it is. */
export const className = (tier: number) => (tier === 1 ? t('First class') : tier === 2 ? t('Second class') : tier === 3 ? t('Third class') : t('Class {n}', { n: tier }))

interface Props {
  map: WorldMap
  thing: Thing | null
  /** Changes when a name that is still missing should be asked for again. */
  asked: number
  events: Entry[]
  edit(change: (map: WorldMap) => WorldMap): void
  select(thing: Thing | null, from?: WorldMap): void
  remove(thing: Thing): void
  onPaint(id: string): void
  moving: boolean
  onMove(): void
  onNewInside(id: string): void
  /** Lets the user click where an entry goes. */
  onPlace(entry: Entry): void
  /** Shows on the map who is part of an event while the pointer is over it. */
  onPointAt(eventId: string | null): void
}

/** What is selected on the map, or else the map itself. */
export function AtlasPanel(props: Props) {
  const { store, world, place, lang } = useCanon()
  const { map, thing, select, onPlace } = props
  const region = thing?.kind === 'region' && map.regions.find((r) => r.id === thing.id)
  const spot = thing?.kind === 'place' && map.places.find((p) => p.id === thing.id)
  const road = thing?.kind === 'road' && map.roads.links.find((l) => linkId(l) === thing.id)
  const entry = store.get(place.entryId)
  if (region) return <RegionPanel key={region.id} {...props} region={region} />
  if (spot) return <PlacePanel key={spot.id} {...props} spot={spot} />
  if (road) {
    const stretch = stretchOf(map.roads, road)
    const whole = networkOf(map.roads, road)
    const joined = whole.nodes.flatMap((n) => map.places.find((x) => x.id === n.placeId) ?? [])
    const far = (pieces: Piece[]) => distanceText(map, lengthOf(pieces))
    return (
      <Side label={t('Road')} onClose={() => select(null)}>
        <h2 className="peek-title">{t('Road')}</h2>
        {map.scale ? (
          <p className="fact">
            {t('This stretch: {length}', { length: far(stretch)! })}
            <br />
            {t('All roads joined to it: {length}', { length: far(whole.pieces)! })}
          </p>
        ) : (
          <p className="quiet">{t('Add a scale to the map to see how long it is.')}</p>
        )}
        {joined.length > 0 && (
          <section>
            <h3>{t('Places it joins')}</h3>
            {joined.map((x) => {
              const e = store.get(x.entryId)
              return <button key={x.id} className="row" onClick={() => select({ kind: 'place', id: x.id })}><span><PlaceSign icon={x.icon} size={16} />{e ? titleOf(e, lang) : t('Unnamed place')}</span></button>
            })}
          </section>
        )}
        <p className="quiet">{t('Drag a point to move it, or the road itself to bend it. Double-click a point to take it out, along with the road on both sides of it.')}</p>
        <p className="actions">
          <button className="text danger" onClick={() => props.remove(thing!)}>{t('Delete this stretch')}</button>
          {whole.pieces.length > stretch.length && <button className="text danger" onClick={() => { props.edit((m) => ({ ...m, roads: removeLinks(m.roads, whole.pieces.map((x) => x.link)) })); select(null) }}>{t('Delete all roads joined to it')}</button>}
        </p>
      </Side>
    )
  }
  if (thing?.kind === 'scale' && map.scale) return <ScalePanel {...props} />
  if (entry) {
    const event = classOf(world, entry) === 'event'
    return (
      <Peek key={entry.id} entry={entry}>
        {classOf(world, entry) === 'place' && (
          <p className="put">
            <span className="quiet">{t('Not on this map yet.')}</span>
            <button onClick={() => onPlace(entry)}>{t('Put it on the map')}</button>
          </p>
        )}
        {event && <Involved {...props} event={entry} />}
      </Peek>
    )
  }
  return <MapPanel {...props} />
}

function Side({ label, onClose, children }: { label: string; onClose?(): void; children: React.ReactNode }) {
  return (
    <aside className="peek atlas-panel" aria-label={label}>
      {onClose && (
        <button className="close" aria-label={t('Clear the selection')} onClick={onClose}>
          <Icon name="close" size={16} />
        </button>
      )}
      {children}
    </aside>
  )
}

/** The name, summary and connections of the entry that something on the map stands for. */
function Linked({ entry }: { entry: Entry }) {
  const { go, lang } = useCanon()
  const from = langFor(entry, lang, 'summary')
  const { summary } = textIn(entry, from)
  return (
    <div className="linked-entry">
      {summary && <p className={`summary${from === lang ? '' : ' ghost'}`} lang={from}>{summary}</p>}
      <button className="text" onClick={() => go({ view: 'entries', entryId: entry.id })}>{t('Open the full entry')}</button>
      <Connections entry={entry} />
    </div>
  )
}

/** Links something on the map to an entry, which can be made right there from a name alone. */
function LinkField({ entry, label, classes, createIn, newType, exclude, onLink }: { entry?: Entry; label: string; classes: ClassId[]; createIn?: ClassId[]; newType(classId: ClassId): string; exclude: string[]; onLink(entryId: string | undefined): void }) {
  const { world } = useCanon()
  const [first] = useState(!entry)
  return entry ? (
    <p className="linked">
      <EntryChip entry={entry} onRemove={() => onLink(undefined)} />
      <small className="quiet">{typeName(world, entry)}</small>
    </p>
  ) : (
    <div className="link-field">
      <EntryPicker label={label} placeholder={label} classes={classes} createIn={createIn} newType={newType} exclude={exclude} autoFocus={first} onPick={(e) => onLink(e.id)} />
    </div>
  )
}

const usedOn = (map: WorldMap) => [...map.regions, ...map.places].flatMap((x) => x.entryId ?? [])

function RegionPanel({ map, region, asked, edit, select, remove, onPaint, moving, onMove, onNewInside }: Props & { region: MapRegion }) {
  const { store, world, lang } = useCanon()
  const entry = store.get(region.entryId)
  const tier = tierOf(map, region.id)
  const within = regionsWithin(map, region.id)
  const parent = map.regions.find((r) => r.id === region.parentId)
  const nameOf = (r: MapRegion | undefined) => (r?.entryId && store.get(r.entryId) ? mainName(store.get(r.entryId)!, lang) : t('Unnamed region'))
  const settled = map.places.filter((p) => isSettlement(p) && regionsAt(map, p).some((r) => r.id === region.id))
  const patch = (more: Partial<MapRegion>) => edit((m) => ({ ...m, regions: m.regions.map((r) => (r.id === region.id ? { ...r, ...more } : r)) }))
  const link = (entryId: string | undefined) => {
    let next = map
    edit((m) => {
      next = { ...m, regions: m.regions.map((r) => (r.id === region.id ? { ...r, entryId } : r)) }
      // A group that is already part of another one on the map goes right into it.
      const above = entryId && !region.parentId ? regionByRelations(store.world, next, entryId) : undefined
      if (above) next = setParent(next, region.id, above.id)
      return next
    })
    select({ kind: 'region', id: region.id }, next)
  }

  // The map and the relations are separate, so that a layout can be tried out without changing the world. This carries one over.
  const parentEntry = store.get(parent?.entryId)
  const both = entry && parentEntry && [entry, parentEntry].every((e) => classOf(world, e) === 'group')
  const partOf = world.relationTypes.find((x) => x.id === 'part') ?? world.relationTypes.find((x) => x.inside && x.from.includes('group') && x.to.includes('group'))
  const related = both && world.relations.some((r) => r.from === entry.id && r.to === parentEntry.id && world.relationTypes.some((x) => x.id === r.typeId && x.inside))

  return (
    <Side label={nameOf(region)} onClose={() => select(null)}>
      <p className="type"><i className="tier-mark" data-tier={Math.min(tier, 4)} />{className(tier)}</p>
      <h2 className="peek-title">{nameOf(region)}</h2>
      <LinkField key={asked} entry={entry} label={t('Name it, or find an entry')} classes={['group', 'place']} newType={(c) => world.types.find((x) => x.classId === c && ['nation', 'location'].includes(x.id))?.id ?? store.firstType(c)} exclude={usedOn(map)} onLink={link} />
      <div className="fields">
        <span className="label">{t('Belongs to')}</span>
        <select aria-label={t('Belongs to')} value={region.parentId ?? ''} onChange={(e) => edit((m) => setParent(m, region.id, e.target.value || undefined))}>
          <option value="">{t('Nobody (first class)')}</option>
          {regionTree(map).filter(({ region: r }) => r.id !== region.id && !within.includes(r)).map(({ region: r, tier }) => <option key={r.id} value={r.id}>{'\u2003'.repeat(tier - 1) + nameOf(r)}</option>)}
        </select>
        <span className="label">{t('Capital')}</span>
        <select aria-label={t('Capital')} value={settled.some((p) => p.id === region.capitalId) ? region.capitalId : ''} onChange={(e) => edit((m) => setCapital(m, region.id, e.target.value || undefined))}>
          <option value="">{settled.length ? t('None') : t('No cities inside yet')}</option>
          {settled.map((p) => <option key={p.id} value={p.id}>{store.get(p.entryId) ? mainName(store.get(p.entryId)!, lang) : t('Unnamed place')}</option>)}
        </select>
        <span className="label">{t('Color')}</span>
        <span className="colours">
          {region.parentId && <button className="swatch same" aria-label={t('Same as the region around it')} title={t('Same as the region around it')} aria-pressed={!region.colour} data-colour={colourOf(map, parent!)} onClick={() => patch({ colour: undefined })}><Icon name="regions" size={12} /></button>}
          {[1, 2, 3, 4, 5, 6, 7, 8].map((c) => <button key={c} className="swatch" data-colour={c} aria-label={t('Color {n}', { n: c })} aria-pressed={region.colour === c} onClick={() => patch({ colour: c })} />)}
        </span>
      </div>
      {both && !related && partOf && (
        <p className="put">
          <button className="text" onClick={() => store.add('relations', { id: crypto.randomUUID(), from: entry.id, typeId: partOf.id, to: parentEntry.id })}>{t('Add “part of {name}” to its relations too', { name: mainName(parentEntry, lang) })}</button>
        </p>
      )}
      <p className="actions">
        <button onClick={() => onPaint(region.id)}>{t('Paint')}</button>
        {region.shape.length > 0 && <button aria-pressed={moving} title={t('Moves it with everything in it')} onClick={onMove}>{t('Move')}</button>}
        <button onClick={() => onNewInside(region.id)}>{t('New region inside it')}</button>
      </p>
      {entry && <Linked entry={entry} />}
      <button className="text danger" onClick={() => remove({ kind: 'region', id: region.id })}>{t('Remove from the map')}</button>
    </Side>
  )
}

function PlacePanel({ map, spot, edit, select, remove }: Props & { spot: MapPlace }) {
  const { store, world, lang } = useCanon()
  const entry = store.get(spot.entryId)
  const around = regionsAt(map, spot)
  const capital = capitalOf(map, spot)
  const nameOf = (r: MapRegion) => (store.get(r.entryId) ? mainName(store.get(r.entryId)!, lang) : t('Unnamed region'))
  const patch = (more: Partial<MapPlace>) => edit((m) => ({ ...m, places: m.places.map((p) => (p.id === spot.id ? { ...p, ...more } : p)) }))
  const typeFor = (c: ClassId) => ['city', 'building', 'location'].map((id) => world.types.find((x) => x.id === id && x.classId === 'place' && (id === 'location' || (id === 'city' ? isSettlement(spot) : ['building', 'temple'].includes(spot.icon))))).find(Boolean)?.id ?? store.firstType(c)
  const name = entry ? mainName(entry, lang) : t('Unnamed place')
  return (
    <Side label={name} onClose={() => select(null)}>
      <p className="type"><PlaceSign icon={spot.icon} size={15} />{t(PLACE_NAMES[spot.icon])}</p>
      <h2 className="peek-title">{name}</h2>
      <LinkField
        entry={entry}
        label={t('Name it, or find a place')}
        classes={['place']}
        newType={typeFor}
        exclude={usedOn(map)}
        onLink={(entryId) => {
          patch({ entryId })
          select({ kind: 'place', id: spot.id }, { ...map, places: [{ ...spot, entryId }] })
        }}
      />
      <div className="signs" role="group" aria-label={t('Kind of place')}>
        {PLACE_ICONS.map((x) => (
          <button key={x} aria-pressed={spot.icon === x} title={t(PLACE_NAMES[x])} aria-label={t(PLACE_NAMES[x])} onClick={() => patch({ icon: x })}><PlaceSign icon={x} /></button>
        ))}
      </div>
      <section>
        <h3>{t('Lies in')}</h3>
        {around.map((r, i) => (
          <div key={r.id} className="lies-in">
            <button className="row" onClick={() => select({ kind: 'region', id: r.id })}>
              <span><i className="tier-mark" data-tier={Math.min(i + 1, 4)} />{nameOf(r)}</span>
            </button>
            {isSettlement(spot) && (
              <label className="check">
                <input type="checkbox" checked={capital.includes(r)} aria-label={t('Capital of {name}', { name: nameOf(r) })} onChange={(e) => edit((m) => setCapital(m, r.id, e.target.checked ? spot.id : undefined))} />
                {t('Capital')}
              </label>
            )}
          </div>
        ))}
        {!around.length && <p className="quiet">{t('No region reaches here.')}</p>}
      </section>
      {entry && <Linked entry={entry} />}
      <button className="text danger" onClick={() => remove({ kind: 'place', id: spot.id })}>{t('Remove from the map')}</button>
    </Side>
  )
}

function ScalePanel({ map, edit, select, remove }: Props) {
  const scale = map.scale!
  const [draft, setDraft] = useState<string | null>(null)
  const field = useRef<HTMLInputElement>(null)
  useEffect(() => field.current?.select(), [])
  return (
    <Side label={t('Scale')} onClose={() => select(null)}>
      <h2 className="peek-title">{t('Scale')}</h2>
      <p className="quiet">{t('Say how far this bar is, and drag its end to make it longer or shorter. The map stays as it is.')}</p>
      <p className="scale-fields">
        <input
          ref={field}
          inputMode="decimal"
          aria-label={t('Distance')}
          value={draft ?? String(scale.distance)}
          onChange={(e) => {
            setDraft(e.target.value)
            const n = Number(e.target.value)
            if (n > 0 && Number.isFinite(n)) edit((m) => ({ ...m, scale: { ...m.scale!, distance: n } }))
          }}
          onBlur={() => setDraft(null)}
        />
        <input aria-label={t('Unit')} placeholder={t('Unit')} value={scale.unit} onChange={(e) => edit((m) => ({ ...m, scale: { ...m.scale!, unit: e.target.value } }))} />
      </p>
      <div className="fields">
        <span className="label">{t('Whole map')}</span>
        <span>{distanceText(map, map.frame.width)} × {distanceText(map, map.frame.height)}</span>
      </div>
      <button className="text danger" onClick={() => remove({ kind: 'scale', id: 'scale' })}>{t('Remove the scale')}</button>
    </Side>
  )
}

/** Those who take part in an event and are on the map. */
function Involved({ map, event, select }: Props & { event: Entry }) {
  const { store } = useCanon()
  const here = [...map.regions.map((x) => ({ x, kind: 'region' as const })), ...map.places.map((x) => ({ x, kind: 'place' as const }))].filter(({ x }) => x.entryId && event.involved?.includes(x.entryId))
  return (
    <section>
      <h3>{t('On this map')}</h3>
      <div className="chips">
        {here.map(({ x, kind }) => store.get(x.entryId) && <EntryChip key={x.id} entry={store.get(x.entryId)!} onOpen={() => select({ kind, id: x.id })} />)}
      </div>
      {!here.length && <p className="quiet">{t('Nobody involved is on this map')}</p>}
    </section>
  )
}

function MapPanel({ map, events, select, onPointAt }: Props) {
  const { store, world, go, lang } = useCanon()
  const [removing, setRemoving] = useState(false)
  useEffect(() => () => onPointAt(null), [])
  return (
    <Side label={map.name || t('Map')}>
      <input className="peek-title" aria-label={t('Name of the map')} placeholder={t('Untitled map')} value={map.name} onChange={(e) => store.patch('maps', map.id, { name: e.target.value })} />
      <section>
        <h3>{t('Regions')}</h3>
        {regionTree(map).map(({ region: r, tier }) => (
          <button key={r.id} className="row" style={{ paddingLeft: (tier - 1) * 16 }} onClick={() => select({ kind: 'region', id: r.id })}>
            <span><i className="tier-mark" data-tier={Math.min(tier, 4)} data-colour={colourOf(map, r)} />{store.get(r.entryId) ? mainName(store.get(r.entryId)!, lang) : <span className="quiet">{t('Unnamed region')}</span>}</span>
          </button>
        ))}
        {!map.regions.length && <p className="quiet">{t('None yet. Paint one with the regions tool, then name it.')}</p>}
      </section>
      <section>
        <h3>{t('Events')}</h3>
        {events.map((e) => (
          <button key={e.id} className="row" onPointerEnter={() => onPointAt(e.id)} onPointerLeave={() => onPointAt(null)} onFocus={() => onPointAt(e.id)} onBlur={() => onPointAt(null)} onClick={() => go({ entryId: e.id })}>
            <span><Avatar entry={e} />{titleOf(e, lang)}</span>
            <small>{formatRange(e.start, e.end, world.calendars) || t('No date')}</small>
          </button>
        ))}
        {!events.length && <p className="quiet">{t('Events appear here once they involve a region or place on this map.')}</p>}
      </section>
      {removing ? (
        <p className="put">
          <button onClick={() => { store.change((w) => ({ ...w, maps: w.maps.filter((m) => m.id !== map.id) }), t('Deleted {name}.', { name: map.name || t('Untitled map') })); go({ mapId: undefined }) }}>{t('Delete the map, but keep its entries')}</button>
          <button className="text" onClick={() => setRemoving(false)}>{t('Cancel')}</button>
        </p>
      ) : (
        <button className="text danger" onClick={() => setRemoving(true)}>{t('Delete this map')}</button>
      )}
    </Side>
  )
}
