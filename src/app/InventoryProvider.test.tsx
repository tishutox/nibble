import { createElement, type PropsWithChildren } from 'react'
import { cleanup, renderHook, waitFor } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'

const { signInWithPassword, getSession, onAuthStateChange, from, rpc } = vi.hoisted(() => ({
  signInWithPassword: vi.fn(),
  getSession: vi.fn(),
  onAuthStateChange: vi.fn(),
  from: vi.fn(),
  rpc: vi.fn(),
}))

vi.mock('../lib/supabase', () => ({
  supabase: {
    auth: {
      getSession,
      onAuthStateChange,
      signInWithPassword,
    },
    from,
    rpc,
  },
}))

afterEach(() => {
  cleanup()
  vi.unstubAllEnvs()
  vi.resetAllMocks()
})

it('sends the administrator CAPTCHA token to Supabase', async () => {
  vi.stubEnv('VITE_DEMO_MODE', 'false')
  getSession.mockResolvedValue({ data: { session: null }, error: null })
  onAuthStateChange.mockReturnValue({ data: { subscription: { unsubscribe: vi.fn() } } })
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

it('loads vote totals and the current vote without exposing voter identities', async () => {
  vi.stubEnv('VITE_DEMO_MODE', 'false')
  getSession.mockResolvedValue({ data: { session: { user: { id: 'user-id' } } }, error: null })
  onAuthStateChange.mockReturnValue({ data: { subscription: { unsubscribe: vi.fn() } } })
  rpc.mockResolvedValue({ data: [{ request_id: 'request-id', upvotes: 2, downvotes: 1, my_vote: -1 }], error: null })
  from.mockImplementation((table: string) => {
    const data = table === 'snack_requests'
      ? [{ id: 'request-id', requested_name: 'Snack', status: 'OPEN', created_at: '2026-01-01' }]
      : []
    const result = { data, error: null }
    const query = {
      select: vi.fn(),
      eq: vi.fn(),
      order: vi.fn(),
      limit: vi.fn(),
      maybeSingle: vi.fn().mockResolvedValue({ data: { community_id: 'community-id', role: 'ADMIN' }, error: null }),
      then: Promise.resolve(result).then.bind(Promise.resolve(result)),
    }
    query.select.mockReturnValue(query)
    query.eq.mockReturnValue(query)
    query.order.mockReturnValue(query)
    query.limit.mockReturnValue(query)
    return query
  })

  const { InventoryProvider } = await import('./InventoryProvider')
  const { useInventory } = await import('../data/store')
  const wrapper = ({ children }: PropsWithChildren) => createElement(InventoryProvider, null, children)
  const { result } = renderHook(() => useInventory(), { wrapper })
  await waitFor(() => expect(result.current.loading).toBe(false))
  expect(result.current.error).toBeUndefined()
  expect(rpc).toHaveBeenCalledWith('request_vote_summary', { p_community_id: 'community-id' })
  expect(result.current.state.requests[0].votes).toBe(2)
  expect(result.current.state.requests[0].downvotes).toBe(1)
  expect(result.current.state.requests[0].myVote).toBe(-1)
})
