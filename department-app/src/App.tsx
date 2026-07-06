import { useEffect, useMemo, useState } from 'react'

type DepartmentId = 'meat' | 'deli' | 'grocery'
type ItemStatus = 'filled' | 'missing' | 'pending'

type Item = {
  code: string
  name: string
  department: DepartmentId
  ordered: number
  actual: number | string
  unit: string
  status: ItemStatus
  available: boolean
  productCode: string
}

type BackendItem = {
  productCode: string
  description: string
  department: string
  station?: string | null
  orderedQuantity: number
  actualQuantity: number | null
  unit: string
  available?: boolean
  status?: string
}

type BackendOrder = {
  orderId: string
  customer: string
  deliveryWindow?: string
  status?: string
  items: Item[]
}

type OrderSummary = {
  customer: string
  id: string
  done: number
  total: number
}

type DepartmentConfig = {
  id: DepartmentId
  name: string
  icon: string
  accent?: string
  categories: { label: string; icon: string }[]
}

type ToastState = {
  customer: string
  orderId: string
  variant: 'success' | 'error'
  message: string
} | null

const API_BASE = 'http://127.0.0.1:8000/api/v1'
const terminalStatuses = new Set(['filled', 'missing', 'completed', 'unavailable'])

const departments: Record<DepartmentId, DepartmentConfig> = {
  meat: {
    id: 'meat',
    name: 'Meat Department',
    icon: '🥩',
    categories: [
      { label: 'Fresh', icon: '🥩' },
      { label: 'Frozen', icon: '❄️' },
      { label: 'Poultry', icon: '🐔' },
      { label: 'Sausages', icon: '🌭' },
    ],
  },
  deli: {
    id: 'deli',
    name: 'Deli Department',
    icon: '🧀',
    categories: [],
  },
  grocery: {
    id: 'grocery',
    name: 'Grocery Department',
    icon: '🥫',
    accent: '#b08a00',
    categories: [],
  },
}

const toDepartmentId = (department: string): DepartmentId | null => {
  if (department === 'meat' || department === 'deli' || department === 'grocery') return department
  return null
}

const toItemStatus = (item: BackendItem): ItemStatus => {
  if (item.available === false || item.status === 'missing' || item.status === 'unavailable') return 'missing'
  if (item.status === 'filled' || item.status === 'completed') return 'filled'
  return 'pending'
}

const normalizeItem = (item: BackendItem): Item | null => {
  const department = toDepartmentId(item.department)
  if (!department) return null

  const status = toItemStatus(item)
  return {
    code: item.productCode,
    productCode: item.productCode,
    name: item.description,
    department,
    ordered: item.orderedQuantity,
    actual: item.actualQuantity ?? (status === 'missing' ? 0 : ''),
    unit: item.unit,
    status,
    available: item.available !== false,
  }
}

const normalizeOrders = (data: unknown): BackendOrder[] => {
  const entries = Array.isArray(data)
    ? data.map((order: any) => [String(order.orderId), order])
    : Object.entries((data || {}) as Record<string, any>)

  return entries
    .map(([id, order]) => ({
      orderId: String(order.orderId ?? id),
      customer: order.customer || 'Unknown Customer',
      deliveryWindow: order.deliveryWindow,
      status: order.status,
      items: (order.items || []).map(normalizeItem).filter(Boolean) as Item[],
    }))
    .sort((a, b) => Number(a.orderId) - Number(b.orderId))
}

const formatActualValue = (actual: number | string) => {
  if (actual === '') return ''
  return typeof actual === 'number' && !Number.isInteger(actual) ? actual.toFixed(1) : String(actual)
}

const getActualNumber = (actual: number | string) => {
  const value = Number(actual)
  return Number.isFinite(value) ? value : 0
}

