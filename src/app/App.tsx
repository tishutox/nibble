import { useEffect, useMemo, useRef, useState, type FormEvent, type ReactNode } from 'react'
import { Link, NavLink, Navigate, Route, Routes, useLocation, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import {
  AlertCircle, ArrowDownToLine, ArrowLeft, ArrowRight, Check,
  ChevronDown, DoorOpen, Download,
  ExternalLink, LayoutDashboard, LogOut, Menu, Minus,
  Plus, Search, Shield, Star, Trash2,
  TrendingUp, WifiOff, X,
} from 'lucide-react'
import {
  Bar, BarChart, CartesianGrid, Cell, Pie, PieChart, ResponsiveContainer, Tooltip, XAxis, YAxis,
} from 'recharts'
import { useInventory } from '../data/store'
import { detectLowStock, formatDateTime, formatQuantity, getInventorySnapshot, getVisibleMovements, type Product } from '../domain/inventory'
import { findPotentialDuplicateProducts } from '../domain/productDuplicates'
import { productNameSchema } from '../domain/validation'
import { localizeError } from '../locales/errors'
import type { ProductIcon, ProductLabel } from '../domain/productVisuals'
import { TurnstileChallenge } from './TurnstileChallenge'
import { ProductLabels, SvgIcon, VisualFields } from './ProductVisuals'

const Package = ({ size }: { size?: number }) => <SvgIcon name="package" size={size} />
const PackageCheck = ({ size }: { size?: number }) => <SvgIcon name="package-check" size={size} />
const Cookie = ({ size }: { size?: number }) => <SvgIcon name="cookie" size={size} />
const Boxes = ({ size }: { size?: number }) => <SvgIcon name="boxes" size={size} />
const Sparkles = ({ size }: { size?: number }) => <SvgIcon name="sparkles" size={size} />
const Wifi = ({ size }: { size?: number }) => <SvgIcon name="wifi" size={size} />
const FileClock = ({ size }: { size?: number }) => <SvgIcon name="file-clock" size={size} />
const ClipboardList = ({ size }: { size?: number }) => <SvgIcon name="clipboard-list" size={size} />
const Coffee = ({ size }: { size?: number }) => <SvgIcon name="coffee" size={size} />
const BarChart3 = ({ size }: { size?: number }) => <SvgIcon name="chart-column" size={size} />
const TrendingDown = ({ size }: { size?: number }) => <SvgIcon name="trending-down" size={size} />
const Users = ({ size }: { size?: number }) => <SvgIcon name="users-round" size={size} />

const selfLinks = [
  { to: '/snacks', labelKey: 'snacks', icon: 'cookie' },
  { to: '/restock', labelKey: 'restock', icon: 'package-check' },
  { to: '/activity', labelKey: 'activity', icon: 'package-arrow-bend-up-left' },
  { to: '/wishes', labelKey: 'wishes', icon: 'sparkles' },
]
const adminLinks = [
  { to: '/admin/dashboard', labelKey: 'overview', icon: LayoutDashboard },
  { to: '/admin/products', labelKey: 'products', icon: Cookie },
  { to: '/admin/inventory', labelKey: 'inventory', icon: Boxes },
  { to: '/admin/open-packages', labelKey: 'openPackages', icon: Package },
  { to: '/admin/movements', labelKey: 'movements', icon: FileClock },
  { to: '/admin/stocktake', labelKey: 'stocktake', icon: ClipboardList },
  { to: '/admin/contributions', labelKey: 'contributions', icon: Users },
  { to: '/admin/analytics', labelKey: 'analytics', icon: BarChart3 },
]
const categories = ['Alle', 'Geöffnet', 'Süßigkeiten', 'Salzige Snacks', 'Getränke', 'Gebäck', 'Sonstiges']

function Logo({ small = false }: { small?: boolean }) {
  const { t } = useTranslation()
  return <Link to="/snacks" className={`brand ${small ? 'brand-small' : ''}`} aria-label={t('home')}>
    <span className="brand-mark"><SvgIcon name="rabbit" size={small ? 18 : 21} /></span>
    <span>nibble<span className="brand-light">&lt;&gt;</span></span>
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
    <nav className="bottom-nav" aria-label={t('primaryNavigation')}>
      {selfLinks.map(({ to, labelKey, icon }) => <NavLink key={to} to={to} className={({ isActive }) => `bottom-link ${isActive ? 'active' : ''}`}>
        <SvgIcon name={icon} size={20} /><span>{t(labelKey)}</span>
      </NavLink>)}
    </nav>
  </div>
}

function AdminLayout({ children }: { children: ReactNode }) {
  const { t } = useTranslation()
  const [open, setOpen] = useState(false)
  const location = useLocation()
  const navigate = useNavigate()
  const { signOut, isDemo } = useInventory()
  const [logoutError, setLogoutError] = useState('')
  const title = t(adminLinks.find((item) => location.pathname.startsWith(item.to))?.labelKey ?? 'overview')
  return <div className="admin-shell">
    <aside className={`sidebar ${open ? 'sidebar-open' : ''}`}>
      <div className="sidebar-brand"><Logo /><button className="icon-button sidebar-close" onClick={() => setOpen(false)} aria-label={t('closeMenu')}><X size={19} /></button></div>
      <div className="sidebar-community"><span className="community-dot">n</span><span><b>nibble&lt;&gt;</b><small>{t('communityWorkspace')}</small></span><ChevronDown size={15} /></div>
      <div className="nav-caption">{t('workspace')}</div>
      <nav className="sidebar-nav" aria-label={t('managementNavigation')}>
        {adminLinks.map(({ to, labelKey, icon: Icon }) => <NavLink key={to} to={to} onClick={() => setOpen(false)} className={({ isActive }) => `side-link ${isActive ? 'active' : ''}`}>
          <Icon size={18} /><span>{t(labelKey)}</span>
        </NavLink>)}
      </nav>
      <div className="sidebar-bottom">
        <Link to="/snacks" className="side-link"><DoorOpen size={18} /><span>{t('selfService')}</span><ExternalLink size={14} /></Link>
        <div className="admin-user"><span className="avatar">A</span><span><b>{isDemo ? t('demoAdmin') : t('administrator')}</b><small>{t('administrator')}</small></span><button className="icon-button" aria-label={t('signOut')} onClick={() => { void signOut().then(() => navigate('/admin/login')).catch((cause: unknown) => setLogoutError(cause instanceof Error ? cause.message : t('signOutFailed'))) }}><LogOut size={17} /></button></div>
      </div>
      {logoutError && <p className="inline-error" role="alert">{localizeError(logoutError)}</p>}
    </aside>
    {open && <button className="sidebar-backdrop" onClick={() => setOpen(false)} aria-label={t('closeNavigation')} />}
    <div className="admin-content">
      <header className="admin-header">
        <button className="icon-button menu-button" onClick={() => setOpen(true)} aria-label={t('openMenu')}><Menu size={20} /></button>
        <div className="breadcrumbs">{t('management')} <span>/</span> <b>{title}</b></div>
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
  const { t, i18n } = useTranslation()
  const { state } = useInventory()
  const snapshot = getInventorySnapshot(product, state.packages)
  const low = detectLowStock(product, state.packages)
  return <article className="product-card">
    <button className="product-card-open" onClick={onSelect} aria-label={t('viewProduct', { name: product.name })}>
      <ProductGlyph product={product} />
      <span className={`status-dot ${low ? 'status-warning' : ''}`} title={low ? t('lowStock') : t('inStock')} />
      <h3>{product.name}</h3>
      <p className="product-subtitle">{product.brand || t(`category.${product.category}`, { defaultValue: product.category })}</p>
      <ProductLabels labels={product.labels} />
      <div className="product-stock-lines">
        {snapshot.opened.length > 0 && <span><i className="mini-dot purple" />{t('openCount', { count: snapshot.opened.length })} · {t('remainingQuantity', { quantity: formatQuantity(snapshot.recommended?.remaining ?? 0, product.unit, i18n.language) })}</span>}
        <span><i className="mini-dot" />{t('sealedCount', { count: snapshot.sealed })}</span>
      </div>
      {snapshot.recommended && <div className="progress-track"><span style={{ width: `${Math.min(100, snapshot.recommended.remaining / snapshot.recommended.initial * 100)}%` }} /></div>}
    </button>
    {product.sealed || snapshot.opened.length
      ? <button className="button button-primary product-action" onClick={onSelect}><ArrowDownToLine size={16} /> {t('take')}</button>
      : <Link className="button button-quiet product-action" to={`/wishes?product=${encodeURIComponent(product.name)}`}>{t('requestRestock')}</Link>}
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
      <div><div className="eyebrow">nibble&lt;&gt; · COMMUNITY</div><h1>{t('snackTime')} <Sparkles size={24} /></h1><p>{t('snackSubtitle')}</p></div>
      <div className="welcome-note"><Sparkles size={16} /><span>{t('communityTogether')}</span></div>
    </section>
    <section className="open-summary">
      <div className="open-summary-icon"><Package size={19} /></div>
      <div><b>{t('openPackagesCount', { count: openedCount })}</b><span>{t('useOpenFirst')}</span></div>
      <Link to="/snacks?filter=opened" className="summary-link">{t('view')} <ArrowRight size={15} /></Link>
    </section>
    <div className="catalog-tools">
      <label className="search-field"><Search size={17} /><input value={search} onChange={(event) => setSearch(event.target.value)} placeholder={t('search')} aria-label={t('search')} /><kbd>/</kbd></label>
    </div>
    <div className="category-row" role="tablist" aria-label={t('productCategories')}>
      {categories.map((item) => <button key={item} role="tab" aria-selected={category === item} className={`category-chip ${category === item ? 'selected' : ''}`} onClick={() => setCategory(item)}>{t(`category.${item}`, { defaultValue: item })}</button>)}
    </div>
    <div className="section-heading"><div><h2>{t('snackShelf')}</h2><p>{t('shelfCount', { count: filtered.length })}</p></div><Link to="/restock" className="text-link">{t('bringSomething')} <ArrowRight size={15} /></Link></div>
    <p className="small-hint">{t('labelDisclaimer')}</p>
    {filtered.length ? <div className="product-grid">{filtered.map((product) => <ProductCard key={product.id} product={product} onSelect={() => setSelected(product)} />)}</div> : <EmptyState title={t('nothingFound')} text={t('adjustSearch')} />}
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
  const { t, i18n } = useTranslation()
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
      else throw new Error(t('noStockAvailable'))
      onSuccess(product.trackingMethod === 'PERCENTAGE_BASED' ? t('productUpdated', { name: product.name }) : t('consumptionRecorded', { quantity: formatQuantity(amount, product.unit, i18n.language), name: product.name }))
    } catch (reason) {
      setError(reason instanceof Error ? localizeError(reason.message) : t('inventoryUpdateFailed'))
    } finally { setBusy(false) }
  }
  async function consumeSealed() {
    setWholePackageBusy(true); setError('')
    try {
      await consumeSealedPackages(product, 1)
      onSuccess(t('sealedConsumed', { name: product.name }))
    } catch (reason) {
      setError(reason instanceof Error ? localizeError(reason.message) : t('packageRecordFailed'))
    } finally { setWholePackageBusy(false) }
  }
  async function openSealed() {
    if (inventory.opened.length && !window.confirm(t('confirmOpenAnother'))) return
    setOpenBusy(true); setError('')
    try {
      await openPackage(product, undefined, batchId)
      onSuccess(t('packageOpenedSuccess', { name: product.name }))
    } catch (reason) {
      setError(reason instanceof Error ? localizeError(reason.message) : t('packageOpenFailed'))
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
      : t('takeQuantity', { quantity: formatQuantity(amount, product.unit, i18n.language) })
  return <div className="modal-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose() }}>
    <section ref={dialogRef} className="modal-card" role="dialog" aria-modal="true" aria-labelledby="consume-title">
      <button className="modal-close icon-button" onClick={onClose} aria-label={t('close')}><X size={19} /></button>
      <ProductGlyph product={product} large />
      <div className="modal-eyebrow">{t(`category.${product.category}`, { defaultValue: product.category })} · {product.brand}</div>
      <h2 id="consume-title">{product.name}</h2>
      <ProductLabels labels={product.labels} />
      <p className="small-hint">{t('labelDisclaimer')}</p>
      {product.allergens && <p className="allergen-note"><AlertCircle size={15} /> {t('contains', { allergens: product.allergens })}</p>}
      {(batches.some((batch) => batch.contributorName) || inventory.opened.some((item) => item.contributorName)) &&
        <details className="secondary-details">
          <summary>{t('contributionDetails')}</summary>
        <div className="info-box"><div><b>{t('contributor')}</b>
          {batches.filter((batch) => batch.contributorName).map((batch) => <div key={batch.id}>{batch.contributorName}: {batch.quantity} × {formatQuantity(batch.capacity, product.unit, i18n.language)} ({t('sealed').toLowerCase()})</div>)}
          {inventory.opened.filter((item) => item.contributorName).map((item) => <div key={item.id}>{item.contributorName}: {item.code} ({t('opened').toLowerCase()})</div>)}
        </div>
        </div>
        </details>}
      {product.trackingMethod !== 'WHOLE_UNIT' && inventory.opened.length > 1 && <label className="field-label">{t('chooseOpenedPackage')}
        <select value={packageId} onChange={(event) => { setPackageId(event.target.value); setAmount(percentage ? Math.max(0, (inventory.opened.find((item) => item.id === event.target.value)?.remaining ?? 1) - 25) : 1) }}>
          {inventory.opened.map((item) => <option key={item.id} value={item.id}>{item.code} · {t('remainingQuantity', { quantity: formatQuantity(item.remaining, product.unit, i18n.language) })}</option>)}
        </select>
      </label>}
      {product.trackingMethod !== 'WHOLE_UNIT' && inventory.opened.length === 1 && <div className="selected-stock"><PackageCheck size={16} /><span>{packageAvailable?.code} · {t('remainingQuantity', { quantity: formatQuantity(packageAvailable?.remaining ?? 0, product.unit, i18n.language) })}</span></div>}
      {product.trackingMethod !== 'WHOLE_UNIT' && batches.length > 1 && <label className="field-label">{t('sealedPackageToOpen')}
        <select value={batchId} onChange={(event) => setBatchId(event.target.value)}>
          {batches.map((batch) => <option key={batch.id} value={batch.id}>{t('batchOption', { capacity: formatQuantity(batch.capacity, product.unit, i18n.language), count: batch.quantity })}{batch.bestBefore ? ` · ${t('bestBeforeShort')} ${batch.bestBefore}` : ''}</option>)}
        </select>
      </label>}
      {product.trackingMethod === 'WHOLE_UNIT' ? <div className="field-label">{t('howManyUnits')}
        <NumberStepper value={amount} onChange={setAmount} min={1} max={product.sealed} />
      </div> : percentage ? <div className="field-label">{t('fillAfterwards')}
        <div className="percentage-meter" role="img" aria-label={t('selectedPercentage', { amount })}>
          <span style={{ width: `${Math.min(100, amount)}%` }} />
        </div>
        <div className="percentage-summary" aria-live="polite">
          <span>{t('currentlyRemaining', { amount: remaining })}</span>
          <b>{t('afterwardsRemaining', { amount })}</b>
          <span>{t('estimatedConsumption', { amount: remaining - amount })}</span>
        </div>
        <div className="percentage-options">{[75, 50, 25, 10, 0].filter((value) => value < remaining).map((value) => <button type="button" className={`percentage-option ${amount === value ? 'chosen' : ''}`} key={value} onClick={() => setAmount(value)}>{value === 0 ? t('empty') : `${value}%`}</button>)}</div>
        <label className="field-label">{t('setEstimate')}
          <input type="range" min={0} max={maxAmount} step={1} value={amount} aria-valuetext={t('aboutRemaining', { amount })} onChange={(event) => setAmount(Math.max(0, Math.min(maxAmount, Number(event.target.value))))} />
          <input type="number" min={0} max={maxAmount} step={1} value={amount} onChange={(event) => setAmount(Math.max(0, Math.min(maxAmount, Number(event.target.value))))} />
        </label>
        <div className="small-hint">{t('estimateHint')}</div>
      </div> : <div className="field-label">{product.unit === 'g' ? t('howManyGrams') : t('howManyPieces')}
        <NumberStepper value={amount} onChange={setAmount} min={1} max={maxAmount} />
        <div className="small-hint">{t('quantityAfterwards', { quantity: formatQuantity(Math.max(0, remaining - amount), product.unit, i18n.language) })}</div>
        {product.trackingMethod === 'PIECE_BASED' && initial <= 30 && <div className="piece-visual" role="img" aria-label={t('pieceVisual', { remaining, amount, consumed: initial - remaining })}>
          {Array.from({ length: initial }, (_, index) => {
            const previouslyConsumed = initial - remaining
            const consumed = index < previouslyConsumed
            const selected = index >= previouslyConsumed && index < previouslyConsumed + amount
            return <span key={index} className={consumed ? 'piece-consumed' : selected ? 'piece-selected' : 'piece-available'} />
          })}
        </div>}
      </div>}
      {product.trackingMethod !== 'WHOLE_UNIT' && !inventory.opened.length && product.sealed > 0 &&
        <div className="info-box"><PackageCheck size={17} />{t('openAndRecordHint')}</div>}
      {!isDemo && !online && <div className="inline-error" role="status"><WifiOff size={16} />{t('offlineChanges')}</div>}
      {error && <div className="inline-error" role="alert">{localizeError(error)}</div>}
      {product.trackingMethod !== 'WHOLE_UNIT' && product.sealed > 0 && <details className="secondary-details"><summary>{t('otherPackageActions')}</summary><button className="button button-quiet button-wide" disabled={busy || wholePackageBusy || openBusy || (!isDemo && !online)} onClick={() => void consumeSealed()}>{wholePackageBusy ? t('saving') : t('consumeSealed')}</button><button className="button button-quiet button-wide" disabled={busy || wholePackageBusy || openBusy || (!isDemo && !online)} onClick={() => void openSealed()}>{openBusy ? t('opening') : t('openWithoutConsuming')}</button></details>}
      {packageAvailable && <button className="button button-danger button-wide" disabled={!isDemo && !online} onClick={() => setDiscardOpen(true)}><Trash2 size={16} />{t('reportUnsuitable')}</button>}
      {!editingVisuals && <DeleteProductButton product={product} onDeleted={() => onSuccess(t('productDeleted', { name: product.name }))} />}
      {!editingVisuals
        ? <button className="button button-quiet button-wide visual-edit-toggle" type="button" onClick={() => setEditingVisuals(true)}><SvgIcon name="package-pen" size={16} />{t('editVisuals')}</button>
        : <EditProductVisuals product={product} onDone={() => setEditingVisuals(false)} />}
      <div className="modal-actions"><button className="button button-quiet" onClick={onClose}>{t('cancel')}</button><button className="button button-primary" disabled={busy || (!isDemo && !online) || (!product.sealed && !inventory.opened.length) || invalidAmount} onClick={() => void submit()}>{busy ? t('saving') : consumptionLabel} <ArrowRight size={16} /></button></div>
    </section>
    {discardOpen && packageAvailable && <DiscardDialog packageId={packageAvailable.id} onClose={() => setDiscardOpen(false)} onDone={() => onSuccess(t('discardRecorded', { code: packageAvailable.code }))} />}
  </div>
}

function EditProductVisuals({ product, onDone }: { product: Product; onDone: () => void }) {
  const { t } = useTranslation()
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
    catch (reason) { setError(reason instanceof Error ? localizeError(reason.message) : t('saveFailed')) }
    finally { setSaving(false) }
  }
  return <form className="visual-editor" onSubmit={(event) => void save(event)}>
    <VisualFields icon={icon} labels={labels} image={image} onIconChange={setIcon} onLabelsChange={setLabels} onImageChange={setImage} />
    {error && <div className="inline-error" role="alert">{localizeError(error)}</div>}
    {!isDemo && !online && <div className="inline-error" role="status">{t('offlineChanges')}</div>}
    <div className="visual-editor-actions"><button type="button" className="button button-quiet" onClick={onDone} disabled={saving}>{t('cancel')}</button><button type="submit" className="button button-primary" disabled={saving || (!isDemo && !online)}>{saving ? t('saving') : t('save')}</button></div>
  </form>
}

