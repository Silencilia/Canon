import { curveLength, curves, holds, roundPoint, segmentDistance, type Curve, type Point, type Shape } from './shapes'

/**
 * The roads of a map are one network: points, and the links between them. A road that is
 * drawn over another meets it there, so there are no loose crossings. What is erased is
 * taken out of the network, and the rest stays joined.
 */
export interface RoadNode extends Point {
  /** Short, and only unique on its own map. */
  id: string
  /** A point that is tied to a place moves with it. */
  placeId?: string
}
export type RoadLink = [from: string, to: string]
export interface RoadNet {
  nodes: RoadNode[]
  links: RoadLink[]
}
/** A point on its way to becoming part of the network. */
export interface RoadPoint extends Point {
  placeId?: string
}

export const NO_ROADS: RoadNet = { nodes: [], links: [] }

const distance = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y)
const freshId = (nodes: RoadNode[]) => String(nodes.reduce((most, n) => Math.max(most, Number(n.id) || 0), 0) + 1)
const sameLink = ([a, b]: RoadLink, [c, d]: RoadLink) => (a === c && b === d) || (a === d && b === c)
export const linkId = ([a, b]: RoadLink) => (a < b ? `${a}|${b}` : `${b}|${a}`)

/** One link as it is drawn. */
export interface Piece {
  link: RoadLink
  from: RoadNode
  to: RoadNode
  curve: Curve
}

/** At a junction the two straightest links are one road that runs through, and the others end there. */
function findPieces(net: RoadNet): Piece[] {
  const node = new Map(net.nodes.map((n) => [n.id, n]))
  const around = new Map<string, number[]>()
  net.links.forEach((link, i) => link.forEach((id) => around.set(id, [...(around.get(id) ?? []), i])))
  const other = (i: number, id: string) => net.links[i][net.links[i][0] === id ? 1 : 0]
  const onward = new Map<string, number>()
  for (const [id, links] of around) {
    const at = node.get(id)!
    const away = links.map((i) => {
      const to = node.get(other(i, id))!
      const d = distance(at, to) || 1
      return { x: (to.x - at.x) / d, y: (to.y - at.y) / d }
    })
    const pairs = links.flatMap((a, i) => links.slice(i + 1).map((b, j) => ({ a, b, bend: away[i].x * away[i + j + 1].x + away[i].y * away[i + j + 1].y })))
    for (const { a, b, bend } of pairs.sort((x, y) => x.bend - y.bend)) {
      if ((links.length > 2 && bend > -0.5) || onward.has(`${id} ${a}`) || onward.has(`${id} ${b}`)) continue
      onward.set(`${id} ${a}`, b).set(`${id} ${b}`, a)
    }
  }
  const seen = new Set<number>()
  return net.links.flatMap((link, first) => {
    if (seen.has(first)) return []
    // Back to where this road starts, and then along all of it.
    let [at, i] = [link[0], first]
    for (let back = onward.get(`${at} ${i}`); back !== undefined && back !== first; back = onward.get(`${at} ${i}`)) [i, at] = [back, other(back, at)]
    const line = [node.get(at)!]
    const links: number[] = []
    for (let next: number | undefined = i; next !== undefined && !seen.has(next); next = onward.get(`${at} ${next}`)) {
      seen.add(next)
      links.push(next)
      at = other(next, at)
      line.push(node.get(at)!)
    }
    return curves(line).map((curve, n) => ({ link: net.links[links[n]], from: line[n], to: line[n + 1], curve }))
  })
}
const known = new WeakMap<RoadNet, Piece[]>()
export function piecesOf(net: RoadNet): Piece[] {
  if (!known.has(net)) known.set(net, findPieces(net))
  return known.get(net)!
}

