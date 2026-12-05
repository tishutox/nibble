import { expect, it } from 'vitest'
import { findPotentialDuplicateProducts } from './productDuplicates'
import type { Product } from './inventory'

const product = (id: string, name: string, brand = ''): Product => ({
  id,
  name,
  brand,
  category: 'Süßigkeiten',
  trackingMethod: 'PIECE_BASED',
  packageCapacity: 15,
  unit: 'pieces',
  sealed: 0,
  minimum: 1,
  active: true,
})

it('matches normalized exact names while preserving distinct variants and known brands', () => {
  const products = [
    product('white', 'Toffifee   White', 'Storck'),
    product('classic', 'Toffifee Classic', 'Storck'),
    product('other-brand', 'Toffifee White', 'Other Brand'),
  ]

  expect(findPotentialDuplicateProducts(' toffifee white ', '', products).map(({ id }) => id))
    .toEqual(['white', 'other-brand'])
  expect(findPotentialDuplicateProducts('Toffifee White', 'Storck', products).map(({ id }) => id))
    .toEqual(['white'])
  expect(findPotentialDuplicateProducts('   ', '', products)).toEqual([])
})