function DeleteProductButton({ product, compact = false, onDeleted }: { product: Product; compact?: boolean; onDeleted?: () => void }) {
  const { t } = useTranslation()
  const { state, deleteProduct, isDemo } = useInventory()
  const online = useOnlineStatus()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const empty = product.sealed === 0 && !state.packages.some((item) => item.productId === product.id && item.status === 'OPENED')
  if (compact && !empty) return null
  async function remove() {
    if (!window.confirm(t('confirmDeleteProduct', { name: product.name }))) return
    setBusy(true); setError('')
    try { await deleteProduct(product.id); onDeleted?.() }
    catch (reason) { setError(reason instanceof Error ? localizeError(reason.message) : t('deleteProductFailed')) }
    finally { setBusy(false) }
  }
  if (compact) {
    return <button type="button" className="icon-button" disabled={busy || (!isDemo && !online)} title={error ? localizeError(error) : t('deleteEmptyProduct')} aria-label={t('deleteNamedProduct', { name: product.name })} onClick={() => void remove()}><Trash2 size={16} /></button>
  }
  return <>
    <button type="button" className={`button ${empty ? 'button-danger' : 'button-quiet'} button-wide`} disabled={!empty || busy || (!isDemo && !online)} title={!empty ? t('deleteEmptyOnlyHint') : error ? localizeError(error) : t('deleteEmptyProduct')} onClick={() => void remove()}>
      <SvgIcon name="trash" size={16} />{busy ? t('deleting') : empty ? t('deleteEmptyProduct') : t('deleteEmptyOnly')}
    </button>
    {error && <div className="inline-error" role="alert">{localizeError(error)}</div>}
  </>
}

