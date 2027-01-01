import { describe, expect, it } from 'vitest'
import { dateAt, ticksBetween, convertDate, dependents, epochs, formatAxis, formatDate, parseDate, toAxis, withoutCalendar, type Calendar } from '../src/data/dates'
import { castOf, continuityIssues, datedEvents, holdsAt, sceneRange, scenesInOrder, timeJump } from '../src/data/derive'
import { migrate } from '../src/data/migrate'
import { lanternCoast } from './lanternCoast'
import type { Repository } from '../src/data/repository'
import { blankWorld, withOutline } from '../src/data/sample'
import { CodexStore } from '../src/data/store'
import type { Texts } from '../src/data/text'
import { classOf, isNote } from '../src/data/types'
import { insideOf, layOut, RADIUS, boxPath, regionPath, type MapNode, type Point } from '../src/ui/mapLayout'

const world = lanternCoast()
const cals = world.calendars
const read = (t: string) => {
  const d = parseDate(t, cals)
  return d && formatDate(d, cals)
}

describe('dates', () => {
  it('reads dates the way they are written', () => {
    expect(read('1577')).toBe('1577 RK')
    expect(read('c. 1577 RK')).toBe('c. 1577 RK')
    expect(read('1570s')).toBe('1570s RK')
    expect(read('5th century')).toBe('5th century RK')
    expect(read('2nd century before RK')).toBe('2nd century before RK')
    expect(read('16 LY')).toBe('16 LY')
    expect(read('Lamp Years 16')).toBe('16 LY')
    expect(read('1577-03')).toBe('1577-03 RK')
  })
  it('reads Chinese dates', () => {
    expect(read('王历1577年')).toBe('1577 RK')
    expect(read('灯历十六年')).toBe('16 LY')
    expect(read('王历1570年代')).toBe('1570s RK')
    expect(read('王历前二世纪')).toBe('2nd century before RK')
    expect(read('王历元年')).toBe('1 RK')
    expect(read('灯历十六年三月')).toBe('16-03 LY')
  })
  it('refuses what it cannot read', () => {
    for (const t of ['', 'soon', '0', '1577-13', 'year of the wolf']) expect(read(t)).toBeNull()
  })
  it('reads days and named months', () => {
    expect(read('1577-03-14')).toBe('1577-03-14 RK')
    expect(read('1577/3/14')).toBe('1577-03-14 RK')
    expect(read('14 March 1577')).toBe('1577-03-14 RK')
    expect(read('Mar 3rd, 16 LY')).toBe('16-03-03 LY')
    expect(read('灯历十六年三月十四日')).toBe('16-03-14 LY')
    expect(read('1577年3月14日')).toBe('1577-03-14 RK')
    expect(read('c. 5-03-14 before RK')).toBe('c. 5-03-14 before RK')
    for (const t of ['1577-02-30', '1577-03-00', '31 April 1577', '1577-3-14-2']) expect(read(t)).toBeNull()
  })
  it('puts every day in its own place, and finds it again', () => {
    for (const t of ['1577-01-01', '1577-02-28', '1577-12-31', '1-01-01', '3-07-09 before RK']) {
      const date = parseDate(t, cals)!
      const { from, to } = toAxis(date, cals)
      expect(formatDate(dateAt(from, 'kings', cals, 'day'), cals)).toBe(formatDate(date, cals))
      expect(formatDate(dateAt((from + to) / 2, 'kings', cals, 'day'), cals)).toBe(formatDate(date, cals))
      expect(to - from).toBeCloseTo(1 / 365, 9)
    }
    expect(toAxis(parseDate('1577-12-31', cals)!, cals).to).toBeCloseTo(1578, 9)
  })
  it('names a point on the axis by what begins there', () => {
    const at = (t: string) => toAxis(parseDate(t, cals)!, cals).from
    expect(formatAxis(at('1000'), cals, 'kings')).toBe('1000 RK')
    expect(formatAxis(at('1000-04'), cals, 'kings')).toBe('1000-04 RK')
    expect(formatAxis(at('1000-04-02'), cals, 'kings')).toBe('1000-04-02 RK')
  })
  it('marks round years, months and days', () => {
    const ticks = (from: number, to: number, gap: number) => ticksBetween(from, to, gap, cals, 'kings').map((t) => t.text)
    expect(ticks(-15, 25, 9)).toEqual(['10 before RK', '1 RK', '10 RK', '20 RK'])
    expect(ticks(100, 103, 1)).toEqual(['100 RK', '101 RK', '102 RK', '103 RK'])
    expect(ticks(100, 100.99, 0.2)).toEqual(['100 RK', '100-04', '100-07', '100-10'])
    expect(ticks(100, 100.1, 9 / 365)).toEqual(['100-01-01', '100-01-11', '100-01-21', '100-02-01'])
  })
  it('puts both calendars on one axis', () => {
    const axis = (t: string) => toAxis(parseDate(t, cals)!, cals)
    expect(axis('1 LY')).toEqual(axis('413 RK'))
    expect(axis('1 RK').from - axis('1 before RK').from).toBe(1)
    expect(axis('5th century')).toEqual({ from: 401, to: 501 })
    expect(axis('2nd century before RK')).toEqual({ from: -199, to: -99 })
    expect(formatAxis(axis('16 LY').from, cals)).toBe('16 LY')
    expect(formatAxis(axis('3 before RK').from, cals)).toBe('3 before RK')
  })
})

