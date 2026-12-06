import { format } from 'date-fns'
import { de, enUS } from 'date-fns/locale'
import type { ProductIcon, ProductLabel } from './productVisuals'

export type TrackingMethod = 'WHOLE_UNIT' | 'PIECE_BASED' | 'PERCENTAGE_BASED' | 'WEIGHT_BASED'
export type PackageStatus = 'OPENED' | 'CONSUMED' | 'DISCARDED'
export type MovementType =
  | 'GOODS_RECEIPT'
  | 'PACKAGE_OPENED'
  | 'WHOLE_PACKAGE_CONSUMPTION'
  | 'PARTIAL_CONSUMPTION'
  | 'PACKAGE_DISCARDED'
  | 'SEALED_STOCK_DISCARDED'
  | 'STOCK_ADJUSTMENT'
  | 'STOCKTAKE_ADJUSTMENT'
  | 'REVERSAL'

export interface SealedBatch {
  id: string
  quantity: number
  capacity: number
  bestBefore?: string
  contributorName?: string
}

export interface Product {
  id: string
  name: string
  brand: string
  category: string
  trackingMethod: TrackingMethod
  packageCapacity: number
  unit: 'unit' | 'pieces' | 'percent' | 'g'
  sealed: number
  sealedBatches?: SealedBatch[]
  minimum: number
  active: boolean
  description?: string
  allergens?: string
  icon?: ProductIcon
  labels?: ProductLabel[]
  imageUrl?: string
}

export interface OpenPackage {
  id: string
  code: string
  productId: string
  initial: number
  remaining: number
  status: PackageStatus
  openedAt: string
  expires?: string
  version?: number
  contributorName?: string
}

export interface Movement {
  id: string
  productId: string
  type: MovementType
  quantity: number
  unit: Product['unit'] | 'packages'
  packageCode?: string
  createdAt: string
  note?: string
  contributorName?: string
}

export interface SnackRequest {
  id: string
  name: string
  votes: number
  downvotes?: number
  myVote?: 1 | -1 | null
  status: 'OPEN' | 'PLANNED' | 'FULFILLED'
  createdAt: string
}

export interface ProductProposal {
  id: string
  name: string
  trackingMethod: TrackingMethod
  packageCapacity: number
  quantity: number
  createdAt: string
  status: 'PENDING' | 'APPROVED' | 'REJECTED'
}

export interface InventoryState {
  products: Product[]
  packages: OpenPackage[]
  movements: Movement[]
  requests: SnackRequest[]
  proposals: ProductProposal[]
}

export function getVisibleMovements(state: Pick<InventoryState, 'products' | 'movements'>): Movement[] {
  const activeProductIds = new Set(state.products.filter((product) => product.active).map((product) => product.id))
  return state.movements.filter((movement) => activeProductIds.has(movement.productId))
}

export interface InventorySnapshot {
  sealed: number
  opened: OpenPackage[]
  totalContents: number
  packageEquivalents: number
  recommended?: OpenPackage
}

export function getInventorySnapshot(product: Product, packages: OpenPackage[]): InventorySnapshot {
  const opened = packages
    .filter((item) => item.productId === product.id && item.status === 'OPENED')
    .sort((a, b) => {
      if (a.expires && b.expires && a.expires !== b.expires) return a.expires.localeCompare(b.expires)
      if (a.expires) return -1
      if (b.expires) return 1
      return a.openedAt.localeCompare(b.openedAt)
    })
  const openedContents = opened.reduce((sum, item) => sum + item.remaining, 0)
  const equivalent = opened.reduce((sum, item) => sum + item.remaining / item.initial, 0)
  const sealedContents = product.sealedBatches
    ? product.sealedBatches.reduce((sum, batch) => sum + batch.quantity * batch.capacity, 0)
    : product.sealed * product.packageCapacity

  return {
    sealed: product.sealed,
    opened,
    totalContents: sealedContents + openedContents,
    packageEquivalents: product.sealed + equivalent,
    recommended: opened[0],
  }
}

export function formatQuantity(value: number, unit: Product['unit'] | 'packages', locale = 'de-DE'): string {
  const formatted = new Intl.NumberFormat(locale, { maximumFractionDigits: unit === 'g' ? 1 : 0 }).format(value)
  const labels: Record<Product['unit'] | 'packages', string> = locale.startsWith('en') ? {
    unit: value === 1 ? 'unit' : 'units',
    pieces: value === 1 ? 'piece' : 'pieces',
    percent: '%',
    g: 'g',
    packages: value === 1 ? 'package' : 'packages',
  } : {
    unit: value === 1 ? 'Einheit' : 'Einheiten',
    pieces: value === 1 ? 'Stück' : 'Stück',
    percent: '%',
    g: 'g',
    packages: value === 1 ? 'Packung' : 'Packungen',
  }
  return unit === 'percent' ? `${formatted}${labels[unit]}` : `${formatted} ${labels[unit]}`
}

export function formatDateTime(value: string, language = 'de'): string {
  return format(new Date(value), 'Pp', { locale: language.startsWith('de') ? de : enUS })
}

export function validateConsumption(product: Product, remaining: number, amount: number): string | null {
  if (product.trackingMethod === 'PERCENTAGE_BASED') {
    if (!Number.isInteger(amount) || amount < 0 || amount >= remaining) return 'Choose a lower remaining percentage.'
    return null
  }
  if (!Number.isFinite(amount) || amount <= 0) return 'Enter a quantity greater than zero.'
  if (product.trackingMethod === 'PIECE_BASED' && !Number.isInteger(amount)) return 'Piece quantities must be whole numbers.'
  if (amount > remaining) return 'The quantity exceeds the available amount.'
  return null
}

export function detectLowStock(product: Product, packages: OpenPackage[]): boolean {
  return getInventorySnapshot(product, packages).packageEquivalents < product.minimum
}