function NumberStepper({ value, onChange, min, max }: { value: number; onChange: (value: number) => void; min: number; max: number }) {
  const { t } = useTranslation()
  return <div className="number-stepper"><button type="button" className="icon-button" disabled={value <= min} onClick={() => onChange(Math.max(min, value - 1))} aria-label={t('decrease')}><Minus size={17} /></button><input type="number" min={min} max={max} value={value} onChange={(event) => onChange(Number(event.target.value))} /><button type="button" className="icon-button" disabled={value >= max} onClick={() => onChange(Math.min(max, value + 1))} aria-label={t('increase')}><Plus size={17} /></button></div>
}

function RestockPage() {
  const { t } = useTranslation()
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
    try { await receive(productId, quantity, { bestBefore, notes: contributionNote, packageCapacity: receiveCapacity, contributorName }); setContributorName(''); setMessage(t('contributionSaved', { count: quantity })) }
    catch (reason) { setError(reason instanceof Error ? localizeError(reason.message) : t('contributionFailed')) }
    finally { setSaving(false) }
  }
  async function submitNewProduct(values: { name: string }) {
    setError(''); setMessage(''); setSaving(true)
    const unit = tracking === 'WHOLE_UNIT' ? 'unit' : tracking === 'PIECE_BASED' ? 'pieces' : tracking === 'WEIGHT_BASED' ? 'g' : 'percent'
    const packageCapacity = tracking === 'WHOLE_UNIT' ? 1 : tracking === 'PERCENTAGE_BASED' ? 100 : capacity
    try {
      await addProduct({ name: values.name, brand: '', category, trackingMethod: tracking, packageCapacity, unit, minimum: 1, icon, labels }, quantity, contributorName)
      setMessage(t('productAdded', { name: values.name }))
      setContributorName('')
      setIcon(undefined); setLabels([])
      proposalForm.reset()
    } catch (reason) { setError(reason instanceof Error ? localizeError(reason.message) : t('productAddFailed')) }
    finally { setSaving(false) }
  }
  return <>
    <PageTitle title={t('restockTitle')} description={t('restockDescription')} />
    <div className="restock-tabs"><button className={mode === 'existing' ? 'selected' : ''} onClick={() => { if (mode !== 'existing') setContributorName(''); setMode('existing'); setError(''); setMessage('') }}><PackageCheck size={17} />{t('existingProduct')}</button><button className={mode === 'new' ? 'selected' : ''} onClick={() => { if (mode !== 'new') setContributorName(''); setMode('new'); setError(''); setMessage('') }}><Sparkles size={17} />{t('addNewProduct')}</button></div>
    <div className="form-panel">
      {!isDemo && !online && <div className="inline-error" role="status"><WifiOff size={16} />{t('offlineChanges')}</div>}
      {mode === 'existing' ? <form onSubmit={submitExisting}>
        <h2>{t('receive')}</h2><p>{t('restockExistingHint')}</p>
        <label className="field-label">{t('product')}<select value={productId} onChange={(event) => { setProductId(event.target.value); setReceiveCapacity(state.products.find((item) => item.id === event.target.value)?.packageCapacity ?? 1) }}>{state.products.map((item) => <option value={item.id} key={item.id}>{item.name}</option>)}</select></label>
        <label className="field-label">{t('packageCount')}<NumberStepper value={quantity} onChange={setQuantity} min={1} max={99} /></label>
        {selectedProduct && (selectedProduct.trackingMethod === 'PIECE_BASED' || selectedProduct.trackingMethod === 'WEIGHT_BASED') && <label className="field-label">{t(selectedProduct.trackingMethod === 'PIECE_BASED' ? 'contentsPieces' : 'contentsGrams')}<input type="number" min={selectedProduct.trackingMethod === 'PIECE_BASED' ? 1 : 0.001} step={selectedProduct.trackingMethod === 'PIECE_BASED' ? 1 : 0.001} required value={receiveCapacity} onChange={(event) => setReceiveCapacity(Number(event.target.value))} /></label>}
        <label className="field-label">{t('bestBefore')} <input type="date" value={bestBefore} onChange={(event) => setBestBefore(event.target.value)} /></label>
        <label className="field-label">{t('contributorOptional')}<input maxLength={80} value={contributorName} onChange={(event) => setContributorName(event.target.value)} placeholder={t('nameOrNickname')} /></label>
        <p className="small-hint">{t('contributorHint')}</p>
        <label className="field-label">{t('noteOptional')}<textarea value={contributionNote} onChange={(event) => setContributionNote(event.target.value)} placeholder={t('notePlaceholder')} rows={3} /></label>
        {!isDemo && <div className="info-box"><Shield size={17} />{t('membershipRequired')}</div>}
        {message && <div className="success-box"><Check size={16} />{message}</div>}{error && <div role="alert" className="inline-error">{localizeError(error)}</div>}
        <button className="button button-primary" type="submit" disabled={saving || (!isDemo && !online)}><PackageCheck size={17} /> {t('receive')}</button>
      </form> : <form onSubmit={proposalForm.handleSubmit(submitNewProduct)}>
        <h2>{t('addProduct')}</h2><p>{t('productAvailableHint')}</p>
        <label className="field-label">{t('productName')}<input {...proposalForm.register('name')} placeholder={t('productNamePlaceholder')} aria-invalid={Boolean(proposalForm.formState.errors.name)} /></label>
        {proposalForm.formState.errors.name?.message && <div className="inline-error" role="alert">{localizeError(proposalForm.formState.errors.name.message)}</div>}
        {duplicateProducts.length > 0 && <div className="info-box duplicate-notice"><div><b>{t('similarProduct')}</b>
          {duplicateProducts.map((product) => <div className="duplicate-candidate" key={product.id}>
            <span>{product.name}{product.brand ? ` · ${product.brand}` : ''}</span>
            <Link to={`/snacks/${product.id}`}>{t('viewExistingProduct')}</Link>
            <button type="button" className="text-link" onClick={() => {
              setProductId(product.id)
              setReceiveCapacity(product.packageCapacity)
              setMode('existing')
              proposalForm.reset()
              setError('')
              setMessage('')
            }}>{t('addStock')}</button>
          </div>)}
        </div></div>}
        <label className="field-label">{t('categoryLabel')}<select required value={category} onChange={(event) => setCategory(event.target.value)}><option value="" disabled>{t('chooseCategory')}</option>{availableCategories.map((item) => <option key={item} value={item}>{t(`category.${item}`, { defaultValue: item })}</option>)}</select></label>
        <VisualFields icon={icon} labels={labels} onIconChange={setIcon} onLabelsChange={setLabels} />
        <label className="field-label">{t('trackingMethodLabel')}<select value={tracking} onChange={(event) => { const next = event.target.value as Product['trackingMethod']; setTracking(next); setCapacity(next === 'WEIGHT_BASED' ? 200 : 15) }}><option value="PIECE_BASED">{t('trackingMethod.PIECE_BASED')}</option><option value="PERCENTAGE_BASED">{t('trackingMethod.PERCENTAGE_BASED')}</option><option value="WEIGHT_BASED">{t('trackingMethod.WEIGHT_BASED')}</option><option value="WHOLE_UNIT">{t('trackingMethod.WHOLE_UNIT')}</option></select></label>
        {(tracking === 'PIECE_BASED' || tracking === 'WEIGHT_BASED') && <label className="field-label">{t(tracking === 'PIECE_BASED' ? 'packageContentsPieces' : 'packageContentsGrams')}<input type="number" min={1} step={tracking === 'PIECE_BASED' ? 1 : 0.1} required value={capacity} onChange={(event) => setCapacity(Number(event.target.value))} /></label>}
        <label className="field-label">{t('contributedPackages')}<NumberStepper value={quantity} onChange={setQuantity} min={1} max={99} /></label>
        <label className="field-label">{t('contributorOptional')}<input maxLength={80} value={contributorName} onChange={(event) => setContributorName(event.target.value)} placeholder={t('nameOrNickname')} /></label>
        <p className="small-hint">{t('contributorHint')}</p>
        {!isDemo && <div className="info-box"><Shield size={17} />{t('membershipRequired')}</div>}
        {message && <div className="success-box"><Check size={16} />{message}</div>}{error && <div role="alert" className="inline-error">{localizeError(error)}</div>}
        <button className="button button-primary" type="submit" disabled={saving || (!isDemo && !online)}>{duplicateProducts.length ? t('createAnyway') : t('addProduct')} <ArrowRight size={16} /></button>
      </form>}
    </div>
  </>
}