describe('calendars', () => {
  const cal = (id: string, more: Partial<Calendar> = {}): Calendar => ({ id, name: id, abbr: id.toUpperCase(), aliases: [], yearLength: 1, months: 12, ...more })
  const chain = [cal('a'), cal('b', { anchor: { calendarId: 'a', year: 100, own: 1 } }), cal('c', { anchor: { calendarId: 'b', year: 11, own: 5 } })]
  it('follows links from calendar to calendar', () => {
    expect(epochs(chain).get('b')).toBe(100)
    expect(epochs(chain).get('c')).toBe(106)
    const moved = [chain[0], { ...chain[1], anchor: { calendarId: 'a', year: 200, own: 1 } }, chain[2]]
    expect(epochs(moved).get('c')).toBe(206)
    expect([...dependents('b', chain)]).toEqual(['b', 'c'])
  })
  it('survives calendars linked in a circle', () => {
    expect(epochs([cal('a', { anchor: { calendarId: 'b', year: 1, own: 1 } }), cal('b', { anchor: { calendarId: 'a', year: 1, own: 1 } })]).size).toBe(2)
  })
  it('handles years of another length and other month counts', () => {
    const moon = [cal('a'), cal('m', { anchor: { calendarId: 'a', year: 1, own: 1 }, yearLength: 0.5, months: 6 })]
    expect(toAxis(parseDate('21 M', moon)!, moon)).toEqual({ from: 11, to: 11.5 })
    expect(parseDate('3-07 M', moon)).toBeNull()
    expect(formatAxis(11, moon, 'm')).toBe('21 M')
  })
  it('converts a date without moving it', () => {
    const d = convertDate(parseDate('16 LY', cals)!, 'kings', cals)
    expect(formatDate(d, cals)).toBe('428 RK')
    expect(toAxis(d, cals)).toEqual(toAxis(parseDate('16 LY', cals)!, cals))
  })
  it('has months of any length and name', () => {
    const own = [cal('a', { months: 3, monthDays: [10, 20, 50], monthNames: ['Thaw', 'High Sun', '霜月'] })]
    expect(toAxis(parseDate('2-2-1 A', own)!, own).from).toBeCloseTo(2 + 10 / 80, 9)
    for (const t of ['7 High Sun 12', 'High Sun 7, 12', '12-2-7']) expect(formatDate(parseDate(t, own)!, own)).toBe('7 High Sun 12 A')
    expect(formatDate(parseDate('50 霜月 12', own)!, own)).toBe('50 霜月 12 A')
    expect(parseDate('11 Thaw 12', own)).toBeNull()
    // A date stays readable when its month is shortened later.
    expect(toAxis({ calendarId: 'a', year: 1, month: 5, day: 90, precision: 'day' }, own).to).toBeCloseTo(2, 9)
  })
  it('converts a day to the same day', () => {
    expect(formatDate(convertDate(parseDate('16-03-14 LY', cals)!, 'kings', cals), cals)).toBe('428-03-14 RK')
  })
  it('keeps the others in place when one is removed', () => {
    const gap = (list: Calendar[], x: string, y: string) => epochs(list).get(x)! - epochs(list).get(y)!
    const noB = withoutCalendar('b', 'a', chain)
    expect(gap(noB, 'c', 'a')).toBe(105)
    const noA = withoutCalendar('a', 'b', chain)
    expect(noA.find((c) => c.id === 'b')!.anchor).toBeUndefined()
    expect(gap(noA, 'c', 'b')).toBe(6)
    const noBtoC = withoutCalendar('b', 'c', chain)
    expect(gap(noBtoC, 'c', 'a')).toBe(105)
  })
})

