import { useRouteError } from 'react-router'
import { Button } from '@/components/ui/button'

// Show what went wrong in small print, so a problem on one device (such as an old iPad) can be diagnosed from a screenshot.
function errorDetails(error: unknown) {
  if (error instanceof Error) {
    const where = error.stack?.split('\n').find((line) => line.trim()) ?? ''
    return [`${error.name}: ${error.message}`, where === `${error.name}: ${error.message}` ? '' : where].filter(Boolean).join('\n')
  }
  if (error && typeof error === 'object' && 'status' in error) {
    const { status, statusText } = error as { status: unknown; statusText?: unknown }
    return `${String(status)} ${typeof statusText === 'string' ? statusText : ''}`.trim()
  }
  return String(error)
}

export function RouteErrorPage() {
  const error = useRouteError()
  return (
    <main className="mx-auto max-w-5xl px-4 py-10 sm:px-8 sm:py-16">
      <div role="alert">
        <h1 className="text-3xl font-semibold tracking-tight">HomeHQ couldn’t open this page</h1>
        <p className="mt-3 text-muted-foreground">Reload the page to try again.</p>
      </div>
      <div className="mt-6 flex flex-wrap gap-3">
        <Button onClick={() => window.location.reload()}>Reload page</Button>
        <a className="secondary" href="/cdn-cgi/access/logout">Sign out</a>
      </div>
      <p className="mt-8 whitespace-pre-wrap break-words text-xs text-muted-foreground">
        {errorDetails(error)}
        {'\n'}
        {navigator.userAgent}
      </p>
    </main>
  )
}
