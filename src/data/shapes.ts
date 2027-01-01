import { booleanOpWithPolyTree, Clipper64, ClipType, difference, EndType, FillRule, inflatePaths, intersect, JoinType, PolyTree64, union, type Paths64 } from 'clipper2-ts'

/**
 * Areas on a map, and what can be done to them. An area is a list of rings, each a flat
 * list of coordinates: x, y, x, y… Rings around land run one way and holes the other,
 * so an area can be in several parts, each with lakes and islands of its own.
 *
 * Coordinates are kept to a tenth of a unit. The clipping works on those tenths as whole
 * numbers, so two areas that share a border share exactly the same points.
 */
export type Ring = number[]
export type Shape = Ring[]

export interface Point {
  x: number
  y: number
}

const TENTHS = 10
const RULE = FillRule.NonZero
/** Parts smaller than this are leftovers of a cut and not something anyone drew. */
const SPECK = 0.3

export const round = (n: number) => Math.round(n * TENTHS) / TENTHS
export const roundPoint = ({ x, y }: Point): Point => ({ x: round(x), y: round(y) })

const toPaths = (shape: Shape): Paths64 =>
  shape.map((ring) => {
    const path = []
    for (let i = 0; i < ring.length; i += 2) path.push({ x: Math.round(ring[i] * TENTHS), y: Math.round(ring[i + 1] * TENTHS) })
    return path
  })
const fromPaths = (paths: Paths64): Shape => paths.map((path) => path.flatMap((p) => [p.x / TENTHS, p.y / TENTHS])).filter((ring) => Math.abs(ringArea(ring)) >= SPECK)

function ringArea(ring: Ring): number {
  let sum = 0
  for (let i = 0, j = ring.length - 2; i < ring.length; j = i, i += 2) sum += ring[j] * ring[i + 1] - ring[i] * ring[j + 1]
  return sum / 2
}

export const areaOf = (shape: Shape) => Math.abs(shape.reduce((sum, ring) => sum + ringArea(ring), 0))

export const join = (...shapes: Shape[]): Shape => fromPaths(union(shapes.flatMap(toPaths), RULE))
export const cut = (from: Shape, ...by: Shape[]): Shape => (from.length && by.some((s) => s.length) ? fromPaths(difference(toPaths(from), by.flatMap(toPaths), RULE)) : from)
export const overlap = (a: Shape, b: Shape): Shape => (a.length && b.length ? fromPaths(intersect(toPaths(a), toPaths(b), RULE)) : [])
/** The same area somewhere else. */
export const shifted = (shape: Shape, by: Point): Shape => shape.map((ring) => ring.map((n, i) => round(n + (i % 2 ? by.y : by.x))))
export const box = (width: number, height: number): Shape => [[0, 0, width, 0, width, height, 0, height]]

/** What a round brush covers on its way along some points. */
export function brushed(points: Point[], radius: number): Shape {
  const path = thinned(points, Math.min(1, radius / 12)).map((p) => ({ x: Math.round(p.x * TENTHS), y: Math.round(p.y * TENTHS) }))
  return fromPaths(union(inflatePaths([path], radius * TENTHS, JoinType.Round, EndType.Round, 2, Math.max(1.5, radius * 0.025)), RULE))
}

/** A whole number and a seed to a number from -1 to 1 that is always the same. */
function hashed(x: number, y: number, seed: number): number {
  let h = Math.imul(x, 374761393) ^ Math.imul(y, 668265263) ^ Math.imul(seed, 1274126177)
  h = Math.imul(h ^ (h >>> 13), 1103515245)
  return ((h ^ (h >>> 16)) >>> 0) / 2147483647.5 - 1
}
/** Smooth noise: hills and dips about one unit wide, from -1 to 1. With `every`, it repeats after that many units. */
export function noise(x: number, y: number, seed: number, every = 0): number {
  const [i, j] = [Math.floor(x), Math.floor(y)]
  const at = (a: number, b: number) => (every ? hashed(((a % every) + every) % every, ((b % every) + every) % every, seed) : hashed(a, b, seed))
  const ease = (t: number) => t * t * (3 - 2 * t)
  const [u, v] = [ease(x - i), ease(y - j)]
  const top = at(i, j) * (1 - u) + at(i + 1, j) * u
  const bottom = at(i, j + 1) * (1 - u) + at(i + 1, j + 1) * u
  return top * (1 - v) + bottom * v
}

