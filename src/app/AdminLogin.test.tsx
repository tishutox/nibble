import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { App } from './App'
import type { TurnstileWidgetOptions } from './TurnstileChallenge'

const { signInAdmin, inventory } = vi.hoisted(() => ({
  signInAdmin: vi.fn(),
  inventory: { loading: false, error: undefined as string | undefined },
}))

vi.mock('../data/store', () => ({
  useInventory: () => ({
    isDemo: false,
    loading: inventory.loading,
    error: inventory.error,
    userId: null,
    communityId: null,
    membershipRole: null,
    signInAdmin,
  }),
}))

beforeEach(() => {
 vi.stubGlobal('localStorage', { getItem: vi.fn(() => null) })
})

afterEach(() => {
  cleanup()
  delete window.turnstile
  vi.unstubAllEnvs()
  vi.unstubAllGlobals()
  vi.resetAllMocks()
  inventory.loading = false
  inventory.error = undefined
})

describe('administrator sign-in', () => {
  it('requires a CAPTCHA token and resets it after a failed sign-in', async () => {
    vi.stubEnv('VITE_SUPABASE_URL', 'https://example.invalid')
    vi.stubEnv('VITE_SUPABASE_PUBLISHABLE_KEY', 'public-key')
    vi.stubEnv('VITE_CAPTCHA_SITE_KEY', 'site-key')
    signInAdmin.mockRejectedValueOnce(new Error('Invalid credentials'))
    let options: TurnstileWidgetOptions | undefined
    const renderWidget = vi.fn((_container: HTMLElement, widgetOptions: TurnstileWidgetOptions) => {
      options = widgetOptions
      return 'widget-id'
    })
    window.turnstile = { render: renderWidget, remove: vi.fn() }

    render(<MemoryRouter initialEntries={['/admin/login']}><App /></MemoryRouter>)
    fireEvent.change(screen.getByLabelText('E-Mail-Adresse'), { target: { value: 'admin@example.com' } })
    fireEvent.change(screen.getByLabelText('Passwort'), { target: { value: 'password' } })
    const submit = screen.getByRole('button', { name: /anmelden/i })
    expect(submit).toBeDisabled()
    await waitFor(() => expect(renderWidget).toHaveBeenCalledOnce())

    act(() => options?.callback('captcha-token'))
    expect(submit).toBeEnabled()
    fireEvent.click(submit)
    await waitFor(() => expect(signInAdmin).toHaveBeenCalledWith('admin@example.com', 'password', 'captcha-token'))
    expect(await screen.findByRole('alert')).toHaveTextContent('Invalid credentials')
    expect(submit).toBeDisabled()
    await waitFor(() => expect(renderWidget).toHaveBeenCalledTimes(2))
  })

  it('blocks administrator sign-in when the site key is not configured', () => {
    vi.stubEnv('VITE_SUPABASE_URL', 'https://example.invalid')
    vi.stubEnv('VITE_SUPABASE_PUBLISHABLE_KEY', 'public-key')
    vi.stubEnv('VITE_CAPTCHA_SITE_KEY', '')
    render(<MemoryRouter initialEntries={['/admin/login']}><App /></MemoryRouter>)
    expect(screen.getByRole('button', { name: /anmelden/i })).toBeDisabled()
    expect(screen.getByRole('status')).toHaveTextContent('Turnstile-Schlüssels')
  })

  it('keeps the form mounted during session refresh so sign-in errors remain visible', async () => {
    vi.stubEnv('VITE_SUPABASE_URL', 'https://example.invalid')
    vi.stubEnv('VITE_SUPABASE_PUBLISHABLE_KEY', 'public-key')
    vi.stubEnv('VITE_CAPTCHA_SITE_KEY', 'site-key')
    let rejectSignIn: (error: Error) => void = () => {}
    signInAdmin.mockImplementation(() => new Promise<void>((_resolve, reject) => { rejectSignIn = reject }))
    let options: TurnstileWidgetOptions | undefined
    window.turnstile = {
      render: (_container, widgetOptions) => { options = widgetOptions; return 'widget-id' },
      remove: vi.fn(),
    }

    const { rerender } = render(<MemoryRouter initialEntries={['/admin/login']}><App /></MemoryRouter>)
    fireEvent.change(screen.getByLabelText('E-Mail-Adresse'), { target: { value: 'admin@example.com' } })
    fireEvent.change(screen.getByLabelText('Passwort'), { target: { value: 'password' } })
    await waitFor(() => expect(options).toBeDefined())
    act(() => options?.callback('captcha-token'))
    fireEvent.click(screen.getByRole('button', { name: /anmelden/i }))

    inventory.loading = true
    rerender(<MemoryRouter initialEntries={['/admin/login']}><App /></MemoryRouter>)
    expect(screen.getByLabelText('E-Mail-Adresse')).toHaveValue('admin@example.com')
    inventory.loading = false
    rerender(<MemoryRouter initialEntries={['/admin/login']}><App /></MemoryRouter>)
    await act(async () => rejectSignIn(new Error('This account does not have administrator access.')))
    expect(screen.getByRole('alert')).toHaveTextContent('This account does not have administrator access.')
  })

  it('shows connection errors without replacing the login form', () => {
    vi.stubEnv('VITE_SUPABASE_URL', 'https://example.invalid')
    vi.stubEnv('VITE_SUPABASE_PUBLISHABLE_KEY', 'public-key')
    inventory.error = 'Connection failed'
    render(<MemoryRouter initialEntries={['/admin/login']}><App /></MemoryRouter>)
    expect(screen.getByRole('alert')).toHaveTextContent('Connection failed')
    expect(screen.getByLabelText('E-Mail-Adresse')).toBeInTheDocument()
  })
})
