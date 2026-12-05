import { useCallback, useEffect, useMemo, useState, type PropsWithChildren } from 'react'
import { initialDemoState } from '../data/demo'
import { InventoryContext, recordMovement, type InventoryActions } from '../data/store'
import { validateConsumption, type InventoryState, type PackageStatus, type Product } from '../domain/inventory'
import { supabase } from '../lib/supabase'

const storageKey = 'voidventory:demo:v1'
const isDemo = import.meta.env.VITE_DEMO_MODE === 'true'
const emptyState: InventoryState = { products: [], packages: [], movements: [], requests: [], proposals: [] }

function readState(): InventoryState {
  if (!isDemo) return emptyState
  try {
    const stored = localStorage.getItem(storageKey)
    if (!stored) return initialDemoState
    const parsed = JSON.parse(stored) as Partial<InventoryState>
    return { ...initialDemoState, ...parsed, proposals: parsed.proposals ?? [] }
  } catch (error) {
    console.error('Unable to load isolated demo data.', error)
    return initialDemoState
  }
}

function readableError(error: { message?: string; code?: string }): Error {
  const known: Record<string, string> = {
    INSUFFICIENT_STOCK: 'This snack was just taken by someone else. The inventory was refreshed.',
    STALE_PACKAGE_VERSION: 'This package changed in the meantime. Check the latest contents and retry.',
    UNAUTHORIZED: 'You are not authorized to perform this action.',
    INVALID_INVITATION: 'That community invitation is invalid or expired.',
    RATE_LIMITED: 'Too many attempts. Please wait a few minutes before trying again.',
    IDEMPOTENCY_KEY_REUSED: 'This request identifier was already used for a different operation.',
    PACKAGE_NOT_OPEN: 'This package is no longer open.',
  }
  const message = error.message ?? error.code ?? 'The request could not be completed.'
  const code = Object.keys(known).find((key) => message.includes(key))
  return new Error(code ? known[code] : message)
}

function productFromRow(row: Record<string, unknown>, categoryNames: Map<string, string>, sealed: number): Product {
  return {
    id: String(row.id),
    name: String(row.name),
    brand: String(row.brand ?? ''),
    category: categoryNames.get(String(row.category_id)) ?? 'Sonstiges',
    trackingMethod: row.tracking_method as Product['trackingMethod'],
    packageCapacity: Number(row.package_capacity),
    unit: row.unit_of_measure as Product['unit'],
    sealed,
    minimum: Number(row.minimum_sealed_stock ?? 0),
    active: Boolean(row.is_active),
    description: typeof row.description === 'string' ? row.description : undefined,
    allergens: typeof row.allergen_information === 'string' ? row.allergen_information : undefined,
  }
}