/** Each layer of noise is turned a different way, so that no direction stands out. */
const TURN = [[0.8, 0.6], [0.28, 0.96], [0.96, -0.28]]

/**
 * The same area with an edge like a coast: bays and headlands about as large as the brush,
 * with smaller ones on them, and smaller ones on those. Each spot of the map always pushes
 * the edge the same way, so strokes over the same spot fit together.
 */
export function natural(shape: Shape, radius: number, roughness: number): Shape {
  if (roughness <= 0 || !shape.length) return shape
  const step = Math.min(3.2, Math.max(1.2, radius / 10))
  const wide = Math.min(170, Math.max(10, radius * 1.7))
  const push = (x: number, y: number, seed: number) => {
    let sum = 0
    for (let size = wide, far = radius * 0.75 * roughness, n = 0; size > step * 1.6; size /= 1.9, far *= 0.65, n++) sum += far * noise((x * TURN[n % 3][0] - y * TURN[n % 3][1]) / size + n * 17.3, (x * TURN[n % 3][1] + y * TURN[n % 3][0]) / size - n * 9.1, seed + n)
    return sum
  }
  const paths = shape.map((ring) => {
    const path: { x: number; y: number }[] = []
    for (let i = 0, j = ring.length - 2; i < ring.length; j = i, i += 2) {
      const [ax, ay, bx, by] = [ring[j], ring[j + 1], ring[i], ring[i + 1]]
      const n = Math.max(1, Math.ceil(Math.hypot(bx - ax, by - ay) / step))
      for (let k = 1; k <= n; k++) {
        const [x, y] = [ax + ((bx - ax) * k) / n, ay + ((by - ay) * k) / n]
        path.push({ x: Math.round((x + push(x, y, 11)) * TENTHS), y: Math.round((y + push(x, y, 47)) * TENTHS) })
      }
    }
    return path
  })
  // Where the edge folded over itself, only what is of some size is an island or a lake.
  return fromPaths(union(paths, RULE)).filter((ring) => Math.abs(ringArea(ring)) > radius * radius * 0.12)
}

/** The holes in an area that are smaller than a size. */
export function pits(shape: Shape, size: number): Shape {
  const outward = Math.sign(shape.reduce((most, ring) => (Math.abs(ringArea(ring)) > Math.abs(most) ? ringArea(ring) : most), 0))
  return shape.filter((ring) => ringArea(ring) * outward < 0 && Math.abs(ringArea(ring)) < size).map((ring) => {
    const turned: Ring = []
    for (let i = ring.length - 2; i >= 0; i -= 2) turned.push(ring[i], ring[i + 1])
    return turned
  })
}
export const withoutPits = (shape: Shape, size: number): Shape => (pits(shape, size).length ? join(shape, pits(shape, size)) : shape)

