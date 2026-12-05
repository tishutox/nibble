import { useEffect, useMemo, useRef, useState, type FormEvent, type ReactNode } from 'react'
import { Link, NavLink, Navigate, Route, Routes, useLocation, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import {
  AlertCircle, ArrowDownToLine, ArrowLeft, ArrowRight, BarChart3, Check,
  ChevronDown, ClipboardList, Coffee, DoorOpen, Download,
  ExternalLink, FileClock, LayoutDashboard, LogOut, Menu, Minus,
  Plus, Search, Shield, Star, Trash2,
  TrendingDown, TrendingUp, Users, WifiOff, X,
} from 'lucide-react'
import {
  Bar, BarChart, CartesianGrid, Cell, Pie, PieChart, ResponsiveContainer, Tooltip, XAxis, YAxis,
} from 'recharts'
import { useInventory } from '../data/store'
import { detectLowStock, formatDateTime, formatQuantity, getInventorySnapshot, getVisibleMovements, type Product } from '../domain/inventory'
import { findPotentialDuplicateProducts } from '../domain/productDuplicates'
import { productNameSchema } from '../domain/validation'
import type { ProductIcon, ProductLabel } from '../domain/productVisuals'
import { TurnstileChallenge } from './TurnstileChallenge'
import { ProductLabels, SvgIcon, VisualFields } from './ProductVisuals'

const Package = ({ size }: { size?: number }) => <SvgIcon name="package" size={size} />
const PackageCheck = ({ size }: { size?: number }) => <SvgIcon name="package-check" size={size} />
const Cookie = ({ size }: { size?: number }) => <SvgIcon name="cookie" size={size} />
const Boxes = ({ size }: { size?: number }) => <SvgIcon name="boxes" size={size} />
const Settings = ({ size }: { size?: number }) => <SvgIcon name="settings" size={size} />
const Sparkles = ({ size }: { size?: number }) => <SvgIcon name="sparkles" size={size} />
const Wifi = ({ size }: { size?: number }) => <SvgIcon name="wifi" size={size} />

const selfLinks = [
  { to: '/snacks', labelKey: 'snacks', icon: 'cookie' },
  { to: '/restock', labelKey: 'restock', icon: 'package-check' },
  { to: '/activity', labelKey: 'activity', icon: 'package-arrow-bend-up-left' },
  { to: '/wishes', labelKey: 'wishes', icon: 'sparkles' },
]
const adminLinks = [
  { to: '/admin/dashboard', label: 'Overview', icon: LayoutDashboard },
  { to: '/admin/products', label: 'Products', icon: Cookie },
  { to: '/admin/inventory', label: 'Inventory', icon: Boxes },
  { to: '/admin/open-packages', label: 'Open packages', icon: Package },
  { to: '/admin/movements', label: 'Movements', icon: FileClock },
  { to: '/admin/stocktake', label: 'Stocktake', icon: ClipboardList },
  { to: '/admin/contributions', label: 'Contributions', icon: Users },
  { to: '/admin/proposals', label: 'Product proposals', icon: Sparkles },
  { to: '/admin/analytics', label: 'Analytics', icon: BarChart3 },
  { to: '/admin/settings', label: 'Settings', icon: Settings },
]
const categories = ['Alle', 'Geöffnet', 'Süßigkeiten', 'Salzige Snacks', 'Getränke', 'Gebäck', 'Sonstiges']

function Logo({ small = false }: { small?: boolean }) {
  return <Link to="/snacks" className={`brand ${small ? 'brand-small' : ''}`} aria-label="nibble[] home">
    <span className="brand-mark"><SvgIcon name="package" size={small ? 18 : 21} /></span>
    <span>nibble<span className="brand-light">[]</span></span>
  </Link>
}

function useOnlineStatus() {
  const [online, setOnline] = useState(navigator.onLine)
  useEffect(() => {
    const update = () => setOnline(navigator.onLine)
    window.addEventListener('online', update)
    window.addEventListener('offline', update)
    return () => {
      window.removeEventListener('online', update)
      window.removeEventListener('offline', update)
    }
  }, [])
  return online
}

function NetworkStatus() {
  const { t } = useTranslation()
  const online = useOnlineStatus()
  return <span className={`network ${online ? 'is-online' : 'is-offline'}`} aria-live="polite">
    {online ? <Wifi size={14} /> : <WifiOff size={14} />}{online ? t('online') : t('offline')}
  </span>
}

function SelfLayout({ children }: { children: ReactNode }) {
  const { t } = useTranslation()
  const { isDemo } = useInventory()
  return <div className="app-shell self-shell">
    <header className="topbar">
      <Logo />
      <div className="header-right">
        {isDemo && <span className="demo-pill">{t('demo')}</span>}
        <NetworkStatus />
        <Link className="icon-button" to="/settings" aria-label={t('settings')}><SvgIcon name="settings" size={19} /></Link>
      </div>
    </header>
    <main className="self-main">{children}</main>
    <nav className="bottom-nav" aria-label="Primary navigation">
      {selfLinks.map(({ to, labelKey, icon }) => <NavLink key={to} to={to} className={({ isActive }) => `bottom-link ${isActive ? 'active' : ''}`}>
        <SvgIcon name={icon} size={20} /><span>{t(labelKey)}</span>
      </NavLink>)}
    </nav>
  </div>
}

function AdminLayout({ children }: { children: ReactNode }) {
  const [open, setOpen] = useState(false)
  const location = useLocation()
  const navigate = useNavigate()
  const { signOut, isDemo } = useInventory()
  const [logoutError, setLogoutError] = useState('')
  const title = adminLinks.find((item) => location.pathname.startsWith(item.to))?.label ?? 'Management'
  return <div className="admin-shell">
    <aside className={`sidebar ${open ? 'sidebar-open' : ''}`}>
      <div className="sidebar-brand"><Logo /><button className="icon-button sidebar-close" onClick={() => setOpen(false)} aria-label="Close menu"><X size={19} /></button></div>
      <div className="sidebar-community"><span className="community-dot">n</span><span><b>nibble[]</b><small>Community workspace</small></span><ChevronDown size={15} /></div>
      <div className="nav-caption">WORKSPACE</div>
      <nav className="sidebar-nav" aria-label="Management navigation">
        {adminLinks.map(({ to, label, icon: Icon }) => <NavLink key={to} to={to} onClick={() => setOpen(false)} className={({ isActive }) => `side-link ${isActive ? 'active' : ''}`}>
          <Icon size={18} /><span>{label}</span>{label === 'Contributions' && <span className="nav-count">2</span>}
        </NavLink>)}
      </nav>
      <div className="sidebar-bottom">
        <Link to="/snacks" className="side-link"><DoorOpen size={18} /><span>Self-service view</span><ExternalLink size={14} /></Link>
        <div className="admin-user"><span className="avatar">A</span><span><b>{isDemo ? 'Admin demo' : 'Administrator'}</b><small>Administrator</small></span><button className="icon-button" aria-label="Sign out" onClick={() => { void signOut().then(() => navigate('/admin/login')).catch((cause: unknown) => setLogoutError(cause instanceof Error ? cause.message : 'Sign out failed.')) }}><LogOut size={17} /></button></div>
      </div>
      {logoutError && <p className="inline-error" role="alert">{logoutError}</p>}
    </aside>
    {open && <button className="sidebar-backdrop" onClick={() => setOpen(false)} aria-label="Close navigation" />}
    <div className="admin-content">
      <header className="admin-header">
        <button className="icon-button menu-button" onClick={() => setOpen(true)} aria-label="Open menu"><Menu size={20} /></button>
        <div className="breadcrumbs">Management <span>/</span> <b>{title}</b></div>
        <div className="header-right"><NetworkStatus /><span className="admin-header-avatar">A</span></div>
      </header>
      <main className="admin-main">{children}</main>
    </div>
  </div>
}

function PageTitle({ eyebrow, title, description, action }: { eyebrow?: string; title: string; description?: string; action?: ReactNode }) {
  return <div className="page-title"><div>{eyebrow && <span className="eyebrow">{eyebrow}</span>}<h1>{title}</h1>{description && <p>{description}</p>}</div>{action}</div>
}

function ProductGlyph({ product, large = false }: { product: Product; large?: boolean }) {
  const fallback = product.category === 'Getränke' ? 'cup-soda' : product.category.includes('Salzige') ? 'pretzel' : 'cookie'
  return <div className={`product-visual ${large ? 'visual-large' : ''}`} aria-hidden="true">
    {product.imageUrl ? <img className="product-image" src={product.imageUrl} alt="" /> : <SvgIcon name={product.icon ?? fallback} size={large ? 72 : 28} />}
    <small>{product.brand}</small>
  </div>
}

function ProductCard({ product, onSelect }: { product: Product; onSelect: () => void }) {
  const { state } = useInventory()
  const snapshot = getInventorySnapshot(product, state.packages)
  const low = detectLowStock(product, state.packages)
  return <article className="product-card">
    <button className="product-card-open" onClick={onSelect} aria-label={`View ${product.name}`}>
      <ProductGlyph product={product} />
      <span className={`status-dot ${low ? 'status-warning' : ''}`} title={low ? 'Low stock' : 'In stock'} />
      <h3>{product.name}</h3>
      <p className="product-subtitle">{product.brand || product.category}</p>
      <ProductLabels labels={product.labels} />
      <div className="product-stock-lines">
        {snapshot.opened.length > 0 && <span><i className="mini-dot purple" />{snapshot.opened.length} open · {formatQuantity(snapshot.recommended?.remaining ?? 0, product.unit)} left</span>}
        <span><i className="mini-dot" />{snapshot.sealed} sealed {snapshot.sealed === 1 ? 'package' : 'packages'}</span>
      </div>
      {snapshot.recommended && <div className="progress-track"><span style={{ width: `${Math.min(100, snapshot.recommended.remaining / snapshot.recommended.initial * 100)}%` }} /></div>}
    </button>
    {product.sealed || snapshot.opened.length
      ? <button className="button button-primary product-action" onClick={onSelect}><ArrowDownToLine size={16} /> Take</button>
      : <Link className="button button-quiet product-action" to={`/wishes?product=${encodeURIComponent(product.name)}`}>Request restock</Link>}
  </article>
}

function SnackHome() {
  const { state } = useInventory()
  const { t } = useTranslation()
  const [searchParams] = useSearchParams()
  const [category, setCategory] = useState(searchParams.get('filter') === 'opened' ? 'Geöffnet' : 'Alle')
  const [search, setSearch] = useState('')
  const [selected, setSelected] = useState<Product | null>(null)
  const [toast, setToast] = useState('')
  const filtered = state.products.filter((product) => {
    const matchSearch = `${product.name} ${product.brand}`.toLowerCase().includes(search.toLowerCase())
    const matchCategory = category === 'Alle' || (category === 'Geöffnet' ? getInventorySnapshot(product, state.packages).opened.length > 0 : product.category === category)
    return product.active && matchSearch && matchCategory
  })
  const openedCount = state.packages.filter((item) => item.status === 'OPENED').length
  return <>
    <section className="welcome-row">
      <div><div className="eyebrow">nibble[] · COMMUNITY</div><h1>{t('snackTime')} <Sparkles size={24} /></h1><p>{t('snackSubtitle')}</p></div>
      <div className="welcome-note"><Sparkles size={16} /><span>Gemeinsam gut versorgt</span></div>
    </section>
    <section className="open-summary">
      <div className="open-summary-icon"><Package size={19} /></div>
      <div><b>{openedCount} offene {openedCount === 1 ? 'Packung' : 'Packungen'}</b><span>Offene Snacks zuerst aufbrauchen</span></div>
      <Link to="/snacks?filter=opened" className="summary-link">Ansehen <ArrowRight size={15} /></Link>
    </section>
    <div className="catalog-tools">
      <label className="search-field"><Search size={17} /><input value={search} onChange={(event) => setSearch(event.target.value)} placeholder={t('search')} aria-label={t('search')} /><kbd>/</kbd></label>
    </div>
    <div className="category-row" role="tablist" aria-label="Product categories">
      {categories.map((item) => <button key={item} role="tab" aria-selected={category === item} className={`category-chip ${category === item ? 'selected' : ''}`} onClick={() => setCategory(item)}>{item}</button>)}
    </div>
    <div className="section-heading"><div><h2>Dein Snack-Regal</h2><p>{filtered.length} Produkte im Community-Kühlschrank</p></div><Link to="/restock" className="text-link">Etwas mitbringen <ArrowRight size={15} /></Link></div>
    <p className="small-hint">Labels sind ungeprüfte Community-Angaben. Fehlende Labels sind keine Entwarnung – bitte Verpackung prüfen.</p>
    {filtered.length ? <div className="product-grid">{filtered.map((product) => <ProductCard key={product.id} product={product} onSelect={() => setSelected(product)} />)}</div> : <EmptyState title="Nichts gefunden" text="Passe Suche oder Kategorie an." />}
    {selected && <ConsumeDialog product={state.products.find((product) => product.id === selected.id) ?? selected} onClose={() => setSelected(null)} onSuccess={(message) => { setSelected(null); setToast(message); window.setTimeout(() => setToast(''), 3500) }} />}
    {toast && <div className="toast"><Check size={18} />{toast}</div>}
  </>
}

function useDialogAccessibility(dialogRef: { current: HTMLElement | null }, onClose: () => void) {
  const closeRef = useRef(onClose)
  closeRef.current = onClose
  useEffect(() => {
    const dialog = dialogRef.current
    if (!dialog) return
    const previousFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null
    const focusableElements = () => Array.from(dialog.querySelectorAll<HTMLElement>(
      'button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), a[href], [tabindex]:not([tabindex="-1"])',
    )).filter((element) => !element.hidden && !element.closest('details:not([open])'))
    focusableElements()[0]?.focus()
    function handleKeyDown(event: KeyboardEvent) {
      if (event.target instanceof Element && event.target.closest('[role="dialog"]') !== dialog) return
      if (event.key === 'Escape') {
        event.preventDefault()
        closeRef.current()
        return
      }
      if (event.key !== 'Tab') return
      const elements = focusableElements()
      const first = elements[0]
      const last = elements[elements.length - 1]
      if (!first || !last) return
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault()
        last.focus()
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault()
        first.focus()
      }
    }
    dialog.addEventListener('keydown', handleKeyDown)
    return () => {
      dialog.removeEventListener('keydown', handleKeyDown)
      previousFocus?.focus()
    }
  }, [dialogRef])
}