function Icon({ name, size = 24 }: { name: string; size?: number }) {
  const common = { width: size, height: size, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: 2.1, strokeLinecap: 'round' as const, strokeLinejoin: 'round' as const }

  if (name === 'menu') return <svg {...common}><path d="M4 6h16M4 12h16M4 18h16" /></svg>
  if (name === 'search') return <svg {...common}><circle cx="11" cy="11" r="7" /><path d="m20 20-3.5-3.5" /></svg>
  if (name === 'sliders') return <svg {...common}><path d="M4 6h7M15 6h5M4 12h3M11 12h9M4 18h9M17 18h3" /><circle cx="13" cy="6" r="2" /><circle cx="9" cy="12" r="2" /><circle cx="15" cy="18" r="2" /></svg>
  if (name === 'truck') return <svg {...common}><path d="M3 7h11v9H3zM14 10h4l3 3v3h-7z" /><circle cx="7" cy="18" r="2" /><circle cx="18" cy="18" r="2" /></svg>
  if (name === 'sun') return <svg {...common}><circle cx="12" cy="12" r="4" /><path d="M12 2v2M12 20v2M4.93 4.93l1.42 1.42M17.65 17.65l1.42 1.42M2 12h2M20 12h2M4.93 19.07l1.42-1.42M17.65 6.35l1.42-1.42" /></svg>
  if (name === 'left') return <svg {...common}><path d="m15 18-6-6 6-6" /></svg>
  if (name === 'right') return <svg {...common}><path d="m9 18 6-6-6-6" /></svg>
  if (name === 'arrow') return <svg {...common}><path d="M5 12h14M13 5l7 7-7 7" /></svg>
  if (name === 'check') return <svg {...common}><path d="m5 13 4 4L19 7" /></svg>
  if (name === 'minus') return <svg {...common}><path d="M6 12h12" /></svg>
  if (name === 'plus') return <svg {...common}><path d="M12 5v14M5 12h14" /></svg>
  if (name === 'bell') return <svg {...common}><path d="M18 8a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9M10 21h4" /></svg>
  if (name === 'close') return <svg {...common}><path d="M6 6l12 12M18 6 6 18" /></svg>
  if (name === 'clipboard') return <svg {...common}><path d="M9 4h6l1 2h3v15H5V6h3z" /><path d="M9 12h6M9 16h4" /></svg>
  if (name === 'calendar') return <svg {...common}><path d="M7 3v4M17 3v4M4 9h16M5 5h14v16H5z" /></svg>
  if (name === 'chart') return <svg {...common}><path d="M5 19V9M12 19V5M19 19v-7M3 19h18" /></svg>
  if (name === 'settings') return <svg {...common}><circle cx="12" cy="12" r="3" /><path d="M19.4 15a1.7 1.7 0 0 0 .34 1.87l.06.06-2.12 2.12-.06-.06a1.7 1.7 0 0 0-1.87-.34 1.7 1.7 0 0 0-1 1.55V20h-3v-.1a1.7 1.7 0 0 0-1-1.55 1.7 1.7 0 0 0-1.87.34l-.06.06-2.12-2.12.06-.06A1.7 1.7 0 0 0 5 15.25a1.7 1.7 0 0 0-1.55-1H3v-3h.1a1.7 1.7 0 0 0 1.55-1 1.7 1.7 0 0 0-.34-1.87l-.06-.06L6.37 6.2l.06.06A1.7 1.7 0 0 0 8.3 6.6a1.7 1.7 0 0 0 1-1.55V5h3v.1a1.7 1.7 0 0 0 1 1.55 1.7 1.7 0 0 0 1.87-.34l.06-.06 2.12 2.12-.06.06a1.7 1.7 0 0 0-.34 1.87 1.7 1.7 0 0 0 1.55 1h.1v3h-.1a1.7 1.7 0 0 0-1.55 1Z" /></svg>
  if (name === 'logout') return <svg {...common}><path d="M10 17 15 12 10 7M15 12H3M10 3h8v18h-8" /></svg>
  if (name === 'store') return <svg {...common}><path d="M4 10h16l-1.4-5H5.4zM5 10v10h14V10M8 20v-6h8v6" /><path d="M4 10c0 1.1.9 2 2 2s2-.9 2-2c0 1.1.9 2 2 2s2-.9 2-2c0 1.1.9 2 2 2s2-.9 2-2c0 1.1.9 2 2 2s2-.9 2-2" /></svg>
  if (name === 'refresh') return <svg {...common}><path d="M20 12a8 8 0 0 1-14.7 4.4M4 12A8 8 0 0 1 18.7 7.6" /><path d="M19 4v4h-4M5 20v-4h4" /></svg>
  return null
}

