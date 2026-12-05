import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { expect, it } from 'vitest'
import i18n from './index'

it('keeps German and English translation keys complete for all literal App t() calls', () => {
  const german = i18n.getResourceBundle('de', 'translation') as Record<string, string>
  const english = i18n.getResourceBundle('en', 'translation') as Record<string, string>
  const app = readFileSync(resolve(process.cwd(), 'src/app/App.tsx'), 'utf8')
  const translationCalls = [...app.matchAll(/\bt\(\s*['"]([^'"]+)['"]\s*\)/g)].map((match) => match[1])

  expect(Object.keys(german).sort()).toEqual(Object.keys(english).sort())
  for (const key of translationCalls) {
    expect(german[key], `Missing German translation for "${key}"`).toBeTruthy()
    expect(english[key], `Missing English translation for "${key}"`).toBeTruthy()
  }
})