function ConsumeDialog({ product, onClose, onSuccess }: { product: Product; onClose: () => void; onSuccess: (message: string) => void }) {
  const { state, consume, consumeSealedPackages, openPackage, isDemo } = useInventory()
  const online = useOnlineStatus()
  const { t } = useTranslation()
  const dialogRef = useRef<HTMLElement>(null)
  useDialogAccessibility(dialogRef, onClose)
  const inventory = getInventorySnapshot(product, state.packages)
  const [packageId, setPackageId] = useState(inventory.recommended?.id ?? '')
  const batches = product.sealedBatches?.filter((batch) => batch.quantity > 0) ?? []
  const [batchId, setBatchId] = useState(batches[0]?.id ?? '')
  const selectedBatch = batches.find((batch) => batch.id === batchId)
  const [amount, setAmount] = useState(product.trackingMethod === 'PERCENTAGE_BASED' ? Math.max(0, (inventory.recommended?.remaining ?? 100) - 25) : 1)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [wholePackageBusy, setWholePackageBusy] = useState(false)
  const [openBusy, setOpenBusy] = useState(false)
  const [discardOpen, setDiscardOpen] = useState(false)
  const [editingVisuals, setEditingVisuals] = useState(false)
  const packageAvailable = inventory.opened.find((item) => item.id === packageId)

  async function submit() {
    setBusy(true); setError('')
    try {
      if (product.trackingMethod === 'WHOLE_UNIT') await consume(product, undefined, amount)
      else if (packageAvailable) await consume(product, packageId, amount)
      else if (product.sealed > 0) await openPackage(product, amount, batchId)
      else throw new Error('No open package or sealed stock is available.')
      onSuccess(product.trackingMethod === 'PERCENTAGE_BASED' ? `${product.name} updated.` : `${formatQuantity(amount, product.unit)} recorded for ${product.name}.`)
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'The inventory update failed. Please retry.')
    } finally { setBusy(false) }
  }
  async function consumeSealed() {
    setWholePackageBusy(true); setError('')
    try {
      await consumeSealedPackages(product, 1)
      onSuccess(`One sealed ${product.name} package recorded as consumed.`)
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'The package could not be recorded.')
    } finally { setWholePackageBusy(false) }
  }
  async function openSealed() {
    if (inventory.opened.length && !window.confirm('An opened package is already available. Open another one anyway?')) return
    setOpenBusy(true); setError('')
    try {
      await openPackage(product, undefined, batchId)
      onSuccess(`A sealed ${product.name} package is now open. No contents were consumed.`)
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'The package could not be opened.')
    } finally { setOpenBusy(false) }
  }

  const remaining = packageAvailable?.remaining ?? (selectedBatch?.capacity ?? 0)
  const initial = packageAvailable?.initial ?? selectedBatch?.capacity ?? 0
  const percentage = product.trackingMethod === 'PERCENTAGE_BASED'
  const maxAmount = percentage ? Math.max(0, remaining - 1) : remaining
  const invalidAmount = product.trackingMethod === 'WHOLE_UNIT'
    ? !Number.isInteger(amount) || amount < 1 || amount > product.sealed
    : percentage
      ? !Number.isInteger(amount) || amount < 0 || amount >= remaining
      : !Number.isFinite(amount) || amount <= 0 || amount > remaining
        || (product.trackingMethod === 'PIECE_BASED' && !Number.isInteger(amount))
  const consumptionLabel = percentage
    ? t('saveRemaining')
    : product.trackingMethod === 'WHOLE_UNIT'
      ? t('takeUnits', { count: amount, product: product.name })
      : t('takeQuantity', { quantity: formatQuantity(amount, product.unit) })
  return <div className="modal-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose() }}>
    <section ref={dialogRef} className="modal-card" role="dialog" aria-modal="true" aria-labelledby="consume-title">
      <button className="modal-close icon-button" onClick={onClose} aria-label="Close"><X size={19} /></button>
      <ProductGlyph product={product} large />
      <div className="modal-eyebrow">{product.category} · {product.brand}</div>
      <h2 id="consume-title">{product.name}</h2>
      <ProductLabels labels={product.labels} />
      <p className="small-hint">Labels sind ungeprüfte Community-Angaben; fehlende Labels sind keine Entwarnung. Bitte Verpackung prüfen.</p>
      {product.allergens && <p className="allergen-note"><AlertCircle size={15} /> Contains: {product.allergens}</p>}
      {(batches.some((batch) => batch.contributorName) || inventory.opened.some((item) => item.contributorName)) &&
        <details className="secondary-details">
          <summary>{t('contributionDetails')}</summary>
        <div className="info-box"><div><b>Mitgebracht von</b>
          {batches.filter((batch) => batch.contributorName).map((batch) => <div key={batch.id}>{batch.contributorName}: {batch.quantity} × {formatQuantity(batch.capacity, product.unit)} (geschlossen)</div>)}
          {inventory.opened.filter((item) => item.contributorName).map((item) => <div key={item.id}>{item.contributorName}: {item.code} (geöffnet)</div>)}
        </div>
        </div>
        </details>}
      {product.trackingMethod !== 'WHOLE_UNIT' && inventory.opened.length > 1 && <label className="field-label">Choose an opened package
        <select value={packageId} onChange={(event) => { setPackageId(event.target.value); setAmount(percentage ? Math.max(0, (inventory.opened.find((item) => item.id === event.target.value)?.remaining ?? 1) - 25) : 1) }}>
          {inventory.opened.map((item) => <option key={item.id} value={item.id}>{item.code} · {formatQuantity(item.remaining, product.unit)} remaining</option>)}
        </select>
      </label>}
      {product.trackingMethod !== 'WHOLE_UNIT' && inventory.opened.length === 1 && <div className="selected-stock"><PackageCheck size={16} /><span>{packageAvailable?.code} · {formatQuantity(packageAvailable?.remaining ?? 0, product.unit)} remaining</span></div>}
      {product.trackingMethod !== 'WHOLE_UNIT' && batches.length > 1 && <label className="field-label">Geschlossene Packung zum Öffnen
        <select value={batchId} onChange={(event) => setBatchId(event.target.value)}>
          {batches.map((batch) => <option key={batch.id} value={batch.id}>{formatQuantity(batch.capacity, product.unit)} pro Packung · {batch.quantity} verfügbar{batch.bestBefore ? ` · MHD ${batch.bestBefore}` : ''}</option>)}
        </select>
      </label>}
      {product.trackingMethod === 'WHOLE_UNIT' ? <div className="field-label">How many units?
        <NumberStepper value={amount} onChange={setAmount} min={1} max={product.sealed} />
      </div> : percentage ? <div className="field-label">How full will it be afterwards?
        <div className="percentage-meter" role="img" aria-label={`Approximately ${amount}% selected as the new remaining level`}>
          <span style={{ width: `${Math.min(100, amount)}%` }} />
        </div>
        <div className="percentage-summary" aria-live="polite">
          <span>Currently about {remaining}% remains</span>
          <b>Afterwards about {amount}% remains</b>
          <span>Estimated consumption: {remaining - amount} percentage points</span>
        </div>
        <div className="percentage-options">{[75, 50, 25, 10, 0].filter((value) => value < remaining).map((value) => <button type="button" className={`percentage-option ${amount === value ? 'chosen' : ''}`} key={value} onClick={() => setAmount(value)}>{value === 0 ? 'Empty' : `${value}%`}</button>)}</div>
        <label className="field-label">Set an estimate
          <input type="range" min={0} max={maxAmount} step={1} value={amount} aria-valuetext={`About ${amount}% remaining`} onChange={(event) => setAmount(Math.max(0, Math.min(maxAmount, Number(event.target.value))))} />
          <input type="number" min={0} max={maxAmount} step={1} value={amount} onChange={(event) => setAmount(Math.max(0, Math.min(maxAmount, Number(event.target.value))))} />
        </label>
        <div className="small-hint">Estimated, not an exact measurement.</div>
      </div> : <div className="field-label">How many {product.unit === 'g' ? 'grams' : 'pieces'}?
        <NumberStepper value={amount} onChange={setAmount} min={1} max={maxAmount} />
        <div className="small-hint">Afterwards {formatQuantity(Math.max(0, remaining - amount), product.unit)} remain</div>
        {product.trackingMethod === 'PIECE_BASED' && initial <= 30 && <div className="piece-visual" role="img" aria-label={`${remaining} pieces available; ${amount} selected; ${initial - remaining} previously consumed`}>
          {Array.from({ length: initial }, (_, index) => {
            const previouslyConsumed = initial - remaining
            const consumed = index < previouslyConsumed
            const selected = index >= previouslyConsumed && index < previouslyConsumed + amount
            return <span key={index} className={consumed ? 'piece-consumed' : selected ? 'piece-selected' : 'piece-available'} />
          })}
        </div>}
      </div>}
      {product.trackingMethod !== 'WHOLE_UNIT' && !inventory.opened.length && product.sealed > 0 &&
        <div className="info-box"><PackageCheck size={17} />Opening a package and recording this amount together.</div>}
      {!isDemo && !online && <div className="inline-error" role="status"><WifiOff size={16} />Offline — inventory changes are disabled. Reconnect to continue.</div>}
      {error && <div className="inline-error" role="alert">{error}</div>}
      {product.trackingMethod !== 'WHOLE_UNIT' && product.sealed > 0 && <details className="secondary-details"><summary>{t('otherPackageActions')}</summary><button className="button button-quiet button-wide" disabled={busy || wholePackageBusy || openBusy || (!isDemo && !online)} onClick={() => void consumeSealed()}>{wholePackageBusy ? 'Saving…' : 'Consume a whole sealed package unopened'}</button><button className="button button-quiet button-wide" disabled={busy || wholePackageBusy || openBusy || (!isDemo && !online)} onClick={() => void openSealed()}>{openBusy ? 'Opening…' : 'Open a sealed package without consuming'}</button></details>}
      {packageAvailable && <button className="button button-danger button-wide" disabled={!isDemo && !online} onClick={() => setDiscardOpen(true)}><Trash2 size={16} />Report this package as unsuitable</button>}
      {!editingVisuals && <DeleteProductButton product={product} onDeleted={() => onSuccess(`${product.name} wurde gelöscht.`)} />}
      {!editingVisuals
        ? <button className="button button-quiet button-wide visual-edit-toggle" type="button" onClick={() => setEditingVisuals(true)}><SvgIcon name="package-pen" size={16} />Bild/Banner, Icon und Labels bearbeiten</button>
        : <EditProductVisuals product={product} onDone={() => setEditingVisuals(false)} />}
      <div className="modal-actions"><button className="button button-quiet" onClick={onClose}>Cancel</button><button className="button button-primary" disabled={busy || (!isDemo && !online) || (!product.sealed && !inventory.opened.length) || invalidAmount} onClick={() => void submit()}>{busy ? 'Saving…' : consumptionLabel} <ArrowRight size={16} /></button></div>
    </section>
    {discardOpen && packageAvailable && <DiscardDialog packageId={packageAvailable.id} onClose={() => setDiscardOpen(false)} onDone={() => onSuccess(`${packageAvailable.code} recorded as food waste.`)} />}
  </div>
}

