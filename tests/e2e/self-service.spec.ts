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
  await expect(page.getByRole('combobox', { name: 'Choose an opened package' })).toContainText('6 Stück remaining')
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

test('adds products without approval and records a different package size', async ({ page }) => {
  await page.goto('/#/restock')
  await page.getByRole('button', { name: 'Neues Produkt hinzufügen' }).click()
  await page.getByLabel('Produktname').fill('Extra Toffee')
  await page.getByLabel('Kategorie').selectOption({ label: 'Süßigkeiten' })
  await page.getByLabel('Packungsinhalt in Stück').fill('15')
  await page.getByLabel('Mitgebracht von (optional)').fill('Anna')
  await page.getByRole('button', { name: 'Produkt hinzufügen', exact: true }).click()
  await expect(page.getByText('Extra Toffee wurde hinzugefügt und ist sofort verfügbar.')).toBeVisible()
  await page.getByRole('button', { name: 'Vorhandenes Produkt' }).click()
  await page.getByRole('combobox', { name: 'Produkt', exact: true }).selectOption({ label: 'Extra Toffee' })
  await page.getByLabel('Inhalt pro Packung in Stück').fill('18')
  await page.getByLabel('Mitgebracht von (optional)').fill('Ben')
  await page.getByRole('button', { name: 'Bestand einbuchen' }).click()
  await page.goto('/#/snacks')
  await page.getByRole('button', { name: 'View Extra Toffee' }).click()
  const dialog = page.getByRole('dialog')
  await expect(dialog.getByText('Anna: 1 × 15 Stück (geschlossen)')).toBeVisible()
  await expect(dialog.getByText('Ben: 1 × 18 Stück (geschlossen)')).toBeVisible()
  await dialog.getByLabel('Geschlossene Packung zum Öffnen').selectOption({ label: '18 Stück pro Packung · 1 verfügbar' })
  await dialog.getByRole('button', { name: 'Open a sealed package without consuming' }).click()
  await page.getByRole('button', { name: 'View Extra Toffee' }).click()
  await expect(page.getByLabel('Choose an opened package')).toContainText('18 Stück remaining')
  await expect(page.getByText(/Ben: EXT-.* \(geöffnet\)/)).toBeVisible()
  await page.reload()
  await page.getByRole('button', { name: 'View Extra Toffee' }).click()
  await expect(page.getByText(/Ben: EXT-.* \(geöffnet\)/)).toBeVisible()
})

test('allows one changeable and removable vote per wish', async ({ page }) => {
  await page.goto('/#/wishes')
  const up = page.getByRole('button', { name: 'Salzbrezeln: Daumen hoch' })
  const down = page.getByRole('button', { name: 'Salzbrezeln: Daumen runter' })
  await up.click()
  await expect(up).toHaveAttribute('aria-pressed', 'true')
  await expect(up).toContainText('9')
  await down.click()
  await expect(up).toContainText('8')
  await expect(down).toContainText('1')
  await expect(down).toHaveAttribute('aria-pressed', 'true')
  await down.click()
  await expect(down).toContainText('0')
  await expect(down).toHaveAttribute('aria-pressed', 'false')
})
