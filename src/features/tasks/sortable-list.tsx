import { useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent, type PointerEvent, type ReactNode } from 'react'
import { cn } from '@/lib/utils'
import { moveTo } from './tasks'

/**
 * A list whose items can be dragged into a new order by their handle, with touch, mouse or the arrow keys.
 * Only the ids in `sortable` move; other items (finished tasks) stay where they are, after the sortable ones.
 */
export function SortableList<T extends { id: string }>({ items, sortable, label, onReorder, render }: {
  items: T[]
  sortable: (item: T) => boolean
  label: (item: T) => string
  onReorder: (ids: string[]) => void
  render: (item: T, handle: ReactNode) => ReactNode
}) {
  const movable = items.filter(sortable).map((i) => i.id)
  const [order, setOrder] = useState<string[] | null>(null)
  const [dragging, setDragging] = useState<string | null>(null)
  const refs = useRef(new Map<string, HTMLLIElement>())
  const [announcement, setAnnouncement] = useState('')

  // While dragging, the list follows the pointer; otherwise it shows the saved (or optimistically updated) order.
  const ids = dragging && order ? order : movable

  const byId = new Map(items.map((i) => [i.id, i]))
  const shown = [...ids.map((id) => byId.get(id)).filter((i): i is T => !!i), ...items.filter((i) => !sortable(i))]

  function start(event: PointerEvent<HTMLButtonElement>, id: string) {
    if (event.button !== 0) return
    event.preventDefault()
    setDragging(id)
    setOrder(movable)
  }

  // Follow the pointer on the window: React moves list items in the DOM as they swap, which drops pointer capture.
  const latest = useRef({ order, movable, onReorder })
  useLayoutEffect(() => { latest.current = { order, movable, onReorder } })
  useEffect(() => {
    if (!dragging) return
    function move(event: globalThis.PointerEvent) {
      const current = latest.current.order
      if (!current) return
      const y = event.clientY
      const from = current.indexOf(dragging!)
      for (const [index, id] of current.entries()) {
        if (id === dragging) continue
        const rect = refs.current.get(id)?.getBoundingClientRect()
        if (!rect || y < rect.top || y > rect.bottom) continue
        // Swap only once the pointer passes the middle of the neighbour, so items don't flicker.
        const middle = rect.top + rect.height / 2
        if ((index > from && y > middle) || (index < from && y < middle)) setOrder(moveTo(current, dragging!, index))
        break
      }
    }
    function end() {
      const { order: current, movable: saved, onReorder: save } = latest.current
      if (current && current.join() !== saved.join()) save(current)
      setDragging(null)
    }
    window.addEventListener('pointermove', move)
    window.addEventListener('pointerup', end)
    window.addEventListener('pointercancel', end)
    return () => {
      window.removeEventListener('pointermove', move)
      window.removeEventListener('pointerup', end)
      window.removeEventListener('pointercancel', end)
    }
  }, [dragging])

  function key(event: KeyboardEvent<HTMLButtonElement>, item: T) {
    const from = movable.indexOf(item.id)
    const to = event.key === 'ArrowUp' ? from - 1 : event.key === 'ArrowDown' ? from + 1 : null
    if (to === null) return
    event.preventDefault()
    if (to < 0 || to >= movable.length) return
    onReorder(moveTo(movable, item.id, to))
    setAnnouncement(`${label(item)} moved to position ${to + 1} of ${movable.length}.`)
  }

  return (
    <>
      <ul className="space-y-2">
        {shown.map((item) => {
          const canMove = sortable(item) && movable.length > 1
          const handle = canMove ? (
            <button type="button" aria-label={`Reorder ${label(item)}. Drag, or use the up and down arrow keys.`}
              className="flex min-h-11 w-8 shrink-0 cursor-grab touch-none items-center justify-center rounded-md text-muted-foreground hover:bg-muted active:cursor-grabbing"
              onPointerDown={(e) => start(e, item.id)}
              onKeyDown={(e) => key(e, item)}>
              <svg aria-hidden="true" viewBox="0 0 24 24" className="size-5" fill="currentColor">
                {[6, 12, 18].map((y) => <g key={y}><circle cx="9" cy={y} r="1.6" /><circle cx="15" cy={y} r="1.6" /></g>)}
              </svg>
            </button>
          ) : null
          return (
            <li key={item.id} ref={(el) => { if (el) refs.current.set(item.id, el); else refs.current.delete(item.id) }}
              className={cn('transition-shadow', dragging === item.id && 'relative z-10 rounded-xl shadow-lg ring-2 ring-primary')}>
              {render(item, handle)}
            </li>
          )
        })}
      </ul>
      <p role="status" className="sr-only">{announcement}</p>
    </>
  )
}