/** Tells quickly, for many points, about how far inside an area each one is. Outside it is 0. */
export function depths(shape: Shape, cell: number): (p: Point) => number {
  const b = boundsOf(shape)
  const [left, top] = [Math.floor(b.left / cell) - 1, Math.floor(b.top / cell) - 1]
  const [wide, high] = [Math.ceil(b.right / cell) + 2 - left, Math.ceil(b.bottom / cell) + 2 - top]
  if (!(wide > 0 && high > 0)) return () => 0
  const rows: number[][] = Array.from({ length: high }, () => [])
  for (const ring of shape) {
    for (let i = 0, j = ring.length - 2; i < ring.length; j = i, i += 2) {
      const [ax, ay, bx, by] = [ring[j], ring[j + 1], ring[i], ring[i + 1]].map((n) => n / cell)
      for (let r = Math.ceil(Math.min(ay, by) - 0.5); r + 0.5 < Math.max(ay, by); r++) rows[r - top]?.push(ax + ((r + 0.5 - ay) * (bx - ax)) / (by - ay))
    }
  }
  const far = new Float32Array(wide * high)
  rows.forEach((xs, r) => {
    xs.sort((x, y) => x - y)
    for (let i = 0; i + 1 < xs.length; i += 2) for (let c = Math.ceil(xs[i] - 0.5); c + 0.5 < xs[i + 1]; c++) far[r * wide + c - left] = 1e6
  })
  const spread = (from: number, to: number, by: number) => {
    for (let r = from; r !== to; r += by) {
      for (let n = 1; n < wide - 1; n++) {
        const c = by > 0 ? n : wide - 1 - n
        const at = r * wide + c
        if (far[at]) far[at] = Math.min(far[at], far[at - by] + 1, far[at - by * wide] + 1, far[at - by * wide - 1] + 1.41, far[at - by * wide + 1] + 1.41)
      }
    }
  }
  spread(1, high - 1, 1)
  spread(high - 2, 0, -1)
  return ({ x, y }) => {
    const [c, r] = [Math.floor(x / cell) - left, Math.floor(y / cell) - top]
    return c < 0 || r < 0 || c >= wide || r >= high ? 0 : far[r * wide + c] * cell
  }
}

/** The area and everything within a distance of it. */
export const grown = (shape: Shape, by: number): Shape => (shape.length ? fromPaths(inflatePaths(toPaths(shape), by * TENTHS, JoinType.Round, EndType.Polygon, 2, 2)) : [])
/** Everything within a distance of the edge of an area, on both sides. */
export const rim = (shape: Shape, by: number): Shape => (shape.length ? fromPaths(union(inflatePaths(toPaths(shape), by * TENTHS, JoinType.Round, EndType.Joined, 2, 2), RULE)) : [])

/** The outline of an area as lines, without the parts that lie in another area. Each line is x, y, x, y… */
export function outlineOutside(shape: Shape, other: Shape): number[][] {
  if (!shape.length) return []
  const clip = new Clipper64()
  clip.addOpenSubject(toPaths(shape).map((path) => [...path, path[0]]))
  clip.addClip(toPaths(other))
  const lines: Paths64 = []
  clip.execute(ClipType.Difference, RULE, [], lines)
  return lines.map((path) => path.flatMap((p) => [p.x / TENTHS, p.y / TENTHS]))
}

function crossings(ring: Ring, { x, y }: Point): boolean {
  let inside = false
  for (let i = 0, j = ring.length - 2; i < ring.length; j = i, i += 2) {
    const [ax, ay, bx, by] = [ring[i], ring[i + 1], ring[j], ring[j + 1]]
    if (ay > y !== by > y && x < ((bx - ax) * (y - ay)) / (by - ay) + ax) inside = !inside
  }
  return inside
}

export const holds = (shape: Shape, p: Point): boolean => shape.reduce((inside, ring) => inside !== crossings(ring, p), false)

/** The parts of an area that don't touch, each with its own holes. */
export function parts(shape: Shape): Shape[] {
  const tree = new PolyTree64()
  booleanOpWithPolyTree(ClipType.Union, toPaths(shape), null, tree, RULE)
  const found: Shape[] = []
  const visit = (node: PolyTree64) => {
    for (let i = 0; i < node.count; i++) {
      const land = node.child(i) as PolyTree64
      const holes: Paths64 = []
      for (let j = 0; j < land.count; j++) {
        const hole = land.child(j) as PolyTree64
        if (hole.poly) holes.push(hole.poly)
        visit(hole)
      }
      if (land.poly) found.push(fromPaths([land.poly, ...holes]))
    }
  }
  visit(tree)
  return found.filter((s) => s.length)
}

/** The one part around a point. */
export const partAt = (shape: Shape, p: Point): Shape => parts(shape).find((s) => holds(s, p)) ?? []

/**
 * Splits an area among the shapes around it, so that each gets what is nearest to it, with
 * natural borders between them. A part that is close to none of them goes to the nearest
 * one as a whole.
 */