const STEPS = 16
function pointOn([a, b, c, d]: Curve, t: number): Point {
  const u = 1 - t
  const [p, q, r, s] = [u ** 3, 3 * u * u * t, 3 * u * t * t, t ** 3]
  return { x: p * a.x + q * b.x + r * c.x + s * d.x, y: p * a.y + q * b.y + r * c.y + s * d.y }
}
const walk = (curve: Curve, steps = STEPS): Point[] => Array.from({ length: steps + 1 }, (_, i) => pointOn(curve, i / steps))

/** The closest spot on any road. */
export function nearestRoad(net: RoadNet, p: Point, within: number, skip: (link: RoadLink) => boolean = () => false): { piece: Piece; at: Point } | null {
  let best: { piece: Piece; at: Point } | null = null
  let least = within
  for (const piece of piecesOf(net)) {
    if (skip(piece.link)) continue
    const line = walk(piece.curve)
    for (let i = 1; i < line.length; i++) {
      const [a, b] = [line[i - 1], line[i]]
      const d = segmentDistance(p, a, b)
      if (d > least) continue
      const long = distance(a, b) || 1
      const along = Math.min(1, Math.max(0, ((p.x - a.x) * (b.x - a.x) + (p.y - a.y) * (b.y - a.y)) / long ** 2))
      least = d
      best = { piece, at: { x: a.x + along * (b.x - a.x), y: a.y + along * (b.y - a.y) } }
    }
  }
  return best
}

const nearestNode = (nodes: RoadNode[], p: Point, within: number) => nodes.reduce<RoadNode | undefined>((best, n) => (distance(n, p) <= (best ? distance(best, p) : within) ? n : best), undefined)

/** Puts a new point in a link. */
export function split(net: RoadNet, link: RoadLink, at: RoadPoint, id = freshId(net.nodes)): { net: RoadNet; id: string } {
  const node: RoadNode = { id, ...roundPoint(at), ...(at.placeId && { placeId: at.placeId }) }
  return { id, net: { nodes: [...net.nodes, node], links: net.links.flatMap((l): RoadLink[] => (l === link ? [[l[0], id], [id, l[1]]] : [l])) } }
}

const connect = (net: RoadNet, a: string, b: string): RoadNet => (a === b || net.links.some((l) => sameLink(l, [a, b])) ? net : { ...net, links: [...net.links, [a, b]] })

/** Without the points that no road reaches any more. */
function tidy(net: RoadNet): RoadNet {
  const used = new Set(net.links.flat())
  return net.nodes.every((n) => used.has(n.id)) ? net : { ...net, nodes: net.nodes.filter((n) => used.has(n.id)) }
}

function crossing(a: Point, b: Point, c: Point, d: Point): Point | null {
  const [rx, ry, sx, sy] = [b.x - a.x, b.y - a.y, d.x - c.x, d.y - c.y]
  const turn = rx * sy - ry * sx
  if (!turn) return null
  const t = ((c.x - a.x) * sy - (c.y - a.y) * sx) / turn
  const u = ((c.x - a.x) * ry - (c.y - a.y) * rx) / turn
  return t >= 0 && t <= 1 && u >= 0 && u <= 1 ? { x: a.x + t * rx, y: a.y + t * ry } : null
}

