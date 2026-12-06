import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import '../locales'
import { ProductLabels, VisualFields } from './ProductVisuals'

afterEach(() => {
  cleanup()
  vi.unstubAllEnvs()
})

it('allows selecting and displaying the honey label', () => {
  vi.stubEnv('VITE_HONEY_LABEL_ENABLED', 'true')
  const onLabelsChange = vi.fn()
  render(<><VisualFields labels={[]} onIconChange={vi.fn()} onLabelsChange={onLabelsChange} /><ProductLabels labels={['honey']} /></>)

  fireEvent.click(screen.getByRole('checkbox', { name: 'Mit Honig' }))
  expect(onLabelsChange).toHaveBeenCalledWith(['honey'])
  expect(screen.getAllByText('Mit Honig')).toHaveLength(2)
})

it('prevents selecting honey until the production database is ready', () => {
  vi.stubEnv('VITE_DEMO_MODE', 'false')
  vi.stubEnv('VITE_HONEY_LABEL_ENABLED', 'false')
  render(<VisualFields labels={[]} onIconChange={vi.fn()} onLabelsChange={vi.fn()} />)

  expect(screen.getByRole('checkbox', { name: 'Mit Honig' })).toBeDisabled()
  expect(screen.getByText('Das Honig-Label ist erst nach dem Datenbank-Update verfügbar.')).toBeInTheDocument()
})