function Logo() {
  return (
    <div className="brand">
      <div className="brand-script">Cioffi's</div>
      <div className="brand-subtitle">Wholesale</div>
    </div>
  )
}

function QuantityControl({ item, onChange }: { item: Item; onChange: (value: string) => void }) {
  const missing = item.status === 'missing'

  return (
    <div className="qty-control">
      <button type="button" aria-label={`Decrease ${item.name}`} onClick={() => onChange(String(Math.max(0, getActualNumber(item.actual) - 1)))}>
        <Icon name="minus" size={24} />
      </button>
      <div className={`qty-value ${missing ? 'qty-missing' : ''}`}>
        <input
          aria-label={`Actual quantity for ${item.name}`}
          inputMode="decimal"
          pattern="[0-9]*[.]?[0-9]*"
          type="text"
          value={formatActualValue(item.actual)}
          onChange={(event) => onChange(event.target.value)}
        />
        <span>{item.unit}</span>
      </div>
      <button type="button" className="qty-plus" aria-label={`Increase ${item.name}`} onClick={() => onChange(String(getActualNumber(item.actual) + 1))}>
        <Icon name="plus" size={28} />
      </button>
    </div>
  )
}

function ItemCard({ item, compact = false, onQuantityChange }: { item: Item; compact?: boolean; onQuantityChange: (value: string) => void }) {
  const statusIcon = item.status === 'missing'
    ? <span className="status-alert">!</span>
    : item.status === 'pending'
      ? <span className="status-pending">...</span>
      : <span className="status-check"><Icon name="check" size={12} /></span>
  const statusLabel = item.status === 'missing' ? 'Missing' : item.status === 'pending' ? 'Pending' : 'Filled'

  return (
    <article className={`item-card ${compact ? 'item-card-compact' : ''}`}>
      <div className="item-copy">
        <div className="item-title-row">
          <h3>{item.name}</h3>
        </div>
        <p className="item-meta">
          <span className={`item-dot ${item.status === 'missing' ? 'red' : ''}`} />
          <span>Code: {item.code}</span>
          <span className="item-separator">-</span>
          <span>Ordered qty: {item.ordered} {item.unit}</span>
        </p>
        <span className={`status-pill ${item.status}`}>
          {statusIcon}
          {statusLabel}
        </span>
      </div>
      <QuantityControl item={item} onChange={onQuantityChange} />
    </article>
  )
}

function SearchBar({ placeholder }: { placeholder: string }) {
  return (
    <div className="search-row">
      <label className="search-box">
        <Icon name="search" size={25} />
        <input placeholder={placeholder} />
      </label>
      <button type="button" className="filter-button" aria-label="Filters">
        <Icon name="sliders" size={25} />
      </button>
    </div>
  )
}

function DeliveryTabs() {
  return (
    <div className="segmented delivery-tabs">
      <button type="button" className="selected">
        <Icon name="truck" size={23} />
        Early Deliveries
      </button>
      <button type="button">
        <Icon name="sun" size={24} />
        Midday Deliveries
      </button>
    </div>
  )
}

