import { expect, test } from '@playwright/test'

test('browses and searches the seeded snack shelf', async ({ page }) => {
  await page.goto('/')
  await expect(page).toHaveTitle('nibble[]')
  await expect(page.getByRole('link', { name: 'nibble[] home' })).toBeVisible()
  await expect(page.getByRole('heading', { name: 'Snack time!' })).toBeVisible()
  await expect(page.getByRole('button', { name: 'View Toffifee' })).toBeVisible()

  await page.getByRole('textbox', { name: 'Snacks suchen…' }).fill('pringles')
  await expect(page.getByRole('button', { name: 'View Pringles Paprika' })).toBeVisible()
  await expect(page.getByRole('button', { name: 'View Toffifee' })).toHaveCount(0)
})

test('records partial consumption from an opened piece-based package', async ({ page }) => {
  await page.goto('/')
  await page.getByRole('button', { name: 'View Toffifee' }).click()
  const dialog = page.getByRole('dialog')
  await expect(dialog.getByLabel('Choose an opened package')).toHaveValue('p-tof-1')
  await dialog.getByRole('button', { name: 'Increase' }).click()
  await dialog.getByRole('button', { name: 'Increase' }).click()
  await dialog.getByRole('button', { name: 'Confirm taking' }).click()

  await expect(page.getByText('3 Stück recorded for Toffifee.')).toBeVisible()
  await page.getByRole('button', { name: 'View Toffifee' }).click()
  await expect(page.getByRole('option')).toContainText('6 Stück remaining')
})

test('records a lower remaining fill level for percentage-tracked snacks', async ({ page }) => {
  await page.goto('/')
  await page.getByRole('button', { name: 'View Pringles Paprika' }).click()
  const dialog = page.getByRole('dialog')
  await dialog.getByRole('button', { name: '25%' }).click()
  await dialog.getByRole('button', { name: 'Save remaining' }).click()

  await expect(page.getByText('Pringles Paprika updated.')).toBeVisible()
  await expect(page.getByText('25% left')).toBeVisible()
})

test('opens a sealed percentage-tracked package and records consumption atomically', async ({ page }) => {
  await page.goto('/')
  await page.getByRole('button', { name: 'View Goldbären' }).click()
  const dialog = page.getByRole('dialog')
  await dialog.getByRole('button', { name: '75%' }).click()
  await dialog.getByRole('button', { name: 'Save remaining' }).click()

  await expect(page.getByText('Goldbären updated.')).toBeVisible()
  await expect(page.getByRole('button', { name: 'View Goldbären' })).toContainText('75% left')
})

test('consumes an entire sealed package without opening it', async ({ page }) => {
  await page.goto('/')
  await page.getByRole('button', { name: 'View Toffifee' }).click()
  await page.getByRole('button', { name: 'Consume a whole sealed package unopened' }).click()

  await expect(page.getByText('One sealed Toffifee package recorded as consumed.')).toBeVisible()
  await expect(page.getByRole('button', { name: 'View Toffifee' })).toContainText('1 sealed package')
})

test('records a voluntary goods contribution for an existing product', async ({ page }) => {
  await page.goto('/')
  await page.getByRole('link', { name: 'Etwas mitbringen' }).click()
  await page.getByRole('button', { name: 'Bestand einbuchen' }).click()

  await expect(page.getByText('Thanks! 1 package added to inventory.')).toBeVisible()
})

test('finalizes a demo stocktake and records the adjustment in movements', async ({ page }) => {
  await page.goto('/#/admin/stocktake')
  await page.locator('.count-input').first().fill('0')
  await page.getByRole('button', { name: 'Finalize count' }).click()

  await expect(page.getByText('Stocktake saved with auditable quantity adjustments in this demo.')).toBeVisible()
  await page.getByRole('link', { name: 'Movements' }).click()
  await expect(page.getByText('Inventurkorrektur').first()).toBeVisible()
})
