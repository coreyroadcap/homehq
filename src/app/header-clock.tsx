import { useEffect, useState } from 'react'

/** Live clock with seconds. Re-renders on each second boundary so it ticks in step with the device clock. */
export function HeaderClock({ timeZone, className }: { timeZone?: string; className?: string }) {
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    let timer: number
    function tick() {
      const current = Date.now()
      setNow(current)
      timer = window.setTimeout(tick, 1000 - (current % 1000) + 5)
    }
    timer = window.setTimeout(tick, 1000 - (Date.now() % 1000) + 5)
    return () => window.clearTimeout(timer)
  }, [])

  const time = new Intl.DateTimeFormat(undefined, { hour: 'numeric', minute: '2-digit', second: '2-digit', timeZone }).format(now)
  const date = new Intl.DateTimeFormat(undefined, { weekday: 'short', month: 'short', day: 'numeric', timeZone }).format(now)
  return (
    <div className={className}>
      <time dateTime={new Date(now).toISOString()} className="block text-base leading-tight font-semibold tabular-nums min-[380px]:text-lg">{time}</time>
      <span className="block text-xs leading-tight text-muted-foreground">{date}</span>
    </div>
  )
}
