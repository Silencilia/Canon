import { contours } from 'd3-contour'
import { forceCollide, forceLink, forceManyBody, forceSimulation, forceX, forceY, type SimulationLinkDatum, type SimulationNodeDatum } from 'd3-force'

export type Point = { x: number; y: number }

/** An entry on the map. Groups are drawn as regions, with their name as the node. */
export interface MapNode {
  id: string
  shape: 'circle' | 'diamond' | 'region'
  /** Half the width of a group's name. */
  half: number
}

export interface Membership {
  member: string
  group: string
}

export const RADIUS = 19
type Node = SimulationNodeDatum & MapNode

/** Everything inside a group, however deeply nested, without the group itself. */
export function insideOf(group: string, memberships: Membership[]): Set<string> {
  const found = new Set<string>()
  const visit = (id: string) => {
    for (const m of memberships) {
      if (m.group === id && m.member !== group && !found.has(m.member)) {
        found.add(m.member)
        visit(m.member)
      }
    }
  }
  visit(group)
  return found
}

/**
 * Places every related entry, whatever year is showing, so that nothing jumps
 * about as the year changes. Members gather around their group's name and
 * everything else is pushed clear of it. Dragged entries stay where they were put.
 */
export function layOut(nodes: MapNode[], links: { from: string; to: string }[], memberships: Membership[], fixed: Record<string, Point>): Map<string, Point> {
  const sim: Node[] = nodes.map((n) => (fixed[n.id] ? { ...n, fx: fixed[n.id].x, fy: fixed[n.id].y } : { ...n }))
  const groups = sim.filter((n) => n.shape === 'region').map((g) => ({ node: g, inside: insideOf(g.id, memberships) }))

  /** Pushes whatever does not belong to a group out of the room its members take. */
  const clearRegions = (alpha: number) => {
    for (const { node: g, inside } of groups) {
      if (!inside.size) continue
      const members = sim.filter((n) => n === g || inside.has(n.id))
      const cx = members.reduce((s, n) => s + n.x!, 0) / members.length
      const cy = members.reduce((s, n) => s + n.y!, 0) / members.length
      const room = Math.max(...members.map((n) => Math.hypot(n.x! - cx, n.y! - cy))) + 85
      for (const n of sim) {
        if (n === g || inside.has(n.id) || (n.shape === 'region' && insideOf(n.id, memberships).has(g.id))) continue
        // Two groups with a shared member have to be able to touch.
        const shares = groups.find((x) => x.node === n)?.inside
        const near = shares && [...shares].some((id) => inside.has(id)) ? room * 0.75 : room
        const dx = n.x! - cx || 1
        const dy = n.y! - cy
        const d = Math.hypot(dx, dy)
        if (d >= near) continue
        const push = ((near - d) / d) * 0.45 * Math.max(alpha, 0.15)
        n.vx! += dx * push
        n.vy! += dy * push
      }
    }
  }

  /** Keeps nodes off the names of groups, which are much wider than they are tall. */
  const clearNames = () => {
    for (const { node: g } of groups) {
      for (const n of sim) {
        if (n === g) continue
        const dx = n.x! - g.x!
        const dy = n.y! - g.y!
        const room = g.half + (n.shape === 'region' ? n.half : 46)
        const height = n.shape === 'region' ? 74 : dy < 0 ? 66 : 48
        if (Math.abs(dx) >= room || Math.abs(dy) >= height) continue
        const push = (height - Math.abs(dy)) * 0.3 * (dy < 0 ? -1 : 1)
        n.vy! += push
        g.vy! -= push * 0.6
      }
    }
  }

  const wide = (l: SimulationLinkDatum<Node>) => ((l.source as Node).shape === 'region' ? 130 : 84)
  forceSimulation(sim)
    .force('members', forceLink<Node, SimulationLinkDatum<Node>>(memberships.map((m) => ({ source: m.member, target: m.group }))).id((n) => n.id).distance(wide).strength(0.75))
    .force('links', forceLink<Node, SimulationLinkDatum<Node>>(links.map((l) => ({ source: l.from, target: l.to }))).id((n) => n.id).distance(170).strength(0.07))
    .force('charge', forceManyBody().strength(-520).distanceMax(500))
    .force('collide', forceCollide<Node>((n) => (n.shape === 'region' ? Math.max(46, n.half * 0.7) : 48)))
    .force('x', forceX(0).strength(0.035))
    .force('y', forceY(0).strength(0.07))
    .force('regions', clearRegions)
    .force('names', clearNames)
    .stop()
    .tick(420)
  return new Map(sim.map((n) => [n.id, { x: n.x ?? 0, y: n.y ?? 0 }]))
}