/** Adds a road, which joins every other one it touches or crosses. `reach` is how close counts as touching. */
export function addRoad(net: RoadNet, line: RoadPoint[], reach: number): RoadNet {
  const points = line.filter((p, i) => !i || distance(p, line[i - 1]) > 0.5)
  if (points.length < 2) return net
  let now = net
  const own: RoadNode[] = []
  const add = (p: RoadPoint) => {
    const node = { ...p, ...roundPoint(p), id: freshId([...now.nodes, ...own]) }
    own.push(node)
    return node.id
  }
  const ids = points.map((p, i) => {
    if (p.placeId) {
      const there = [...now.nodes, ...own].find((n) => n.placeId === p.placeId)
      if (there) return there.id
    } else {
      if (i === points.length - 1 && i > 2 && distance(p, points[0]) <= reach) return null
      const node = nearestNode(now.nodes, p, reach)
      if (node) return node.id
    }
    const road = nearestRoad(now, p, reach)
    if (!road) return add(p)
    const made = split(now, road.piece.link, p.placeId ? p : road.at, freshId([...now.nodes, ...own]))
    now = made.net
    return made.id
  }).map((id, _, all) => id ?? all[0]!)
  now = { ...now, nodes: [...now.nodes, ...own] }

  const at = (id: string) => now.nodes.find((n) => n.id === id)!
  const path = ids.filter((id, i) => id !== ids[i - 1])
  curves(path.map(at)).forEach((curve, i) => {
    let from = path[i]
    const to = path[i + 1]
    // Something is already there, so this follows it.
    if (now.links.some((l) => sameLink(l, [from, to]))) return
    const steps = walk(curve)
    for (let s = 1; s < steps.length; s++) {
      const met = piecesOf(now).flatMap((piece) => {
        const other = walk(piece.curve)
        return other.slice(1).flatMap((q, j) => {
          const x = crossing(steps[s - 1], steps[s], other[j], q)
          return x && distance(x, at(from)) > reach / 2 && distance(x, at(to)) > reach / 2 ? [{ x, piece }] : []
        })
      }).sort((a, b) => distance(a.x, steps[s - 1]) - distance(b.x, steps[s - 1]))[0]
      if (!met) continue
      const ends = nearestNode([met.piece.from, met.piece.to], met.x, reach / 2)
      let id = ends?.id
      if (!id) ({ net: now, id } = split(now, met.piece.link, met.x))
      now = connect(now, from, id)
      from = id
    }
    now = connect(now, from, to)
  })
  return tidy(now)
}

/** The first maps had a list of separate roads. */
export const networkFrom = (roads: { points: RoadPoint[] }[]): RoadNet => roads.reduce((net, r) => addRoad(net, r.points, 8), NO_ROADS)

/** Takes out everything inside an area. A road that leads into it now ends at its edge. */
export function eraseRoads(net: RoadNet, area: Shape): RoadNet {
  let nodes = net.nodes
  const links = piecesOf(net).flatMap(({ link, from, to, curve }): RoadLink[] => {
    const line = walk(curve, Math.max(STEPS, Math.ceil(curveLength([from, to]) / 4)))
    const free = line.map((p) => !holds(area, p))
    if (free.every(Boolean)) return [link]
    const kept: RoadLink[] = []
    const node = (i: number) => {
      if (i === 0) return from.id
      if (i === line.length - 1) return to.id
      const id = freshId(nodes)
      nodes = [...nodes, { id, ...roundPoint(line[i]) }]
      return id
    }
    for (let i = 0; i < line.length; i++) {
      if (!free[i]) continue
      const start = i
      while (free[i + 1]) i++
      // A crumb of road is not worth keeping.
      if (distance(line[start], line[i]) > 3) kept.push([node(start), node(i)])
    }
    return kept
  })
  return links.length === net.links.length && links.every((l, i) => l === piecesOf(net)[i].link) ? net : tidy({ nodes, links })
}

export const removeLinks = (net: RoadNet, gone: RoadLink[]): RoadNet => tidy({ ...net, links: net.links.filter((l) => !gone.includes(l)) })
/** Takes out a point and the roads that lead to it from the points beside it. */
export const removeNode = (net: RoadNet, id: string): RoadNet => removeLinks(net, net.links.filter((l) => l.includes(id)))

