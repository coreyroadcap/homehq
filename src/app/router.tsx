import { createBrowserRouter } from 'react-router'
import { Loading } from '@/components/ui/async-state'
import { AppShell } from './app-shell'
import { HomePage } from './home-page'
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
      { path: 'tasks', lazy: async () => ({ Component: (await import('@/features/tasks/tasks-page')).TasksPage }) },
      { path: 'weather', lazy: async () => ({ Component: (await import('@/features/weather/weather-page')).WeatherPage }) },
      { path: 'projects', lazy: async () => ({ Component: (await import('@/features/projects/projects-page')).ProjectsPage }) },
      { path: 'maintenance', lazy: async () => ({ Component: (await import('@/features/maintenance/maintenance-page')).MaintenancePage }) },
      { path: 'questionnaire', lazy: async () => ({ Component: (await import('@/features/questionnaire/questionnaire-page')).QuestionnairePage }) },
      { path: 'settings/:section?', lazy: async () => ({ Component: (await import('@/features/settings/settings-page')).SettingsPage }) },
      { path: 'more', lazy: async () => ({ Component: (await import('@/features/navigation/more-page')).MorePage }) },
      { path: '*', element: <NotFoundPage /> },
    ],
  },
])
