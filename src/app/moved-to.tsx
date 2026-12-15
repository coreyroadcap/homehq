import { Navigate, useLocation } from 'react-router'

/** Sends an old address to its new home, keeping any ?view=… or ?day=… so deep links still land in the right place. */
export function MovedTo({ path }: { path: string }) {
  const { search, hash } = useLocation()
  return <Navigate replace to={`${path}${search}${hash}`} />
}
