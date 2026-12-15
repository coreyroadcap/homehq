import { describe, expect, it } from 'vitest'
import { defaultTabs, pageForPath, parseTabs, validTabs } from './nav'

describe('tab bar choices', () => {
  it('falls back to the default for missing or outdated values', () => {
    expect(parseTabs(null)).toEqual(defaultTabs)
    expect(parseTabs('home,calendar,shopping,todo')).toEqual(defaultTabs)
    expect(parseTabs('calendar,todo,weather,settings')).toEqual(['calendar', 'todo', 'weather', 'settings'])
  })

  it('folds Tasks, Projects and Maintenance into To-do and fills the freed slots', () => {
    expect(parseTabs('home,calendar,tasks,projects')).toEqual(['home', 'calendar', 'todo', 'weather'])
    expect(parseTabs('home,calendar,tasks,weather')).toEqual(['home', 'calendar', 'todo', 'weather'])
    expect(parseTabs('maintenance,weather,tasks,projects')).toEqual(['todo', 'weather', 'home', 'calendar'])
  })

  it('needs four different known pages', () => {
    expect(validTabs(['home', 'home', 'todo', 'weather'])).toBeNull()
    expect(validTabs(['home', 'todo', 'weather'])).toBeNull()
    expect(validTabs('home,todo,weather,calendar')).toBeNull()
  })

  it('matches nested paths to their page', () => {
    expect(pageForPath('/')?.key).toBe('home')
    expect(pageForPath('/calendar/2026-12')?.key).toBe('calendar')
    expect(pageForPath('/more')).toBeUndefined()
    expect(pageForPath('/todox')).toBeUndefined()
    expect(pageForPath('/todo/projects')?.key).toBe('todo')
  })
})