function ActivityPage({ compact = false }: { compact?: boolean }) {
  const { t, i18n } = useTranslation()
  const { state } = useInventory()
  const [filter, setFilter] = useState<'ALL' | 'CONSUMPTION' | 'RECEIPT'>('ALL')
  const filteredMovements = getVisibleMovements(state).filter((movement) => {
    if (filter === 'CONSUMPTION') return movement.type.includes('CONSUMPTION') || movement.type === 'WHOLE_PACKAGE_CONSUMPTION'
    if (filter === 'RECEIPT') return movement.type === 'GOODS_RECEIPT'
    return true
  })
  const movements = compact ? filteredMovements.slice(0, 5) : filteredMovements
  return <>
    {!compact && <PageTitle title={t('activity')} description={t('activityDescription')} />}
    {!compact && <div className="activity-filter"><button className={`category-chip ${filter === 'ALL' ? 'selected' : ''}`} onClick={() => setFilter('ALL')}>{t('allActivities')}</button><button className={`category-chip ${filter === 'CONSUMPTION' ? 'selected' : ''}`} onClick={() => setFilter('CONSUMPTION')}>{t('consumption')}</button><button className={`category-chip ${filter === 'RECEIPT' ? 'selected' : ''}`} onClick={() => setFilter('RECEIPT')}>{t('receipts')}</button></div>}
    <div className="table-card"><table><thead><tr><th>{t('activity')}</th><th>{t('quantity')}</th><th>{t('timestamp')}</th></tr></thead><tbody>
      {movements.map((movement) => {
        const product = state.products.find((item) => item.id === movement.productId)
        const label = movement.type === 'GOODS_RECEIPT' ? t('receipt') : movement.type === 'PACKAGE_OPENED' ? t('packageOpened') : movement.type === 'PARTIAL_CONSUMPTION' || movement.type === 'WHOLE_PACKAGE_CONSUMPTION' ? t('consumption') : movement.type === 'PACKAGE_DISCARDED' || movement.type === 'SEALED_STOCK_DISCARDED' ? t('disposal') : movement.type === 'STOCKTAKE_ADJUSTMENT' ? t('stocktakeAdjustment') : t('stockAdjustment')
        return <tr key={movement.id}><td><div className="table-product"><span className="movement-icon"><ArrowDownToLine size={16} /></span><span><b>{product?.name ?? t('unknownProduct')}</b><small>{label}{movement.contributorName ? ` · ${t('contributedBy', { name: movement.contributorName })}` : ''}{movement.packageCode ? ` · ${movement.packageCode}` : ''}{movement.note && movement.note !== product?.name ? ` · ${movement.note}` : ''}</small></span></div></td><td>{formatQuantity(movement.quantity, movement.unit, i18n.language)}</td><td>{formatDateTime(movement.createdAt, i18n.language)}</td></tr>
      })}
    </tbody></table>
      {!movements.length && <EmptyState title={t('noActivity')} text={t('activityEmpty')} />}
    </div>
  </>
}

