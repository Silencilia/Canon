import type { CSSProperties } from 'react'
import type { EventTime, Known } from '../data/derive'

/**
 * How events look on every time axis: one dot for a moment, and two dots with a
 * line between for something that lasts. A dot is hollow when its date is not
 * known closely enough to say it happened right there.
 */
export interface Extent {
  /** Where the first dot is, and how far the last one is from it. A moment has no size. */
  start: number
  size: number
  lasting: boolean
  rough: [boolean, boolean]
  /** The stretch in which a loosely dated moment may have happened, when it is wide enough to see. */
  maybe?: { start: number; size: number }
}

/** Anything narrower than this is hidden by the dot itself. */
const VISIBLE = 14

const rough = (date: Known, width: number) => date.approximate || (width > VISIBLE && !date.exact)

export function extentOf(time: EventTime, toPx: (axis: number) => number): Extent {
  const { from, to } = time.range
  const [a, b] = [toPx(from), toPx(to)]
  if (!time.lasting) {
    const wide = b - a > VISIBLE && !time.start.exact
    return { start: (a + b) / 2, size: 0, lasting: false, rough: [wide || time.start.approximate, false], ...(wide && { maybe: { start: a, size: b - a } }) }
  }
  return {
    start: a,
    size: Math.max(VISIBLE, b - a),
    lasting: true,
    rough: [rough(time.start, toPx(from + time.start.within) - a), rough(time.end, b - toPx(to - time.end.within))],
  }
}

/** The stretch covered by the band of a selected event. A moment is as wide as its dot. */
export const bandOf = ({ start, size, lasting }: Extent) => (lasting ? { start, size } : { start: start - 5, size: 10 })

export const along = (vertical: boolean, start: number, size: number): CSSProperties => (vertical ? { top: start, height: size } : { left: start, width: size })

export function EventMark({ extent, id, label, vertical = false, selected, inert, onOpen }: {
  extent: Extent
  id: string
  label: string
  vertical?: boolean
  selected: boolean
  /** Next to a name that already opens the event, the mark is not a second stop for the keyboard. */
  inert?: boolean
  onOpen(): void
}) {
  return (
    <>
      {extent.maybe && <i className="maybe" data-vertical={vertical || undefined} style={along(vertical, extent.maybe.start, extent.maybe.size)} />}
      <button
        className="event-mark"
        data-entry-id={id}
        data-vertical={vertical || undefined}
        aria-label={label}
        aria-pressed={selected}
        tabIndex={inert ? -1 : undefined}
        style={along(vertical, extent.start - 7, extent.size + 14)}
        onClick={(e) => {
          e.stopPropagation()
          onOpen()
        }}
      >
        <b data-rough={extent.rough[0] || undefined} />
        {extent.lasting && (
          <>
            <i />
            <b data-rough={extent.rough[1] || undefined} />
          </>
        )}
      </button>
    </>
  )
}

/** A life from birth to death. Dashed ends are not known. */
export function LifeLine({ from, to, openStart, openEnd, vertical = false }: { from: number; to: number; openStart: boolean; openEnd: boolean; vertical?: boolean }) {
  return <i className={`life-line${openStart ? ' open-start' : ''}${openEnd ? ' open-end' : ''}`} data-vertical={vertical || undefined} style={along(vertical, from, Math.max(0, to - from))} />
}
