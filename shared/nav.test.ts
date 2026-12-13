import { describe, expect, it } from 'vitest'
import { defaultTabs, pageForPath, parseTabs, validTabs } from './nav'

describe('tab bar choices', () => {
  it('falls back to the default for missing or outdated values', () => {
    expect(parseTabs(null)).toEqual(defaultTabs)
    expect(parseTabs('home,calendar,shopping,tasks')).toEqual(defaultTabs)
    expect(parseTabs('calendar,tasks,projects,settings')).toEqual(['calendar', 'tasks', 'projects', 'settings'])
  })

  it('needs four different known pages', () => {
    expect(validTabs(['home', 'home', 'tasks', 'weather'])).toBeNull()
    expect(validTabs(['home', 'tasks', 'weather'])).toBeNull()
    expect(validTabs('home,tasks,weather,calendar')).toBeNull()
  })

  it('matches nested paths to their page', () => {
    expect(pageForPath('/')?.key).toBe('home')
    expect(pageForPath('/calendar/2026-12')?.key).toBe('calendar')
    expect(pageForPath('/more')).toBeUndefined()
    expect(pageForPath('/tasksx')).toBeUndefined()
  })
})
