import { isProductIcon, productIcons, productLabels, type ProductIcon, type ProductLabel } from '../domain/productVisuals'

const assets = import.meta.glob<string>('../../svg/*.svg', { eager: true, query: '?url', import: 'default' })

export function SvgIcon({ name, size = 18 }: { name: string; size?: number }) {
  const url = assets[`../../svg/${name}.svg`]
  if (!url) throw new Error(`Missing SVG icon: ${name}`)
  return <span aria-hidden="true" className="asset-icon" style={{ width: size, height: size, maskImage: `url("${url}")`, WebkitMaskImage: `url("${url}")` }} />
}

export function ProductLabels({ labels = [] }: { labels?: ProductLabel[] }) {
  if (!labels.length) return null
  return <div className="product-labels">{productLabels.filter(([key]) => labels.includes(key)).map(([key, text, icon]) =>
    <span className="product-label" key={key}><SvgIcon name={icon} size={14} />{text}</span>,
  )}</div>
}

export function VisualFields({ icon, labels, onIconChange, onLabelsChange }: {
  icon?: ProductIcon
  labels: ProductLabel[]
  onIconChange: (icon: ProductIcon | undefined) => void
  onLabelsChange: (labels: ProductLabel[]) => void
}) {
  return <div className="visual-fields">
    <label className="field-label">Produkt-Icon (optional)
      <span className="icon-select">{icon ? <SvgIcon name={icon} size={22} /> : <span className="icon-auto">Auto</span>}
        <select value={icon ?? ''} onChange={(event) => {
          const value = event.target.value
          if (value === '') onIconChange(undefined)
          else if (isProductIcon(value)) onIconChange(value)
        }}>
          <option value="">Standard-Icon</option>
          {productIcons.map(([key, text]) => <option value={key} key={key}>{text}</option>)}
        </select>
      </span>
    </label>
    <fieldset className="label-choices"><legend>Labels (optional)</legend>
      {productLabels.map(([key, text, image]) => <label className="label-choice" key={key}>
        <input type="checkbox" checked={labels.includes(key)} onChange={(event) =>
          onLabelsChange(event.target.checked ? [...labels, key] : labels.filter((label) => label !== key))
        } /><SvgIcon name={image} size={18} /><span>{text}</span>
      </label>)}
    </fieldset>
    <p className="small-hint">Community-Angaben sind nicht geprüft. Fehlende Labels bedeuten nicht, dass Zutaten fehlen. Bei Allergien und Ernährungsfragen immer die Verpackung prüfen.</p>
  </div>
}
