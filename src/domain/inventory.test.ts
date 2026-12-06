import { describe, expect, it } from 'vitest'
import { detectLowStock, formatQuantity, getInventorySnapshot, getVisibleMovements, validateConsumption, type Product } from './inventory'
import { initialDemoState } from '../data/demo'

describe('inventory calculations', () => {
  it('keeps sealed and opened Toffifee quantities distinct while calculating the total', () => {
    const toffifee = initialDemoState.products.find((product) => product.id === 'toffifee')!
    const snapshot = getInventorySnapshot(toffifee, initialDemoState.packages)

    expect(snapshot.sealed).toBe(2)
    expect(snapshot.opened[0]?.remaining).toBe(9)
    expect(snapshot.totalContents).toBe(39)
    expect(snapshot.packageEquivalents).toBeCloseTo(2.6)
  })

  it('converts percentage contents into package equivalents', () => {
    const pringles = initialDemoState.products.find((product) => product.id === 'pringles')!
    expect(getInventorySnapshot(pringles, initialDemoState.packages).packageEquivalents).toBe(1.5)
  })

  it('uses each batch and opened package capacity for mixed package sizes', () => {
    const toffifee = initialDemoState.products.find((product) => product.id === 'toffifee')!
    const product = { ...toffifee, sealed: 2, sealedBatches: [{ id: 'a', quantity: 1, capacity: 15 }, { id: 'b', quantity: 1, capacity: 18 }] }
    const packages = [{ ...initialDemoState.packages[0], initial: 18, remaining: 9 }]
    const snapshot = getInventorySnapshot(product, packages)
    expect(snapshot.totalContents).toBe(42)
    expect(snapshot.packageEquivalents).toBe(2.5)
  })

  it('sorts opened packages and uses minimum stock thresholds', () => {
    const product: Product = {
      id: 'test', name: 'Test', brand: '', category: 'Other', trackingMethod: 'PIECE_BASED',
      packageCapacity: 10, unit: 'pieces', sealed: 0, minimum: 1, active: true,
    }
    expect(detectLowStock(product, [])).toBe(true)
    expect(formatQuantity(9, 'pieces')).toBe('9 Stück')
    expect(formatQuantity(1, 'packages', 'en')).toBe('1 package')
    expect(formatQuantity(2, 'packages', 'en')).toBe('2 packages')
  })

  it('hides movement history for inactive or deleted products', () => {
    const activeProduct = initialDemoState.products[0]
    const inactiveProduct = { ...initialDemoState.products[1], active: false }
    const activeMovement = { id: 'active-movement', productId: activeProduct.id, type: 'GOODS_RECEIPT' as const, quantity: 1, unit: 'unit' as const, createdAt: '2026-01-01T00:00:00Z' }
    const inactiveMovement = { ...activeMovement, id: 'inactive-movement', productId: inactiveProduct.id }
    const deletedMovement = { ...activeMovement, id: 'deleted-movement', productId: 'deleted-product' }

    expect(getVisibleMovements({
      products: [activeProduct, inactiveProduct],
      movements: [activeMovement, inactiveMovement, deletedMovement],
    })).toEqual([activeMovement])
  })

  it('validates piece quantities and percentage remaining values separately', () => {
    const piece = initialDemoState.products.find((product) => product.id === 'toffifee')!
    const percentage = initialDemoState.products.find((product) => product.id === 'pringles')!
    expect(validateConsumption(piece, 9, 1.5)).toContain('whole numbers')
    expect(validateConsumption(piece, 9, 10)).toContain('exceeds')
    expect(validateConsumption(percentage, 75, 50)).toBeNull()
    expect(validateConsumption(percentage, 75, 75)).toContain('lower')
    expect(validateConsumption(percentage, 75, 0)).toBeNull()
  })
})
