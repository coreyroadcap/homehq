import { Button } from './button'

export function Loading({ children = 'Loading…' }: { children?: string }) {
  return <p role="status" className="text-muted-foreground">{children}</p>
}

export function ErrorMessage({ message, retry }: { message: string; retry?: () => void }) {
  return (
    <div className="space-y-3">
      <p role="alert" className="rounded-md border border-border bg-card p-3">{message}</p>
      {retry && <Button onClick={retry}>Try again</Button>}
    </div>
  )
}
