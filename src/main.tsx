import { MutationCache, QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { RouterProvider } from 'react-router/dom'
import { router } from '@/app/router'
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

createRoot(root).render(
  <StrictMode>
    <QueryClientProvider client={queryClient}>
      <RouterProvider router={router} />
    </QueryClientProvider>
  </StrictMode>,
)
