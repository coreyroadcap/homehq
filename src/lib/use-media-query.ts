import { useSyncExternalStore } from 'react'

/** True while the CSS media query matches, updating as the window changes. */
export function useMediaQuery(query: string) {
  return useSyncExternalStore(
    (onChange) => {
      const media = window.matchMedia(query)
      media.addEventListener('change', onChange)
      return () => media.removeEventListener('change', onChange)
    },
    () => window.matchMedia(query).matches,
  )
}

/** Matches Tailwind's `sm` breakpoint: narrower than this is treated as a phone. */
export const usePhoneLayout = () => !useMediaQuery('(min-width: 40rem)')