export function shared(area: Shape, among: Shape[]): Shape[] {
  const REACH = 12
  const got: Shape[][] = among.map(() => [])
  for (const part of parts(area)) {
    // Worked out a little past the edges, so that only the lines between two of them show.
    const arena = grown(part, REACH)
    const taken = among.map((shape) => [overlap(arena, shape)])
    const near = taken.flatMap(([side], i) => (side.length ? [i] : []))
    if (near.length < 2) {
      const far = near.length ? [] : among.map((shape) => distanceBetween(part, shape))
      got[near[0] ?? far.indexOf(Math.min(...far))].push(part)
      continue
    }
    const b = boundsOf(part)
    const step = Math.max(5, (b.right - b.left) / 80, (b.bottom - b.top) / 80)
    // Each one spreads out from its own side, a little at a time, until they meet. They take turns at going first, so that none creeps ahead.
    let rest = cut(arena, ...taken.flat())
    let fronts = taken.map(([side]) => side)
    const turns = [...near]
    while (rest.length && fronts.some((front) => front.length)) {
      const next: Shape[] = among.map(() => [])
      for (const i of turns) {
        next[i] = overlap(rest, grown(fronts[i], step))
        if (!next[i].length) continue
        taken[i].push(next[i])
        rest = cut(rest, next[i])
      }
      turns.reverse()
      fronts = next
    }
    // One line after another, each around all that came before, so that nothing is left between them.
    let left = part
    const before: Shape[] = []
    for (const i of near.slice(0, -1)) {
      before.push(...taken[i])
      const side = natural(grown(grown(join(...before), step * 1.5), -step * 1.5), 16, 0.6)
      got[i].push(overlap(left, side))
      left = cut(left, side)
    }
    got[near.at(-1)!].push(left)
  }
  return got.map((shapes) => join(...shapes))
}
function distanceBetween(a: Shape, b: Shape): number {
  let least = Infinity
  for (const ring of a) for (let i = 0; i < ring.length; i += 2) least = Math.min(least, edgeDistance(b, { x: ring[i], y: ring[i + 1] }))
  return least
}

export interface Bounds {
  left: number
  top: number
  right: number
  bottom: number
}

export function boundsOf(shape: Shape): Bounds {
  const b = { left: Infinity, top: Infinity, right: -Infinity, bottom: -Infinity }
  for (const ring of shape) {
    for (let i = 0; i < ring.length; i += 2) {
      b.left = Math.min(b.left, ring[i])
      b.right = Math.max(b.right, ring[i])
      b.top = Math.min(b.top, ring[i + 1])
      b.bottom = Math.max(b.bottom, ring[i + 1])
    }
  }
  return b
}

function edgeDistance(shape: Shape, p: Point): number {
  let least = Infinity
  for (const ring of shape) {
    for (let i = 0, j = ring.length - 2; i < ring.length; j = i, i += 2) least = Math.min(least, segmentDistance(p, { x: ring[j], y: ring[j + 1] }, { x: ring[i], y: ring[i + 1] }))
  }
  return least
}

/** The centre of an area's largest part, or the best spot inside it when it bends around its own centre. */
export function centreOf(shape: Shape): Point | null {
  const main = parts(shape).reduce((a, b) => (areaOf(b) > areaOf(a) ? b : a), [])
  let [x, y, sum] = [0, 0, 0]
  for (const ring of main) {
    for (let i = 0, j = ring.length - 2; i < ring.length; j = i, i += 2) {
      const twice = ring[j] * ring[i + 1] - ring[i] * ring[j + 1]
      x += (ring[j] + ring[i]) * twice
      y += (ring[j + 1] + ring[i + 1]) * twice
      sum += twice * 3
    }
  }
  const centre = { x: x / sum, y: y / sum }
  return sum && holds(main, centre) ? centre : middleOf(main)
}

