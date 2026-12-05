import { useCallback, useEffect, useMemo, useState, type PropsWithChildren } from 'react'
import { initialDemoState } from '../data/demo'
import { InventoryContext, recordMovement, type InventoryActions } from '../data/store'
import { validateConsumption, type InventoryState, type PackageStatus, type Product } from '../domain/inventory'
import { isProductIcon, isProductLabel } from '../domain/productVisuals'
import { supabase } from '../lib/supabase'

const storageKey = 'voidventory:demo:v1'
const isDemo = import.meta.env.VITE_DEMO_MODE === 'true'
const emptyState: InventoryState = { products: [], packages: [], movements: [], requests: [], proposals: [] }

function readState(): InventoryState {
  if (!isDemo) return emptyState
  try {
    const stored = localStorage.getItem(storageKey)
    const parsed = stored ? JSON.parse(stored) as Partial<InventoryState> : initialDemoState
    const result = { ...initialDemoState, ...parsed, proposals: parsed.proposals ?? [] }
    return {
      ...result,
      products: result.products.map((product) => ({
        ...product,
        sealedBatches: product.sealedBatches ?? [{ id: `legacy-${product.id}`, quantity: product.sealed, capacity: product.packageCapacity }],
      })),
    }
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
    PRODUCT_NOT_EMPTY: 'Only empty products without stock can be deleted.',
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
    icon: isProductIcon(row.icon_key) ? row.icon_key : undefined,
    labels: Array.isArray(row.labels) ? row.labels.filter(isProductLabel) : [],
    imageUrl: typeof row.image_path === 'string' && row.image_path ? row.image_path : undefined,
  }
}

function takeDemoBatches(product: Product, quantity: number, batchId?: string): Product['sealedBatches'] {
  let remaining = quantity
  const batches = product.sealedBatches ?? [{ id: `legacy-${product.id}`, quantity: product.sealed, capacity: product.packageCapacity }]
  const updated = batches.map((batch) => {
    if (remaining === 0 || (batchId && batch.id !== batchId)) return batch
    const taken = Math.min(batch.quantity, remaining)
    remaining -= taken
    return { ...batch, quantity: batch.quantity - taken }
  })
  if (remaining > 0) throw new Error('INSUFFICIENT_STOCK')
  return updated.filter((batch) => batch.quantity > 0)
}