function WishesPage() {
  const { t, i18n } = useTranslation()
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
    try { await addRequest(name); setName(''); setNotice(t('wishAdded')) }
    catch (reason) { setError(reason instanceof Error ? localizeError(reason.message) : t('wishAddFailed')) }
  }
  async function castVote(requestId: string, direction: 1 | -1) {
    setError(''); setVoting(requestId)
    try { await vote(requestId, direction) }
    catch (reason) { setError(reason instanceof Error ? localizeError(reason.message) : t('voteFailed')) }
    finally { setVoting(null) }
  }
  return <>
    <PageTitle title={t('wishesTitle')} description={t('wishesDescription')} />
    {!isDemo && !online && <div className="inline-error" role="status"><WifiOff size={16} />{t('wishesOffline')}</div>}
    <form className="request-form" onSubmit={submit}><Sparkles size={19} /><input required value={name} onChange={(event) => setName(event.target.value)} placeholder={t('wishPlaceholder')} /><button className="button button-primary" type="submit" disabled={!isDemo && !online}>{t('sendWish')}</button></form>
    {notice && <div className="success-box">{notice}</div>}{error && <div className="inline-error">{localizeError(error)}</div>}
    <div className="section-heading"><div><h2>{t('communityIdeas')}</h2><p>{sort === 'POPULAR' ? t('popularFirst') : t('recentFirst')}</p></div><button className="sort-button" onClick={() => setSort((current) => current === 'POPULAR' ? 'RECENT' : 'POPULAR')}>{sort === 'POPULAR' ? t('popularity') : t('newest')} <ChevronDown size={15} /></button></div>
    <div className="wish-list">{[...state.requests].sort((a, b) => sort === 'POPULAR' ? (b.votes - (b.downvotes ?? 0)) - (a.votes - (a.downvotes ?? 0)) : b.createdAt.localeCompare(a.createdAt)).map((request, index) => <article className="wish-card" key={request.id}>
      <span className="wish-rank">{String(index + 1).padStart(2, '0')}</span><span className="wish-star"><Star size={18} /></span>
      <div className="wish-info"><b>{request.name}</b><span>{request.status === 'PLANNED' ? t('planned') : t('communityWish')} · {new Intl.DateTimeFormat(i18n.language, { dateStyle: 'medium' }).format(new Date(request.createdAt))}</span></div>
      <div className="wish-votes"><button className="vote-button" aria-label={t('thumbsUp', { name: request.name })} aria-pressed={request.myVote === 1} disabled={voting !== null || request.status !== 'OPEN' || (!isDemo && !online)} onClick={() => void castVote(request.id, 1)}><SvgIcon name="thumbs-up" size={15} /> {request.votes}</button>
      <button className="vote-button" aria-label={t('thumbsDown', { name: request.name })} aria-pressed={request.myVote === -1} disabled={voting !== null || request.status !== 'OPEN' || (!isDemo && !online)} onClick={() => void castVote(request.id, -1)}><SvgIcon name="thumbs-down" size={15} /> {request.downvotes ?? 0}</button></div>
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
  return <div className="settings-page">
    <PageTitle eyebrow={t('preferences')} title={t('settings')} description={t('settingsDescription')} />
    <div className="settings-list">
      <section className="setting-item"><div className="setting-icon"><SvgIcon name="sun(1)" size={18} /></div><div><b>{t('appearance')}</b><span>{t('appearanceDescription')}</span></div><select value={theme} onChange={(event) => changeTheme(event.target.value)}><option value="dark">{t('dark')}</option><option value="light">{t('light')}</option><option value="system">{t('system')}</option></select></section>
      <section className="setting-item"><div className="setting-icon"><SvgIcon name="languages" size={18} /></div><div><b>{t('language')}</b><span>{t('languageDescription')}</span></div><select value={i18n.language.startsWith('en') ? 'en' : 'de'} onChange={(event) => changeLocale(event.target.value)}><option value="de">Deutsch</option><option value="en">English</option></select></section>
      <section className="setting-item"><div className="setting-icon"><SvgIcon name="download" size={18} /></div><div><b>{t('installApp')}</b><span>{t('installAppDescription')}</span>{showInstallTips && <small className="install-tips">{t('installInstructions')}</small>}</div><button className="button button-quiet" onClick={() => setShowInstallTips((value) => !value)}>{showInstallTips ? t('close') : t('installationHelp')}</button></section>
      <section className="setting-item"><div className="setting-icon"><SvgIcon name="user-round-shield" size={18} /></div><div><b>{t('community')}</b><span>{communityName ?? (isDemo ? t('demoCommunity') : t('communityUnavailable'))}<br />{t('membershipStatus')}: {membershipStatus}</span></div><Link className="button button-quiet" to="/admin/login">{t('openManagement')}</Link></section>
      <section className="setting-item"><div className="setting-icon"><SvgIcon name="info" size={18} /></div><div><b>{t('aboutNibble')}</b><span>{t('aboutDescription')} · v0.1.0</span></div><a className="button button-quiet" href="https://github.com/tishutox/nibble" target="_blank" rel="noreferrer">{t('github')} <ExternalLink size={14} /></a></section>
      {isDemo && <section className="setting-item danger-setting"><div className="setting-icon"><SvgIcon name="trash" size={18} /></div><div><b>{t('resetDemoData')}</b><span>{t('resetDemoDataDescription')}</span></div><button className="button button-danger" onClick={() => { localStorage.removeItem('voidventory:demo:v1'); window.location.reload() }}>{t('reset')}</button></section>}
    </div>
  </div>
}

function DashboardPage() {
  const { t } = useTranslation()
  const { state } = useInventory()
  const lowStock = state.products.filter((product) => detectLowStock(product, state.packages)).length
  const openCount = state.packages.filter((item) => item.status === 'OPENED').length
  const units = state.products.reduce((sum, product) => sum + product.sealed, 0)
  return <>
    <PageTitle title={t('overview')} description={t('dashboardDescription')} action={<Link className="button button-primary" to="/admin/products"><Plus size={17} />{t('products')}</Link>} />
    <div className="dashboard-kpis">
      <Kpi label={t('activeProducts')} value={state.products.length} icon={<Cookie size={19} />} trend={t('inventory')} />
      <Kpi label={t('sealedPackages')} value={units} icon={<Boxes size={19} />} trend={t('inventory')} />
      <Kpi label={t('openPackages')} value={openCount} icon={<Package size={19} />} trend={t('useFirst')} />
      <Kpi label={t('lowStock')} value={lowStock} icon={<TrendingDown size={19} />} trend={lowStock ? t('needsAttention') : t('stockHealthy')} warning={lowStock > 0} />
    </div>
    <div className="section-heading admin-section-heading"><div><h2>{t('recentMovements')}</h2></div><Link to="/admin/movements" className="text-link">{t('movements')} <ArrowRight size={15} /></Link></div>
    <ActivityPage compact />
    <div className="section-heading admin-section-heading"><div><h2>{t('inventoryOverview')}</h2></div><Link to="/admin/inventory" className="text-link">{t('inventory')} <ArrowRight size={15} /></Link></div>
    <InventoryTable limit={5} />
  </>
}

function AnalyticsPage() {
  const { t, i18n } = useTranslation()
  const { state } = useInventory()
  const categoryData = useMemo(() => Object.entries(state.products.reduce<Record<string, number>>((acc, product) => {
    acc[product.category] = (acc[product.category] ?? 0) + getInventorySnapshot(product, state.packages).packageEquivalents
    return acc
  }, {})).map(([name, value]) => ({ name, value: Math.round(value * 10) / 10 })), [state])
  const bars = useMemo(() => {
    const movements = getVisibleMovements(state)
    return Array.from({ length: 7 }, (_, index) => {
      const start = new Date()
      start.setHours(0, 0, 0, 0)
      start.setDate(start.getDate() - (6 - index))
      const end = new Date(start)
      end.setDate(end.getDate() + 1)
      return {
        day: new Intl.DateTimeFormat(i18n.language, { weekday: 'short', day: 'numeric' }).format(start),
        consumption: movements.filter((movement) => movement.type.includes('CONSUMPTION') && new Date(movement.createdAt) >= start && new Date(movement.createdAt) < end).length,
        receipts: movements.filter((movement) => movement.type === 'GOODS_RECEIPT' && new Date(movement.createdAt) >= start && new Date(movement.createdAt) < end).length,
      }
    })
  }, [state, i18n.language])
  const COLORS = ['#b4a1ff', '#81c9aa', '#efbd76', '#78a5d7', '#d781b0']
  const stockStatus = [
    { name: t('lowStock'), value: state.products.filter((product) => detectLowStock(product, state.packages)).length },
    { name: t('stockHealthy'), value: state.products.filter((product) => !detectLowStock(product, state.packages)).length },
  ]
  return <>
    <PageTitle title={t('analytics')} description={t('analyticsDescription')} />
    <div className="chart-grid">
      <section className="panel chart-panel"><div className="panel-heading"><div><h2>{t('movements')}</h2><p>{t('lastSevenDays')}</p></div></div>
        <div className="chart-container"><ResponsiveContainer width="100%" height="100%"><BarChart data={bars} margin={{ top: 10, right: 8, left: 0, bottom: 0 }}><CartesianGrid strokeDasharray="3 3" vertical={false} stroke="var(--border)" /><XAxis dataKey="day" axisLine={false} tickLine={false} tick={{ fill: 'var(--muted)', fontSize: 11 }} /><YAxis width={34} allowDecimals={false} axisLine={false} tickLine={false} tick={{ fill: 'var(--muted)', fontSize: 11 }} /><Tooltip contentStyle={{ background: 'var(--surface-raised)', border: '1px solid var(--border)', borderRadius: 10, color: 'var(--text)' }} /><Bar name={t('consumption')} dataKey="consumption" fill="#b4a1ff" radius={[5, 5, 0, 0]} /><Bar name={t('receipts')} dataKey="receipts" fill="#81c9aa" radius={[5, 5, 0, 0]} /></BarChart></ResponsiveContainer></div>
        <div className="legend-list"><div><i style={{ backgroundColor: '#b4a1ff' }} />{t('consumption')}</div><div><i style={{ backgroundColor: '#81c9aa' }} />{t('receipts')}</div></div>
      </section>
      <section className="panel category-panel"><div className="panel-heading"><div><h2>{t('stockByCategory')}</h2><p>{t('packageEquivalents')}</p></div></div>
        <div className="donut-container"><ResponsiveContainer width="100%" height="100%"><PieChart><Pie data={categoryData.map((item) => ({ ...item, name: t(`category.${item.name}`, { defaultValue: item.name }) }))} dataKey="value" nameKey="name" innerRadius="64%" outerRadius="92%" paddingAngle={4} stroke="none">{categoryData.map((item, index) => <Cell key={item.name} fill={COLORS[index % COLORS.length]} />)}</Pie><Tooltip contentStyle={{ background: 'var(--surface-raised)', border: '1px solid var(--border)', borderRadius: 10, color: 'var(--text)' }} /></PieChart></ResponsiveContainer><div className="donut-center"><b>{new Intl.NumberFormat(i18n.language, { maximumFractionDigits: 1 }).format(categoryData.reduce((sum, item) => sum + item.value, 0))}</b><span>{t('packageEquivalentsShort')}</span></div></div>
        <div className="legend-list">{categoryData.map((item, index) => <div key={item.name}><i style={{ backgroundColor: COLORS[index % COLORS.length] }} />{t(`category.${item.name}`, { defaultValue: item.name })}<b>{new Intl.NumberFormat(i18n.language, { maximumFractionDigits: 1 }).format(item.value)}</b></div>)}</div>
      </section>
    </div>
    <div className="chart-grid">
      <section className="panel category-panel"><div className="panel-heading"><div><h2>{t('stockStatus')}</h2><p>{t('productCount')}</p></div></div>
        <div className="donut-container"><ResponsiveContainer width="100%" height="100%"><PieChart><Pie data={stockStatus} dataKey="value" nameKey="name" outerRadius="92%" stroke="none">{stockStatus.map((item, index) => <Cell key={item.name} fill={index === 0 ? '#efbd76' : '#81c9aa'} />)}</Pie><Tooltip contentStyle={{ background: 'var(--surface-raised)', border: '1px solid var(--border)', borderRadius: 10, color: 'var(--text)' }} /></PieChart></ResponsiveContainer></div>
        <div className="legend-list">{stockStatus.map((item, index) => <div key={item.name}><i style={{ backgroundColor: index === 0 ? '#efbd76' : '#81c9aa' }} />{item.name}<b>{item.value}</b></div>)}</div>
      </section>
    </div>
    <p className="small-hint">{t('analyticsLimit')}</p>
  </>
}

function Kpi({ label, value, icon, trend, warning = false }: { label: string; value: number; icon: ReactNode; trend: string; warning?: boolean }) {
  return <div className="kpi-card"><div className="kpi-top"><span>{label}</span><span className={`kpi-icon ${warning ? 'warning' : ''}`}>{icon}</span></div><strong>{value}</strong><small className={warning ? 'text-warning' : ''}>{warning ? <AlertCircle size={13} /> : <TrendingUp size={13} />}{trend}</small></div>
}

function InventoryTable({ limit }: { limit?: number }) {
  const { t } = useTranslation()
  const { state } = useInventory()
  const products = limit ? state.products.slice(0, limit) : state.products
  return <div className="table-card inventory-table"><table><thead><tr><th>{t('product')}</th><th>{t('tracking')}</th><th>{t('sealed')}</th><th>{t('opened')}</th><th>{t('minimum')}</th><th>{t('status')}</th></tr></thead><tbody>
    {products.map((product) => {
      const snap = getInventorySnapshot(product, state.packages)
      const low = detectLowStock(product, state.packages)
      return <tr key={product.id}><td><div className="table-product"><ProductGlyph product={product} /><span><b>{product.name}</b><small>{t(`category.${product.category}`, { defaultValue: product.category })} · {product.brand}</small></span></div></td><td><span className="tracking-badge">{t(`trackingMethod.${product.trackingMethod}`)}</span></td><td className="numeric">{snap.sealed}</td><td className="numeric">{snap.opened.length}</td><td>{product.minimum}</td><td><span className={`status-badge ${low ? 'low' : 'healthy'}`}><i />{low ? t('lowStock') : t('stockHealthy')}</span></td></tr>
    })}
  </tbody></table></div>
}

function AdminProductsPage() {
  const { t } = useTranslation()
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
    catch (reason) { setError(reason instanceof Error ? localizeError(reason.message) : t('productAddFailed')) }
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
    <PageTitle title={t('products')} description={t('catalogCount', { count: state.products.length })} action={<button className="button button-primary" onClick={() => setShowForm((value) => !value)}><Plus size={17} />{t('newProduct')}</button>} />
    {showForm && <form className="inline-form" onSubmit={submit}><label className="field-label">{t('productName')}<input required value={name} onChange={(event) => setName(event.target.value)} /></label>{duplicateProducts.length > 0 && <div className="info-box duplicate-notice"><div><b>{t('similarProduct')}</b>{duplicateProducts.map((product) => <div className="duplicate-candidate" key={product.id}><span>{product.name}{product.brand ? ` · ${product.brand}` : ''}</span><Link to={`/snacks/${product.id}`}>{t('viewExistingProduct')}</Link><Link to={`/restock?productId=${encodeURIComponent(product.id)}`}>{t('addStock')}</Link></div>)}</div></div>}<label className="field-label">{t('categoryLabel')}<select required value={category} onChange={(event) => setCategory(event.target.value)}><option value="" disabled>{t('chooseCategory')}</option>{availableCategories.map((item) => <option key={item} value={item}>{t(`category.${item}`, { defaultValue: item })}</option>)}</select></label><label className="field-label">{t('trackingMethodLabel')}<select value={tracking} onChange={(event) => setTracking(event.target.value as Product['trackingMethod'])}><option value="PIECE_BASED">{t('trackingMethod.PIECE_BASED')}</option><option value="PERCENTAGE_BASED">{t('trackingMethod.PERCENTAGE_BASED')}</option><option value="WEIGHT_BASED">{t('trackingMethod.WEIGHT_BASED')}</option><option value="WHOLE_UNIT">{t('trackingMethod.WHOLE_UNIT')}</option></select></label><label className="field-label">{t('initialPackages')}<NumberStepper value={quantity} onChange={setQuantity} min={1} max={100} /></label><VisualFields icon={icon} labels={labels} onIconChange={setIcon} onLabelsChange={setLabels} /><button className="button button-primary">{duplicateProducts.length ? t('createAnyway') : t('addProduct')}</button>{error && <span className="inline-error">{error}</span>}</form>}
    <div className="admin-toolbar"><label className="search-field"><Search size={17} /><input value={filter} onChange={(event) => setFilter(event.target.value)} placeholder={t('searchProducts')} /></label><button className="button button-quiet" onClick={exportProducts}><Download size={16} />{t('exportCsv')}</button></div>
    <InventoryTableProducts products={products} />
  </>
}

function InventoryTableProducts({ products }: { products: Product[] }) {
  const { t, i18n } = useTranslation()
  const { state } = useInventory()
  return <div className="table-card inventory-table"><table><thead><tr><th>{t('product')}</th><th>SKU</th><th>{t('categoryLabel')}</th><th>{t('tracking')}</th><th>{t('capacity')}</th><th>{t('sealed')}</th><th>{t('opened')}</th><th>{t('minimum')}</th><th>{t('status')}</th><th aria-label={t('actions')} /></tr></thead><tbody>
    {products.map((product) => {
      const snap = getInventorySnapshot(product, state.packages)
      return <tr key={product.id}><td><div className="table-product"><ProductGlyph product={product} /><span><b>{product.name}</b><small>{product.brand || '—'}</small></span></div></td><td>VD-{product.id.slice(0, 3).toUpperCase()}</td><td>{t(`category.${product.category}`, { defaultValue: product.category })}</td><td><span className="tracking-badge">{t(`trackingMethod.${product.trackingMethod}`)}</span></td><td>{formatQuantity(product.packageCapacity, product.unit, i18n.language)}</td><td className="numeric">{snap.sealed}</td><td className="numeric">{snap.opened.length}</td><td>{formatQuantity(product.minimum, 'packages', i18n.language)}</td><td><span className={`status-badge ${detectLowStock(product, state.packages) ? 'low' : 'healthy'}`}><i />{detectLowStock(product, state.packages) ? t('lowStock') : t('active')}</span></td><td><DeleteProductButton product={product} compact /></td></tr>
    })}
  </tbody></table></div>
}

function AdminInventoryPage() {
  const { t } = useTranslation()
  return <><PageTitle title={t('inventory')} description={t('inventoryDescription')} action={<Link className="button button-primary" to="/restock"><Plus size={17} />{t('receive')}</Link>} /><InventoryTable /></>
}

function OpenPackagesPage() {
  const { t, i18n } = useTranslation()
  const { state } = useInventory()
  const [discarding, setDiscarding] = useState<string | null>(null)
  const opened = state.packages.filter((item) => item.status === 'OPENED')
  return <><PageTitle title={t('openPackages')} description={t('openPackagesDescription')} /><div className="open-package-grid">{opened.map((item) => {
    const product = state.products.find((entry) => entry.id === item.productId)
    if (!product) return null
    return <article className="open-package-card" key={item.id}><div className="package-card-top"><ProductGlyph product={product} /><span className="status-badge healthy"><i />{t('opened')}</span></div><div className="package-code">{item.code}</div><h3>{product.name}</h3><div className="package-remaining"><b>{formatQuantity(item.remaining, product.unit, i18n.language)}</b><span>{t('ofRemaining', { quantity: formatQuantity(item.initial, product.unit, i18n.language) })}</span></div><div className="progress-track"><span style={{ width: `${item.remaining / item.initial * 100}%` }} /></div><small>{t('openedDate', { date: new Intl.DateTimeFormat(i18n.language, { dateStyle: 'medium' }).format(new Date(item.openedAt)) })}</small><button className="button button-quiet button-wide" onClick={() => setDiscarding(item.id)}>{t('reportUnsuitable')}</button></article>
  })}</div>{!opened.length && <EmptyState title={t('noOpenPackages')} text={t('openPackagesEmpty')} />}{discarding && <DiscardDialog packageId={discarding} onClose={() => setDiscarding(null)} onDone={() => setDiscarding(null)} />}</>
}

function DiscardDialog({ packageId, onClose, onDone }: { packageId: string; onClose: () => void; onDone: () => void }) {
  const { t } = useTranslation()
  const { discardPackage, isDemo } = useInventory()
  const online = useOnlineStatus()
  const [reason, setReason] = useState('SPOILED')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  async function submit() {
    setBusy(true); setError('')
    try { await discardPackage(packageId, reason); onDone() }
    catch (cause) { setError(cause instanceof Error ? localizeError(cause.message) : t('discardFailed')) }
    finally { setBusy(false) }
  }
  return <div className="modal-backdrop"><section className="modal-card" role="dialog" aria-modal="true" aria-labelledby="discard-title"><button className="modal-close icon-button" onClick={onClose} aria-label={t('close')}><X size={19} /></button><h2 id="discard-title">{t('discardQuestion')}</h2><p className="small-hint">{t('discardHint')}</p><label className="field-label">{t('reason')}<select value={reason} onChange={(event) => setReason(event.target.value)}><option value="SPOILED">{t('disposalReason.SPOILED')}</option><option value="EXPIRED">{t('disposalReason.EXPIRED')}</option><option value="DAMAGED">{t('disposalReason.DAMAGED')}</option><option value="CONTAMINATED">{t('disposalReason.CONTAMINATED')}</option><option value="OTHER">{t('disposalReason.OTHER')}</option></select></label>{!isDemo && !online && <div className="inline-error">{t('offlineChanges')}</div>}{error && <div className="inline-error" role="alert">{error}</div>}<div className="modal-actions"><button className="button button-quiet" onClick={onClose}>{t('cancel')}</button><button className="button button-danger" disabled={busy || (!isDemo && !online)} onClick={() => void submit()}><Trash2 size={16} />{busy ? t('saving') : t('confirmDisposal')}</button></div></section></div>
}

function MovementsPage() {
  const { t } = useTranslation()
  const { state } = useInventory()
  const csv = () => {
    const rows = [['timestamp', 'product', 'type', 'quantity', 'unit', 'package'], ...getVisibleMovements(state).map((item) => [item.createdAt, state.products.find((p) => p.id === item.productId)?.name ?? '', item.type, String(item.quantity), item.unit, item.packageCode ?? ''])]
    const escape = (value: string) => /^[=+\-@]/.test(value) ? `'${value}` : value
    const blob = new Blob([rows.map((row) => row.map((field) => `"${escape(field).replaceAll('"', '""')}"`).join(',')).join('\n')], { type: 'text/csv;charset=utf-8' })
    const url = URL.createObjectURL(blob); const anchor = document.createElement('a'); anchor.href = url; anchor.download = 'nibble-movements.csv'; anchor.click(); URL.revokeObjectURL(url)
  }
  return <><PageTitle title={t('movements')} description={t('movementsDescription')} action={<button className="button button-quiet" onClick={csv}><Download size={16} />{t('exportCsv')}</button>} /><ActivityPage /></>
}

function StocktakePage() {
  const { t } = useTranslation()
  const { state, finalizeStocktake, isDemo } = useInventory()
  const [counts, setCounts] = useState<Record<string, number>>({})
  const [saved, setSaved] = useState(false)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  async function finalize() {
    setError(''); setBusy(true)
    try { await finalizeStocktake(counts); setSaved(true) }
    catch (cause) { setError(cause instanceof Error ? localizeError(cause.message) : t('stocktakeFailed')) }
    finally { setBusy(false) }
  }
  return <><PageTitle title={t('stocktake')} description={t('stocktakeDescription')} action={<button className="button button-primary" disabled={!isDemo || busy} onClick={() => void finalize()}><Check size={16} />{busy ? t('saving') : t('finalizeCount')}</button>} />
    {saved && <div className="success-box">{t('stocktakeSaved')}</div>}
    {error && <div className="inline-error" role="alert">{localizeError(error)}</div>}
    <div className="table-card inventory-table"><table><thead><tr><th>{t('product')}</th><th>{t('expectedSealed')}</th><th>{t('counted')}</th><th>{t('difference')}</th></tr></thead><tbody>{state.products.map((product) => {
      const count = counts[product.id] ?? product.sealed
      return <tr key={product.id}><td><b>{product.name}</b></td><td>{product.sealed}</td><td><input className="count-input" type="number" min="0" value={count} onChange={(event) => { setSaved(false); setCounts({ ...counts, [product.id]: Number(event.target.value) }) }} /></td><td className={count === product.sealed ? '' : 'text-warning'}>{count - product.sealed > 0 ? '+' : ''}{count - product.sealed}</td></tr>
    })}</tbody></table></div>
    <div className="info-box stocktake-note"><AlertCircle size={17} />{isDemo ? t('demoStocktakeHint') : t('productionStocktakeHint')}</div>
  </>
}

function GenericAdminPage({ page }: { page: string }) {
  const { t } = useTranslation()
  const title = t(page)
  return <><PageTitle title={title} description={t('manageCommunityItems', { page: title })} /><EmptyState title={t('noItems')} text={t('communityItemsEmpty')} /></>
}

function AdminLoginPage() {
  const { t } = useTranslation()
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
      setError(cause instanceof Error ? localizeError(cause.message) : t('signInFailed'))
      if (!isDemo) {
        setCaptchaToken(null)
        setCaptchaRetry((count) => count + 1)
      }
    } finally { setBusy(false) }
  }
  return <div className="login-screen"><div className="login-card"><Logo /><div className="login-art"><Shield size={32} /></div><span className="eyebrow">{t('managementAccess')}</span><h1>{t('welcomeBack')}</h1><p>{t('signInDescription')}</p><form onSubmit={(event) => void submit(event)}>
    <label className="field-label">{t('emailAddress')}<input required type="email" autoComplete="username" value={email} onChange={(event) => setEmail(event.target.value)} placeholder="you@community.org" /></label>
    <label className="field-label">{t('password')}<input required type="password" autoComplete="current-password" value={password} onChange={(event) => setPassword(event.target.value)} placeholder="••••••••••" /></label>
    {!isDemo && (captchaSiteKey
      ? <TurnstileChallenge key={captchaRetry} siteKey={captchaSiteKey} onTokenChange={setCaptchaToken} />
      : <div className="info-box" role="status">{t('adminCaptchaMissing')}</div>)}
    {(error || (connectionError && !userId)) && <div className="inline-error" role="alert">{localizeError(error || connectionError || '')}</div>}
    <button className="button button-primary button-wide" disabled={busy || (!isDemo && (!captchaSiteKey || !captchaToken))}>{busy ? t('signingIn') : t('signIn')} <ArrowRight size={16} /></button>
  </form><Link className="text-link back-link" to="/snacks"><ArrowLeft size={15} />{t('backToSnacks')}</Link></div></div>
}

