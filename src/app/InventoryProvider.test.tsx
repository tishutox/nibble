import { createElement, type PropsWithChildren } from 'react'
import { act, cleanup, renderHook, waitFor } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import { initialDemoState } from '../data/demo'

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
      ? [
          { id: 'request-id', requested_name: 'Snack', status: 'OPEN', created_at: '2026-01-01' },
          { id: 'archived-request-id', requested_name: 'Archived snack', status: 'ARCHIVED', created_at: '2026-01-02' },
        ]
      : table === 'products'
        ? [{ id: 'product-id', category_id: 'category-id', name: 'Snack', tracking_method: 'PIECE_BASED', package_capacity: 15, unit_of_measure: 'pieces', minimum_sealed_stock: 1, is_active: true, icon_key: 'can-soda', labels: ['vegan', 'nuts'], image_path: 'data:image/png;base64,AAAA' }]
      : table === 'stock_batches'
        ? [{ id: 'batch-id', product_id: 'product-id', remaining_sealed_quantity: 1, package_capacity_snapshot: 15, public_contributor_name: 'Anna' },
          { id: 'opened-batch', product_id: 'product-id', remaining_sealed_quantity: 0, package_capacity_snapshot: 18, public_contributor_name: 'Ben' }]
      : table === 'opened_packages'
        ? [{ id: 'opened-id', product_id: 'product-id', source_batch_id: 'opened-batch', package_code: 'SNK-001', initial_quantity: 18, remaining_quantity: 9, status: 'OPENED', opened_at: '2026-01-01', version: 1 }]
      : table === 'stock_movements'
        ? [{ id: 'movement-id', product_id: 'product-id', stock_batch_id: 'batch-id', movement_type: 'GOODS_RECEIPT', quantity: 1, unit_of_measure: 'packages', created_at: '2026-01-01' }]
      : []
    const result = { data, error: null }
    const query = {
      select: vi.fn(),
      eq: vi.fn(),
      order: vi.fn(),
      limit: vi.fn(),
      maybeSingle: vi.fn().mockResolvedValue(table === 'memberships'
        ? { data: { community_id: 'community-id', role: 'ADMIN' }, error: null }
        : { data: { name: 'Test Community' }, error: null }),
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
  expect(result.current.communityName).toBe('Test Community')
  expect(result.current.membershipRole).toBe('ADMIN')
  expect(rpc).toHaveBeenCalledWith('request_vote_summary', { p_community_id: 'community-id' })
  expect(result.current.state.requests[0].votes).toBe(2)
  expect(result.current.state.requests[0].downvotes).toBe(1)
  expect(result.current.state.requests[0].myVote).toBe(-1)
  expect(result.current.state.requests).toHaveLength(1)
  expect(result.current.state.products[0].sealedBatches?.[0].contributorName).toBe('Anna')
  expect(result.current.state.products[0]).toMatchObject({ icon: 'can-soda', labels: ['vegan', 'nuts'], imageUrl: 'data:image/png;base64,AAAA' })
  expect(result.current.state.packages[0].contributorName).toBe('Ben')
  expect(result.current.state.movements[0].contributorName).toBe('Anna')

  await act(async () => {
    await result.current.receive('product-id', 1, { packageCapacity: 18, contributorName: '  Alex  ' })
  })
  expect(rpc).toHaveBeenCalledWith('receive_stock_with_contributor', expect.objectContaining({ p_contributor_name: 'Alex' }))
  await act(async () => {
    await result.current.receive('product-id', 1, { contributorName: '  ' })
  })
  expect(rpc).toHaveBeenCalledWith('receive_stock_with_contributor', expect.objectContaining({ p_contributor_name: null }))
  await act(async () => {
    await result.current.addProduct({ name: 'New snack', brand: '', category: 'Snacks', trackingMethod: 'PIECE_BASED', packageCapacity: 15, unit: 'pieces', minimum: 1, icon: 'bottle-plastic', labels: ['vegan'] }, 1, ' Alex ')
  })
  expect(rpc).toHaveBeenCalledWith('member_create_product_with_visuals', expect.objectContaining({ p_contributor_name: 'Alex', p_icon_key: 'bottle-plastic', p_labels: ['vegan'] }))
  await act(async () => {
    await result.current.updateProductVisuals('product-id', undefined, ['pork'])
  })
  expect(rpc).toHaveBeenCalledWith('member_update_product_visuals', { p_community_id: 'community-id', p_product_id: 'product-id', p_icon_key: null, p_labels: ['pork'] })
  await act(async () => {
    await result.current.updateProductImage('product-id', 'data:image/jpeg;base64,BBBB')
  })
  expect(rpc).toHaveBeenCalledWith('member_update_product_image', { p_community_id: 'community-id', p_product_id: 'product-id', p_image_path: 'data:image/jpeg;base64,BBBB' })
  await expect(result.current.updateProductImage('product-id', 'https://example.com/tracking-pixel.png')).rejects.toThrow('Ungültiges Bildformat')
  expect(rpc).not.toHaveBeenCalledWith('member_update_product_image', expect.objectContaining({ p_image_path: 'https://example.com/tracking-pixel.png' }))
  await act(async () => {
    await result.current.deleteProduct('product-id')
  })
  expect(rpc).toHaveBeenCalledWith('member_delete_empty_product', { p_community_id: 'community-id', p_product_id: 'product-id' })
})

it('removes a matching snack wish when a demo product is deleted', async () => {
  vi.stubEnv('VITE_DEMO_MODE', 'true')
  vi.resetModules()
  const product = initialDemoState.products.find((item) => item.id === 'cashews')!
  const demoState = {
    ...initialDemoState,
    products: initialDemoState.products.map((item) => item.id === product.id ? { ...item, sealed: 0, sealedBatches: [] } : item),
    requests: [
      ...initialDemoState.requests,
      { id: 'matching-wish', name: ` ${product.name.toUpperCase()} `, votes: 1, status: 'OPEN' as const, createdAt: '2026-01-01' },
      { id: 'unrelated-wish', name: 'Other snack', votes: 1, status: 'OPEN' as const, createdAt: '2026-01-01' },
    ],
  }
  const storage = new Map<string, string>([['voidventory:demo:v1', JSON.stringify(demoState)]])
  vi.stubGlobal('localStorage', {
    getItem: (key: string) => storage.get(key) ?? null,
    setItem: (key: string, value: string) => storage.set(key, value),
    removeItem: (key: string) => storage.delete(key),
  })
  const { InventoryProvider } = await import('./InventoryProvider')
  const { useInventory } = await import('../data/store')
  const wrapper = ({ children }: PropsWithChildren) => createElement(InventoryProvider, null, children)
  const { result } = renderHook(() => useInventory(), { wrapper })

  await act(async () => {
    await result.current.deleteProduct(product.id)
  })

  expect(result.current.state.requests.map((request) => request.id)).not.toContain('matching-wish')
  expect(result.current.state.requests.map((request) => request.id)).toContain('unrelated-wish')
  storage.delete('voidventory:demo:v1')
})
