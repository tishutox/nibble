import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { isProductIcon, productIcons, productLabels, type ProductIcon, type ProductLabel } from '../domain/productVisuals'
import i18n from '../locales'

const assets = import.meta.glob<string>('../../svg/*.svg', { eager: true, query: '?url', import: 'default' })

export function SvgIcon({ name, size = 18 }: { name: string; size?: number }) {
  const url = assets[`../../svg/${name}.svg`]
  if (!url) throw new Error(`Missing SVG icon: ${name}`)
  return <span aria-hidden="true" className="asset-icon" style={{ width: size, height: size, maskImage: `url("${url}")`, WebkitMaskImage: `url("${url}")` }} />
}

export function ProductLabels({ labels = [] }: { labels?: ProductLabel[] }) {
  const { t } = useTranslation()
  if (!labels.length) return null
  return <div className="product-labels">{productLabels.filter(([key]) => labels.includes(key)).map(([key, text, icon]) =>
    <span className="product-label" key={key}><SvgIcon name={icon} size={14} />{t(`productLabel.${key}`, { defaultValue: text })}</span>,
  )}</div>
}

async function readProductImageFile(file: File): Promise<string> {
  if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type)) {
    throw new Error(i18n.t('imageFormatError'))
  }
  if (file.size > 8 * 1024 * 1024) throw new Error(i18n.t('imageSizeError'))
  const bitmap = await createImageBitmap(file)
  try {
    const scale = Math.min(1, 768 / Math.max(bitmap.width, bitmap.height))
    const canvas = document.createElement('canvas')
    canvas.width = Math.max(1, Math.round(bitmap.width * scale))
    canvas.height = Math.max(1, Math.round(bitmap.height * scale))
    const context = canvas.getContext('2d')
    if (!context) throw new Error(i18n.t('imageProcessError'))
    context.drawImage(bitmap, 0, 0, canvas.width, canvas.height)
    const dataUrl = canvas.toDataURL(file.type === 'image/png' ? 'image/png' : 'image/jpeg', 0.85)
    if (dataUrl.length > 400000) throw new Error(i18n.t('imageResizedError'))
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
  const { t } = useTranslation()
  const [imageError, setImageError] = useState('')
  const honeyAvailable = import.meta.env.VITE_DEMO_MODE === 'true' || import.meta.env.VITE_HONEY_LABEL_ENABLED === 'true' || labels.includes('honey')
  async function handleImageFile(file: File | undefined) {
    if (!file || !onImageChange) return
    setImageError('')
    try {
      onImageChange(await readProductImageFile(file))
    } catch (reason) {
      setImageError(reason instanceof Error ? reason.message : t('imageReadError'))
    }
  }
  return <div className="visual-fields">
    {onImageChange && <div className="field-label">{t('customImage')}
      <div className="image-upload">
        {image
          ? <img className="image-preview" src={image} alt={t('imagePreview')} />
          : <span className="image-preview image-placeholder" aria-hidden="true"><SvgIcon name="package" size={22} /></span>}
        <div className="image-upload-actions">
          <label className="button button-quiet">{t('chooseImage')}
            <input type="file" accept="image/png,image/jpeg,image/webp" hidden onChange={(event) => {
              void handleImageFile(event.target.files?.[0])
              event.target.value = ''
            }} />
          </label>
          {image && <button type="button" className="button button-quiet" onClick={() => onImageChange(undefined)}>{t('remove')}</button>}
        </div>
      </div>
      {imageError && <span className="inline-error" role="alert">{imageError}</span>}
      <span className="small-hint">{t('imageHint')}</span>
    </div>}
    <label className="field-label">{t('productIcon')}
      <span className="icon-select">{icon ? <SvgIcon name={icon} size={22} /> : <span className="icon-auto">Auto</span>}
        <select value={icon ?? ''} onChange={(event) => {
          const value = event.target.value
          if (value === '') onIconChange(undefined)
          else if (isProductIcon(value)) onIconChange(value)
        }}>
          <option value="">{t('defaultIcon')}</option>
          {productIcons.map(([key, text]) => <option value={key} key={key}>{t(`productIconName.${key}`, { defaultValue: text })}</option>)}
        </select>
      </span>
    </label>
    <fieldset className="label-choices"><legend>{t('optionalLabels')}</legend>
      {productLabels.map(([key, text, image]) => <label className="label-choice" key={key}>
        <input type="checkbox" checked={labels.includes(key)} disabled={key === 'honey' && !honeyAvailable} onChange={(event) =>
          onLabelsChange(event.target.checked ? [...labels, key] : labels.filter((label) => label !== key))
        } /><SvgIcon name={image} size={18} /><span>{t(`productLabel.${key}`, { defaultValue: text })}</span>
      </label>)}
    </fieldset>
    {!honeyAvailable && <p className="small-hint">{t('honeyUnavailable')}</p>}
    <p className="small-hint">{t('labelDisclaimer')}</p>
  </div>
}