function ProductionWelcome() {
  const { t } = useTranslation()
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
      setError(cause instanceof Error ? localizeError(cause.message) : t('guestSignInFailed'))
      setCaptchaToken(null)
      setCaptchaRetry((count) => count + 1)
    }
    finally { setBusy(false) }
  }
  return <div className="config-screen"><div className="config-card"><Logo /><span className="eyebrow">{t('communityAccess')}</span><h1>{t('welcomeNibble')}</h1><p>{t('welcomeDescription')}</p>{error && <div className="inline-error" role="alert">{error}</div>}
    {captchaSiteKey
      ? <TurnstileChallenge key={captchaRetry} siteKey={captchaSiteKey} onTokenChange={setCaptchaToken} />
      : <div className="info-box" role="status">{t('guestCaptchaMissing')}</div>}
    <button className="button button-primary button-wide" onClick={() => void guest()} disabled={busy || !captchaSiteKey || !captchaToken}>{busy ? t('startingGuest') : t('continueGuest')} <ArrowRight size={16} /></button><Link className="button button-quiet button-wide" to="/admin/login">{t('adminSignIn')}</Link><p className="config-footnote">{t('guestPrivacyHint')}</p></div></div>
}

function InvitationGate() {
  const { t } = useTranslation()
  const { redeemInvitation, signOut } = useInventory()
  const [code, setCode] = useState('')
  const [displayName, setDisplayName] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  async function submit(event: FormEvent) {
    event.preventDefault(); setBusy(true); setError('')
    try { await redeemInvitation(code, displayName) }
    catch (cause) { setError(cause instanceof Error ? localizeError(cause.message) : t('invitationFailed')) }
    finally { setBusy(false) }
  }
  return <div className="config-screen"><div className="config-card"><Logo /><span className="eyebrow">{t('joinCommunity')}</span><h1>{t('enterInvitation')}</h1><p>{t('invitationDescription')}</p><form onSubmit={submit}><label className="field-label">{t('invitationCode')}<input autoComplete="off" required minLength={8} value={code} onChange={(event) => setCode(event.target.value)} /></label><label className="field-label">{t('displayNameOptional')}<input value={displayName} onChange={(event) => setDisplayName(event.target.value)} /></label>{error && <div className="inline-error" role="alert">{error}</div>}<button className="button button-primary button-wide" disabled={busy}>{busy ? t('checkingCode') : t('joinCommunity')} <ArrowRight size={16} /></button></form><button className="text-link back-link" onClick={() => void signOut()}><ArrowLeft size={15} />{t('signOut')}</button></div></div>
}