function CategoryTabs({ department }: { department: DepartmentConfig }) {
  if (!department.categories.length) return null
  return (
    <div className="category-strip">
      {department.categories.map((category, index) => (
        <button key={category.label} type="button" className={index === 0 ? 'selected' : ''}>
          <span className="category-icon" aria-hidden="true">{category.icon}</span>
          {category.label}
        </button>
      ))}
    </div>
  )
}

function OrderSwitcher({
  order,
  orderIndex,
  totalOrders,
  onPrevious,
  onNext,
}: {
  order: OrderSummary
  orderIndex: number
  totalOrders: number
  onPrevious: () => void
  onNext: () => void
}) {
  return (
    <section className="mobile-order-switcher">
      <button type="button" aria-label="Previous order" onClick={onPrevious}>
        <Icon name="left" size={31} />
      </button>
      <div>
        <h2>{order.customer}</h2>
        <p>#{order.id}</p>
        <div className="order-progress">
          <span>{orderIndex + 1} of {totalOrders} orders</span>
          {Array.from({ length: totalOrders }, (_, index) => (
            <i key={index} className={index === orderIndex ? 'active' : ''} />
          ))}
        </div>
      </div>
      <button type="button" aria-label="Next order" onClick={onNext}>
        <Icon name="right" size={31} />
      </button>
    </section>
  )
}

function TabletQueue({
  orders,
  activeOrderIndex,
  onSelectOrder,
}: {
  orders: OrderSummary[]
  activeOrderIndex: number
  onSelectOrder: (index: number) => void
}) {
  return (
    <aside className="tablet-queue">
      <DeliveryTabs />
      <div className="queue-list">
        {orders.map((order, index) => (
          <button
            key={order.id}
            type="button"
            className={`queue-card ${index === activeOrderIndex ? 'active' : ''}`}
            onClick={() => onSelectOrder(index)}
          >
            <span className="queue-store"><Icon name="store" size={22} /></span>
            <span>
              <strong>{order.customer}</strong>
              <small>Order #{order.id}</small>
              <small>{order.done}/{order.total} items</small>
            </span>
            <Icon name="right" size={22} />
          </button>
        ))}
      </div>
      <div className="queue-footer">
        <span>Showing {orders.length} of {orders.length} orders</span>
        <button type="button" aria-label="Refresh queue"><Icon name="refresh" size={20} /></button>
      </div>
    </aside>
  )
}

function DepartmentSwitcher({
  activeDepartment,
  isOpen,
  onClose,
  onChange,
}: {
  activeDepartment: DepartmentId
  isOpen: boolean
  onClose: () => void
  onChange: (department: DepartmentId) => void
}) {
  return (
    <div className={`department-switch ${isOpen ? 'open' : ''}`} aria-hidden={!isOpen}>
      <button type="button" className="switch-scrim" onClick={onClose} aria-label="Close department switcher" />
      <aside className="switch-panel">
        <button type="button" className="switch-close" onClick={onClose} aria-label="Close menu">
          <Icon name="close" size={28} />
        </button>
        <Logo />
        <div className="switch-user">
          <div className="avatar">AR</div>
          <div>
            <h2>Alex Robert</h2>
            <p>Active <span /> Warehouse Staff</p>
          </div>
        </div>

        <nav className="switch-nav">
          <a className="active"><Icon name="clipboard" />Current Orders</a>
          <a><Icon name="clipboard" />Completed Orders</a>
          <a><Icon name="chart" />Daily Summary</a>
          <a><Icon name="calendar" />My Schedule</a>
        </nav>

        <div className="switch-section">
          <h3>Active Department</h3>
          {(Object.keys(departments) as DepartmentId[]).map((departmentId) => {
            const department = departments[departmentId]
            const active = activeDepartment === departmentId
            return (
              <button
                key={departmentId}
                type="button"
                className={active ? 'active' : ''}
                onClick={() => {
                  onChange(departmentId)
                  onClose()
                }}
              >
                <span className="department-emoji">{department.icon}</span>
                {department.name.replace(' Department', '')}
                {active && <Icon name="check" size={23} />}
              </button>
            )
          })}
        </div>

        <div className="switch-bottom">
          <button type="button"><Icon name="settings" />Settings</button>
          <button type="button" className="danger"><Icon name="logout" />Log Out</button>
        </div>
      </aside>
    </div>
  )
}