export function InventoryProvider({ children }: PropsWithChildren) {
  const [state, setState] = useState<InventoryState>(readState)
  const [loading, setLoading] = useState(!isDemo)
  const [userId, setUserId] = useState<string | null>(null)
  const [communityId, setCommunityId] = useState<string | null>(null)
  const [membershipRole, setMembershipRole] = useState<'MEMBER' | 'ADMIN' | null>(null)
  const [error, setError] = useState<string>()

  const loadCommunity = useCallback(async (targetCommunityId: string) => {
    if (!supabase) return
    const [categoriesResult, productsResult, batchesResult, packagesResult, movementsResult, requestsResult, proposalsResult] = await Promise.all([
      supabase.from('categories').select('id,name').eq('community_id', targetCommunityId),
      supabase.from('products').select('id,category_id,sku,name,description,brand,tracking_method,package_capacity,unit_of_measure,minimum_sealed_stock,allergen_information,is_active')
        .eq('community_id', targetCommunityId).eq('is_active', true).order('name'),
      supabase.from('stock_batches').select('product_id,remaining_sealed_quantity').eq('community_id', targetCommunityId),
      supabase.from('opened_packages').select('id,community_id,product_id,source_batch_id,package_code,initial_quantity,remaining_quantity,tracking_method_snapshot,unit_of_measure_snapshot,status,best_before_date,opened_at,recommended_use_by,closed_at,updated_at,version')
        .eq('community_id', targetCommunityId).order('opened_at'),
      supabase.from('stock_movements').select('id,community_id,product_id,stock_batch_id,opened_package_id,transaction_group_id,movement_type,quantity,unit_of_measure,package_capacity_snapshot,quantity_before,quantity_after,reason,notes,reverses_movement_id,created_at')
        .eq('community_id', targetCommunityId).order('created_at', { ascending: false }).limit(100),
      supabase.from('snack_requests').select('id,community_id,product_id,requested_name,description,status,created_at,updated_at')
        .eq('community_id', targetCommunityId).order('created_at', { ascending: false }),
      supabase.from('product_proposals').select('id,proposed_name,proposed_tracking_method,proposed_package_capacity,proposed_quantity,status,created_at')
        .eq('community_id', targetCommunityId).order('created_at', { ascending: false }),
    ])
    const results = [categoriesResult, productsResult, batchesResult, packagesResult, movementsResult, requestsResult, proposalsResult]
    const failed = results.find((result) => result.error)
    if (failed?.error) throw readableError(failed.error)

    const requestIds = (requestsResult.data ?? []).map((request) => request.id)
    const votesResult = requestIds.length
      ? await supabase.from('snack_request_votes').select('request_id').in('request_id', requestIds)
      : { data: [], error: null }
    if (votesResult.error) throw readableError(votesResult.error)

    const categoryNames = new Map((categoriesResult.data ?? []).map((row) => [row.id, row.name]))
    const sealedByProduct = new Map<string, number>()
    for (const batch of batchesResult.data ?? []) {
      sealedByProduct.set(batch.product_id, (sealedByProduct.get(batch.product_id) ?? 0) + batch.remaining_sealed_quantity)
    }
    const products = (productsResult.data ?? []).map((row) =>
      productFromRow(row, categoryNames, sealedByProduct.get(row.id) ?? 0),
    )
    const packages = (packagesResult.data ?? []).map((row) => ({
      id: row.id,
      code: row.package_code,
      productId: row.product_id,
      initial: Number(row.initial_quantity),
      remaining: Number(row.remaining_quantity),
      status: row.status as PackageStatus,
      openedAt: row.opened_at,
      expires: row.recommended_use_by ?? row.best_before_date ?? undefined,
      version: Number(row.version),
    }))
    const movements = (movementsResult.data ?? []).map((row) => ({
      id: row.id,
      productId: row.product_id,
      type: row.movement_type === 'STOCK_ADJUSTMENT_INCREASE' || row.movement_type === 'STOCK_ADJUSTMENT_DECREASE'
        ? 'STOCK_ADJUSTMENT' as const
        : row.movement_type as InventoryState['movements'][number]['type'],
      quantity: Number(row.quantity),
      unit: row.unit_of_measure as Product['unit'],
      packageCode: packages.find((item) => item.id === row.opened_package_id)?.code,
      createdAt: row.created_at,
      note: row.reason ?? row.notes ?? undefined,
    }))
    const votesByRequest = new Map<string, number>()
    for (const vote of votesResult.data ?? []) votesByRequest.set(vote.request_id, (votesByRequest.get(vote.request_id) ?? 0) + 1)
    const requests = (requestsResult.data ?? []).map((row) => ({
      id: row.id,
      name: row.requested_name,
      votes: votesByRequest.get(row.id) ?? 0,
      status: row.status === 'OPEN' ? 'OPEN' as const : row.status === 'PLANNED' ? 'PLANNED' as const : 'FULFILLED' as const,
      createdAt: row.created_at,
    }))
    const proposals = (proposalsResult.data ?? []).map((row) => ({
      id: row.id,
      name: row.proposed_name,
      trackingMethod: row.proposed_tracking_method,
      packageCapacity: Number(row.proposed_package_capacity),
      quantity: row.proposed_quantity,
      createdAt: row.created_at,
      status: row.status,
    }))
    setState({ products, packages, movements, requests, proposals })
  }, [])

  const refresh = useCallback(async () => {
    if (isDemo) return
    if (!supabase) throw new Error('Supabase is not configured.')
    setLoading(true)
    setError(undefined)
    try {
      const { data: sessionData, error: sessionError } = await supabase.auth.getSession()
      if (sessionError) throw sessionError
      const currentUserId = sessionData.session?.user.id ?? null
      setUserId(currentUserId)
      if (!currentUserId) {
        setCommunityId(null)
        setMembershipRole(null)
        setState(emptyState)
        return
      }
      const { data: membership, error: membershipError } = await supabase
        .from('memberships')
        .select('community_id,role')
        .eq('user_id', currentUserId)
        .eq('is_active', true)
        .limit(1)
        .maybeSingle()
      if (membershipError) throw membershipError
      if (!membership) {
        setCommunityId(null)
        setMembershipRole(null)
        setState(emptyState)
        return
      }
      setCommunityId(membership.community_id)
      setMembershipRole(membership.role)
      await loadCommunity(membership.community_id)
    } catch (cause) {
      const normalized = cause instanceof Error ? cause : readableError({})
      setError(normalized.message)
      throw normalized
    } finally {
      setLoading(false)
    }
  }, [loadCommunity])

  useEffect(() => {
    if (isDemo) {
      setLoading(false)
      return
    }
    if (!supabase) {
      setLoading(false)
      return
    }
    let active = true
    void refresh().catch(() => undefined)
    const { data: listener } = supabase.auth.onAuthStateChange(() => {
      if (active) window.setTimeout(() => { void refresh().catch(() => undefined) }, 0)
    })
    return () => {
      active = false
      listener.subscription.unsubscribe()
    }
  }, [refresh])

  useEffect(() => {
    if (isDemo) localStorage.setItem(storageKey, JSON.stringify(state))
  }, [state])

  const update = useCallback((operation: (current: InventoryState) => InventoryState) => {
    if (!isDemo) throw new Error('Production inventory operations must use the authorized Supabase RPC service.')
    setState((current) => operation(current))
  }, [])

  const startGuest = useCallback(async (captchaToken: string) => {
    if (isDemo || !supabase) throw new Error('Guest sign-in is unavailable.')
    if (!captchaToken) throw new Error('Complete the CAPTCHA before continuing.')
    const { error: authError } = await supabase.auth.signInAnonymously({ options: { captchaToken } })
    if (authError) throw readableError(authError)
    await refresh()
  }, [refresh])

  const signInAdmin = useCallback(async (email: string, password: string, captchaToken: string) => {
    if (isDemo || !supabase) throw new Error('Administrator sign-in is unavailable.')
    if (!captchaToken) throw new Error('Complete the CAPTCHA before continuing.')
    const { error: authError } = await supabase.auth.signInWithPassword({ email, password, options: { captchaToken } })
    if (authError) throw readableError(authError)
    await refresh()
    const { data: membership, error: membershipError } = await supabase.from('memberships')
      .select('role').eq('user_id', (await supabase.auth.getSession()).data.session?.user.id ?? '').eq('is_active', true).limit(1).maybeSingle()
    if (membershipError) throw readableError(membershipError)
    if (membership?.role !== 'ADMIN') {
      await supabase.auth.signOut()
      setCommunityId(null)
      setMembershipRole(null)
      throw new Error('This account does not have administrator access for the community.')
    }
  }, [refresh])

  const redeemInvitation = useCallback(async (code: string, displayName?: string) => {
    if (isDemo || !supabase) throw new Error('Invitation redemption is unavailable.')
    const { data, error: rpcError } = await supabase.rpc('redeem_invitation_code', {
      p_code: code,
      p_display_name: displayName || null,
    })
    if (rpcError) throw readableError(rpcError)
    if (!data?.ok) throw readableError({ message: data?.code ?? 'INVALID_INVITATION' })
    await refresh()
  }, [refresh])

  const signOut = useCallback(async () => {
    if (!supabase) return
    const { error: authError } = await supabase.auth.signOut()
    if (authError) throw readableError(authError)
    setUserId(null)
    setCommunityId(null)
    setMembershipRole(null)
    setState(emptyState)
  }, [])

  const consume = useCallback<InventoryActions['consume']>(async (product, packageId, amount) => {
    if (!isDemo) {
      if (!supabase || !communityId) throw new Error('Redeem a community invitation before consuming inventory.')
      const key = crypto.randomUUID()
      let rpcError
      if (product.trackingMethod === 'WHOLE_UNIT') {
        const result = await supabase.rpc('consume_whole_units', {
          p_community_id: communityId, p_product_id: product.id, p_quantity: amount, p_idempotency_key: key,
        })
        rpcError = result.error
      } else {
        const pkg = state.packages.find((item) => item.id === packageId)
        if (!pkg) throw new Error('Choose an active opened package or open a sealed one.')
        const validation = validateConsumption(product, pkg.remaining, amount)
        if (validation) throw new Error(validation)
        const result = await supabase.rpc('consume_package', {
          p_community_id: communityId, p_package_id: pkg.id, p_quantity: amount,
          p_expected_version: pkg.version ?? 1, p_idempotency_key: key,
        })
        rpcError = result.error
      }
      if (rpcError) throw readableError(rpcError)
      await refresh()
      return
    }
    if (product.trackingMethod === 'WHOLE_UNIT') {
      if (!Number.isInteger(amount) || amount < 1 || amount > product.sealed) throw new Error('INSUFFICIENT_STOCK')
      update((current) => ({
        ...current,
        products: current.products.map((item) => item.id === product.id ? { ...item, sealed: item.sealed - amount } : item),
        movements: [recordMovement(current, product, 'WHOLE_PACKAGE_CONSUMPTION', amount), ...current.movements],
      }))
      return
    }
    const activePackage = state.packages.find((item) => item.id === packageId && item.status === 'OPENED')
    if (!activePackage) throw new Error('Choose an active opened package or open a sealed one.')
    const validation = validateConsumption(product, activePackage.remaining, amount)
    if (validation) throw new Error(validation)
    update((current) => {
      const currentPackage = current.packages.find((item) => item.id === activePackage.id)
      if (!currentPackage || currentPackage.status !== 'OPENED') throw new Error('INSUFFICIENT_STOCK')
      const newRemaining = product.trackingMethod === 'PERCENTAGE_BASED' ? amount : currentPackage.remaining - amount
      const consumed = currentPackage.remaining - newRemaining
      const updatedPackage = { ...currentPackage, remaining: newRemaining, status: (newRemaining === 0 ? 'CONSUMED' : 'OPENED') as PackageStatus }
      return {
        ...current,
        packages: current.packages.map((item) => item.id === updatedPackage.id ? updatedPackage : item),
        movements: [recordMovement(current, product, 'PARTIAL_CONSUMPTION', consumed, currentPackage), ...current.movements],
      }
    })
  }, [communityId, refresh, state.packages, update])

  const consumeSealedPackages = useCallback<InventoryActions['consumeSealedPackages']>(async (product, quantity) => {
    if (!Number.isInteger(quantity) || quantity < 1) throw new Error('Choose a positive number of packages.')
    if (!isDemo) {
      if (!supabase || !communityId) throw new Error('Redeem a community invitation before consuming inventory.')
      const result = await supabase.rpc('consume_whole_packages', {
        p_community_id: communityId, p_product_id: product.id, p_quantity: quantity, p_idempotency_key: crypto.randomUUID(),
      })
      if (result.error) throw readableError(result.error)
      await refresh()
      return
    }
    if (product.sealed < quantity) throw new Error('INSUFFICIENT_STOCK')
    update((current) => ({
      ...current,
      products: current.products.map((item) => item.id === product.id ? { ...item, sealed: item.sealed - quantity } : item),
      movements: [{
        ...recordMovement(current, product, 'WHOLE_PACKAGE_CONSUMPTION', quantity * product.packageCapacity),
        unit: product.unit,
      }, ...current.movements],
    }))
  }, [communityId, refresh, update])

  const openPackage = useCallback<InventoryActions['openPackage']>(async (product, consumeImmediately) => {
    if (!isDemo) {
      if (!supabase || !communityId) throw new Error('Redeem a community invitation before opening packages.')
      const result = consumeImmediately === undefined
        ? await supabase.rpc('open_package', {
            p_community_id: communityId, p_product_id: product.id, p_idempotency_key: crypto.randomUUID(), p_batch_id: null,
          })
        : await supabase.rpc('open_and_consume_package', {
            p_community_id: communityId, p_product_id: product.id, p_quantity: consumeImmediately,
            p_idempotency_key: crypto.randomUUID(), p_batch_id: null,
          })
      if (result.error) throw readableError(result.error)
      await refresh()
      return
    }
    if (!Number.isInteger(product.sealed) || product.sealed < 1) throw new Error('INSUFFICIENT_STOCK')
    if (consumeImmediately !== undefined && (product.trackingMethod === 'PERCENTAGE_BASED'
      ? (!Number.isInteger(consumeImmediately) || consumeImmediately < 0 || consumeImmediately >= 100)
      : (consumeImmediately <= 0 || consumeImmediately >= product.packageCapacity))) {
      throw new Error('Enter a valid partial consumption amount.')
    }
    update((current) => {
      const available = current.products.find((item) => item.id === product.id)
      if (!available || available.sealed < 1) throw new Error('INSUFFICIENT_STOCK')
      const count = current.packages.filter((item) => item.productId === product.id).length + 1
      const code = `${product.name.replace(/[^A-Z]/gi, '').slice(0, 3).toUpperCase()}-${String(count).padStart(3, '0')}`
      const remaining = product.trackingMethod === 'PERCENTAGE_BASED'
        ? (consumeImmediately ?? 100)
        : product.packageCapacity - (consumeImmediately ?? 0)
      const packageRecord = {
        id: crypto.randomUUID(), code, productId: product.id, initial: product.packageCapacity,
        remaining, status: (remaining === 0 ? 'CONSUMED' : 'OPENED') as PackageStatus, openedAt: new Date().toISOString(),
      }
      return {
        ...current,
        products: current.products.map((item) => item.id === product.id ? { ...item, sealed: item.sealed - 1 } : item),
        packages: [packageRecord, ...current.packages],
        movements: [
          recordMovement(current, product, 'PACKAGE_OPENED', 1, packageRecord),
          ...(consumeImmediately !== undefined ? [recordMovement(current, product, 'PARTIAL_CONSUMPTION', product.packageCapacity - remaining, packageRecord)] : []),
          ...current.movements,
        ],
      }
    })
  }, [communityId, refresh, update])

  const discardPackage = useCallback<InventoryActions['discardPackage']>(async (packageId, reason) => {
    if (!['SPOILED', 'EXPIRED', 'DAMAGED', 'CONTAMINATED', 'OTHER'].includes(reason)) {
      throw new Error('Choose a valid disposal reason.')
    }
    if (!isDemo) {
      if (!supabase || !communityId) throw new Error('Redeem a community invitation before disposing inventory.')
      const result = await supabase.rpc('discard_opened_package', {
        p_community_id: communityId, p_package_id: packageId,
        p_reason: reason, p_idempotency_key: crypto.randomUUID(),
      })
      if (result.error) throw readableError(result.error)
      await refresh()
      return
    }
    update((current) => {
      const pkg = current.packages.find((item) => item.id === packageId && item.status === 'OPENED')
      if (!pkg) throw new Error('PACKAGE_NOT_OPEN')
      const product = current.products.find((item) => item.id === pkg.productId)
      if (!product) throw new Error('PRODUCT_NOT_FOUND')
      return {
        ...current,
        packages: current.packages.map((item) => item.id === packageId
          ? { ...item, status: 'DISCARDED' as const }
          : item),
        movements: [recordMovement(current, product, 'PACKAGE_DISCARDED', pkg.remaining, pkg), ...current.movements],
      }
    })
  }, [communityId, refresh, update])

  const receive = useCallback<InventoryActions['receive']>(async (productId, quantity, details) => {
    if (!Number.isInteger(quantity) || quantity <= 0) throw new Error('Enter a positive number of packages.')
    if (!isDemo) {
      if (!supabase || !communityId) throw new Error('Redeem a community invitation before contributing.')
      const result = await supabase.rpc('receive_stock', {
        p_community_id: communityId, p_product_id: productId, p_quantity: quantity,
        p_best_before: details?.bestBefore || null, p_idempotency_key: crypto.randomUUID(),
        p_contributor_name: null, p_anonymous: true, p_notes: details?.notes || null,
      })
      if (result.error) throw readableError(result.error)
      await refresh()
      return
    }
    update((current) => {
      const product = current.products.find((item) => item.id === productId)
      if (!product) throw new Error('PRODUCT_NOT_FOUND')
      return {
        ...current,
        products: current.products.map((item) => item.id === productId ? { ...item, sealed: item.sealed + quantity } : item),
        movements: [{ ...recordMovement(current, product, 'GOODS_RECEIPT', quantity), note: details?.notes || product.name }, ...current.movements],
      }
    })
  }, [communityId, refresh, update])

  const addRequest = useCallback<InventoryActions['addRequest']>(async (name) => {
    const cleaned = name.trim()
    if (!cleaned) throw new Error('Enter a snack name.')
    if (!isDemo) {
      if (!supabase || !communityId) throw new Error('Redeem a community invitation before requesting snacks.')
      const result = await supabase.rpc('create_snack_request', {
        p_community_id: communityId, p_requested_name: cleaned, p_description: null,
      })
      if (result.error) throw readableError(result.error)
      if (result.data && !result.data.ok) throw readableError({ message: result.data.code ?? 'DUPLICATE_REQUEST' })
      await refresh()
      return
    }
    update((current) => {
      if (current.requests.some((request) => request.name.toLowerCase() === cleaned.toLowerCase() && request.status === 'OPEN')) {
        throw new Error('A request for this snack is already open. Add your vote instead.')
      }
      const request: InventoryState['requests'][number] = {
        id: crypto.randomUUID(), name: cleaned, votes: 1, status: 'OPEN', createdAt: new Date().toISOString(),
      }
      return { ...current, requests: [request, ...current.requests] }
    })
  }, [communityId, refresh, update])

  const vote = useCallback<InventoryActions['vote']>(async (requestId) => {
    if (!isDemo) {
      if (!supabase || !communityId) throw new Error('Redeem a community invitation before voting.')
      const result = await supabase.rpc('toggle_request_vote', { p_community_id: communityId, p_request_id: requestId })
      if (result.error) throw readableError(result.error)
      await refresh()
      return
    }
    update((current) => ({
      ...current,
      requests: current.requests.map((request) => request.id === requestId ? { ...request, votes: request.votes + 1 } : request),
    }))
  }, [communityId, refresh, update])

  const addProduct = useCallback<InventoryActions['addProduct']>(async (draft, quantity) => {
    if (!draft.name.trim() || !Number.isInteger(quantity) || quantity < 1) throw new Error('Check the product name and package quantity.')
    if (!isDemo) {
      if (!supabase || !communityId || membershipRole !== 'ADMIN') throw new Error('Administrator access is required.')
      const result = await supabase.rpc('admin_create_product', {
        p_community_id: communityId, p_name: draft.name.trim(), p_brand: draft.brand || null,
        p_category_name: draft.category, p_tracking_method: draft.trackingMethod,
        p_package_capacity: draft.packageCapacity, p_unit_of_measure: draft.unit,
        p_quantity: quantity, p_minimum_sealed_stock: draft.minimum,
      })
      if (result.error) throw readableError(result.error)
      await refresh()
      return
    }
    update((current) => {
      const product: Product = { ...draft, id: crypto.randomUUID(), sealed: quantity, active: true }
      return {
        ...current,
        products: [product, ...current.products],
        movements: [recordMovement(current, product, 'GOODS_RECEIPT', quantity), ...current.movements],
      }
    })
  }, [communityId, membershipRole, refresh, update])

  const submitProposal = useCallback<InventoryActions['submitProposal']>(async (draft, quantity) => {
    if (!isDemo) {
      if (!supabase || !communityId) throw new Error('Redeem a community invitation before suggesting products.')
      const result = await supabase.rpc('submit_product_proposal', {
        p_community_id: communityId,
        p_name: draft.name.trim(),
        p_barcode: null,
        p_category_id: null,
        p_tracking_method: draft.trackingMethod,
        p_package_capacity: draft.packageCapacity,
        p_quantity: quantity,
      })
      if (result.error) throw readableError(result.error)
      return
    }
    update((current) => ({
      ...current,
      proposals: [{
        id: crypto.randomUUID(), name: draft.name, trackingMethod: draft.trackingMethod,
        packageCapacity: draft.packageCapacity, quantity, createdAt: new Date().toISOString(), status: 'PENDING',
      }, ...current.proposals],
    }))
  }, [communityId, update])

  const finalizeStocktake = useCallback<InventoryActions['finalizeStocktake']>(async (counts) => {
    if (!isDemo) throw new Error('Production stocktake finalization is disabled until its transactional RPC is deployed.')
    update((current) => {
      const adjustments = current.products.flatMap((product) => {
        const counted = counts[product.id]
        if (!Number.isInteger(counted) || counted < 0 || counted === product.sealed) return []
        const difference = counted - product.sealed
        return [{
          ...recordMovement(current, product, 'STOCKTAKE_ADJUSTMENT', Math.abs(difference)),
          unit: 'packages' as const,
          note: `Stocktake adjustment ${difference > 0 ? '+' : ''}${difference}`,
        }]
      })
      return {
        ...current,
        products: current.products.map((product) => Number.isInteger(counts[product.id]) && counts[product.id] >= 0
          ? { ...product, sealed: counts[product.id] }
          : product),
        movements: [...adjustments, ...current.movements],
      }
    })
  }, [update])

  const value = useMemo(() => ({
    state, isDemo, loading, error, userId, communityId, membershipRole, startGuest, signInAdmin,
    redeemInvitation, signOut, refresh, consume, consumeSealedPackages, openPackage, discardPackage, receive, addRequest, vote, addProduct, submitProposal, finalizeStocktake,
  }), [state, loading, error, userId, communityId, membershipRole, startGuest, signInAdmin, redeemInvitation, signOut, refresh, consume, consumeSealedPackages, openPackage, discardPackage, receive, addRequest, vote, addProduct, submitProposal, finalizeStocktake])

  return <InventoryContext.Provider value={value}>{children}</InventoryContext.Provider>
}
