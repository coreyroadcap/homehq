import { Button } from '@/components/ui/button'

export function RouteErrorPage() {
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
    </main>
  )
}
