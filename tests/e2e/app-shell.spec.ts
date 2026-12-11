import { expect, test } from '@playwright/test'

test('renders the shell without horizontal scrolling', async ({ page }) => {
  await page.goto('/')
  await expect(page.getByRole('navigation', { name: 'Main' })).toBeVisible()
  await expect(page.getByRole('main').getByRole('heading', { name: 'Home' })).toBeVisible()

  const themeControl = page.getByRole('combobox', { name: 'Theme' })
  await expect(themeControl).toBeVisible()
  const bounds = await themeControl.boundingBox()
  expect(bounds?.height).toBeGreaterThanOrEqual(44)
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true)
})

test('provides a link home for an unknown route', async ({ page }) => {
  await page.goto('/unknown')
  await expect(page.getByRole('heading', { name: 'Page not found' })).toBeVisible()
  await page.getByRole('link', { name: 'Return home' }).click()
  await expect(page.getByRole('heading', { name: 'Home' })).toBeVisible()
  await expect(page).toHaveURL('/')
})

test('applies system theme changes and persists explicit preferences', async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'dark' })
  await page.goto('/')
  const root = page.locator('html')
  const themeControl = page.getByRole('combobox', { name: 'Theme' })

  await expect(themeControl).toHaveValue('system')
  await expect(root).toHaveClass('dark')
  await page.emulateMedia({ colorScheme: 'light' })
  await expect(root).not.toHaveClass('dark')
  await themeControl.selectOption('dark')
  await expect(root).toHaveClass('dark')
  await page.reload()
  await expect(themeControl).toHaveValue('dark')
  await expect(root).toHaveClass('dark')

  await page.emulateMedia({ colorScheme: 'dark' })
  await themeControl.selectOption('light')
  await page.reload()
  await expect(themeControl).toHaveValue('light')
  await expect(root).not.toHaveClass('dark')
})

test('lets keyboard users skip the header', async ({ page, isMobile }) => {
  test.skip(isMobile, 'Desktop keyboard navigation check')
  await page.goto('/')
  await page.keyboard.press('Tab')
  await expect(page.getByRole('link', { name: 'Skip to content' })).toBeFocused()
  await page.keyboard.press('Enter')
  await expect(page.getByRole('main')).toBeFocused()
})