function ConfigurationPage() {
  const { t } = useTranslation()
  const { isDemo } = useInventory()
  if (isDemo) return <Navigate to="/snacks" replace />
  const url = import.meta.env.VITE_SUPABASE_URL
  const key = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY
  if (url && key) return <Navigate to="/admin/login" replace />
  return <div className="config-screen"><div className="config-card"><Logo /><span className="eyebrow">{t('setupRequired')}</span><h1>{t('connectCommunity')}</h1><p>{t('configDescription')}</p><div className="config-check"><AlertCircle size={17} /><span><b>Supabase URL</b><small>{url ? t('configured') : t('missingConfig', { name: 'VITE_SUPABASE_URL' })}</small></span></div><div className="config-check"><AlertCircle size={17} /><span><b>{t('publishableKey')}</b><small>{key ? t('configured') : t('missingConfig', { name: 'VITE_SUPABASE_PUBLISHABLE_KEY' })}</small></span></div><p className="config-help">{t('configHelp')}</p><small className="config-footnote">{t('configFootnote')}</small></div></div>
}

function ProductRoute() {
  const { t } = useTranslation()
  const { productId } = useParams()
  const { state } = useInventory()
  const product = state.products.find((item) => item.id === productId)
  const navigate = useNavigate()
  const [consumeOpen, setConsumeOpen] = useState(false)
  if (!product) return <EmptyState title={t('productNotFound')} text={t('productMayBeArchived')} />
  return <div><button className="text-link back-link" onClick={() => navigate(-1)}><ArrowLeft size={15} />{t('backToSnacks')}</button><div className="product-detail"><ProductGlyph product={product} large /><h1>{product.name}</h1><p>{product.description ?? product.brand}</p><ProductLabels labels={product.labels} /><p className="small-hint">{t('labelDisclaimer')}</p><p>{product.allergens ? t('allergens', { allergens: product.allergens }) : t('noAllergens')}</p><button className="button button-primary" onClick={() => setConsumeOpen(true)}>{t('take')}</button></div>{consumeOpen && <ConsumeDialog product={product} onClose={() => setConsumeOpen(false)} onSuccess={() => setConsumeOpen(false)} />}</div>
}

