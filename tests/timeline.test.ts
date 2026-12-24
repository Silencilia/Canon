import { describe, expect, it } from 'vitest'
import { parseDate } from '../src/data/dates'
import { eventTime } from '../src/data/derive'
import { sampleWorld } from '../src/data/sample'
import { bandOf, extentOf } from '../src/ui/EventMark'

const world = sampleWorld()
const date = (text: string) => parseDate(text, world.calendars)!
const event = world.entries.find((e) => e.id === 'bell')!
/** An event drawn with 1000 pixels to a year, or fewer, counted from 100 RK. */
const draw = (start: string, end?: string, perYear = 1000) =>
  extentOf(eventTime({ ...event, start: date(start), end: end ? date(end) : undefined }, world)!, (axis) => (axis - 100) * perYear)

describe('events on a timeline', () => {
  it('draws a day as one solid dot, however close the view', () => {
    const day = draw('100-01-02', undefined, 36500)
    expect(day).toMatchObject({ size: 0, lasting: false, rough: [false, false] })
    expect(day.maybe).toBeUndefined()
    expect(day.start).toBeCloseTo(150)
  })
  it('shows how loosely a moment is dated once there is room for it', () => {
    expect(draw('100')).toMatchObject({ start: 500, size: 0, rough: [true, false], maybe: { start: 0, size: 1000 } })
    expect(draw('100', undefined, 10).rough[0]).toBe(false)
    expect(draw('c. 100', undefined, 10).rough[0]).toBe(true)
  })
  it('gives something lasting its true length, and its band the same', () => {
    const war = draw('100', '103', 100)
    expect(war).toMatchObject({ start: 0, size: 400, lasting: true })
    expect(bandOf(war)).toEqual({ start: 0, size: 400 })
  })
  it('treats an end on the same day as a moment', () => {
    expect(draw('100-01-02', '100-01-02').lasting).toBe(false)
    expect(draw('100-01-02', '100-01-03').lasting).toBe(true)
  })
})