function EditProductVisuals({ product, onDone }: { product: Product; onDone: () => void }) {
  const { updateProductVisuals, updateProductImage, isDemo } = useInventory()
  const online = useOnlineStatus()
  const [icon, setIcon] = useState(product.icon)
  const [labels, setLabels] = useState<ProductLabel[]>(product.labels ?? [])
  const [image, setImage] = useState(product.imageUrl)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  async function save(event: FormEvent) {
    event.preventDefault(); setSaving(true); setError('')
    try {
      await updateProductVisuals(product.id, icon, labels)
      if (image !== product.imageUrl) await updateProductImage(product.id, image)
      onDone()
    }
    catch (reason) { setError(reason instanceof Error ? reason.message : 'Änderungen konnten nicht gespeichert werden.') }
    finally { setSaving(false) }
  }
  return <form className="visual-editor" onSubmit={(event) => void save(event)}>
    <VisualFields icon={icon} labels={labels} image={image} onIconChange={setIcon} onLabelsChange={setLabels} onImageChange={setImage} />
    {error && <div className="inline-error" role="alert">{error}</div>}
    {!isDemo && !online && <div className="inline-error" role="status">Offline – Änderungen sind nicht möglich.</div>}
    <div className="visual-editor-actions"><button type="button" className="button button-quiet" onClick={onDone} disabled={saving}>Abbrechen</button><button type="submit" className="button button-primary" disabled={saving || (!isDemo && !online)}>{saving ? 'Speichern…' : 'Speichern'}</button></div>
  </form>
}

function DeleteProductButton({ product, compact = false, onDeleted }: { product: Product; compact?: boolean; onDeleted?: () => void }) {
  const { state, deleteProduct, isDemo } = useInventory()
  const online = useOnlineStatus()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const empty = product.sealed === 0 && !state.packages.some((item) => item.productId === product.id && item.status === 'OPENED')
  if (compact && !empty) return null
  async function remove() {
    if (!window.confirm(`„${product.name}“ wirklich löschen? Das Produkt ist leer und wird aus dem Katalog entfernt.`)) return
    setBusy(true); setError('')
    try { await deleteProduct(product.id); onDeleted?.() }
    catch (reason) { setError(reason instanceof Error ? reason.message : 'Produkt konnte nicht gelöscht werden.') }
    finally { setBusy(false) }
  }
  if (compact) {
    return <button type="button" className="icon-button" disabled={busy || (!isDemo && !online)} title={error || 'Leeres Produkt löschen'} aria-label={`${product.name} löschen`} onClick={() => void remove()}><Trash2 size={16} /></button>
  }
  return <>
    <button type="button" className={`button ${empty ? 'button-danger' : 'button-quiet'} button-wide`} disabled={!empty || busy || (!isDemo && !online)} title={!empty ? 'Produkte lassen sich nur ohne Bestand löschen.' : error || 'Leeres Produkt löschen'} onClick={() => void remove()}>
      <SvgIcon name="trash" size={16} />{busy ? 'Löschen…' : empty ? 'Leeres Produkt löschen' : 'Löschen nur bei leerem Bestand'}
    </button>
    {error && <div className="inline-error" role="alert">{error}</div>}
  </>
}

function NumberStepper({ value, onChange, min, max }: { value: number; onChange: (value: number) => void; min: number; max: number }) {
  return <div className="number-stepper"><button type="button" className="icon-button" disabled={value <= min} onClick={() => onChange(Math.max(min, value - 1))} aria-label="Decrease"><Minus size={17} /></button><input type="number" min={min} max={max} value={value} onChange={(event) => onChange(Number(event.target.value))} /><button type="button" className="icon-button" disabled={value >= max} onClick={() => onChange(Math.min(max, value + 1))} aria-label="Increase"><Plus size={17} /></button></div>
}

