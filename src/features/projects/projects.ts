import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { apiGet, apiRpc } from '@/lib/api'
import {
  prerequisitesOf, priorities, targetSeason, parseTarget, seasonLabel, targetSortKey,
  type HouseProject, type Priority, type ProjectInput, type Status,
} from '@shared/projects'

export const projectsKey = (householdId: string) => ['projects', householdId] as const

export function useProjects(householdId: string) {
  return useQuery({
    queryKey: projectsKey(householdId),
    queryFn: () => apiGet<HouseProject[]>(`households/${encodeURIComponent(householdId)}/projects`),
  })
}

export function useSaveProject(householdId: string) {
  const client = useQueryClient()
  return useMutation({
    mutationFn: (project: ProjectInput) =>
      apiRpc<HouseProject>('save_house_project', { p_household_id: householdId, p_project: project }),
    onSuccess: (saved) => {
      client.setQueryData<HouseProject[]>(projectsKey(householdId), (list) =>
        list && (list.some((p) => p.id === saved.id) ? list.map((p) => (p.id === saved.id ? saved : p)) : [...list, saved]))
    },
  })
}

export function useDeleteProject(householdId: string) {
  const client = useQueryClient()
  return useMutation({
    mutationFn: (id: string) => apiRpc('delete_house_project', { p_household_id: householdId, p_project_id: id }),
    onSuccess: (_, id) => {
      client.setQueryData<HouseProject[]>(projectsKey(householdId), (list) =>
        list?.filter((p) => p.id !== id).map((p) => ({ ...p, depends_on: p.depends_on.filter((d) => d !== id) })))
      // Its tasks stay but leave the project.
      void client.invalidateQueries({ queryKey: ['tasks', householdId] })
    },
  })
}

export const toInput = (p: HouseProject): ProjectInput => ({
  id: p.id, title: p.title, priority: p.priority, status: p.status, target: p.target, notes: p.notes, depends_on: p.depends_on,
})

const statusRank: Record<Status, number> = { in_progress: 0, scheduled: 1, not_started: 2, on_hold: 3, done: 4 }

export interface ProjectView {
  project: HouseProject
  /** Unfinished projects this one waits on. */
  waitingOn: HouseProject[]
  /** Projects that wait on this one. */
  blocks: HouseProject[]
  /** How many projects come before this one in the chain, so earlier steps sort first. */
  depth: number
}

export function buildViews(projects: HouseProject[]) {
  const byId = new Map(projects.map((p) => [p.id, p]))
  const dependsOn = new Map(projects.map((p) => [p.id, p.depends_on]))
  return new Map(projects.map((project): [string, ProjectView] => [project.id, {
    project,
    waitingOn: project.depends_on.map((id) => byId.get(id)).filter((p): p is HouseProject => !!p && p.status !== 'done'),
    blocks: projects.filter((p) => p.depends_on.includes(project.id)),
    depth: prerequisitesOf(project.id, dependsOn).size,
  }]))
}

function compare(a: ProjectView, b: ProjectView) {
  return statusRank[a.project.status] - statusRank[b.project.status]
    || targetSortKey(a.project.target).localeCompare(targetSortKey(b.project.target))
    || a.depth - b.depth
    || a.project.title.localeCompare(b.project.title)
}

export interface Group { key: string; title: string; views: ProjectView[] }

export function groupByPriority(views: ProjectView[]): Group[] {
  return priorities.map(({ value, label }) => ({
    key: value, title: label,
    views: views.filter((v) => v.project.priority === value).sort(compare),
  }))
}

const priorityRank: Record<Priority, number> = { must: 0, optional: 1, dream: 2 }

/** Groups by the season of each project's target, in time order, with undated projects last. */
export function groupByTimeline(views: ProjectView[]): Group[] {
  const groups = new Map<string, Group>()
  for (const view of views) {
    const target = parseTarget(view.project.target)
    const season = target && targetSeason(target)
    const key = season ? `${season.year}-${String(['spring', 'summer', 'fall', 'winter'].indexOf(season.season))}` : 'none'
    const group = groups.get(key) ?? { key, title: season ? seasonLabel(season) : 'No target yet', views: [] }
    group.views.push(view)
    groups.set(key, group)
  }
  for (const group of groups.values()) {
    group.views.sort((a, b) => targetSortKey(a.project.target).localeCompare(targetSortKey(b.project.target))
      || priorityRank[a.project.priority] - priorityRank[b.project.priority]
      || compare(a, b))
  }
  return [...groups.values()].sort((a, b) => (a.key === 'none' ? 1 : b.key === 'none' ? -1 : a.key.localeCompare(b.key)))
}