function EmptyState({ title, text }: { title: string; text: string }) {
  return <div className="empty-state"><div><Coffee size={23} /></div><b>{title}</b><span>{text}</span></div>
}

export function App() {
  const { t, i18n } = useTranslation()
  const { isDemo, loading, userId, communityId, membershipRole, error } = useInventory()
  const location = useLocation()
  useEffect(() => {
    document.documentElement.lang = i18n.resolvedLanguage ?? i18n.language
  }, [i18n, i18n.language])
  useEffect(() => {
    const selected = localStorage.getItem('voidventory:theme') || 'dark'
    document.documentElement.dataset.theme = selected === 'system'
      ? (window.matchMedia('(prefers-color-scheme: light)').matches ? 'light' : 'dark')
      : selected
  }, [])
  if (!isDemo && (!import.meta.env.VITE_SUPABASE_URL || !import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY)) return <ConfigurationPage />
  if (!isDemo && loading && location.pathname !== '/admin/login') return <div className="config-screen"><div className="config-card"><Logo /><p>{t('connecting')}</p></div></div>
  if (!isDemo && error && !userId && location.pathname !== '/admin/login') return <div className="config-screen"><div className="config-card"><Logo /><span className="eyebrow">{t('connectionIssue')}</span><h1>{t('supabaseUnreachable')}</h1><p>{localizeError(error)}</p><button className="button button-quiet" onClick={() => window.location.reload()}>{t('retry')}</button></div></div>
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
    <Route element={<AdminLayout><GenericAdminPage page="contributions" /></AdminLayout>} path="/admin/contributions" />
    <Route element={<Navigate to="/admin/dashboard" replace />} path="/admin/proposals" />
    <Route element={<AdminLayout><AnalyticsPage /></AdminLayout>} path="/admin/analytics" />
    <Route element={<AdminLayout><GenericAdminPage page="wishesTitle" /></AdminLayout>} path="/admin/wishes" />
    <Route element={<Navigate to="/settings" replace />} path="/admin/settings" />
    <Route element={<Navigate to="/" replace />} path="*" />
  </Routes>
}
