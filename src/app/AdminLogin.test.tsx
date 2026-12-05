import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { App } from './App'
import type { TurnstileWidgetOptions } from './TurnstileChallenge'

const { signInAdmin } = vi.hoisted(() => ({ signInAdmin: vi.fn() }))

vi.mock('../data/store', () => ({
  useInventory: () => ({
    isDemo: false,
    loading: false,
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
    fireEvent.change(screen.getByLabelText('Email address'), { target: { value: 'admin@example.com' } })
    fireEvent.change(screen.getByLabelText('Password'), { target: { value: 'password' } })
    const submit = screen.getByRole('button', { name: /sign in/i })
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
    expect(screen.getByRole('button', { name: /sign in/i })).toBeDisabled()
    expect(screen.getByRole('status')).toHaveTextContent('Turnstile site key')
  })
})