function SubmitConfirmationDialog({
  department,
  order,
  items,
  isOpen,
  isSubmitting,
  onCancel,
  onSubmit,
}: {
  department: DepartmentConfig
  order: OrderSummary
  items: Item[]
  isOpen: boolean
  isSubmitting: boolean
  onCancel: () => void
  onSubmit: () => void
}) {
  if (!isOpen) return null

  const filledItems = items.filter((item) => getActualNumber(item.actual) > 0)
  const missingItems = items.filter((item) => getActualNumber(item.actual) <= 0)

  return (
    <div className="submit-dialog" role="dialog" aria-modal="true" aria-labelledby="submit-dialog-title">
      <button type="button" className="submit-dialog-scrim" onClick={onCancel} aria-label="Cancel submit" />
      <section className="submit-dialog-panel">
        <div className="submit-dialog-header">
          <div>
            <p>{department.icon} {department.name}</p>
            <h2 id="submit-dialog-title">Submit this order?</h2>
            <span className="submit-customer">{order.customer} - Order #{order.id}</span>
          </div>
          <button type="button" onClick={onCancel} aria-label="Close confirmation" disabled={isSubmitting}>
            <Icon name="close" size={22} />
          </button>
        </div>

        <div className="submit-dialog-summary">
          <div>
            <strong>{items.length}</strong>
            <span>Total items</span>
          </div>
          <div>
            <strong>{filledItems.length}</strong>
            <span>Filled</span>
          </div>
          <div>
            <strong>{missingItems.length}</strong>
            <span>Missing</span>
          </div>
        </div>

        <div className="submit-dialog-list">
          {items.map((item) => {
            const missing = getActualNumber(item.actual) <= 0
            return (
              <div key={item.code} className="submit-dialog-row">
                <div>
                  <strong>{item.name}</strong>
                  <span>Code: {item.code} - Ordered: {item.ordered} {item.unit}</span>
                </div>
                <div className={missing ? 'is-missing' : ''}>
                  <strong>{formatActualValue(item.actual) || '0'} {item.unit}</strong>
                  <span>{missing ? 'Missing' : 'Filled'}</span>
                </div>
              </div>
            )
          })}
        </div>

        <div className="submit-dialog-actions">
          <button type="button" className="cancel-submit" onClick={onCancel} disabled={isSubmitting}>Cancel</button>
          <button type="button" className="confirm-submit" onClick={onSubmit} disabled={isSubmitting}>
            {isSubmitting ? 'Submitting...' : 'Submit order'}
          </button>
        </div>
      </section>
    </div>
  )
}

function SubmissionToast({ toast }: { toast: ToastState }) {
  if (!toast) return null

  return (
    <div className={`submission-toast ${toast.variant === 'error' ? 'submission-toast-error' : ''}`} role="status" aria-live="polite">
      <div className="submission-toast-icon"><Icon name={toast.variant === 'error' ? 'close' : 'check'} size={18} /></div>
      <div>
        <strong>{toast.variant === 'error' ? 'Order not submitted' : 'Order submitted'}</strong>
        <span>{toast.customer} - Order #{toast.orderId} {toast.message}</span>
      </div>
      <div className="submission-toast-progress" />
    </div>
  )
}

