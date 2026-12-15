import { createBrowserRouter } from 'react-router'
import { Loading } from '@/components/ui/async-state'
import { AppShell } from './app-shell'
import { HomePage } from './home-page'
import { MovedTo } from './moved-to'
import { NotFoundPage } from './not-found-page'
import { RouteErrorPage } from './route-error-page'

export const router = createBrowserRouter([
  {
    path: '/',
    element: <AppShell />,
    errorElement: <RouteErrorPage />,
    hydrateFallbackElement: <main className="mx-auto max-w-5xl p-6"><Loading>Loading HomeHQ…</Loading></main>,
    children: [
      { index: true, element: <HomePage /> },
      { path: 'calendar', lazy: async () => ({ Component: (await import('@/features/calendar/calendar-page')).CalendarPage }) },
      { path: 'todo/:view?', lazy: async () => ({ Component: (await import('@/features/todo/todo-page')).TodoPage }) },
      // Old addresses from before Tasks, Projects and Maintenance became To-do (saved bookmarks and home screen links).
      { path: 'tasks', element: <MovedTo path="/todo" /> },
      { path: 'projects', element: <MovedTo path="/todo/projects" /> },
      { path: 'maintenance', element: <MovedTo path="/todo/upkeep" /> },
      { path: 'weather', lazy: async () => ({ Component: (await import('@/features/weather/weather-page')).WeatherPage }) },
      { path: 'questionnaire', lazy: async () => ({ Component: (await import('@/features/questionnaire/questionnaire-page')).QuestionnairePage }) },
      { path: 'settings/:section?', lazy: async () => ({ Component: (await import('@/features/settings/settings-page')).SettingsPage }) },
      { path: 'more', lazy: async () => ({ Component: (await import('@/features/navigation/more-page')).MorePage }) },
      { path: '*', element: <NotFoundPage /> },
    ],
  },
])