/** Where a name fits best: near the middle of the largest part, away from its edges and from what else stands there. */
export function middleOf(shape: Shape, others: Point[] = []): Point | null {
  if (!shape.length) return null
  const main = parts(shape).reduce((a, b) => (areaOf(b) > areaOf(a) ? b : a), [])
  if (!main.length) return null
  const b = boundsOf(main)
  const centre = { x: (b.left + b.right) / 2, y: (b.top + b.bottom) / 2 }
  let best: Point | null = null
  let most = -Infinity
  const STEPS = 14
  for (let i = 0; i <= STEPS; i++) {
    for (let j = 0; j <= STEPS; j++) {
      const p = { x: b.left + ((b.right - b.left) * (i + 0.5)) / (STEPS + 1), y: b.top + ((b.bottom - b.top) * (j + 0.5)) / (STEPS + 1) }
      if (!holds(main, p)) continue
      // A name is wider than it is high, so something beside it is in the way sooner than something above.
      const free = others.reduce((least, o) => Math.min(least, Math.hypot((o.x - p.x) / 2.5, o.y - p.y) * 1.6), Infinity)
      const room = Math.min(edgeDistance(main, p), free) - 0.12 * Math.hypot(p.x - centre.x, p.y - centre.y)
      if (room > most) [best, most] = [p, room]
    }
  }
  return best ?? { x: main[0][0], y: main[0][1] }
}

export const toPath = (shape: Shape): string => shape.map((ring) => `M${ring.join(' ')}Z`).join('')

// Lines

export function segmentDistance(p: Point, a: Point, b: Point): number {
  const [dx, dy] = [b.x - a.x, b.y - a.y]
  const along = Math.min(1, Math.max(0, ((p.x - a.x) * dx + (p.y - a.y) * dy) / (dx * dx + dy * dy || 1)))
  return Math.hypot(p.x - a.x - along * dx, p.y - a.y - along * dy)
}

/** A line with only the points that shape it. Those that `keep` picks always stay. */
export function thinned<T extends Point>(points: T[], tolerance: number, keep: (p: T) => boolean = () => false): T[] {
  if (points.length < 3) return points
  const stays = new Set([0, points.length - 1])
  points.forEach((p, i) => keep(p) && stays.add(i))
  const fixed = [...stays].sort((a, b) => a - b)
  const open = fixed.slice(1).map((end, i): [number, number] => [fixed[i], end])
  while (open.length) {
    const [from, to] = open.pop()!
    let far = tolerance
    let at = -1
    for (let i = from + 1; i < to; i++) {
      const d = segmentDistance(points[i], points[from], points[to])
      if (d > far) [far, at] = [d, i]
    }
    if (at < 0) continue
    stays.add(at)
    open.push([from, at], [at, to])
  }
  return points.filter((_, i) => stays.has(i))
}

export type Curve = [from: Point, c1: Point, c2: Point, to: Point]

/** One smooth curve through every point. */
export function curves(points: Point[]): Curve[] {
  return points.slice(1).map((to, i) => {
    const from = points[i]
    const before = points[i - 1] ?? from
    const after = points[i + 2] ?? to
    // Handles as long as their own piece allows, so that the curve can't loop between two close points.
    const length = Math.hypot(to.x - from.x, to.y - from.y)
    const handle = (a: Point, b: Point, sign: number, at: Point): Point => {
      const d = Math.hypot(b.x - a.x, b.y - a.y) || 1
      return { x: at.x + (sign * (b.x - a.x) * length) / d / 3, y: at.y + (sign * (b.y - a.y) * length) / d / 3 }
    }
    return [from, handle(before, to, 1, from), handle(from, after, -1, to), to]
  })
}

export function curvePath(points: Point[]): string {
  if (!points.length) return ''
  const at = (p: Point) => `${round(p.x)} ${round(p.y)}`
  return `M${at(points[0])}${curves(points).map(([, a, b, to]) => `C${at(a)} ${at(b)} ${at(to)}`).join('')}`
}

export function curveLength(points: Point[]): number {
  const STEPS = 8
  let length = 0
  for (const [a, b, c, d] of curves(points)) {
    let last = a
    for (let i = 1; i <= STEPS; i++) {
      const t = i / STEPS
      const [p, q, r, s] = [(1 - t) ** 3, 3 * (1 - t) ** 2 * t, 3 * (1 - t) * t ** 2, t ** 3]
      const next = { x: p * a.x + q * b.x + r * c.x + s * d.x, y: p * a.y + q * b.y + r * c.y + s * d.y }
      length += Math.hypot(next.x - last.x, next.y - last.y)
      last = next
    }
  }
  return length
}