const CELL = 7
const OUT = -1000

/** Distance from a point to the line between two others. */
function toSegment(px: number, py: number, a: Point, b: Point): number {
  const dx = b.x - a.x
  const dy = b.y - a.y
  const t = Math.max(0, Math.min(1, ((px - a.x) * dx + (py - a.y) * dy) / (dx * dx + dy * dy || 1)))
  return Math.hypot(px - a.x - t * dx, py - a.y - t * dy)
}

/**
 * The outline of a group: a soft shape that flows around its name and members and
 * bends away from anything that is not a member, so being inside always means
 * belonging. `depth` is how many groups are nested in it, which widens the edge.
 */
export function regionPath(label: Point, half: number, members: { at: Point; hub: Point; half: number }[], outsiders: Point[], depth: number): string {
  const grow = 13 * depth
  const pad = 70 + grow
  const xs = [label.x - half, label.x + half, ...members.flatMap((m) => [m.at.x - m.half, m.at.x + m.half])]
  const ys = [label.y, ...members.map((m) => m.at.y)]
  const left = Math.min(...xs) - pad
  const top = Math.min(...ys) - pad
  const width = Math.ceil((Math.max(...xs) + pad - left) / CELL)
  const height = Math.ceil((Math.max(...ys) + pad - top) / CELL)
  const ends = [{ x: label.x - half, y: label.y }, { x: label.x + half, y: label.y }]
  const values = new Array<number>(width * height)
  for (let row = 0; row < height; row++) {
    for (let col = 0; col < width; col++) {
      const x = left + (col + 0.5) * CELL
      const y = top + (row + 0.5) * CELL
      // Adding up exponentials gives the smallest distance, but with rounded joins.
      let sum = Math.exp(-(toSegment(x, y, ends[0], ends[1]) - 27 - grow) / 10)
      for (const { at, hub, half: wide } of members) {
        // Names sit under their node, so there is a little more room below.
        const node = Math.hypot(Math.max(0, Math.abs(x - at.x) - wide), (y - at.y - 7) * 0.92) - 44 - grow
        sum += Math.exp(-node / 10) + Math.exp(-(toSegment(x, y, at, hub) - 32 - grow) / 10)
      }
      let value = Math.max(OUT, 10 * Math.log(sum || 1e-40))
      for (const o of outsiders) value = Math.min(value, Math.hypot(x - o.x, y - o.y - 5) - 34)
      values[row * width + col] = value
    }
  }
  const [shape] = contours().size([width, height]).thresholds([0])(values)
  return shape.coordinates
    .flat()
    .map((ring) => `M${ring.map(([x, y]) => `${(left + x * CELL).toFixed(1)} ${(top + y * CELL).toFixed(1)}`).join('L')}Z`)
    .join('')
}

export interface Bounds {
  left: number
  top: number
  right: number
  bottom: number
}

export const boundsBetween = (a: Point, b: Point): Bounds => ({
  left: Math.min(a.x, b.x),
  top: Math.min(a.y, b.y),
  right: Math.max(a.x, b.x),
  bottom: Math.max(a.y, b.y),
})

/** The room a node takes, without the name under it. */
const boundsOf = (p: Point, node: MapNode): Bounds => {
  const [w, h] = node.shape === 'region' ? [node.half, 13] : node.shape === 'diamond' ? [RADIUS * 1.25, RADIUS * 1.25] : [RADIUS, RADIUS]
  return { left: p.x - w, top: p.y - h, right: p.x + w, bottom: p.y + h }
}

/**
 * What a selection box picks, the way drawing programs do it. Dragged to the
 * right it takes only what lies fully inside; dragged to the left it takes
 * everything it touches. A group lies inside once its name and members do, and
 * is touched at its name, so that members can be picked without their group.
 */
export function boxSelect(start: Point, end: Point, nodes: MapNode[], at: (id: string) => Point, memberships: Membership[]): string[] {
  const box = boundsBetween(start, end)
  const touches = (b: Bounds) => b.left <= box.right && b.right >= box.left && b.top <= box.bottom && b.bottom >= box.top
  const holds = (b: Bounds) => b.left >= box.left && b.right <= box.right && b.top >= box.top && b.bottom <= box.bottom
  const shown = new Map(nodes.map((n) => [n.id, n]))
  return nodes
    .filter((n) => {
      if (end.x < start.x) return touches(boundsOf(at(n.id), n))
      const all = [n.id, ...(n.shape === 'region' ? insideOf(n.id, memberships) : [])]
      return all.every((id) => !shown.has(id) || holds(boundsOf(at(id), shown.get(id)!)))
    })
    .map((n) => n.id)
}