function RestockPage() {
  const { state, receive, addProduct, isDemo, categories: availableCategories } = useInventory()
  const online = useOnlineStatus()
  const [searchParams] = useSearchParams()
  const [mode, setMode] = useState<'existing' | 'new'>('existing')
  const [productId, setProductId] = useState(searchParams.get('productId') ?? state.products[0]?.id ?? '')
  const [quantity, setQuantity] = useState(1)
  const [message, setMessage] = useState('')
  const [error, setError] = useState('')
  const [saving, setSaving] = useState(false)
  const [bestBefore, setBestBefore] = useState('')
  const [contributionNote, setContributionNote] = useState('')
  const [contributorName, setContributorName] = useState('')
  const [tracking, setTracking] = useState<Product['trackingMethod']>('PIECE_BASED')
  const [capacity, setCapacity] = useState(15)
  const [receiveCapacity, setReceiveCapacity] = useState(state.products[0]?.packageCapacity ?? 1)
  const [category, setCategory] = useState(availableCategories[0] ?? '')
  const [icon, setIcon] = useState<ProductIcon>()
  const [labels, setLabels] = useState<ProductLabel[]>([])
  const selectedProduct = state.products.find((product) => product.id === productId)
  const proposalForm = useForm<{ name: string }>({ resolver: zodResolver(productNameSchema) })
  const proposedName = proposalForm.watch('name')
  const duplicateProducts = findPotentialDuplicateProducts(proposedName ?? '', '', state.products)

  async function submitExisting(event: FormEvent) {
    event.preventDefault(); setError(''); setMessage(''); setSaving(true)
    try { await receive(productId, quantity, { bestBefore, notes: contributionNote, packageCapacity: receiveCapacity, contributorName }); setContributorName(''); setMessage(`Thanks! ${quantity} package${quantity === 1 ? '' : 's'} added to inventory.`) }
    catch (reason) { setError(reason instanceof Error ? reason.message : 'Could not record this contribution.') }
    finally { setSaving(false) }
  }
  async function submitNewProduct(values: { name: string }) {
    setError(''); setMessage(''); setSaving(true)
    const unit = tracking === 'WHOLE_UNIT' ? 'unit' : tracking === 'PIECE_BASED' ? 'pieces' : tracking === 'WEIGHT_BASED' ? 'g' : 'percent'
    const packageCapacity = tracking === 'WHOLE_UNIT' ? 1 : tracking === 'PERCENTAGE_BASED' ? 100 : capacity
    try {
      await addProduct({ name: values.name, brand: '', category, trackingMethod: tracking, packageCapacity, unit, minimum: 1, icon, labels }, quantity, contributorName)
      setMessage(`${values.name} wurde hinzugefügt und ist sofort verfügbar.`)
      setContributorName('')
      setIcon(undefined); setLabels([])
      proposalForm.reset()
    } catch (reason) { setError(reason instanceof Error ? reason.message : 'Produkt konnte nicht hinzugefügt werden.') }
    finally { setSaving(false) }
  }
  return <>
    <PageTitle eyebrow="COMMUNITY CONTRIBUTIONS" title="Vorräte auffüllen" description="Danke, dass du etwas mitbringst! Beiträge sind freiwillig." />
    <div className="restock-tabs"><button className={mode === 'existing' ? 'selected' : ''} onClick={() => { if (mode !== 'existing') setContributorName(''); setMode('existing'); setError(''); setMessage('') }}><PackageCheck size={17} />Vorhandenes Produkt</button><button className={mode === 'new' ? 'selected' : ''} onClick={() => { if (mode !== 'new') setContributorName(''); setMode('new'); setError(''); setMessage('') }}><Sparkles size={17} />Neues Produkt hinzufügen</button></div>
    <div className="form-panel">
      {!isDemo && !online && <div className="inline-error" role="status"><WifiOff size={16} />Offline — Änderungen sind nicht möglich.</div>}
      {mode === 'existing' ? <form onSubmit={submitExisting}>
        <h2>Bestand einbuchen</h2><p>Ergänze Snacks, die bereits im Sortiment sind.</p>
        <label className="field-label">Produkt<select value={productId} onChange={(event) => { setProductId(event.target.value); setReceiveCapacity(state.products.find((item) => item.id === event.target.value)?.packageCapacity ?? 1) }}>{state.products.map((item) => <option value={item.id} key={item.id}>{item.name}</option>)}</select></label>
        <label className="field-label">Anzahl Packungen<NumberStepper value={quantity} onChange={setQuantity} min={1} max={99} /></label>
        {selectedProduct && (selectedProduct.trackingMethod === 'PIECE_BASED' || selectedProduct.trackingMethod === 'WEIGHT_BASED') && <label className="field-label">Inhalt pro Packung in {selectedProduct.trackingMethod === 'PIECE_BASED' ? 'Stück' : 'Gramm'}<input type="number" min={selectedProduct.trackingMethod === 'PIECE_BASED' ? 1 : 0.001} step={selectedProduct.trackingMethod === 'PIECE_BASED' ? 1 : 0.001} required value={receiveCapacity} onChange={(event) => setReceiveCapacity(Number(event.target.value))} /></label>}
        <label className="field-label">Mindesthaltbar bis <input type="date" value={bestBefore} onChange={(event) => setBestBefore(event.target.value)} /></label>
        <label className="field-label">Mitgebracht von (optional)<input maxLength={80} value={contributorName} onChange={(event) => setContributorName(event.target.value)} placeholder="Name oder Spitzname" /></label>
        <p className="small-hint">Der Name ist für alle Community-Mitglieder sichtbar. Leer lassen, um keinen Namen anzuzeigen.</p>
        <label className="field-label">Notiz (optional)<textarea value={contributionNote} onChange={(event) => setContributionNote(event.target.value)} placeholder="Zum Beispiel: steht im oberen Regal" rows={3} /></label>
        {!isDemo && <div className="info-box"><Shield size={17} />You need an active community membership to submit a contribution.</div>}
        {message && <div className="success-box"><Check size={16} />{message}</div>}{error && <div role="alert" className="inline-error">{error}</div>}
        <button className="button button-primary" type="submit" disabled={saving || (!isDemo && !online)}><PackageCheck size={17} /> Bestand einbuchen</button>
      </form> : <form onSubmit={proposalForm.handleSubmit(submitNewProduct)}>
        <h2>Produkt hinzufügen</h2><p>Das Produkt und die mitgebrachten Packungen sind sofort verfügbar.</p>
        <label className="field-label">Produktname<input {...proposalForm.register('name')} placeholder="z. B. Salzbrezeln" aria-invalid={Boolean(proposalForm.formState.errors.name)} /></label>
        {proposalForm.formState.errors.name && <div className="inline-error" role="alert">{proposalForm.formState.errors.name.message}</div>}
        {duplicateProducts.length > 0 && <div className="info-box duplicate-notice"><div><b>Ein ähnliches Produkt existiert bereits.</b>
          {duplicateProducts.map((product) => <div className="duplicate-candidate" key={product.id}>
            <span>{product.name}{product.brand ? ` · ${product.brand}` : ''}</span>
            <Link to={`/snacks/${product.id}`}>Vorhandenes Produkt ansehen</Link>
            <button type="button" className="text-link" onClick={() => {
              setProductId(product.id)
              setReceiveCapacity(product.packageCapacity)
              setMode('existing')
              proposalForm.reset()
              setError('')
              setMessage('')
            }}>Bestand ergänzen</button>
          </div>)}
        </div></div>}
        <label className="field-label">Kategorie<select required value={category} onChange={(event) => setCategory(event.target.value)}><option value="" disabled>Kategorie wählen</option>{availableCategories.map((item) => <option key={item}>{item}</option>)}</select></label>
        <VisualFields icon={icon} labels={labels} onIconChange={setIcon} onLabelsChange={setLabels} />
        <label className="field-label">Tracking-Methode<select value={tracking} onChange={(event) => { const next = event.target.value as Product['trackingMethod']; setTracking(next); setCapacity(next === 'WEIGHT_BASED' ? 200 : 15) }}><option value="PIECE_BASED">Stückbasiert</option><option value="PERCENTAGE_BASED">Prozentbasiert</option><option value="WEIGHT_BASED">Gewichtsbasiert</option><option value="WHOLE_UNIT">Einzelartikel</option></select></label>
        {(tracking === 'PIECE_BASED' || tracking === 'WEIGHT_BASED') && <label className="field-label">Packungsinhalt in {tracking === 'PIECE_BASED' ? 'Stück' : 'Gramm'}<input type="number" min={1} step={tracking === 'PIECE_BASED' ? 1 : 0.1} required value={capacity} onChange={(event) => setCapacity(Number(event.target.value))} /></label>}
        <label className="field-label">Mitgebrachte Packungen<NumberStepper value={quantity} onChange={setQuantity} min={1} max={99} /></label>
        <label className="field-label">Mitgebracht von (optional)<input maxLength={80} value={contributorName} onChange={(event) => setContributorName(event.target.value)} placeholder="Name oder Spitzname" /></label>
        <p className="small-hint">Der Name ist für alle Community-Mitglieder sichtbar. Leer lassen, um keinen Namen anzuzeigen.</p>
        {!isDemo && <div className="info-box"><Shield size={17} />Eine aktive Community-Mitgliedschaft ist erforderlich.</div>}
        {message && <div className="success-box"><Check size={16} />{message}</div>}{error && <div role="alert" className="inline-error">{error}</div>}
        <button className="button button-primary" type="submit" disabled={saving || (!isDemo && !online)}>{duplicateProducts.length ? 'Trotzdem neues Produkt anlegen' : 'Produkt hinzufügen'} <ArrowRight size={16} /></button>
      </form>}
    </div>
  </>
}

