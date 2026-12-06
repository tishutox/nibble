import { cleanup, render, screen, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, expect, it, vi } from 'vitest'
import '../locales'
import { initialDemoState } from '../data/demo'
import { App } from './App'

vi.mock('../data/store', async () => {
  const { initialDemoState } = await import('../data/demo')
  return {
    useInventory: () => ({
      isDemo: true,
      loading: false,
      state: {
        ...initialDemoState,
        movements: [
          ...initialDemoState.movements,
          { id: 'deleted-movement', productId: 'deleted', type: 'GOODS_RECEIPT', quantity: 1, unit: 'unit', createdAt: new Date().toISOString(), note: 'deleted-movement-marker' },
        ],
      },
    }),
  }
})

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

it('shows recent active-product movements but not movements of deleted products', () => {
  vi.stubGlobal('localStorage', { getItem: vi.fn(() => null) })
  render(<MemoryRouter initialEntries={['/admin/dashboard']}><App /></MemoryRouter>)

  expect(screen.getByRole('heading', { name: 'Letzte Warenbewegungen' })).toBeInTheDocument()
  expect(within(screen.getAllByRole('table')[0]).getByText(initialDemoState.products[0].name)).toBeInTheDocument()
  expect(screen.queryByText(/deleted-movement-marker/)).not.toBeInTheDocument()
  const navigation = screen.getByRole('navigation', { name: 'Verwaltungsnavigation' })
  expect(navigation.querySelector('a[href*="/admin/proposals"]')).not.toBeInTheDocument()
  expect(navigation.querySelector('a[href*="/admin/settings"]')).not.toBeInTheDocument()
})