export default function App() {
  const [activeDepartment, setActiveDepartment] = useState<DepartmentId>('meat')
  const [orders, setOrders] = useState<BackendOrder[]>([])
  const [activeOrderIndex, setActiveOrderIndex] = useState(0)
  const [isSwitcherOpen, setIsSwitcherOpen] = useState(false)
  const [isSubmitDialogOpen, setIsSubmitDialogOpen] = useState(false)
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [toast, setToast] = useState<ToastState>(null)
  const [loadError, setLoadError] = useState('')

  const department = departments[activeDepartment]
  const departmentOrders = useMemo(() => orders.filter((order) => order.items.some((item) => item.department === activeDepartment)), [orders, activeDepartment])
  const activeOrder = departmentOrders[Math.min(activeOrderIndex, Math.max(0, departmentOrders.length - 1))]
  const activeItems = activeOrder?.items.filter((item) => item.department === activeDepartment) || []
  const orderSummaries = departmentOrders.map((order) => {
    const items = order.items.filter((item) => item.department === activeDepartment)
    return {
      customer: order.customer,
      id: order.orderId,
      done: items.filter((item) => terminalStatuses.has(item.status)).length,
      total: items.length,
    }
  })
  const activeOrderSummary = activeOrder
    ? orderSummaries[Math.min(activeOrderIndex, Math.max(0, orderSummaries.length - 1))]
    : { customer: 'No orders', id: '----', done: 0, total: 0 }
  const missingCount = activeItems.filter((item) => item.status === 'missing').length

  const loadOrders = async () => {
    try {
      const res = await fetch(`${API_BASE}/orders/`)
      if (!res.ok) throw new Error(`Failed to load orders: ${res.status}`)
      setOrders(normalizeOrders(await res.json()))
      setLoadError('')
    } catch (err) {
      console.error(err)
      setLoadError('Could not load orders from the backend.')
    }
  }

  useEffect(() => {
    loadOrders()
  }, [])

  useEffect(() => {
    setActiveOrderIndex(0)
  }, [activeDepartment])

  useEffect(() => {
    if (activeOrderIndex > Math.max(0, departmentOrders.length - 1)) {
      setActiveOrderIndex(Math.max(0, departmentOrders.length - 1))
    }
  }, [activeOrderIndex, departmentOrders.length])

  useEffect(() => {
    if (!toast) return undefined
    const timeoutId = window.setTimeout(() => setToast(null), 3400)
    return () => window.clearTimeout(timeoutId)
  }, [toast])

  const goToNextOrder = () => {
    setActiveOrderIndex((index) => (departmentOrders.length ? (index + 1) % departmentOrders.length : 0))
  }

  const goToPreviousOrder = () => {
    setActiveOrderIndex((index) => (departmentOrders.length ? (index - 1 + departmentOrders.length) % departmentOrders.length : 0))
  }

  const updateItemQuantity = (productCode: string, value: string) => {
    if (!activeOrder) return
    const sanitizedValue = value.replace(/[^\d.]/g, '').replace(/(\..*)\./g, '$1')
    const actualQuantity = sanitizedValue
    const available = getActualNumber(actualQuantity) > 0

    setOrders((currentOrders) => currentOrders.map((order) => {
      if (order.orderId !== activeOrder.orderId) return order
      return {
        ...order,
        items: order.items.map((item) => {
          if (item.productCode !== productCode) return item
          return {
            ...item,
            actual: actualQuantity,
            available,
            status: available ? 'filled' : 'missing',
          }
        }),
      }
    }))
  }

  const submitOrder = async () => {
    if (!activeOrder || !activeItems.length) return

    setIsSubmitting(true)
    try {
      const payload = {
        items: activeItems.map((item) => {
          const actualQuantity = getActualNumber(item.actual)
          return {
            productCode: item.productCode,
            actualQuantity,
            available: actualQuantity > 0,
          }
        }),
      }

      const res = await fetch(`${API_BASE}/orders/${activeOrder.orderId}/items`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      })

      if (!res.ok) throw new Error(`Submit failed: ${res.status}`)

      const submittedOrder = activeOrderSummary
      setIsSubmitDialogOpen(false)
      goToNextOrder()
      setToast({
        customer: submittedOrder.customer,
        orderId: submittedOrder.id,
        variant: 'success',
        message: 'reached the server.',
      })
      await loadOrders()
    } catch (err) {
      console.error(err)
      setToast({
        customer: activeOrderSummary.customer,
        orderId: activeOrderSummary.id,
        variant: 'error',
        message: 'could not reach the server.',
      })
    } finally {
      setIsSubmitting(false)
    }
  }

  return (
    <main className="department-app font-sans antialiased text-gray-900">
      <header className="app-header">
        <button type="button" className="icon-button menu-button" onClick={() => setIsSwitcherOpen(true)} aria-label="Open menu">
          <Icon name="menu" size={30} />
        </button>
        <Logo />
        <div className={`online-indicator ${activeDepartment === 'grocery' ? 'show-mobile' : ''}`}><span />Online</div>
        <div className="tablet-search"><SearchBar placeholder="Search items, codes, or restaurants..." /></div>
        <button type="button" className="tablet-bell" aria-label="Notifications">
          <Icon name="bell" size={22} />
          <span>3</span>
        </button>
        <button type="button" className="tablet-user">JD</button>
      </header>

      <div className="responsive-shell">
        <TabletQueue orders={orderSummaries} activeOrderIndex={activeOrderIndex} onSelectOrder={setActiveOrderIndex} />

        <section className="work-panel">
          <div className="phone-top">
            <div className="department-title">
              {activeDepartment !== 'meat' && <span style={{ color: department.accent || undefined }}>{department.icon}</span>}
              <h1>{department.name}</h1>
            </div>
            <SearchBar placeholder={activeDepartment === 'grocery' ? 'Search restaurants...' : 'Search items, codes, or restaurants...'} />
            <CategoryTabs department={department} />
            <DeliveryTabs />
            {activeOrder && (
              <OrderSwitcher
                order={activeOrderSummary}
                orderIndex={activeOrderIndex}
                totalOrders={orderSummaries.length}
                onPrevious={goToPreviousOrder}
                onNext={goToNextOrder}
              />
            )}
          </div>

          <div className="tablet-work-header">
            <h1>{activeOrderSummary.customer} <span>- Order #{activeOrderSummary.id}</span></h1>
            <p><span>{department.icon}</span>{department.name}</p>
            <CategoryTabs department={department} />
          </div>

          <div className="mobile-summary">
            <span>{activeItems.length - missingCount}/{activeItems.length} filled</span>
            <span>{missingCount} missing</span>
          </div>

          {loadError && <div className="empty-state">{loadError}</div>}
          {!loadError && !activeOrder && <div className="empty-state">No {department.name.replace(' Department', '').toLowerCase()} orders are available.</div>}

          <div className="items-grid">
            {activeItems.map((item) => (
              <ItemCard
                key={item.code}
                item={item}
                compact={activeDepartment === 'grocery'}
                onQuantityChange={(value) => updateItemQuantity(item.productCode, value)}
              />
            ))}
          </div>

          <button type="button" className="complete-button" onClick={() => setIsSubmitDialogOpen(true)} disabled={!activeOrder || isSubmitting}>
            <span>Complete & Next Order</span>
            <Icon name="arrow" size={32} />
          </button>
        </section>
      </div>

      <DepartmentSwitcher
        activeDepartment={activeDepartment}
        isOpen={isSwitcherOpen}
        onClose={() => setIsSwitcherOpen(false)}
        onChange={setActiveDepartment}
      />
      <SubmitConfirmationDialog
        department={department}
        order={activeOrderSummary}
        items={activeItems}
        isOpen={isSubmitDialogOpen}
        isSubmitting={isSubmitting}
        onCancel={() => setIsSubmitDialogOpen(false)}
        onSubmit={submitOrder}
      />
      <SubmissionToast toast={toast} />
    </main>
  )
}
