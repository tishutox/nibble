import type { InventoryState } from '../domain/inventory'

const now = new Date()
const daysAgo = (days: number) => new Date(now.getTime() - days * 86_400_000).toISOString()

export const initialDemoState: InventoryState = {
  products: [
    { id: 'toffifee', name: 'Toffifee', brand: 'Storck', category: 'Süßigkeiten', trackingMethod: 'PIECE_BASED', packageCapacity: 15, unit: 'pieces', sealed: 2, minimum: 2, active: true, allergens: 'Haselnüsse, Milch, Soja' },
    { id: 'pringles', name: 'Pringles Paprika', brand: 'Pringles', category: 'Salzige Snacks', trackingMethod: 'PERCENTAGE_BASED', packageCapacity: 100, unit: 'percent', sealed: 1, minimum: 1, active: true, allergens: 'Kann Spuren von Milch enthalten' },
    { id: 'kinder-bueno', name: 'Kinder Bueno', brand: 'Kinder', category: 'Süßigkeiten', trackingMethod: 'PIECE_BASED', packageCapacity: 2, unit: 'pieces', sealed: 6, minimum: 2, active: true },
    { id: 'haribo', name: 'Goldbären', brand: 'Haribo', category: 'Süßigkeiten', trackingMethod: 'PERCENTAGE_BASED', packageCapacity: 100, unit: 'percent', sealed: 3, minimum: 1, active: true },
    { id: 'monster', name: 'Monster Energy', brand: 'Monster', category: 'Getränke', trackingMethod: 'WHOLE_UNIT', packageCapacity: 1, unit: 'unit', sealed: 4, minimum: 3, active: true },
    { id: 'oreo', name: 'Oreo', brand: 'Oreo', category: 'Süßigkeiten', trackingMethod: 'PIECE_BASED', packageCapacity: 14, unit: 'pieces', sealed: 2, minimum: 1, active: true },
    { id: 'cashews', name: 'Cashewkerne', brand: 'Seeberger', category: 'Salzige Snacks', trackingMethod: 'WEIGHT_BASED', packageCapacity: 200, unit: 'g', sealed: 1, minimum: 1, active: true },
  ],
  packages: [
    { id: 'p-tof-1', code: 'TOF-001', productId: 'toffifee', initial: 15, remaining: 9, status: 'OPENED', openedAt: daysAgo(1) },
    { id: 'p-pri-1', code: 'PRI-001', productId: 'pringles', initial: 100, remaining: 50, status: 'OPENED', openedAt: daysAgo(2) },
  ],
  movements: [
    { id: 'm1', productId: 'toffifee', type: 'PARTIAL_CONSUMPTION', quantity: 6, unit: 'pieces', packageCode: 'TOF-001', createdAt: daysAgo(1) },
    { id: 'm2', productId: 'pringles', type: 'PACKAGE_OPENED', quantity: 1, unit: 'unit', packageCode: 'PRI-001', createdAt: daysAgo(2) },
    { id: 'm3', productId: 'monster', type: 'GOODS_RECEIPT', quantity: 4, unit: 'unit', createdAt: daysAgo(4) },
  ],
  requests: [
    { id: 'r1', name: 'Salzbrezeln', votes: 8, status: 'OPEN', createdAt: daysAgo(3) },
    { id: 'r2', name: 'Club Mate', votes: 5, status: 'PLANNED', createdAt: daysAgo(5) },
  ],
  proposals: [],
}
