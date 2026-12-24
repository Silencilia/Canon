import { describe, expect, it } from 'vitest'
import { boxSelect, type MapNode } from '../src/ui/mapLayout'

const nodes: MapNode[] = [
  { id: 'mara', shape: 'circle', half: 19 },
  { id: 'tobin', shape: 'circle', half: 19 },
  { id: 'order', shape: 'region', half: 60 },
]
const places = { mara: { x: 0, y: 0 }, tobin: { x: 100, y: 0 }, order: { x: 100, y: 100 } }
const at = (id: string) => places[id as keyof typeof places]
const inside = [{ member: 'tobin', group: 'order' }]
const select = (x: number, y: number, X: number, Y: number) => boxSelect({ x, y }, { x: X, y: Y }, nodes, at, inside)

describe('the selection box', () => {
  it('takes only what is fully inside when dragged to the right', () => {
    expect(select(-30, -30, 100, 30)).toEqual(['mara'])
  })
  it('takes everything it touches when dragged to the left', () => {
    expect(select(100, 30, 10, -30)).toEqual(['mara', 'tobin'])
  })
  it('works the same upwards and downwards', () => {
    expect(select(-30, 30, 100, -30)).toEqual(['mara'])
  })
  it('takes a group only with all of its members, or by its name', () => {
    expect(select(30, 80, 170, 120)).toEqual([])
    expect(select(30, -30, 170, 120)).toEqual(['tobin', 'order'])
    expect(select(110, 105, 90, 95)).toEqual(['order'])
  })
})