function ActivityPage() {
  const { state } = useInventory()
  const [filter, setFilter] = useState<'ALL' | 'CONSUMPTION' | 'RECEIPT'>('ALL')
  const movements = getVisibleMovements(state).filter((movement) => {
    if (filter === 'CONSUMPTION') return movement.type.includes('CONSUMPTION') || movement.type === 'WHOLE_PACKAGE_CONSUMPTION'
    if (filter === 'RECEIPT') return movement.type === 'GOODS_RECEIPT'
    return true
  })
  return <>
    <PageTitle eyebrow="YOUR COMMUNITY" title="Verlauf" description="Letzte Warenbewegungen im Gemeinschaftsbestand." />
    <div className="activity-filter"><button className={`category-chip ${filter === 'ALL' ? 'selected' : ''}`} onClick={() => setFilter('ALL')}>Alle Aktivitäten</button><button className={`category-chip ${filter === 'CONSUMPTION' ? 'selected' : ''}`} onClick={() => setFilter('CONSUMPTION')}>Entnahmen</button><button className={`category-chip ${filter === 'RECEIPT' ? 'selected' : ''}`} onClick={() => setFilter('RECEIPT')}>Wareneingänge</button></div>
    <div className="table-card"><table><thead><tr><th>Aktivität</th><th>Menge</th><th>Zeitpunkt</th></tr></thead><tbody>
      {movements.map((movement) => {
        const product = state.products.find((item) => item.id === movement.productId)
        const label = movement.type === 'GOODS_RECEIPT' ? 'Wareneingang' : movement.type === 'PACKAGE_OPENED' ? 'Packung geöffnet' : movement.type === 'PARTIAL_CONSUMPTION' || movement.type === 'WHOLE_PACKAGE_CONSUMPTION' ? 'Entnahme' : movement.type === 'PACKAGE_DISCARDED' ? 'Entsorgung' : movement.type === 'STOCKTAKE_ADJUSTMENT' ? 'Inventurkorrektur' : 'Bestandskorrektur'
        return <tr key={movement.id}><td><div className="table-product"><span className="movement-icon"><ArrowDownToLine size={16} /></span><span><b>{product?.name ?? 'Unknown product'}</b><small>{label}{movement.contributorName ? ` · Mitgebracht von ${movement.contributorName}` : ''}{movement.packageCode ? ` · ${movement.packageCode}` : ''}{movement.note && movement.note !== product?.name ? ` · ${movement.note}` : ''}</small></span></div></td><td>{formatQuantity(movement.quantity, movement.unit)}</td><td>{formatDateTime(movement.createdAt, 'de')}</td></tr>
      })}
    </tbody></table>
      {!movements.length && <EmptyState title="Noch keine Aktivitäten" text="Bewegungen werden hier dokumentiert." />}
    </div>
  </>
}

function WishesPage() {
  const { state, addRequest, vote, isDemo } = useInventory()
  const online = useOnlineStatus()
  const [searchParams] = useSearchParams()
  const [name, setName] = useState(searchParams.get('product') ?? '')
  const [notice, setNotice] = useState('')
  const [error, setError] = useState('')
  const [sort, setSort] = useState<'POPULAR' | 'RECENT'>('POPULAR')
  const [voting, setVoting] = useState<string | null>(null)
  async function submit(event: FormEvent) {
    event.preventDefault(); setNotice(''); setError('')
    try { await addRequest(name); setName(''); setNotice('Your snack request was added.') }
    catch (reason) { setError(reason instanceof Error ? reason.message : 'Could not add request.') }
  }
  async function castVote(requestId: string, direction: 1 | -1) {
    setError(''); setVoting(requestId)
    try { await vote(requestId, direction) }
    catch (reason) { setError(reason instanceof Error ? reason.message : 'Stimme konnte nicht gespeichert werden.') }
    finally { setVoting(null) }
  }
  return <>
    <PageTitle eyebrow="MAKE A WISH" title="Snack-Wünsche" description="Was soll als Nächstes ins Regal? Stimme für Ideen ab oder füge eine hinzu." />
    {!isDemo && !online && <div className="inline-error" role="status"><WifiOff size={16} />Offline — voting and requests are disabled.</div>}
    <form className="request-form" onSubmit={submit}><Sparkles size={19} /><input required value={name} onChange={(event) => setName(event.target.value)} placeholder="Welchen Snack wünschst du dir?" /><button className="button button-primary" type="submit" disabled={!isDemo && !online}>Wunsch senden</button></form>
    {notice && <div className="success-box">{notice}</div>}{error && <div className="inline-error">{error}</div>}
    <div className="section-heading"><div><h2>Ideen aus der Community</h2><p>{sort === 'POPULAR' ? 'Die beliebtesten Wünsche zuerst' : 'Neueste Wünsche zuerst'}</p></div><button className="sort-button" onClick={() => setSort((current) => current === 'POPULAR' ? 'RECENT' : 'POPULAR')}>{sort === 'POPULAR' ? 'Beliebtheit' : 'Neueste'} <ChevronDown size={15} /></button></div>
    <div className="wish-list">{[...state.requests].sort((a, b) => sort === 'POPULAR' ? (b.votes - (b.downvotes ?? 0)) - (a.votes - (a.downvotes ?? 0)) : b.createdAt.localeCompare(a.createdAt)).map((request, index) => <article className="wish-card" key={request.id}>
      <span className="wish-rank">{String(index + 1).padStart(2, '0')}</span><span className="wish-star"><Star size={18} /></span>
      <div className="wish-info"><b>{request.name}</b><span>{request.status === 'PLANNED' ? 'Geplant' : 'Wunsch aus der Community'} · {new Intl.DateTimeFormat('de-DE', { dateStyle: 'medium' }).format(new Date(request.createdAt))}</span></div>
      <div className="wish-votes"><button className="vote-button" aria-label={`${request.name}: Daumen hoch`} aria-pressed={request.myVote === 1} disabled={voting !== null || request.status !== 'OPEN' || (!isDemo && !online)} onClick={() => void castVote(request.id, 1)}><SvgIcon name="thumbs-up" size={15} /> {request.votes}</button>
      <button className="vote-button" aria-label={`${request.name}: Daumen runter`} aria-pressed={request.myVote === -1} disabled={voting !== null || request.status !== 'OPEN' || (!isDemo && !online)} onClick={() => void castVote(request.id, -1)}><SvgIcon name="thumbs-down" size={15} /> {request.downvotes ?? 0}</button></div>
    </article>)}</div>
  </>
}

function SettingsPage() {
  const { t, i18n } = useTranslation()
  const { isDemo, communityName, membershipRole } = useInventory()
  const [theme, setTheme] = useState(localStorage.getItem('voidventory:theme') || 'dark')
  const [showInstallTips, setShowInstallTips] = useState(false)
  useEffect(() => {
    if (theme !== 'system') return
    const preference = window.matchMedia('(prefers-color-scheme: light)')
    const update = () => { document.documentElement.dataset.theme = preference.matches ? 'light' : 'dark' }
    update()
    preference.addEventListener('change', update)
    return () => preference.removeEventListener('change', update)
  }, [theme])
  function applyTheme(value: string) {
    const resolved = value === 'system'
      ? (window.matchMedia('(prefers-color-scheme: light)').matches ? 'light' : 'dark')
      : value
    document.documentElement.dataset.theme = resolved
  }
  function changeTheme(value: string) {
    setTheme(value); localStorage.setItem('voidventory:theme', value)
    applyTheme(value)
  }
  function changeLocale(value: string) {
    localStorage.setItem('voidventory:locale', value)
    void i18n.changeLanguage(value)
  }
  const membershipStatus = isDemo
    ? t('demoSession')
    : membershipRole === 'ADMIN'
      ? t('administrator')
      : membershipRole === 'MEMBER'
        ? t('member')
        : t('membershipUnavailable')
  return <>
    <PageTitle eyebrow={t('preferences')} title={t('settings')} description={t('settingsDescription')} />
    <div className="settings-list">
      <section className="setting-item"><div className="setting-icon"><SvgIcon name="sun(1)" size={18} /></div><div><b>{t('appearance')}</b><span>{t('appearanceDescription')}</span></div><select value={theme} onChange={(event) => changeTheme(event.target.value)}><option value="dark">{t('dark')}</option><option value="light">{t('light')}</option><option value="system">{t('system')}</option></select></section>
      <section className="setting-item"><div className="setting-icon"><SvgIcon name="languages" size={18} /></div><div><b>{t('language')}</b><span>{t('languageDescription')}</span></div><select value={i18n.language.startsWith('en') ? 'en' : 'de'} onChange={(event) => changeLocale(event.target.value)}><option value="de">Deutsch</option><option value="en">English</option></select></section>
      <section className="setting-item"><div className="setting-icon"><SvgIcon name="download" size={18} /></div><div><b>{t('installApp')}</b><span>{t('installAppDescription')}</span>{showInstallTips && <small className="install-tips">{t('installInstructions')}</small>}</div><button className="button button-quiet" onClick={() => setShowInstallTips((value) => !value)}>{showInstallTips ? t('close') : t('installationHelp')}</button></section>
      <section className="setting-item"><div className="setting-icon"><SvgIcon name="user-round-shield" size={18} /></div><div><b>{t('community')}</b><span>{communityName ?? (isDemo ? t('demoCommunity') : t('communityUnavailable'))}<br />{t('membershipStatus')}: {membershipStatus}</span></div><Link className="button button-quiet" to="/admin/login">{t('openManagement')}</Link></section>
      <section className="setting-item"><div className="setting-icon"><SvgIcon name="info" size={18} /></div><div><b>{t('aboutNibble')}</b><span>Community-powered snack management · v0.1.0</span></div><a className="button button-quiet" href="https://github.com/tishutox/nibble" target="_blank" rel="noreferrer">{t('github')} <ExternalLink size={14} /></a></section>
      {isDemo && <section className="setting-item danger-setting"><div className="setting-icon"><SvgIcon name="trash" size={18} /></div><div><b>{t('resetDemoData')}</b><span>{t('resetDemoDataDescription')}</span></div><button className="button button-danger" onClick={() => { localStorage.removeItem('voidventory:demo:v1'); window.location.reload() }}>{t('reset')}</button></section>}
    </div>
  </>
}

