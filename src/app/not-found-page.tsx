import { Link } from 'react-router'
import { Button } from '@/components/ui/button'

export function NotFoundPage() {
  return (
    <div className="max-w-xl">
      <h1 className="text-3xl font-semibold tracking-tight sm:text-4xl">Page not found</h1>
      <p className="mt-3 text-muted-foreground">Check the address or return home.</p>
      <Button asChild className="mt-6">
        <Link to="/">Return home</Link>
      </Button>
    </div>
  )
}
