import { useState } from 'react'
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

async function readProductImageFile(file: File): Promise<string> {
  if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type)) {
    throw new Error('Bitte ein PNG-, JPEG- oder WebP-Bild wählen.')
  }
  if (file.size > 8 * 1024 * 1024) throw new Error('Das Bild darf höchstens 8 MB groß sein.')
  const bitmap = await createImageBitmap(file)
  try {
    const scale = Math.min(1, 768 / Math.max(bitmap.width, bitmap.height))
    const canvas = document.createElement('canvas')
    canvas.width = Math.max(1, Math.round(bitmap.width * scale))
    canvas.height = Math.max(1, Math.round(bitmap.height * scale))
    const context = canvas.getContext('2d')
    if (!context) throw new Error('Das Bild konnte nicht verarbeitet werden.')
    context.drawImage(bitmap, 0, 0, canvas.width, canvas.height)
    const dataUrl = canvas.toDataURL(file.type === 'image/png' ? 'image/png' : 'image/jpeg', 0.85)
    if (dataUrl.length > 400000) throw new Error('Das Bild ist auch verkleinert zu groß. Bitte ein einfacheres Bild wählen.')
    return dataUrl
  } finally {
    bitmap.close()
  }
}

export function VisualFields({ icon, labels, image, onIconChange, onLabelsChange, onImageChange }: {
  icon?: ProductIcon
  labels: ProductLabel[]
  image?: string
  onIconChange: (icon: ProductIcon | undefined) => void
  onLabelsChange: (labels: ProductLabel[]) => void
  onImageChange?: (image: string | undefined) => void
}) {
  const [imageError, setImageError] = useState('')
  async function handleImageFile(file: File | undefined) {
    if (!file || !onImageChange) return
    setImageError('')
    try {
      onImageChange(await readProductImageFile(file))
    } catch (reason) {
      setImageError(reason instanceof Error ? reason.message : 'Das Bild konnte nicht gelesen werden.')
    }
  }
  return <div className="visual-fields">
    {onImageChange && <div className="field-label">Eigenes Bild/Banner (optional)
      <div className="image-upload">
        {image
          ? <img className="image-preview" src={image} alt="Vorschau des Produktbildes" />
          : <span className="image-preview image-placeholder" aria-hidden="true"><SvgIcon name="package" size={22} /></span>}
        <div className="image-upload-actions">
          <label className="button button-quiet">Bild wählen
            <input type="file" accept="image/png,image/jpeg,image/webp" hidden onChange={(event) => {
              void handleImageFile(event.target.files?.[0])
              event.target.value = ''
            }} />
          </label>
          {image && <button type="button" className="button button-quiet" onClick={() => onImageChange(undefined)}>Entfernen</button>}
        </div>
      </div>
      {imageError && <span className="inline-error" role="alert">{imageError}</span>}
      <span className="small-hint">Das Bild erscheint im Snack-Regal und in Produktdetails und ersetzt dort das Standard-Icon.</span>
    </div>}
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