export function InventoryProvider({ children }: PropsWithChildren) {
  const [state, setState] = useState<InventoryState>(readState)
  const [loading, setLoading] = useState(!isDemo)
  const [userId, setUserId] = useState<string | null>(null)
  const [communityId, setCommunityId] = useState<string | null>(null)
  const [communityName, setCommunityName] = useState<string | null>(null)
  const [membershipRole, setMembershipRole] = useState<'MEMBER' | 'ADMIN' | null>(null)
  const [categories, setCategories] = useState<string[]>(isDemo ? ['Süßigkeiten', 'Salzige Snacks', 'Getränke', 'Gebäck', 'Sonstiges'] : [])
  const [error, setError] = useState<string>()

  const loadCommunity = useCallback(async (targetCommunityId: string) => {
    if (!supabase) return
    const [categoriesResult, productsResult, batchesResult, packagesResult, movementsResult, requestsResult, proposalsResult] = await Promise.all([
      supabase.from('categories').select('id,name').eq('community_id', targetCommunityId).eq('is_active', true),
      supabase.from('products').select('id,category_id,sku,name,description,brand,tracking_method,package_capacity,unit_of_measure,minimum_sealed_stock,allergen_information,is_active,icon_key,labels,image_path')
        .eq('community_id', targetCommunityId).eq('is_active', true).order('name'),
      supabase.from('stock_batches').select('id,product_id,remaining_sealed_quantity,package_capacity_snapshot,best_before_date,public_contributor_name').eq('community_id', targetCommunityId).order('best_before_date', { nullsFirst: false }).order('received_at'),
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

    const activeRequests = (requestsResult.data ?? []).filter((request) => request.status !== 'ARCHIVED')
    const requestIds = activeRequests.map((request) => request.id)
    const votesResult = requestIds.length
      ? await supabase.rpc('request_vote_summary', { p_community_id: targetCommunityId })
      : { data: [], error: null }
    if (votesResult.error) throw readableError(votesResult.error)

    const categoryNames = new Map((categoriesResult.data ?? []).map((row) => [row.id, row.name]))
    setCategories((categoriesResult.data ?? []).map((row) => row.name))
    const contributorByBatch = new Map((batchesResult.data ?? []).map((batch) => [batch.id, batch.public_contributor_name]))
    const sealedByProduct = new Map<string, number>()
    for (const batch of batchesResult.data ?? []) {
      sealedByProduct.set(batch.product_id, (sealedByProduct.get(batch.product_id) ?? 0) + batch.remaining_sealed_quantity)
    }
    const products = (productsResult.data ?? []).map((row) =>
      ({
        ...productFromRow(row, categoryNames, sealedByProduct.get(row.id) ?? 0),
        sealedBatches: (batchesResult.data ?? []).filter((batch) => batch.product_id === row.id && batch.remaining_sealed_quantity > 0).map((batch) => ({
          id: batch.id, quantity: batch.remaining_sealed_quantity, capacity: Number(batch.package_capacity_snapshot),
          bestBefore: batch.best_before_date ?? undefined, contributorName: batch.public_contributor_name ?? undefined,
        })),
      }),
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
      contributorName: contributorByBatch.get(row.source_batch_id) ?? undefined,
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
      contributorName: row.movement_type === 'GOODS_RECEIPT' ? contributorByBatch.get(row.stock_batch_id) ?? undefined : undefined,
    }))
    const votesByRequest = new Map<string, { upvotes: number; downvotes: number; my_vote: number | null }>(
      (votesResult.data ?? []).map((vote: { request_id: string; upvotes: number; downvotes: number; my_vote: number | null }) => [vote.request_id, vote]),
    )
    const requests = activeRequests.map((row) => ({
      id: row.id,
      name: row.requested_name,
      votes: Number(votesByRequest.get(row.id)?.upvotes ?? 0),
      downvotes: Number(votesByRequest.get(row.id)?.downvotes ?? 0),
      myVote: votesByRequest.get(row.id)?.my_vote === 1 ? 1 as const : votesByRequest.get(row.id)?.my_vote === -1 ? -1 as const : null,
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

  const refresh = useCallback(async (background = false) => {
    if (isDemo) return
    if (!supabase) throw new Error('Supabase is not configured.')
    if (!background) setLoading(true)
    setError(undefined)
    try {
      const { data: sessionData, error: sessionError } = await supabase.auth.getSession()
      if (sessionError) throw sessionError
      const currentUserId = sessionData.session?.user.id ?? null
      setUserId(currentUserId)
      if (!currentUserId) {
        setCommunityId(null)
        setCommunityName(null)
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
        setCommunityName(null)
        setMembershipRole(null)
        setState(emptyState)
        return
      }
      const { data: community, error: communityError } = await supabase
        .from('communities')
        .select('name')
        .eq('id', membership.community_id)
        .eq('is_active', true)
        .maybeSingle()
      if (communityError) throw readableError(communityError)
      if (!community) throw new Error('The active community could not be loaded.')
      setCommunityId(membership.community_id)
      setCommunityName(community.name)
      setMembershipRole(membership.role)
      await loadCommunity(membership.community_id)
    } catch (cause) {
      const normalized = cause instanceof Error ? cause : readableError({})
      setError(normalized.message)
      throw normalized
    } finally {
      if (!background) setLoading(false)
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
    setCommunityName(null)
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
        products: current.products.map((item) => item.id === product.id ? { ...item, sealed: item.sealed - amount, sealedBatches: takeDemoBatches(item, amount) } : item),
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
      products: current.products.map((item) => item.id === product.id ? { ...item, sealed: item.sealed - quantity, sealedBatches: takeDemoBatches(item, quantity) } : item),
      movements: [{
        ...recordMovement(current, product, 'WHOLE_PACKAGE_CONSUMPTION', quantity * product.packageCapacity),
        unit: product.unit,
      }, ...current.movements],
    }))
  }, [communityId, refresh, update])

  const openPackage = useCallback<InventoryActions['openPackage']>(async (product, consumeImmediately, batchId) => {
    if (!isDemo) {
      if (!supabase || !communityId) throw new Error('Redeem a community invitation before opening packages.')
      const result = consumeImmediately === undefined
        ? await supabase.rpc('open_package', {
            p_community_id: communityId, p_product_id: product.id, p_idempotency_key: crypto.randomUUID(), p_batch_id: batchId ?? null,
          })
        : await supabase.rpc('open_and_consume_package', {
            p_community_id: communityId, p_product_id: product.id, p_quantity: consumeImmediately,
            p_idempotency_key: crypto.randomUUID(), p_batch_id: batchId ?? null,
          })
      if (result.error) throw readableError(result.error)
      await refresh()
      return
    }
    if (!Number.isInteger(product.sealed) || product.sealed < 1) throw new Error('INSUFFICIENT_STOCK')
    const batch = product.sealedBatches?.find((item) => item.id === batchId) ?? (!batchId ? product.sealedBatches?.find((item) => item.quantity > 0) : undefined)
    if (!batch || batch.quantity < 1) throw new Error('INSUFFICIENT_STOCK')
    if (consumeImmediately !== undefined && (product.trackingMethod === 'PERCENTAGE_BASED'
      ? (!Number.isInteger(consumeImmediately) || consumeImmediately < 0 || consumeImmediately >= 100)
      : (consumeImmediately <= 0 || consumeImmediately > batch.capacity || (product.trackingMethod === 'PIECE_BASED' && !Number.isInteger(consumeImmediately))))) {
      throw new Error('Enter a valid partial consumption amount.')
    }
    update((current) => {
      const available = current.products.find((item) => item.id === product.id)
      if (!available || available.sealed < 1) throw new Error('INSUFFICIENT_STOCK')
      const count = current.packages.filter((item) => item.productId === product.id).length + 1
      const code = `${product.name.replace(/[^A-Z]/gi, '').slice(0, 3).toUpperCase()}-${String(count).padStart(3, '0')}`
      const remaining = product.trackingMethod === 'PERCENTAGE_BASED'
        ? (consumeImmediately ?? 100)
        : batch.capacity - (consumeImmediately ?? 0)
      const packageRecord = {
        id: crypto.randomUUID(), code, productId: product.id, initial: batch.capacity,
        remaining, status: (remaining === 0 ? 'CONSUMED' : 'OPENED') as PackageStatus, openedAt: new Date().toISOString(),
        contributorName: batch.contributorName,
      }
      return {
        ...current,
        products: current.products.map((item) => item.id === product.id ? { ...item, sealed: item.sealed - 1, sealedBatches: takeDemoBatches(item, 1, batch.id) } : item),
        packages: [packageRecord, ...current.packages],
        movements: [
          recordMovement(current, product, 'PACKAGE_OPENED', 1, packageRecord),
          ...(consumeImmediately !== undefined ? [recordMovement(current, product, 'PARTIAL_CONSUMPTION', batch.capacity - remaining, packageRecord)] : []),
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
    const product = state.products.find((item) => item.id === productId)
    if (!product) throw new Error('PRODUCT_NOT_FOUND')
    const capacity = details?.packageCapacity ?? product.packageCapacity
    const contributorName = details?.contributorName?.trim() || undefined
    if (contributorName && contributorName.length > 80) throw new Error('Der Name darf höchstens 80 Zeichen lang sein.')
    if (!Number.isFinite(capacity) || capacity <= 0 || capacity > 999999999.999 || Math.abs(capacity * 1000 - Math.round(capacity * 1000)) > 1e-6
      || (product.trackingMethod === 'PIECE_BASED' && !Number.isInteger(capacity))
      || (product.trackingMethod === 'WHOLE_UNIT' && capacity !== 1) || (product.trackingMethod === 'PERCENTAGE_BASED' && capacity !== 100)) throw new Error('Invalid package contents.')
    if (!isDemo) {
      if (!supabase || !communityId) throw new Error('Redeem a community invitation before contributing.')
      const result = await supabase.rpc('receive_stock_with_contributor', {
        p_community_id: communityId, p_product_id: productId, p_quantity: quantity,
        p_best_before: details?.bestBefore || null, p_idempotency_key: crypto.randomUUID(),
        p_contributor_name: contributorName ?? null, p_notes: details?.notes || null, p_package_capacity: capacity,
      })
      if (result.error) throw readableError(result.error)
      await refresh(true)
      return
    }
    update((current) => {
      const product = current.products.find((item) => item.id === productId)
      if (!product) throw new Error('PRODUCT_NOT_FOUND')
      return {
        ...current,
        products: current.products.map((item) => item.id === productId ? { ...item, sealed: item.sealed + quantity, sealedBatches: [...(item.sealedBatches ?? []), { id: crypto.randomUUID(), quantity, capacity, bestBefore: details?.bestBefore || undefined, contributorName }] } : item),
        movements: [{ ...recordMovement(current, product, 'GOODS_RECEIPT', quantity), note: details?.notes || product.name, contributorName }, ...current.movements],
      }
    })
  }, [communityId, refresh, state.products, update])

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
        id: crypto.randomUUID(), name: cleaned, votes: 1, downvotes: 0, myVote: 1, status: 'OPEN', createdAt: new Date().toISOString(),
      }
      return { ...current, requests: [request, ...current.requests] }
    })
  }, [communityId, refresh, update])

  const vote = useCallback<InventoryActions['vote']>(async (requestId, direction) => {
    if (!isDemo) {
      if (!supabase || !communityId) throw new Error('Redeem a community invitation before voting.')
      const result = await supabase.rpc('set_request_vote', { p_community_id: communityId, p_request_id: requestId, p_direction: direction })
      if (result.error) throw readableError(result.error)
      await refresh(true)
      return
    }
    update((current) => ({
      ...current,
      requests: current.requests.map((request) => {
        if (request.id !== requestId) return request
        if (request.status !== 'OPEN') throw new Error('This request is not open for voting.')
        const next = request.myVote === direction ? null : direction
        return {
          ...request,
          votes: request.votes - (request.myVote === 1 ? 1 : 0) + (next === 1 ? 1 : 0),
          downvotes: (request.downvotes ?? 0) - (request.myVote === -1 ? 1 : 0) + (next === -1 ? 1 : 0),
          myVote: next,
        }
      }),
    }))
  }, [communityId, refresh, update])

  const addProduct = useCallback<InventoryActions['addProduct']>(async (draft, quantity, name) => {
    if (!draft.name.trim() || !Number.isInteger(quantity) || quantity < 1) throw new Error('Check the product name and package quantity.')
    const contributorName = name?.trim() || undefined
    if (contributorName && contributorName.length > 80) throw new Error('Der Name darf höchstens 80 Zeichen lang sein.')
    if (!isDemo) {
      if (!supabase || !communityId) throw new Error('An active community membership is required.')
      const result = await supabase.rpc('member_create_product_with_visuals', {
        p_community_id: communityId, p_name: draft.name.trim(), p_brand: draft.brand || null,
        p_category_name: draft.category, p_tracking_method: draft.trackingMethod,
        p_package_capacity: draft.packageCapacity, p_unit_of_measure: draft.unit,
        p_quantity: quantity, p_minimum_sealed_stock: draft.minimum, p_contributor_name: contributorName ?? null,
        p_icon_key: draft.icon ?? null, p_labels: draft.labels ?? [],
      })
      if (result.error) throw readableError(result.error)
      await refresh(true)
      return
    }
    update((current) => {
      const product: Product = { ...draft, id: crypto.randomUUID(), sealed: quantity, active: true, sealedBatches: [{ id: crypto.randomUUID(), quantity, capacity: draft.packageCapacity, contributorName }] }
      return {
        ...current,
        products: [product, ...current.products],
        movements: [{ ...recordMovement(current, product, 'GOODS_RECEIPT', quantity), contributorName }, ...current.movements],
      }
    })
  }, [communityId, refresh, update])

  const updateProductVisuals = useCallback<InventoryActions['updateProductVisuals']>(async (productId, icon, labels) => {
    if (icon !== undefined && !isProductIcon(icon) || !labels.every(isProductLabel)) throw new Error('Ungültiges Produkt-Icon oder Label.')
    if (!isDemo) {
      if (!supabase || !communityId) throw new Error('An active community membership is required.')
      const result = await supabase.rpc('member_update_product_visuals', {
        p_community_id: communityId, p_product_id: productId, p_icon_key: icon ?? null, p_labels: labels,
      })
      if (result.error) throw readableError(result.error)
      await refresh(true)
      return
    }
    if (!state.products.some((product) => product.id === productId)) throw new Error('Produkt nicht gefunden.')
    update((current) => ({
      ...current,
      products: current.products.map((product) => product.id === productId ? { ...product, icon, labels } : product),
    }))
  }, [communityId, refresh, state.products, update])

  const updateProductImage = useCallback<InventoryActions['updateProductImage']>(async (productId, imageUrl) => {
    if (imageUrl !== undefined) {
      if (!/^data:image\/(png|jpeg|webp);base64,/.test(imageUrl)) throw new Error('Ungültiges Bildformat. Bitte PNG, JPEG oder WebP verwenden.')
      if (imageUrl.length > 400000) throw new Error('Das Bild ist zu groß. Bitte ein kleineres Bild wählen.')
    }
    if (!isDemo) {
      if (!supabase || !communityId) throw new Error('An active community membership is required.')
      const result = await supabase.rpc('member_update_product_image', {
        p_community_id: communityId, p_product_id: productId, p_image_path: imageUrl ?? null,
      })
      if (result.error) throw readableError(result.error)
      await refresh(true)
      return
    }
    if (!state.products.some((product) => product.id === productId)) throw new Error('Produkt nicht gefunden.')
    update((current) => ({
      ...current,
      products: current.products.map((product) => product.id === productId ? { ...product, imageUrl } : product),
    }))
  }, [communityId, refresh, state.products, update])

  const deleteProduct = useCallback<InventoryActions['deleteProduct']>(async (productId) => {
    if (!isDemo) {
      if (!supabase || !communityId) throw new Error('An active community membership is required.')
      const result = await supabase.rpc('member_delete_empty_product', {
        p_community_id: communityId, p_product_id: productId,
      })
      if (result.error) throw readableError(result.error)
      await refresh(true)
      return
    }
    update((current) => {
      const product = current.products.find((item) => item.id === productId)
      if (!product) throw new Error('Produkt nicht gefunden.')
      if (product.sealed > 0 || current.packages.some((item) => item.productId === productId && item.status === 'OPENED')) {
        throw new Error('Only empty products without stock can be deleted.')
      }
      return {
        ...current,
        products: current.products.filter((item) => item.id !== productId),
        packages: current.packages.filter((item) => item.productId !== productId),
        requests: current.requests.filter((request) => request.name.trim().toLowerCase() !== product.name.trim().toLowerCase()),
      }
    })
  }, [communityId, refresh, update])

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
        products: current.products.map((product) => {
          const counted = counts[product.id]
          if (!Number.isInteger(counted) || counted < 0 || counted === product.sealed) return product
          const difference = counted - product.sealed
          const sealedBatches = difference < 0
            ? takeDemoBatches(product, -difference)
            : [...(product.sealedBatches ?? []), { id: crypto.randomUUID(), quantity: difference, capacity: product.packageCapacity }]
          return { ...product, sealed: counted, sealedBatches }
        }),
        movements: [...adjustments, ...current.movements],
      }
    })
  }, [update])

  const value = useMemo(() => ({
    state, isDemo, loading, error, userId, communityId, communityName, membershipRole, categories, startGuest, signInAdmin,
    redeemInvitation, signOut, refresh, consume, consumeSealedPackages, openPackage, discardPackage, receive, addRequest, vote, addProduct, updateProductVisuals, updateProductImage, deleteProduct, submitProposal, finalizeStocktake,
  }), [state, loading, error, userId, communityId, communityName, membershipRole, categories, startGuest, signInAdmin, redeemInvitation, signOut, refresh, consume, consumeSealedPackages, openPackage, discardPackage, receive, addRequest, vote, addProduct, updateProductVisuals, updateProductImage, deleteProduct, submitProposal, finalizeStocktake])

  return <InventoryContext.Provider value={value}>{children}</InventoryContext.Provider>
}