/** Moves a point. Moved onto a place, another point or a road, it joins it. */
export function moveNode(net: RoadNet, id: string, to: RoadPoint, reach: number): RoadNet {
  const others = net.nodes.filter((n) => n.id !== id)
  let now = net
  let target = to.placeId ? others.find((n) => n.placeId === to.placeId)?.id : nearestNode(others, to, reach)?.id
  if (!target && !to.placeId) {
    const road = nearestRoad(net, to, reach, (l) => l.includes(id))
    if (road) ({ net: now, id: target } = split(net, road.piece.link, road.at))
  }
  if (!target) return { ...net, nodes: net.nodes.map((n) => (n.id === id ? { id, ...roundPoint(to), ...(to.placeId && { placeId: to.placeId }) } : n)) }
  let joined: RoadNet = { nodes: now.nodes.filter((n) => n.id !== id), links: [] }
  for (const [a, b] of now.links) joined = connect(joined, a === id ? target : a, b === id ? target : b)
  return tidy(joined)
}

/** Ties a place to a road that passes close by, so that the road leads through it. */
export function joinPlace(net: RoadNet, place: Point & { id: string }, reach: number): RoadNet {
  const own = net.nodes.find((n) => n.placeId === place.id)
  const beside = new Set(net.links.filter((l) => own && l.includes(own.id)).flat())
  let now = net
  let target = nearestNode(net.nodes.filter((n) => !n.placeId && !beside.has(n.id)), place, reach)?.id
  if (!target) {
    const road = nearestRoad(net, place, reach, (l) => !!own && l.includes(own.id))
    if (!road) return net
    const end = [road.piece.from, road.piece.to].find((n) => distance(n, road.at) < 1)
    // The road ends or turns at another place here, which is as close as it gets.
    if (end) return net
    ;({ net: now, id: target } = split(net, road.piece.link, road.at))
  }
  if (!own) return { ...now, nodes: now.nodes.map((n) => (n.id === target ? { id: n.id, ...roundPoint(place), placeId: place.id } : n)) }
  let joined: RoadNet = { nodes: now.nodes.filter((n) => n.id !== target), links: [] }
  for (const [a, b] of now.links) joined = connect(joined, a === target ? own.id : a, b === target ? own.id : b)
  return tidy(joined)
}

/** The road from one junction, end or place to the next that a link is a part of. */
export function stretchOf(net: RoadNet, link: RoadLink): Piece[] {
  const pieces = piecesOf(net)
  const found = new Set(pieces.filter((p) => p.link === link))
  for (let grew = true; grew; ) {
    grew = false
    for (const id of new Set([...found].flatMap((p) => p.link))) {
      const here = pieces.filter((p) => p.link.includes(id))
      if (here.length !== 2 || net.nodes.find((n) => n.id === id)!.placeId || here.every((p) => found.has(p))) continue
      here.forEach((p) => found.add(p))
      grew = true
    }
  }
  return [...found]
}

/** Everything that can be reached by road from a link. */
export function networkOf(net: RoadNet, link: RoadLink): { nodes: RoadNode[]; pieces: Piece[] } {
  const reached = new Set<string>(link)
  for (let before = 0; before < reached.size; ) {
    before = reached.size
    for (const [a, b] of net.links) if (reached.has(a) !== reached.has(b)) reached.add(a).add(b)
  }
  return { nodes: net.nodes.filter((n) => reached.has(n.id)), pieces: piecesOf(net).filter((p) => reached.has(p.link[0])) }
}

const pieceLength = ({ curve }: Piece) => walk(curve).reduce((sum, p, i, all) => sum + (i ? distance(p, all[i - 1]) : 0), 0)
export const lengthOf = (pieces: Piece[]) => pieces.reduce((sum, p) => sum + pieceLength(p), 0)

const near = ({ x, y }: Point) => `${Math.round(x * 10) / 10} ${Math.round(y * 10) / 10}`
export const piecePath = (pieces: Piece[]) => {
  // Pieces that follow each other are one line, so that no joint shows.
  let last: RoadNode | undefined
  return pieces.map(({ curve: [a, b, c, d], from, to }) => {
    const start = from === last ? '' : `M${near(a)}`
    last = to
    return `${start}C${near(b)} ${near(c)} ${near(d)}`
  }).join('')
}
