import { useState, type DragEvent } from 'react'

/** Lets the things in a list be dragged onto each other. `kind` tells them apart from anything else that is dragged. */
export function useReorder(kind: string, onMove: (id: string, to: string) => void) {
  const [target, setTarget] = useState<string | null>(null)
  const drag = (id: string) => ({
    draggable: true,
    onDragStart: (e: DragEvent) => {
      e.dataTransfer.setData(kind, id)
      e.dataTransfer.effectAllowed = 'move'
    },
    onDragOver: (e: DragEvent) => {
      if (!e.dataTransfer.types.includes(kind)) return
      e.preventDefault()
      setTarget(id)
    },
    onDragLeave: () => setTarget(null),
    onDrop: (e: DragEvent) => {
      const moved = e.dataTransfer.getData(kind)
      if (!moved) return
      e.preventDefault()
      setTarget(null)
      if (moved !== id) onMove(moved, id)
    },
  })
  return { target, drag }
}
