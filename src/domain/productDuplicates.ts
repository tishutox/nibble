import type { Product } from './inventory'

function normalize(value: string): string {
  return value
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .trim()
    .replace(/\s+/g, ' ')
    .toLowerCase()
}

export function findPotentialDuplicateProducts(
  name: string,
  brand: string,
  products: Product[],
): Product[] {
  const normalizedName = normalize(name)
  if (!normalizedName) return []
  const normalizedBrand = normalize(brand)
  return products.filter((product) => {
    if (normalize(product.name) !== normalizedName) return false
    const existingBrand = normalize(product.brand)
    return !normalizedBrand || !existingBrand || existingBrand === normalizedBrand
  })
}
