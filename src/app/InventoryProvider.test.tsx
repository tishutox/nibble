import { createElement, type PropsWithChildren } from 'react'
import { cleanup, renderHook, waitFor } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'

const { signInWithPassword } = vi.hoisted(() => ({ signInWithPassword: vi.fn() }))

vi.mock('../lib/supabase', () => ({
  supabase: {
    auth: {
      getSession: vi.fn().mockResolvedValue({ data: { session: null }, error: null }),
      onAuthStateChange: vi.fn(() => ({ data: { subscription: { unsubscribe: vi.fn() } } })),
      signInWithPassword,
    },
  },
}))

afterEach(() => {
  cleanup()
  vi.unstubAllEnvs()
  vi.resetAllMocks()
})

it('sends the administrator CAPTCHA token to Supabase', async () => {
  vi.stubEnv('VITE_DEMO_MODE', 'false')
  signInWithPassword.mockResolvedValue({ error: { message: 'Invalid credentials' } })
  const { InventoryProvider } = await import('./InventoryProvider')
  const { useInventory } = await import('../data/store')
  const wrapper = ({ children }: PropsWithChildren) => createElement(InventoryProvider, null, children)
  const { result } = renderHook(() => useInventory(), { wrapper })
  await waitFor(() => expect(result.current.loading).toBe(false))

  await expect(result.current.signInAdmin('admin@example.com', 'password', 'captcha-token'))
    .rejects.toThrow('Invalid credentials')
  expect(signInWithPassword).toHaveBeenCalledWith({
    email: 'admin@example.com',
    password: 'password',
    options: { captchaToken: 'captcha-token' },
  })
})