describe('the sample world', () => {
  it('only uses relations between classes that allow them', () => {
    const cls = (id: string) => classOf(world, world.entries.find((e) => e.id === id)!)!
    const wrong = world.relations.filter((r) => {
      const t = world.relationTypes.find((x) => x.id === r.typeId)!
      return !t.from.includes(cls(r.from)) || !t.to.includes(cls(r.to))
    })
    expect(wrong).toEqual([])
  })
  it('has no dangling references', () => {
    const ids = new Set(world.entries.map((e) => e.id))
    const used = [
      ...world.relations.flatMap((r) => [r.from, r.to, ...[r.start, r.end].flatMap((m) => (m && 'eventId' in m ? [m.eventId] : []))]),
      ...world.entries.flatMap((e) => e.involved ?? []),
      ...world.scenes.flatMap((s) => [...s.eventIds, s.povId, s.placeId].filter((x) => x !== undefined)),
    ]
    expect(used.filter((id) => !ids.has(id))).toEqual([])
    const folders = new Map(world.folders.map((f) => [f.id, f.typeId]))
    expect(world.entries.filter((e) => e.folderId && folders.get(e.folderId) !== e.typeId)).toEqual([])
    const types = new Set(world.types.map((t) => t.id))
    expect(world.entries.filter((e) => !isNote(e) && !types.has(e.typeId))).toEqual([])
  })
})

describe('systems together', () => {
  const event = (id: string) => datedEvents(world).find((e) => e.event.id === id)!.range.from
  it('starts a relation with its event, and moves it with the event', () => {
    const r = world.relations.find((x) => x.from === 'mara' && x.to === 'compass')!
    expect(holdsAt(r, event('bell') - 1, world)).toBe(false)
    expect(holdsAt(r, event('bell'), world)).toBe(true)
    const moved = {
      ...world,
      entries: world.entries.map((e) => (e.id === 'bell' ? { ...e, start: { ...e.start!, year: 90 } } : e)),
    }
    expect(holdsAt(r, event('bell'), moved)).toBe(false)
  })
  it('dates a scene from its events and notices a flashback', () => {
    const scenes = scenesInOrder(world, 'main')
    expect(sceneRange(scenes[0].scene, world)!.from).toBe(event('blackout'))
    expect(timeJump(scenes, 1, world)).toMatchObject({ back: true })
  })
  it('catches a character in a scene before their birth', () => {
    const scene = { ...world.scenes[0], eventIds: [], date: parseDate('460', cals)!, povId: 'mara', placeId: undefined }
    expect(castOf(scene, world).map((e) => e.id)).toContain('mara')
    expect(continuityIssues(scene, world, 'en').join()).toContain('Mara Venn is not born until')
    expect(world.scenes.flatMap((s) => continuityIssues(s, world, 'en'))).toEqual([])
  })
})

