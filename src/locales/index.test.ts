import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { expect, it } from 'vitest'
import i18n from './index'
import { localizeError } from './errors'
import { productIcons, productLabels } from '../domain/productVisuals'

it('keeps German and English translation keys complete', () => {
  const german = i18n.getResourceBundle('de', 'translation') as Record<string, unknown>
  const english = i18n.getResourceBundle('en', 'translation') as Record<string, unknown>
  function keys(value: Record<string, unknown>, prefix = ''): string[] {
    return Object.entries(value).flatMap(([key, item]) =>
      typeof item === 'object' && item !== null
        ? keys(item as Record<string, unknown>, `${prefix}${key}.`)
        : [`${prefix}${key}`],
    )
  }
  const app = readFileSync(resolve(process.cwd(), 'src/app/App.tsx'), 'utf8')
  const translationCalls = [...app.matchAll(/\bt\(\s*['"]([^'"]+)['"]\s*\)/g)].map((match) => match[1])

  expect(keys(german).sort()).toEqual(keys(english).sort())
  for (const key of translationCalls) {
    expect(i18n.exists(key, { lng: 'de', fallbackLng: false }), `Missing German translation for "${key}"`).toBe(true)
    expect(i18n.exists(key, { lng: 'en', fallbackLng: false }), `Missing English translation for "${key}"`).toBe(true)
  }
  for (const [key] of productIcons) {
    expect(i18n.exists(`productIconName.${key}`, { lng: 'en', fallbackLng: false })).toBe(true)
  }
  for (const [key] of productLabels) {
    expect(i18n.exists(`productLabel.${key}`, { lng: 'en', fallbackLng: false })).toBe(true)
  }
})

it('translates known errors without hiding unknown errors', async () => {
  await i18n.changeLanguage('en')
  expect(localizeError('Produkt nicht gefunden.')).toBe('Product not found.')
  expect(localizeError('Unexpected server detail')).toBe('Unexpected server detail')
  await i18n.changeLanguage('de')
  expect(localizeError('Enter at least 2 characters.')).toBe('Gib mindestens 2 Zeichen ein.')
})
