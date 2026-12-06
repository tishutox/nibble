export const productIcons = [
  ['package', 'Packung / Pulver'], ['paper-bag', 'Tüte'], ['meal-box', 'Box'],
  ['can', 'Konservendose'], ['can-soda', 'Getränkedose'], ['bottle-plastic', 'Plastikflasche'],
  ['bottle-wine', 'Glasflasche'], ['carton', 'Karton'], ['jar', 'Glas'],
  ['barrel', 'Fass'], ['cup-soda', 'Getränkebecher'], ['cup-to-go', 'To-go-Becher'],
  ['mug-teabag', 'Tee'], ['coffee-bean', 'Kaffee'], ['bowl-chopsticks', 'Schüssel'],
  ['banana', 'Banane'], ['chocolate-bar', 'Schokolade'], ['cookie', 'Keks'],
  ['croissant', 'Croissant'], ['candy-cane', 'Zuckerstange'], ['cake', 'Kuchen'],
  ['cupcake', 'Cupcake'], ['dessert', 'Dessert'], ['donut', 'Donut'],
  ['egg', 'Ei'], ['fruit', 'Obst'], ['grape', 'Trauben'], ['lemon', 'Zitrone'],
  ['lollipop', 'Lutscher'], ['pancakes', 'Pfannkuchen'], ['pepper-chilli', 'Chili'],
  ['popcorn', 'Popcorn'], ['pretzel', 'Brezel'], ['soup', 'Suppe'],
  ['waffle', 'Waffel'], ['nut', 'Nuss'], ['wheat', 'Weizen'],
  ['fish-symbol', 'Fisch'], ['drumstick', 'Geflügel'],
] as const

export const productLabels = [
  ['pork', 'Mit Schwein', 'pig-head'],
  ['beef', 'Mit Rind', 'cow-head'],
  ['poultry', 'Mit Geflügel', 'drumstick'],
  ['fish', 'Mit Fisch', 'fish-symbol'],
  ['egg', 'Mit Ei', 'egg'],
  ['milk', 'Mit Milch', 'carton'],
  ['honey', 'Mit Honig', 'jar'],
  ['nuts', 'Mit Nüssen', 'nut'],
  ['wheat', 'Mit Weizen', 'wheat'],
  ['nut-free', 'Nussfrei', 'nut-off'],
  ['gluten-free', 'Glutenfrei', 'wheat-off'],
  ['vegan', 'Vegan', 'vegan'],
] as const

export type ProductIcon = (typeof productIcons)[number][0]
export type ProductLabel = (typeof productLabels)[number][0]

export function isProductIcon(value: unknown): value is ProductIcon {
  return productIcons.some(([key]) => key === value)
}

export function isProductLabel(value: unknown): value is ProductLabel {
  return productLabels.some(([key]) => key === value)
}
