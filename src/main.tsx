import '@/lib/browser-support'
import { MutationCache, QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { RouterProvider } from 'react-router/dom'
import { router } from '@/app/router'
import { registerServiceWorker } from '@/features/notifications/push'
import './index.css'

const root = document.getElementById('root')

if (!root) {
  throw new Error('HomeHQ root element is missing.')
}

const queryClient = new QueryClient({
  defaultOptions: {
    mutations: { networkMode: 'always' },
    // Always-on displays never regain focus, so refresh household data every minute.
    queries: { refetchInterval: 60_000 },
  },
  mutationCache: new MutationCache({
    onMutate: () => {
      if (!navigator.onLine) throw new Error('Reconnect before saving changes.')
    },
  }),
})

// The service worker shows notifications. Tapping one while HomeHQ is open asks the app to go to that page.
registerServiceWorker()
navigator.serviceWorker?.addEventListener('message', (event: MessageEvent<{ type?: string; url?: unknown }>) => {
  if (event.data?.type === 'homehq-open' && typeof event.data.url === 'string' && event.data.url.startsWith('/')) {
    void router.navigate(event.data.url)
  }
})

createRoot(root).render(
  <StrictMode>
    <QueryClientProvider client={queryClient}>
      <RouterProvider router={router} />
    </QueryClientProvider>
  </StrictMode>,
)