describe('migrate', () => {
  it('keeps prototype entries and adds the new systems', () => {
    const old = { entries: [{ id: 'scratch', type: 'Note', names: [{ text: 'Scratchpad', kind: 'main' }], summary: 'mine', body: null }, { id: 'x', type: 'Concept', names: [{ text: 'Mine', kind: 'main' }], summary: '', body: null }] }
    const next = migrate(old)
    expect(next.version).toBe(4)
    expect(next.entries.find((e) => e.id === 'x')).toBeTruthy()
    expect(next.entries[0].texts).toEqual({ en: { title: 'Scratchpad', summary: 'mine', body: null } })
    const ids = new Set(next.entries.map((e) => e.id))
    expect(next.relations.every((r) => ids.has(r.from) && ids.has(r.to))).toBe(true)
  })
  it('calls the free writing page Outline, unless the user has named it', () => {
    const body = { type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Mine' }] }] }
    const page = (texts: Texts) => {
      const world = blankWorld('W')
      return withOutline({ ...world, entries: [{ ...world.entries[0], texts }] }).entries[0].texts
    }
    const text = (title: string) => ({ title, summary: '', body })
    expect(page({ zh: text('草稿页') })).toEqual({ en: { title: 'Outline', summary: '', body: null }, zh: text('大纲') })
    expect(page({ en: text('Scratch page') })).toEqual({ en: text('Outline'), zh: { title: '大纲', summary: '', body: null } })
    expect(page({ zh: text('我的笔记') })).toEqual({ zh: text('我的笔记') })
    expect(page({ en: text('Outline'), zh: text('草稿页') })).toEqual({ en: text('Outline'), zh: text('草稿页') })
  })
  it('sorts a version 2 world into the new types and keeps the user’s own relations', () => {
    const old = (id: string, type: string, more = {}) => ({ id, type, names: [{ text: id, kind: 'main' }], summary: '', body: null, ...more })
    const next = migrate({
      version: 2,
      calendars: [{ id: 'a', name: 'A', abbr: 'A', aliases: [], epoch: 1 }, { id: 'b', name: 'B', abbr: 'B', aliases: [], epoch: 413 }],
      entries: [old('scratch', 'Note'), old('ann', 'Character', { groupId: 'g' }), old('guild', 'Faction'), old('ore', 'Item and material'), old('war', 'Event', { involved: ['ann'] }), old('hill', 'Place')],
      groups: [{ id: 'g', type: 'Character', name: 'Friends' }],
      relations: [{ id: '1', from: 'ann', to: 'guild', kind: 'sworn to' }, { id: '2', from: 'hill', to: 'guild', kind: 'enemy' }, { id: '3', from: 'ann', to: 'gone', kind: 'enemy' }],
      storylines: [], chapters: [], scenes: [], positions: { ann: { x: 1, y: 1 } },
    })
    expect(next.entries.map((e) => e.typeId)).toEqual(['note', 'human', 'faction', 'item', 'other-event', 'location'])
    expect(next.entries[1].folderId).toBe('g')
    expect(next.folders).toEqual([{ id: 'g', typeId: 'human', name: 'Friends' }])
    expect(next.relations.map((r) => r.id)).toEqual(['1', '2'])
    expect(next.relationTypes.find((t) => t.forward === 'sworn to')).toMatchObject({ from: ['character'], to: ['group'] })
    expect(next.relationTypes.find((t) => t.id === 'enemy')!.from).toContain('place')
    expect(toAxis(parseDate('16 B', next.calendars)!, next.calendars).from).toBe(428)
    expect(migrate(next)).toBe(next)
  })
  it('refuses a file that is not a world, or is from a later version', () => {
    expect(() => migrate({ hello: 1 })).toThrow()
    expect(() => migrate({ version: 5, entries: [] })).toThrow('newer version')
  })
})

describe('removing types', () => {
  const store = () => new CodexStore({ save: async () => {} } as unknown as Repository, lanternCoast())
  it('moves entries and folders to another type', () => {
    const s = store()
    s.deleteType(s.world.types.find((t) => t.id === 'human')!, 'deity')
    expect(s.get('mara')!.typeId).toBe('deity')
    expect(s.world.folders[0].typeId).toBe('deity')
    s.undoLast()
    expect(s.get('mara')!.typeId).toBe('human')
  })
  it('changes the relations of a removed relation type, or removes them too', () => {
    const s = store()
    const count = s.world.relations.length
    s.deleteRelationType('friend', 'sibling')
    expect(s.world.relations.find((r) => r.id === 'mara-friend-tobin')!.typeId).toBe('sibling')
    s.deleteRelationType('sibling')
    expect(s.world.relations).toHaveLength(count - 1)
  })
  it('rewrites dates when a calendar is removed, without moving anything in time', () => {
    const s = store()
    const gap = () => {
      const at = new Map(datedEvents(s.world).map((e) => [e.event.id, e.range.from]))
      return at.get('blackout')! - at.get('flood')!
    }
    const before = gap()
    s.deleteCalendar('kings', 'lamps')
    expect(s.world.calendars).toHaveLength(1)
    expect(gap()).toBe(before)
    expect(JSON.stringify(s.world)).not.toContain('"calendarId":"kings"')
  })
})

describe('the relations map', () => {
  const member = (id: string, group: string) => ({ member: id, group })
  const inner = [member('a', 'g'), member('b', 'g'), member('g', 'big'), member('c', 'big')]
  const nodes = ['a', 'b', 'c', 'x', 'y', 'z'].map((id): MapNode => ({ id, shape: 'circle', half: RADIUS })).concat(['g', 'big'].map((id) => ({ id, shape: 'region', half: 60 })))
  it('finds nested members and survives groups inside each other', () => {
    expect([...insideOf('big', inner)].sort()).toEqual(['a', 'b', 'c', 'g'])
    expect([...insideOf('g', [...inner, member('big', 'g')])].sort()).toEqual(['a', 'b', 'big', 'c'])
  })
  const styles = [regionPath, boxPath].flatMap((draw) => [0, 0.5, 1].map((amount) => ({ name: `${draw.name} at ${amount}`, draw, amount })))
  it.each(styles)('draws a region around its members and nobody else: $name', ({ draw, amount }) => {
    const at = layOut(nodes, [{ from: 'x', to: 'a' }, { from: 'y', to: 'b' }, { from: 'z', to: 'c' }], inner, {})
    const outside = ['c', 'x', 'y', 'z'].map((id) => at.get(id)!)
    const path = draw(at.get('g')!, 60, ['a', 'b'].map((id) => ({ at: at.get(id)!, hub: at.get('g')!, half: 0 })), outside, 0, amount)
    for (const id of ['a', 'b', 'g']) expect(contains(path, at.get(id)!)).toBe(true)
    for (const p of outside) expect(contains(path, p)).toBe(false)
  })
  it.each(styles)('leaves out an outsider that was dragged between members: $name', ({ draw, amount }) => {
    const [a, b, hub, out] = [{ x: -90, y: 0 }, { x: 90, y: 0 }, { x: 0, y: 80 }, { x: 0, y: 0 }]
    const path = draw(hub, 40, [{ at: a, hub, half: 0 }, { at: b, hub, half: 0 }], [out], 0, amount)
    expect([a, b, hub, out].map((p) => contains(path, p))).toEqual([true, true, true, false])
  })
  it('cuts a hole in a box for an outsider with members on every side', () => {
    const around = [{ x: 0, y: -150 }, { x: 0, y: 150 }, { x: -150, y: 0 }, { x: 150, y: 0 }]
    const path = boxPath({ x: 0, y: 230 }, 40, around.map((at) => ({ at, hub: at, half: 0 })), [{ x: 0, y: 0 }], 0)
    expect(path.match(/M/g)).toHaveLength(2)
    expect(contains(path, { x: 0, y: 0 })).toBe(false)
  })
})

/** Whether a point is inside a path, counting crossings. Rounded corners count as cut off. */
function contains(path: string, p: Point): boolean {
  let inside = false
  for (const ring of path.replace(/A\S+ \S+ 0 0 [01] /g, 'L').split('Z').filter(Boolean)) {
    const points = ring.slice(1).split('L').map((s) => s.split(' ').map(Number))
    points.forEach(([x1, y1], i) => {
      const [x2, y2] = points[(i + 1) % points.length]
      if (y1 > p.y !== y2 > p.y && p.x < ((x2 - x1) * (p.y - y1)) / (y2 - y1) + x1) inside = !inside
    })
  }
  return inside
}