function DashboardPage() {
  const { state } = useInventory()
  const lowStock = state.products.filter((product) => detectLowStock(product, state.packages)).length
  const openCount = state.packages.filter((item) => item.status === 'OPENED').length
  const units = state.products.reduce((sum, product) => sum + product.sealed, 0)
  const categoryData = useMemo(() => Object.entries(state.products.reduce<Record<string, number>>((acc, product) => {
    acc[product.category] = (acc[product.category] ?? 0) + getInventorySnapshot(product, state.packages).packageEquivalents
    return acc
  }, {})).map(([name, value]) => ({ name, value: Math.round(value * 10) / 10 })), [state])
  const bars = useMemo(() => {
    const days = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']
    const movements = getVisibleMovements(state)
    return days.map((day, index) => ({ day, consumption: movements.filter((movement) => movement.type.includes('CONSUMPTION') && new Date(movement.createdAt).getDay() === (index + 1) % 7).reduce((sum, movement) => sum + movement.quantity, 0) }))
  }, [state])
  const COLORS = ['#b4a1ff', '#81c9aa', '#efbd76', '#78a5d7', '#d781b0']
  return <>
    <PageTitle eyebrow={new Intl.DateTimeFormat('en', { weekday: 'long', month: 'long', day: 'numeric' }).format(new Date()).toUpperCase()} title="Good afternoon, Admin" description="Here’s what’s happening with your snack inventory." action={<Link className="button button-primary" to="/admin/products"><Plus size={17} />Add product</Link>} />
    <div className="dashboard-kpis">
      <Kpi label="Active products" value={state.products.length} icon={<Cookie size={19} />} trend="+2 this month" />
      <Kpi label="Sealed packages" value={units} icon={<Boxes size={19} />} trend="Across all products" />
      <Kpi label="Opened packages" value={openCount} icon={<Package size={19} />} trend="Prioritize consumption" />
      <Kpi label="Low stock" value={lowStock} icon={<TrendingDown size={19} />} trend={lowStock ? 'Needs attention' : 'All in good shape'} warning={lowStock > 0} />
    </div>
    <div className="chart-grid">
      <section className="panel chart-panel"><div className="panel-heading"><div><h2>Consumption</h2><p>Recorded quantity · last 7 days</p></div><span className="tracking-badge">This week</span></div>
        <div className="chart-container"><ResponsiveContainer width="100%" height="100%"><BarChart data={bars} margin={{ top: 10, right: 0, left: -25, bottom: 0 }}><CartesianGrid strokeDasharray="3 3" vertical={false} stroke="var(--border)" /><XAxis dataKey="day" axisLine={false} tickLine={false} tick={{ fill: 'var(--muted)', fontSize: 12 }} /><YAxis axisLine={false} tickLine={false} tick={{ fill: 'var(--muted)', fontSize: 12 }} /><Tooltip contentStyle={{ background: 'var(--surface-raised)', border: '1px solid var(--border)', borderRadius: 10, color: 'var(--text)' }} /><Bar dataKey="consumption" fill="#b4a1ff" radius={[5, 5, 0, 0]} /></BarChart></ResponsiveContainer></div>
      </section>
      <section className="panel category-panel"><div className="panel-heading"><div><h2>Stock by category</h2><p>Package equivalents · estimate</p></div><span className="tracking-badge">All categories</span></div>
        <div className="donut-container"><ResponsiveContainer width="100%" height="100%"><PieChart><Pie data={categoryData} dataKey="value" nameKey="name" innerRadius={58} outerRadius={84} paddingAngle={4} stroke="none">{categoryData.map((item, index) => <Cell key={item.name} fill={COLORS[index % COLORS.length]} />)}</Pie><Tooltip contentStyle={{ background: 'var(--surface-raised)', border: '1px solid var(--border)', borderRadius: 10, color: 'var(--text)' }} /></PieChart></ResponsiveContainer><div className="donut-center"><b>{categoryData.reduce((sum, item) => sum + item.value, 0).toFixed(1)}</b><span>pack eq.</span></div></div>
        <div className="legend-list">{categoryData.map((item, index) => <div key={item.name}><i style={{ backgroundColor: COLORS[index % COLORS.length] }} />{item.name}<b>{item.value}</b></div>)}</div>
      </section>
    </div>
    <div className="section-heading admin-section-heading"><div><h2>Inventory overview</h2><p>Live stock across the community</p></div><Link to="/admin/inventory" className="text-link">View inventory <ArrowRight size={15} /></Link></div>
    <InventoryTable limit={5} />
  </>
}

function Kpi({ label, value, icon, trend, warning = false }: { label: string; value: number; icon: ReactNode; trend: string; warning?: boolean }) {
  return <div className="kpi-card"><div className="kpi-top"><span>{label}</span><span className={`kpi-icon ${warning ? 'warning' : ''}`}>{icon}</span></div><strong>{value}</strong><small className={warning ? 'text-warning' : ''}>{warning ? <AlertCircle size={13} /> : <TrendingUp size={13} />}{trend}</small></div>
}

function InventoryTable({ limit }: { limit?: number }) {
  const { state } = useInventory()
  const products = limit ? state.products.slice(0, limit) : state.products
  return <div className="table-card inventory-table"><table><thead><tr><th>Product</th><th>Tracking</th><th>Sealed</th><th>Opened</th><th>Minimum</th><th>Status</th></tr></thead><tbody>
    {products.map((product) => {
      const snap = getInventorySnapshot(product, state.packages)
      const low = detectLowStock(product, state.packages)
      return <tr key={product.id}><td><div className="table-product"><ProductGlyph product={product} /><span><b>{product.name}</b><small>{product.category} · {product.brand}</small></span></div></td><td><span className="tracking-badge">{product.trackingMethod.replace('_', ' ').toLowerCase()}</span></td><td className="numeric">{snap.sealed}</td><td className="numeric">{snap.opened.length}</td><td>{product.minimum} pack.</td><td><span className={`status-badge ${low ? 'low' : 'healthy'}`}><i />{low ? 'Low stock' : 'Healthy'}</span></td></tr>
    })}
  </tbody></table></div>
}

function AdminProductsPage() {
  const { state, addProduct, categories: availableCategories } = useInventory()
  const [showForm, setShowForm] = useState(false)
  const [filter, setFilter] = useState('')
  const [name, setName] = useState('')
  const [category, setCategory] = useState(availableCategories[0] ?? '')
  const [quantity, setQuantity] = useState(1)
  const [tracking, setTracking] = useState<Product['trackingMethod']>('PIECE_BASED')
  const [icon, setIcon] = useState<ProductIcon>()
  const [labels, setLabels] = useState<ProductLabel[]>([])
  const [error, setError] = useState('')
  const duplicateProducts = findPotentialDuplicateProducts(name, '', state.products)
  async function submit(event: FormEvent) {
    event.preventDefault(); setError('')
    const unit = tracking === 'WHOLE_UNIT' ? 'unit' : tracking === 'WEIGHT_BASED' ? 'g' : tracking === 'PERCENTAGE_BASED' ? 'percent' : 'pieces'
    const capacity = tracking === 'WEIGHT_BASED' ? 200 : tracking === 'PIECE_BASED' ? 10 : tracking === 'PERCENTAGE_BASED' ? 100 : 1
    try { await addProduct({ name, brand: '', category, trackingMethod: tracking, packageCapacity: capacity, unit, minimum: 1, icon, labels }, quantity); setName(''); setIcon(undefined); setLabels([]); setShowForm(false) }
    catch (reason) { setError(reason instanceof Error ? reason.message : 'Could not create product.') }
  }
  function exportProducts() {
    const rows = [['name', 'brand', 'category', 'tracking_method', 'package_capacity', 'sealed_packages']]
    for (const product of products) rows.push([product.name, product.brand, product.category, product.trackingMethod, String(product.packageCapacity), String(product.sealed)])
    const safeCell = (value: string) => /^[=+\-@]/.test(value) ? `'${value}` : value
    const csv = rows.map((row) => row.map((cell) => `"${safeCell(cell).replaceAll('"', '""')}"`).join(',')).join('\n')
    const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }))
    const anchor = document.createElement('a'); anchor.href = url; anchor.download = 'nibble-products.csv'; anchor.click(); URL.revokeObjectURL(url)
  }
  const products = state.products.filter((item) => `${item.name} ${item.brand}`.toLowerCase().includes(filter.toLowerCase()))
  return <>
    <PageTitle eyebrow="INVENTORY MASTER DATA" title="Products" description={`${state.products.length} products in your catalog.`} action={<button className="button button-primary" onClick={() => setShowForm((value) => !value)}><Plus size={17} />New product</button>} />
    {showForm && <form className="inline-form" onSubmit={submit}><label className="field-label">Product name<input required value={name} onChange={(event) => setName(event.target.value)} /></label>{duplicateProducts.length > 0 && <div className="info-box duplicate-notice"><div><b>A product with this name may already exist.</b>{duplicateProducts.map((product) => <div className="duplicate-candidate" key={product.id}><span>{product.name}{product.brand ? ` · ${product.brand}` : ''}</span><Link to={`/snacks/${product.id}`}>View existing product</Link><Link to={`/restock?productId=${encodeURIComponent(product.id)}`}>Add stock to existing</Link></div>)}</div></div>}<label className="field-label">Category<select required value={category} onChange={(event) => setCategory(event.target.value)}><option value="" disabled>Choose a category</option>{availableCategories.map((item) => <option key={item}>{item}</option>)}</select></label><label className="field-label">Tracking method<select value={tracking} onChange={(event) => setTracking(event.target.value as Product['trackingMethod'])}><option value="PIECE_BASED">Piece based</option><option value="PERCENTAGE_BASED">Percentage based</option><option value="WEIGHT_BASED">Weight based</option><option value="WHOLE_UNIT">Whole unit</option></select></label><label className="field-label">Initial packages<NumberStepper value={quantity} onChange={setQuantity} min={1} max={100} /></label><VisualFields icon={icon} labels={labels} onIconChange={setIcon} onLabelsChange={setLabels} /><button className="button button-primary">{duplicateProducts.length ? 'Create new product anyway' : 'Create product'}</button>{error && <span className="inline-error">{error}</span>}</form>}
    <div className="admin-toolbar"><label className="search-field"><Search size={17} /><input value={filter} onChange={(event) => setFilter(event.target.value)} placeholder="Search products…" /></label><button className="button button-quiet" onClick={exportProducts}><Download size={16} />Export CSV</button></div>
    <InventoryTableProducts products={products} />
  </>
}

