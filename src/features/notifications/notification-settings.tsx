import { Button } from '@/components/ui/button'
import { ErrorMessage, Loading } from '@/components/ui/async-state'
import { useDevice } from '@/features/household/household'
import { pushStatusLabel, usePushNotifications } from './push'

/** Settings → Notifications: turn push notifications on or off for this device, and send a test. */
export function NotificationSettings({ householdId }: { householdId: string }) {
  const device = useDevice(householdId)
  const push = usePushNotifications(householdId, device.data?.name)

  return <>
    <p className="text-sm text-muted-foreground">
      Each phone or computer turns notifications on for itself. You’ll get a notification at the reminder time set on an event,
      and one at 07:00 when upkeep is due or overdue. Ordinary to-dos don’t notify.
    </p>
    <section className="panel space-y-4" aria-labelledby="push-heading">
      <div className="flex items-center justify-between gap-3">
        <h2 id="push-heading" className="text-xl font-semibold">This device</h2>
        <span className="text-sm font-medium text-muted-foreground">{pushStatusLabel[push.status]}</span>
      </div>
      {push.status === 'loading' && <Loading>Checking notifications…</Loading>}
      {push.status === 'needs-home-screen' && <p>
        On iPhone, notifications only work in the Home Screen app. Open HomeHQ from its Home Screen icon and come back here.
        (No icon yet? In Safari, tap Share, then Add to Home Screen.)
      </p>}
      {push.status === 'unsupported' && <p>This browser can’t receive notifications. On iPhone you need iOS 16.4 or later.</p>}
      {push.status === 'blocked' && <p>
        Notifications are turned off for HomeHQ on this device. To allow them, open the iPhone Settings app, tap Notifications, then HomeHQ.
      </p>}
      {push.status === 'off' && <Button type="button" disabled={push.busy || !push.ready} onClick={() => void push.turnOn()}>
        {push.busy ? 'Turning on…' : 'Turn on notifications'}
      </Button>}
      {push.status === 'on' && <div className="flex flex-wrap gap-3">
        <Button type="button" disabled={push.busy} onClick={() => void push.sendTest()}>
          {push.busy ? 'Sending…' : 'Send a test notification'}
        </Button>
        <button type="button" className="secondary" disabled={push.busy} onClick={() => void push.turnOff()}>Turn off</button>
      </div>}
      {push.notice && <p role="status" className="text-sm text-muted-foreground">{push.notice}</p>}
      {push.error && <ErrorMessage message={push.error} />}
    </section>
  </>
}
