import { createContext, useContext } from 'react'
import type { InventoryState, Movement, OpenPackage, Product } from '../domain/inventory'
import type { ProductIcon, ProductLabel } from '../domain/productVisuals'

export interface InventoryActions {
  state: InventoryState
  isDemo: boolean
  loading: boolean
  error?: string
  userId: string | null
  communityId: string | null
  communityName: string | null
  membershipRole: 'MEMBER' | 'ADMIN' | null
  categories: string[]
  startGuest: (captchaToken: string) => Promise<void>
  signInAdmin: (email: string, password: string, captchaToken: string) => Promise<void>
  redeemInvitation: (code: string, displayName?: string) => Promise<void>
  signOut: () => Promise<void>
  refresh: () => Promise<void>
  consume: (product: Product, packageId: string | undefined, quantity: number) => Promise<void>
  consumeSealedPackages: (product: Product, quantity: number) => Promise<void>
  openPackage: (product: Product, consumeImmediately?: number, batchId?: string) => Promise<void>
  discardPackage: (packageId: string, reason: string) => Promise<void>
  receive: (productId: string, quantity: number, details?: { bestBefore?: string; notes?: string; packageCapacity?: number; contributorName?: string }) => Promise<void>
  addRequest: (name: string) => Promise<void>
  vote: (requestId: string, direction: 1 | -1) => Promise<void>
  addProduct: (product: Omit<Product, 'id' | 'sealed' | 'active'>, quantity: number, contributorName?: string) => Promise<void>
  updateProductVisuals: (productId: string, icon: ProductIcon | undefined, labels: ProductLabel[]) => Promise<void>
  updateProductImage: (productId: string, imageUrl: string | undefined) => Promise<void>
  deleteProduct: (productId: string) => Promise<void>
  submitProposal: (product: Omit<Product, 'id' | 'sealed' | 'active'>, quantity: number) => Promise<void>
  finalizeStocktake: (counts: Record<string, number>) => Promise<void>
}

export const InventoryContext = createContext<InventoryActions | null>(null)

export function useInventory(): InventoryActions {
  const context = useContext(InventoryContext)
  if (!context) throw new Error('useInventory must be used inside InventoryProvider')
  return context
}

export function recordMovement(
  state: InventoryState,
  product: Product,
  type: Movement['type'],
  quantity: number,
  packageInfo?: OpenPackage,
): Movement {
  return {
    id: crypto.randomUUID(),
    productId: product.id,
    type,
    quantity,
    unit: type === 'PACKAGE_OPENED' || type === 'WHOLE_PACKAGE_CONSUMPTION' ? 'unit' : product.unit,
    packageCode: packageInfo?.code,
    createdAt: new Date().toISOString(),
    note: state.products.find((item) => item.id === product.id)?.name,
  }
}