function InventoryTableProducts({ products }: { products: Product[] }) {
  const { state } = useInventory()
  return <div className="table-card inventory-table"><table><thead><tr><th>Product</th><th>SKU</th><th>Category</th><th>Tracking</th><th>Capacity</th><th>Sealed</th><th>Opened</th><th>Minimum</th><th>Status</th><th aria-label="Actions" /></tr></thead><tbody>
    {products.map((product) => {
      const snap = getInventorySnapshot(product, state.packages)
      return <tr key={product.id}><td><div className="table-product"><ProductGlyph product={product} /><span><b>{product.name}</b><small>{product.brand || '—'}</small></span></div></td><td>VD-{product.id.slice(0, 3).toUpperCase()}</td><td>{product.category}</td><td><span className="tracking-badge">{product.trackingMethod.replaceAll('_', ' ')}</span></td><td>{formatQuantity(product.packageCapacity, product.unit)}</td><td className="numeric">{snap.sealed}</td><td className="numeric">{snap.opened.length}</td><td>{product.minimum} packages</td><td><span className={`status-badge ${detectLowStock(product, state.packages) ? 'low' : 'healthy'}`}><i />{detectLowStock(product, state.packages) ? 'Low stock' : 'Active'}</span></td><td><DeleteProductButton product={product} compact /></td></tr>
    })}
  </tbody></table></div>
}

function AdminInventoryPage() {
  return <><PageTitle eyebrow="STOCK CONTROL" title="Inventory" description="Sealed packages, open packages and inventory thresholds." action={<Link className="button button-primary" to="/admin/products"><Plus size={17} />Record goods receipt</Link>} /><InventoryTable /></>
}

function OpenPackagesPage() {
  const { state } = useInventory()
  const [discarding, setDiscarding] = useState<string | null>(null)
  const opened = state.packages.filter((item) => item.status === 'OPENED')
  return <><PageTitle eyebrow="PARTIAL STOCK" title="Open packages" description="Track the contents of every individually opened package." /><div className="open-package-grid">{opened.map((item) => {
    const product = state.products.find((entry) => entry.id === item.productId)
    if (!product) return null
    return <article className="open-package-card" key={item.id}><div className="package-card-top"><ProductGlyph product={product} /><span className="status-badge healthy"><i />Opened</span></div><div className="package-code">{item.code}</div><h3>{product.name}</h3><div className="package-remaining"><b>{formatQuantity(item.remaining, product.unit)}</b><span>of {formatQuantity(item.initial, product.unit)} remaining</span></div><div className="progress-track"><span style={{ width: `${item.remaining / item.initial * 100}%` }} /></div><small>Opened {new Intl.DateTimeFormat('en', { dateStyle: 'medium' }).format(new Date(item.openedAt))}</small><button className="button button-quiet button-wide" onClick={() => setDiscarding(item.id)}>Report unsuitable / discard</button></article>
  })}</div>{!opened.length && <EmptyState title="No open packages" text="Opened package history will appear here." />}{discarding && <DiscardDialog packageId={discarding} onClose={() => setDiscarding(null)} onDone={() => setDiscarding(null)} />}</>
}

function DiscardDialog({ packageId, onClose, onDone }: { packageId: string; onClose: () => void; onDone: () => void }) {
  const { discardPackage, isDemo } = useInventory()
  const online = useOnlineStatus()
  const [reason, setReason] = useState('SPOILED')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  async function submit() {
    setBusy(true); setError('')
    try { await discardPackage(packageId, reason); onDone() }
    catch (cause) { setError(cause instanceof Error ? cause.message : 'Could not discard package.') }
    finally { setBusy(false) }
  }
  return <div className="modal-backdrop"><section className="modal-card" role="dialog" aria-modal="true" aria-labelledby="discard-title"><button className="modal-close icon-button" onClick={onClose} aria-label="Close"><X size={19} /></button><span className="eyebrow">PACKAGE DISPOSAL</span><h2 id="discard-title">Discard this package?</h2><p className="small-hint">The remaining contents will be recorded as food waste, not consumption. The package history stays auditable.</p><label className="field-label">Reason<select value={reason} onChange={(event) => setReason(event.target.value)}><option value="SPOILED">Spoiled</option><option value="EXPIRED">Expired</option><option value="DAMAGED">Damaged</option><option value="CONTAMINATED">Contaminated</option><option value="OTHER">Other</option></select></label>{!isDemo && !online && <div className="inline-error">Offline — package disposal is disabled.</div>}{error && <div className="inline-error" role="alert">{error}</div>}<div className="modal-actions"><button className="button button-quiet" onClick={onClose}>Cancel</button><button className="button button-danger" disabled={busy || (!isDemo && !online)} onClick={() => void submit()}><Trash2 size={16} />{busy ? 'Saving…' : 'Confirm disposal'}</button></div></section></div>
}

function MovementsPage() {
  const { state } = useInventory()
  const csv = () => {
    const rows = [['timestamp', 'product', 'type', 'quantity', 'unit', 'package'], ...getVisibleMovements(state).map((item) => [item.createdAt, state.products.find((p) => p.id === item.productId)?.name ?? '', item.type, String(item.quantity), item.unit, item.packageCode ?? ''])]
    const escape = (value: string) => /^[=+\-@]/.test(value) ? `'${value}` : value
    const blob = new Blob([rows.map((row) => row.map((field) => `"${escape(field).replaceAll('"', '""')}"`).join(',')).join('\n')], { type: 'text/csv;charset=utf-8' })
    const url = URL.createObjectURL(blob); const anchor = document.createElement('a'); anchor.href = url; anchor.download = 'nibble-movements.csv'; anchor.click(); URL.revokeObjectURL(url)
  }
  return <><PageTitle eyebrow="AUDIT TRAIL" title="Stock movements" description="Append-only record of receipts, consumption and package lifecycle." action={<button className="button button-quiet" onClick={csv}><Download size={16} />Export CSV</button>} /><ActivityPage /></>
}

function StocktakePage() {
  const { state, finalizeStocktake, isDemo } = useInventory()
  const [counts, setCounts] = useState<Record<string, number>>({})
  const [saved, setSaved] = useState(false)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  async function finalize() {
    setError(''); setBusy(true)
    try { await finalizeStocktake(counts); setSaved(true) }
    catch (cause) { setError(cause instanceof Error ? cause.message : 'Stocktake could not be finalized.') }
    finally { setBusy(false) }
  }
  return <><PageTitle eyebrow="RECONCILIATION" title="Stocktake" description="Count current sealed inventory and review discrepancies before reconciling." action={<button className="button button-primary" disabled={!isDemo || busy} onClick={() => void finalize()}><Check size={16} />{busy ? 'Saving…' : 'Finalize count'}</button>} />
    {saved && <div className="success-box">Stocktake saved with auditable quantity adjustments in this demo.</div>}
    {error && <div className="inline-error" role="alert">{error}</div>}
    <div className="table-card inventory-table"><table><thead><tr><th>Product</th><th>Expected sealed</th><th>Counted</th><th>Difference</th></tr></thead><tbody>{state.products.map((product) => {
      const count = counts[product.id] ?? product.sealed
      return <tr key={product.id}><td><b>{product.name}</b></td><td>{product.sealed}</td><td><input className="count-input" type="number" min="0" value={count} onChange={(event) => { setSaved(false); setCounts({ ...counts, [product.id]: Number(event.target.value) }) }} /></td><td className={count === product.sealed ? '' : 'text-warning'}>{count - product.sealed > 0 ? '+' : ''}{count - product.sealed}</td></tr>
    })}</tbody></table></div>
    <div className="info-box stocktake-note"><AlertCircle size={17} />{isDemo ? 'This demo stocktake updates sealed stock and records an adjustment for each discrepancy.' : 'Production counts are read-only until a concurrency-safe stocktake transaction is deployed.'}</div>
  </>
}

function GenericAdminPage({ page }: { page: string }) {
  return <><PageTitle eyebrow="COMMUNITY OPERATIONS" title={page} description={`Manage ${page.toLowerCase()} for your community.`} /><EmptyState title={`No ${page.toLowerCase()} yet`} text="Items will appear here once they are added to the community." /></>
}

function ProposalsPage() {
  const { state } = useInventory()
  return <>
    <PageTitle eyebrow="MEMBER SUBMISSIONS" title="Product proposals" description="Review suggested products before they become available inventory." />
    {state.proposals.length ? <div className="table-card"><table><thead><tr><th>Product</th><th>Tracking</th><th>Capacity</th><th>Quantity</th><th>Status</th></tr></thead><tbody>
      {state.proposals.map((proposal) => <tr key={proposal.id}><td><b>{proposal.name}</b></td><td>{proposal.trackingMethod.replaceAll('_', ' ')}</td><td>{proposal.packageCapacity}</td><td>{proposal.quantity}</td><td><span className="status-badge low"><i />{proposal.status}</span></td></tr>)}
    </tbody></table></div> : <EmptyState title="No product proposals" text="New community suggestions will appear here for review." />}
  </>
}

