import { cleanup, render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import '../locales'
import { App } from './App'

const settings = vi.hoisted(() => ({
  isDemo: false,
  userId: 'member-id' as string | null,
  communityId: 'community-id' as string | null,
  communityName: 'Test Community' as string | null,
  membershipRole: 'MEMBER' as 'MEMBER' | 'ADMIN' | null,
}))

vi.mock('../data/store', () => ({
  useInventory: () => ({
    ...settings,
    loading: false,
    error: undefined,
  }),
}))

beforeEach(() => {
  vi.stubGlobal('localStorage', { getItem: vi.fn(() => null), setItem: vi.fn() })
  vi.stubEnv('VITE_SUPABASE_URL', 'https://example.invalid')
  vi.stubEnv('VITE_SUPABASE_PUBLISHABLE_KEY', 'public-key')
  vi.stubEnv('VITE_DEMO_MODE', String(settings.isDemo))
})

afterEach(() => {
  cleanup()
  vi.unstubAllEnvs()
  vi.unstubAllGlobals()
  vi.resetAllMocks()
  settings.isDemo = false
  settings.userId = 'member-id'
  settings.communityId = 'community-id'
  settings.communityName = 'Test Community'
  settings.membershipRole = 'MEMBER'
})

it('shows actual production membership and hides the demo reset control', () => {
  render(<MemoryRouter initialEntries={['/settings']}><App /></MemoryRouter>)

  expect(screen.getByText(/Mitgliedsstatus/)).toHaveTextContent('Test Community')
  expect(screen.getByText(/Mitgliedsstatus/)).toHaveTextContent('Mitgliedsstatus: Mitglied')
  expect(screen.getByText('Sprache').closest('.setting-item')?.querySelector('.setting-icon .asset-icon')).toBeInTheDocument()
  expect(screen.queryByRole('button', { name: 'Zurücksetzen' })).not.toBeInTheDocument()
  expect(screen.getByRole('link', { name: /GitHub/ })).toHaveAttribute('href', 'https://github.com/tishutox/nibble')
})

it('shows the demo status and local reset control only in demo mode', () => {
  settings.isDemo = true
  settings.userId = null
  settings.communityId = null
  settings.communityName = null
  settings.membershipRole = null
  vi.stubEnv('VITE_DEMO_MODE', 'true')

  render(<MemoryRouter initialEntries={['/settings']}><App /></MemoryRouter>)

  expect(screen.getByText(/Mitgliedsstatus: Demo-Sitzung/)).toBeInTheDocument()
  expect(screen.getByRole('button', { name: 'Zurücksetzen' })).toBeInTheDocument()
})