function AdminLoginPage() {
  const navigate = useNavigate()
  const { signInAdmin, isDemo, error: connectionError, userId } = useInventory()
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [captchaToken, setCaptchaToken] = useState<string | null>(null)
  const [captchaRetry, setCaptchaRetry] = useState(0)
  const captchaSiteKey = import.meta.env.VITE_CAPTCHA_SITE_KEY
  async function submit(event: FormEvent) {
    event.preventDefault(); setBusy(true); setError('')
    try {
      if (isDemo) navigate('/admin/dashboard')
      else { await signInAdmin(email, password, captchaToken ?? ''); navigate('/admin/dashboard') }
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Sign-in failed.')
      if (!isDemo) {
        setCaptchaToken(null)
        setCaptchaRetry((count) => count + 1)
      }
    } finally { setBusy(false) }
  }
  return <div className="login-screen"><div className="login-card"><Logo /><div className="login-art"><Shield size={32} /></div><span className="eyebrow">MANAGEMENT ACCESS</span><h1>Welcome back</h1><p>Sign in to manage your community inventory.</p><form onSubmit={(event) => void submit(event)}>
    <label className="field-label">Email address<input required type="email" autoComplete="username" value={email} onChange={(event) => setEmail(event.target.value)} placeholder="you@community.org" /></label>
    <label className="field-label">Password<input required type="password" autoComplete="current-password" value={password} onChange={(event) => setPassword(event.target.value)} placeholder="••••••••••" /></label>
    {!isDemo && (captchaSiteKey
      ? <TurnstileChallenge key={captchaRetry} siteKey={captchaSiteKey} onTokenChange={setCaptchaToken} />
      : <div className="info-box" role="status">Administrator sign-in is disabled until a Turnstile site key is configured.</div>)}
    {(error || (connectionError && !userId)) && <div className="inline-error" role="alert">{error || connectionError}</div>}
    <button className="button button-primary button-wide" disabled={busy || (!isDemo && (!captchaSiteKey || !captchaToken))}>{busy ? 'Signing in…' : 'Sign in'} <ArrowRight size={16} /></button>
  </form><Link className="text-link back-link" to="/snacks"><ArrowLeft size={15} />Back to snacks</Link></div></div>
}

function ProductionWelcome() {
  const { startGuest } = useInventory()
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [captchaToken, setCaptchaToken] = useState<string | null>(null)
  const [captchaRetry, setCaptchaRetry] = useState(0)
  const captchaSiteKey = import.meta.env.VITE_CAPTCHA_SITE_KEY
  async function guest() {
    setBusy(true); setError('')
    try { await startGuest(captchaToken ?? '') }
    catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Guest sign-in failed.')
      setCaptchaToken(null)
      setCaptchaRetry((count) => count + 1)
    }
    finally { setBusy(false) }
  }
  return <div className="config-screen"><div className="config-card"><Logo /><span className="eyebrow">COMMUNITY ACCESS</span><h1>Welcome to nibble[]</h1><p>Join the community snack shelf. A valid invitation code is required before inventory is visible.</p>{error && <div className="inline-error" role="alert">{error}</div>}
    {captchaSiteKey
      ? <TurnstileChallenge key={captchaRetry} siteKey={captchaSiteKey} onTokenChange={setCaptchaToken} />
      : <div className="info-box" role="status">Guest access is disabled until a Turnstile site key is configured.</div>}
    <button className="button button-primary button-wide" onClick={() => void guest()} disabled={busy || !captchaSiteKey || !captchaToken}>{busy ? 'Starting guest session…' : 'Continue as guest'} <ArrowRight size={16} /></button><Link className="button button-quiet button-wide" to="/admin/login">Administrator sign in</Link><p className="config-footnote">Guest sessions use a pseudonymous Supabase account. This is not guaranteed anonymity.</p></div></div>
}

function InvitationGate() {
  const { redeemInvitation, signOut } = useInventory()
  const [code, setCode] = useState('')
  const [displayName, setDisplayName] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  async function submit(event: FormEvent) {
    event.preventDefault(); setBusy(true); setError('')
    try { await redeemInvitation(code, displayName) }
    catch (cause) { setError(cause instanceof Error ? cause.message : 'Invitation redemption failed.') }
    finally { setBusy(false) }
  }
  return <div className="config-screen"><div className="config-card"><Logo /><span className="eyebrow">JOIN YOUR COMMUNITY</span><h1>Enter invitation code</h1><p>Your session is ready. Redeem the access code displayed at the snack bar to view and use community inventory.</p><form onSubmit={submit}><label className="field-label">Invitation code<input autoComplete="off" required minLength={8} value={code} onChange={(event) => setCode(event.target.value)} /></label><label className="field-label">Display name (optional)<input value={displayName} onChange={(event) => setDisplayName(event.target.value)} /></label>{error && <div className="inline-error" role="alert">{error}</div>}<button className="button button-primary button-wide" disabled={busy}>{busy ? 'Checking code…' : 'Join community'} <ArrowRight size={16} /></button></form><button className="text-link back-link" onClick={() => void signOut()}><ArrowLeft size={15} />Sign out</button></div></div>
}

function ConfigurationPage() {
  const { isDemo } = useInventory()
  if (isDemo) return <Navigate to="/snacks" replace />
  const url = import.meta.env.VITE_SUPABASE_URL
  const key = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY
  if (url && key) return <Navigate to="/admin/login" replace />
  return <div className="config-screen"><div className="config-card"><Logo /><span className="eyebrow">SETUP REQUIRED</span><h1>Connect your community</h1><p>nibble[] needs its Supabase project configuration before it can load or change real inventory. It will not fall back to demo data.</p><div className="config-check"><AlertCircle size={17} /><span><b>Supabase URL</b><small>{url ? 'Configured' : 'Missing VITE_SUPABASE_URL'}</small></span></div><div className="config-check"><AlertCircle size={17} /><span><b>Publishable key</b><small>{key ? 'Configured' : 'Missing VITE_SUPABASE_PUBLISHABLE_KEY'}</small></span></div><p className="config-help">Copy <code>.env.example</code> to <code>.env.local</code>, set the public project URL and publishable key, then restart the development server.</p><small className="config-footnote">For local previews, set <code>VITE_DEMO_MODE=true</code>. Never add service-role keys to the frontend.</small></div></div>
}

function ProductRoute() {
  const { productId } = useParams()
  const { state } = useInventory()
  const product = state.products.find((item) => item.id === productId)
  const navigate = useNavigate()
  const [consumeOpen, setConsumeOpen] = useState(false)
  if (!product) return <EmptyState title="Product not found" text="This product may have been archived." />
  return <div><button className="text-link back-link" onClick={() => navigate(-1)}><ArrowLeft size={15} />Back to snacks</button><div className="product-detail"><ProductGlyph product={product} large /><h1>{product.name}</h1><p>{product.description ?? product.brand}</p><ProductLabels labels={product.labels} /><p className="small-hint">Labels sind ungeprüfte Community-Angaben; fehlende Labels sind keine Entwarnung. Bitte Verpackung prüfen.</p><p>{product.allergens ? `Allergens: ${product.allergens}` : 'Allergen information has not been provided.'}</p><button className="button button-primary" onClick={() => setConsumeOpen(true)}>Take some</button></div>{consumeOpen && <ConsumeDialog product={product} onClose={() => setConsumeOpen(false)} onSuccess={() => setConsumeOpen(false)} />}</div>
}

function EmptyState({ title, text }: { title: string; text: string }) {
  return <div className="empty-state"><div><Coffee size={23} /></div><b>{title}</b><span>{text}</span></div>
}

export function App() {
  const { isDemo, loading, userId, communityId, membershipRole, error } = useInventory()
  const location = useLocation()
  useEffect(() => {
    const selected = localStorage.getItem('voidventory:theme') || 'dark'
    document.documentElement.dataset.theme = selected === 'system'
      ? (window.matchMedia('(prefers-color-scheme: light)').matches ? 'light' : 'dark')
      : selected
  }, [])
  if (!isDemo && (!import.meta.env.VITE_SUPABASE_URL || !import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY)) return <ConfigurationPage />
  if (!isDemo && loading && location.pathname !== '/admin/login') return <div className="config-screen"><div className="config-card"><Logo /><p>Connecting to community inventory…</p></div></div>
  if (!isDemo && error && !userId && location.pathname !== '/admin/login') return <div className="config-screen"><div className="config-card"><Logo /><span className="eyebrow">CONNECTION ISSUE</span><h1>Could not reach Supabase</h1><p>{error}</p><button className="button button-quiet" onClick={() => window.location.reload()}>Retry</button></div></div>
  if (!isDemo && !userId && location.pathname !== '/admin/login') return <ProductionWelcome />
  if (!isDemo && userId && !communityId && location.pathname !== '/admin/login') return <InvitationGate />
  if (!isDemo && location.pathname.startsWith('/admin/') && location.pathname !== '/admin/login' && membershipRole !== 'ADMIN') return <Navigate to="/snacks" replace />
  return <Routes>
    <Route element={<SelfLayout><SnackHome /></SelfLayout>} path="/" />
    <Route element={<SelfLayout><SnackHome /></SelfLayout>} path="/snacks" />
    <Route element={<SelfLayout><ProductRoute /></SelfLayout>} path="/snacks/:productId" />
    <Route element={<SelfLayout><RestockPage /></SelfLayout>} path="/restock" />
    <Route element={<SelfLayout><ActivityPage /></SelfLayout>} path="/activity" />
    <Route element={<SelfLayout><WishesPage /></SelfLayout>} path="/wishes" />
    <Route element={<SelfLayout><SettingsPage /></SelfLayout>} path="/settings" />
    <Route element={<AdminLoginPage />} path="/admin/login" />
    <Route element={<AdminLayout><DashboardPage /></AdminLayout>} path="/admin/dashboard" />
    <Route element={<AdminLayout><AdminProductsPage /></AdminLayout>} path="/admin/products" />
    <Route element={<AdminLayout><AdminInventoryPage /></AdminLayout>} path="/admin/inventory" />
    <Route element={<AdminLayout><OpenPackagesPage /></AdminLayout>} path="/admin/open-packages" />
    <Route element={<AdminLayout><MovementsPage /></AdminLayout>} path="/admin/movements" />
    <Route element={<AdminLayout><StocktakePage /></AdminLayout>} path="/admin/stocktake" />
    <Route element={<AdminLayout><GenericAdminPage page="Contributions" /></AdminLayout>} path="/admin/contributions" />
    <Route element={<AdminLayout><ProposalsPage /></AdminLayout>} path="/admin/proposals" />
    <Route element={<AdminLayout><DashboardPage /></AdminLayout>} path="/admin/analytics" />
    <Route element={<AdminLayout><GenericAdminPage page="Snack requests" /></AdminLayout>} path="/admin/wishes" />
    <Route element={<AdminLayout><GenericAdminPage page="Community settings" /></AdminLayout>} path="/admin/settings" />
    <Route element={<Navigate to="/" replace />} path="*" />
  </Routes>
}
