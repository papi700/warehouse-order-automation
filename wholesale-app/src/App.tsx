import { useEffect, useMemo, useRef, useState } from 'react'
import {
  BarChart,
  Bell,
  CheckCircle2,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronsLeft,
  ChevronsRight,
  ChevronsUpDown,
  ClipboardCheck,
  ClipboardList,
  Clock,
  Eye,
  ExternalLink,
  FileCheck2,
  FileText,
  HelpCircle,
  MoreHorizontal,
  LayoutGrid,
  Pencil,
  Plus,
  Printer,
  RefreshCw,
  Search,
  Settings,
  Users,
  X,
} from 'lucide-react'
import { generateInvoiceDraft } from './api/orders'
import { getInvoiceDrafts, markInvoicePrinted, type InvoiceDraft } from './api/invoices'
import InvoiceDraftEditorPage from './pages/InvoiceDraftEditorPage'

const getInitials = (name: string) => {
  if (!name) return '??'
  const words = name.replace('KT:', '').trim().split(/\s+/)
  if (words.length === 1) return words[0].slice(0, 2).toUpperCase()
  return `${words[0][0]}${words[1][0]}`.toUpperCase()
}

const fetchJson = async (url: string) => {
  const res = await fetch(url)
  if (!res.ok) throw new Error(`Failed to load ${url}: ${res.status}`)
  return res.json()
}

const SortLabel = ({ children, align = 'left' }: { children: string; align?: 'left' | 'right' }) => (
  <span className={`inline-flex w-full items-center gap-1.5 ${align === 'right' ? 'justify-end' : ''}`}>
    {children}
    <ChevronsUpDown size={12} strokeWidth={2.2} className="text-gray-400" aria-hidden="true" />
  </span>
)

const TERMINAL_ITEM_STATUSES = new Set(['filled', 'missing', 'short_picked', 'completed', 'unavailable'])

const isTerminalItem = (item: any) => TERMINAL_ITEM_STATUSES.has(item?.status)

const isUnavailableItem = (item: any) => item?.available === false || item?.status === 'missing' || item?.status === 'unavailable'

const isShortedItem = (item: any) =>
  item?.status === 'short_picked' ||
  (item?.available !== false && Number(item?.actualQuantity) < Number(item?.orderedQuantity))

const isOrderReady = (order: any) => {
  const items = order?.items || []
  return Boolean(order?.invoiceReady) || (items.length > 0 && items.every(isTerminalItem))
}

const formatDepartment = (department?: string) => {
  if (!department) return 'Grocery'
  return department
    .split('_')
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(' ')
}

const formatDeliveryWindow = (deliveryWindow?: string) => {
  if (!deliveryWindow) return ''
  return `${deliveryWindow.charAt(0).toUpperCase()}${deliveryWindow.slice(1)} delivery`
}

const formatStatus = (order: any) => {
  if (isOrderReady(order)) return 'READY'
  if (order?.status === 'pending') return 'PENDING'
  return 'WAITING'
}

const getInvoiceState = (order: any, isReady = isOrderReady(order)) => {
  if (order?.invoiceGenerated && order?.invoiceNeedsUpdate) return 'stale'
  if (order?.invoiceGenerated) return 'generated'
  return isReady ? 'available' : 'none'
}

const getInvoiceButtonLabel = (invoiceState: string) => {
  if (invoiceState === 'stale') return 'Update'
  if (invoiceState === 'generated') return 'View'
  return 'Generate'
}

const normalizeInvoiceDrafts = (data: Record<string, InvoiceDraft> | InvoiceDraft[]) => {
  const entries = Array.isArray(data) ? data : Object.values(data || {})
  return entries.sort((a, b) => Number(b.invoiceId) - Number(a.invoiceId))
}

const formatCurrency = (value: number) =>
  new Intl.NumberFormat('en-CA', { style: 'currency', currency: 'CAD' }).format(value || 0)

const formatInvoiceStatus = (status?: string) => {
  if (status === 'printed') return 'Printed'
  if (status === 'cancelled') return 'Cancelled'
  if (status === 'saved') return 'Saved'
  return 'Draft'
}

const getSeenOrderNotificationKeys = () => {
  try {
    return new Set<string>(JSON.parse(localStorage.getItem('seen-order-notifications') || '[]'))
  } catch {
    return new Set<string>()
  }
}

const saveSeenOrderNotificationKeys = (keys: Set<string>) => {
  localStorage.setItem('seen-order-notifications', JSON.stringify([...keys]))
}

const getOrderNotificationKey = (order: any) =>
  `${order.id}:ready=${order.status === 'READY' && order.invoiceState !== 'generated' && order.invoiceState !== 'stale'}:${order.invoiceState}:${order.status}:${order.unavailable}:${order.shorted}:${order.completed}/${order.total}`

const orderNeedsOverviewNotification = (order: any) =>
  (order.status === 'READY' && order.invoiceState !== 'generated' && order.invoiceState !== 'stale') ||
  order.invoiceState === 'available' ||
  order.invoiceState === 'stale' ||
  order.unavailable > 0 ||
  order.shorted > 0

const normalizeOrders = (data: any) => {
  const entries = Array.isArray(data)
    ? data
    : Object.entries(data || {}).map(([id, order]: [string, any]) => ({ ...order, orderId: id }))

  return entries.map((order: any) => {
    const items = order.items || []
    const completed = items.filter(isTerminalItem).length
    const unavailable = items.filter(isUnavailableItem).length
    const shorted = items.filter(isShortedItem).length
    const waitingOn = items
      .filter((item: any) => !isTerminalItem(item))
      .map((item: any) => formatDepartment(item.department))
      .filter(Boolean)
      .filter((department: string, index: number, departments: string[]) => departments.indexOf(department) === index)
      .join(', ')
    const isReady = isOrderReady(order)

    return {
      id: String(order.orderId || order.id || ''),
      code: order.customerCode || formatDeliveryWindow(order.deliveryWindow),
      customer: order.customer || 'Unknown Customer',
      status: formatStatus(order),
      waitingOn: waitingOn || '-',
      completed,
      total: items.length,
      unavailable,
      shorted,
      updated: 'Just now',
      invoiceState: getInvoiceState(order, isReady),
    }
  })
}

function DashboardApp() {
  const [orders, setOrders] = useState<any[]>([])
  const [selectedOrderId, setSelectedOrderId] = useState<string | null>(null)
  const [liveOrder, setLiveOrder] = useState<any>(null)
  const [isLoadingOrder, setIsLoadingOrder] = useState(false)
  const [isSidebarCollapsed, setIsSidebarCollapsed] = useState(false)
  const [detailPanelWidth, setDetailPanelWidth] = useState(680)
  const [currentPage, setCurrentPage] = useState(1)
  const [activePage, setActivePage] = useState<'overview' | 'invoiceDrafts'>('overview')
  const [invoiceDrafts, setInvoiceDrafts] = useState<InvoiceDraft[]>([])
  const [seenOrderNotificationKeys, setSeenOrderNotificationKeys] = useState<Set<string>>(() => getSeenOrderNotificationKeys())
  const invoicePopupRef = useRef<Window | null>(null)
  const invoicePopupOrderIdRef = useRef<string | null>(null)
  const pageSize = 10

  const loadOrders = async () => {
    try {
      setOrders(normalizeOrders(await fetchJson('http://127.0.0.1:8000/api/v1/orders')))
    } catch (err) {
      console.error('Failed to fetch orders:', err)
    }
  }

  const loadInvoiceDrafts = async () => {
    try {
      setInvoiceDrafts(normalizeInvoiceDrafts(await getInvoiceDrafts()))
    } catch (err) {
      console.error('Failed to fetch invoice drafts:', err)
    }
  }

  const loadOrder = async (orderId: string) => {
    setSelectedOrderId(orderId)
    const orderRow = orders.find((order) => order.id === orderId)
    if (orderRow && orderNeedsOverviewNotification(orderRow)) {
      setSeenOrderNotificationKeys((currentKeys) => {
        const nextKeys = new Set(currentKeys)
        nextKeys.add(getOrderNotificationKey(orderRow))
        saveSeenOrderNotificationKeys(nextKeys)
        return nextKeys
      })
    }
    setIsLoadingOrder(true)
    try {
      setLiveOrder(await fetchJson(`http://127.0.0.1:8000/api/v1/orders/${orderId}`))
    } catch (err) {
      console.error('Failed to load order:', err)
      setLiveOrder(null)
    } finally {
      setIsLoadingOrder(false)
    }
  }

  const generateInvoice = async (orderId: string) => {
    const invoice = await generateInvoiceDraft(orderId)
    const staleNotice = localStorage.getItem('invoice-source-order-updated')
    if (staleNotice) {
      try {
        const parsed = JSON.parse(staleNotice)
        if (String(parsed?.orderId) === String(orderId)) {
          localStorage.removeItem('invoice-source-order-updated')
        }
      } catch {
        localStorage.removeItem('invoice-source-order-updated')
      }
    }
    await Promise.all([loadOrder(orderId), loadOrders(), loadInvoiceDrafts()])
    return invoice
  }

  const openInvoiceEditor = (orderId: string) => {
    const popup = window.open(
      '',
      'invoiceEditWindow',
      'popup=yes,width=1568,height=990,left=120,top=80,resizable=yes,scrollbars=yes',
    )

    if (!popup) {
      alert('Popup blocked. Please allow popups for this app.')
      return
    }

    invoicePopupRef.current = popup
    invoicePopupOrderIdRef.current = orderId

    popup.document.write(`
      <html>
        <head><title>Invoice Detail</title></head>
        <body style="font-family: Segoe UI, Arial, sans-serif; padding: 24px;">Generating invoice draft...</body>
      </html>
    `)

    generateInvoice(orderId)
      .then((invoice) => {
        popup.location.href = `${window.location.origin}/invoice-drafts/${invoice.invoiceId}/edit`
      })
      .catch((err) => {
        console.error('Failed to generate invoice:', err)
        popup.document.body.innerHTML = 'Unable to generate invoice draft. Please close this window and try again.'
      })
  }

  useEffect(() => {
    loadOrders()
    loadInvoiceDrafts()
  }, [])

  useEffect(() => {
    const onStorage = (event: StorageEvent) => {
      if (event.key === 'invoice-status-updated') {
        loadInvoiceDrafts()
      }
    }
    window.addEventListener('storage', onStorage)
    return () => window.removeEventListener('storage', onStorage)
  }, [])

  useEffect(() => {
    setCurrentPage(1)
  }, [orders.length])

  useEffect(() => {
    const ws = new WebSocket('ws://127.0.0.1:8000/api/v1/orders/ws')
    ws.onopen = () => console.log('React connected to WebSocket')
    ws.onmessage = (event) => {
      const data = JSON.parse(event.data)
      if (data.event === 'ITEMS_BATCH_PATCHED' && data.orderId) {
        const trackedPopupMatchesOrder = invoicePopupOrderIdRef.current === String(data.orderId)
        const popupToClose = trackedPopupMatchesOrder && invoicePopupRef.current && !invoicePopupRef.current.closed
          ? invoicePopupRef.current
          : null

        if (popupToClose) {
          console.info(`Closing invoice popup because order ${data.orderId} was updated`)
          try {
            popupToClose.document.body.innerHTML =
              '<div style="font-family: Tahoma, Arial, sans-serif; padding: 32px; color: #9b0000; font-size: 18px;">This invoice draft was closed because the source order changed. Reopen it from the wholesale dashboard to update the draft.</div>'
          } catch {
            // Cross-document access can fail during navigation; closing is still the important action.
          }
          popupToClose.close()
          invoicePopupRef.current = null
          invoicePopupOrderIdRef.current = null
        }

        const staleNotice = JSON.stringify({ orderId: String(data.orderId), updatedAt: Date.now() })
        localStorage.setItem('invoice-source-order-updated', staleNotice)
        try {
          new BroadcastChannel('invoice-source-order-updates').postMessage(staleNotice)
        } catch (err) {
          console.error('Failed to broadcast invoice stale notice:', err)
        }
      }
      if (data.event === 'ITEMS_BATCH_PATCHED' && data.orderId === selectedOrderId) {
        setLiveOrder((prevOrder: any) => {
          if (data.order) return data.order
          if (!prevOrder) return prevOrder
          const updatesMap: any = {}
          data.updatedItems.forEach((item: any) => {
            updatesMap[item.productCode] = item
          })
          return {
            ...prevOrder,
            items: prevOrder.items.map((item: any) => updatesMap[item.productCode] || item),
          }
        })
      }
      if (data.event === 'ITEMS_BATCH_PATCHED') {
        loadOrders()
        loadInvoiceDrafts()
      }
    }
    return () => ws.close()
  }, [selectedOrderId])

  const displayOrders = useMemo(() => {
    if (!liveOrder) return orders

    const totalItems = liveOrder.items?.length || 0
    const completedItems = liveOrder.items?.filter(isTerminalItem).length || 0
    const unavailableItems = liveOrder.items?.filter(isUnavailableItem).length || 0
    const isReady = isOrderReady(liveOrder)
    const waitingDepts = [
      ...new Set(
        liveOrder.items
          ?.filter((item: any) => !isTerminalItem(item))
          .map((item: any) => formatDepartment(item.department)) || [],
      ),
    ]

    const selectedRow = {
      id: String(liveOrder.orderId || selectedOrderId || ''),
      code: liveOrder.customerCode || formatDeliveryWindow(liveOrder.deliveryWindow),
      customer: liveOrder.customer || 'Unknown Customer',
      status: formatStatus(liveOrder),
      waitingOn: waitingDepts.length > 0 ? waitingDepts.join(', ') : '-',
      completed: completedItems,
      total: totalItems,
      unavailable: unavailableItems,
      updated: 'Just now',
      invoiceState: getInvoiceState(liveOrder, isReady),
    }

    return orders.map((order) => (order.id === selectedRow.id ? selectedRow : order))
  }, [liveOrder, orders, selectedOrderId])

  const isOrderFullyProcessed = isOrderReady(liveOrder)
  const showOrderPanel = Boolean(liveOrder || isLoadingOrder)
  const readyOrderCount = orders.filter((order) => order.status === 'READY').length
  const waitingOrderCount = orders.filter((order) => order.status !== 'READY').length
  const invoiceDraftCount = orders.filter((order) => order.invoiceState === 'generated' || order.invoiceState === 'stale').length
  const invoiceBadgeCount = invoiceDrafts.filter((invoice) => invoice.status !== 'printed').length
  const overviewNotificationCount = orders.filter(
    (order) => orderNeedsOverviewNotification(order) && !seenOrderNotificationKeys.has(getOrderNotificationKey(order)),
  ).length
  const totalOrderCount = orders.length
  const coalHarbourOrderCount = 5
  const openOrderCount = totalOrderCount + coalHarbourOrderCount
  const pageCount = Math.max(1, Math.ceil(displayOrders.length / pageSize))
  const safeCurrentPage = Math.min(currentPage, pageCount)
  const firstVisibleOrder = displayOrders.length > 0 ? (safeCurrentPage - 1) * pageSize + 1 : 0
  const lastVisibleOrder = Math.min(safeCurrentPage * pageSize, displayOrders.length)
  const paginatedOrders = displayOrders.slice((safeCurrentPage - 1) * pageSize, safeCurrentPage * pageSize)
  const liveInvoiceState = getInvoiceState(liveOrder, isOrderFullyProcessed)
  const liveInvoiceLabel = getInvoiceButtonLabel(liveInvoiceState)
  const liveInvoiceButtonClasses = !isOrderFullyProcessed
    ? 'bg-[#e6e8eb] text-gray-500 cursor-not-allowed border border-gray-300'
    : liveInvoiceState === 'stale'
      ? 'bg-[#fff7ed] hover:bg-[#ffedd5] text-[#c05600] border border-[#fed7aa] cursor-pointer'
      : liveInvoiceState === 'generated'
        ? 'bg-white hover:bg-gray-50 text-gray-900 border border-gray-200 cursor-pointer'
        : 'bg-[#006837] hover:bg-[#005a30] text-white cursor-pointer'
  const liveInvoiceHelpText = liveInvoiceState === 'stale'
    ? 'The order changed after this draft was created. Update it before reviewing.'
    : liveInvoiceState === 'generated'
      ? 'Open the existing invoice draft for review or edits.'
      : 'The draft includes available items only.'

  const printInvoiceDraft = async (invoiceId: string | number) => {
    try {
      await markInvoicePrinted(String(invoiceId))
      await loadInvoiceDrafts()
    } catch (err) {
      console.error('Failed to mark invoice printed:', err)
    }
  }

  return (
    <div className={`app-shell flex h-screen w-full overflow-hidden bg-[#fbfbfa] text-[#0b0f12] font-sans ${isSidebarCollapsed ? 'sidebar-collapsed' : ''}`}>
      <aside className="app-sidebar w-[220px] flex-shrink-0 bg-[#0b1210] text-white flex flex-col">
        <div className="px-6 pt-6 pb-3">
          <div className="sidebar-brand-row flex items-start justify-between gap-2">
            <div className="sidebar-brand-mark">
              <h1 className="text-[43px] leading-none font-serif italic text-[#ff2a30] tracking-tight">Cioffi's</h1>
              <div className="text-[15px] tracking-[0.34em] font-bold mt-3 uppercase">Wholesale</div>
            </div>
            <button
              className="sidebar-collapse-button h-8 w-8 rounded-md border border-white/10 text-gray-300 hover:text-white hover:bg-white/5 flex items-center justify-center"
              onClick={() => setIsSidebarCollapsed((value) => !value)}
              aria-label={isSidebarCollapsed ? 'Expand sidebar' : 'Collapse sidebar'}
            >
              {isSidebarCollapsed ? <ChevronsRight size={16} /> : <ChevronsLeft size={16} />}
            </button>
          </div>
          <div className="sidebar-brand-rule flex h-1 w-[138px] mt-3 overflow-hidden">
            <div className="flex-1 bg-[#00843d]" />
            <div className="flex-1 bg-white" />
            <div className="flex-1 bg-[#ed1c24]" />
          </div>
        </div>

        <div className="px-7 py-6">
          <p className="text-[#9ba8a2] text-[11px] font-bold tracking-wider mb-3">AREAS ASSIGNED</p>
          <div className="flex justify-between items-center">
            <span className="font-semibold text-sm leading-tight">Gastown<br />Coal Harbour</span>
            <ChevronDown size={15} className="text-[#9ba8a2]" />
          </div>
          <p className="text-[#9ba8a2] text-xs mt-3">2 of 12 areas</p>
        </div>

        <nav className="flex-1 px-4 py-2 space-y-2">
          {[
            ['Overview', LayoutGrid, 'overview', overviewNotificationCount],
            ['Orders', ClipboardList, 'overview', 0],
            ['Invoice Drafts', FileText, 'invoiceDrafts', invoiceBadgeCount],
            ['Customers', Users, 'overview', 0],
            ['Reports', BarChart, 'overview', 0],
            ['Settings', Settings, 'overview', 0],
          ].map(([label, Icon, page, badgeCount]: any) => {
            const active = activePage === page && (label === 'Overview' || label === 'Invoice Drafts')
            return (
            <button
              type="button"
              key={label}
              onClick={() => setActivePage(page)}
              className={`w-full flex items-center gap-3 px-4 py-3 rounded-md text-sm font-medium transition-colors ${
                active ? 'bg-[#006837] text-white' : 'text-gray-300 hover:text-white hover:bg-white/5'
              }`}
            >
              <Icon size={18} />
              <span className="flex-1 text-left">{label}</span>
              {badgeCount > 0 && !active && <span className="sidebar-number-badge">{badgeCount}</span>}
            </button>
          )})}
        </nav>

        <div className="p-4 mb-2">
          <a href="#" className="flex items-center gap-3 text-gray-200 px-3 py-3 mb-3 border-t border-white/10 hover:text-white">
            <HelpCircle size={18} />
            <span className="font-medium text-sm">Help & Support</span>
          </a>
          <div className="flex items-center gap-3 px-2 py-2 rounded-md hover:bg-white/5">
            <div className="w-9 h-9 rounded-full bg-[#006837] flex items-center justify-center text-xs font-bold">AR</div>
            <div className="flex-1">
              <p className="text-sm font-semibold">Alex Robert</p>
              <p className="text-[#9ba8a2] text-[11px]">Wholesale Team</p>
            </div>
            <ChevronDown size={15} className="text-[#9ba8a2]" />
          </div>
        </div>
      </aside>

      <div className="app-content flex-1 flex flex-col overflow-hidden bg-[#fbfbfa]">
        <header className="app-topbar h-[70px] flex-shrink-0 border-b border-[#dadde1] bg-white flex items-center justify-between px-7">
          <div className="topbar-search relative w-[455px]">
            <Search className="absolute left-4 top-1/2 -translate-y-1/2 text-gray-500" size={18} />
            <input
              type="text"
              placeholder="Search orders, customers, products..."
              className="w-full h-10 pl-11 pr-4 bg-white border border-[#d6d9dd] rounded-md text-sm focus:outline-none focus:ring-2 focus:ring-[#006837]/15 focus:border-[#006837]"
            />
          </div>

          <div className="topbar-actions flex items-center gap-6">
            <button className="switch-area-button flex items-center gap-3 text-sm font-bold">
              <LayoutGrid size={21} />
              <span>Switch area</span>
              <ChevronDown size={15} className="text-gray-500" />
            </button>
            <button className="area-pill text-left border border-[#d6d9dd] rounded-md bg-white px-4 py-2 min-w-[226px] hover:bg-gray-50">
              <div className="text-[11px] font-bold text-gray-700 uppercase leading-none mb-2">2 areas assigned</div>
              <div className="area-pill-value flex items-center gap-3">
                <span>Gastown</span><span className="font-black">-</span><span>Coal Harbour</span>
                <ChevronDown size={15} className="text-gray-500 ml-auto" />
              </div>
            </button>
            <button className="notification-button relative p-2 text-gray-900 rounded-full hover:bg-gray-50">
              <Bell size={21} />
            </button>
            <div className="user-chip flex items-center gap-3">
              <div className="w-9 h-9 rounded-full bg-[#006837] text-white flex items-center justify-center text-sm font-bold">AR</div>
              <span className="text-sm font-bold">Alex Robert</span>
              <ChevronDown size={15} className="text-gray-500" />
            </div>
          </div>
        </header>

        <main className="dashboard-main flex-1 overflow-y-auto px-7 py-6 w-full">
          {activePage === 'invoiceDrafts' ? (
            <div className="invoice-drafts-page">
              <div className="flex items-start justify-between mb-7">
                <div className="flex items-center gap-5">
                  <div className="w-12 h-12 rounded-xl bg-[#efe9ff] text-[#6f43d6] flex items-center justify-center">
                    <FileText size={27} />
                  </div>
                  <div>
                    <h2 className="text-[28px] font-bold text-gray-950">Invoice Drafts</h2>
                    <p className="text-sm text-gray-500 mt-1">Review, edit, and manage invoice drafts generated from ready orders.</p>
                  </div>
                </div>
                <button
                  type="button"
                  className="h-10 px-5 rounded-md bg-[#006837] text-white text-sm font-bold flex items-center gap-2 hover:bg-[#005a30]"
                  onClick={() => setActivePage('overview')}
                >
                  <Plus size={17} />
                  Generate Invoice
                </button>
              </div>

              <div className="bg-white border border-[#e2e4e7] rounded-md p-5 mb-7">
                <div className="grid grid-cols-[minmax(280px,1.15fr)_184px_284px_1fr] gap-8 items-end">
                  <label className="block">
                    <span className="text-xs font-bold text-gray-800 mb-2 block">Search</span>
                    <span className="relative block">
                      <input className="w-full h-10 border border-[#d8dce2] rounded-md pl-4 pr-10 text-sm" placeholder="Search by invoice number, customer..." />
                      <Search className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-500" size={17} />
                    </span>
                  </label>
                  <label className="block">
                    <span className="text-xs font-bold text-gray-800 mb-2 block">Status</span>
                    <button type="button" className="w-full h-10 border border-[#d8dce2] bg-white rounded-md px-4 text-sm flex items-center justify-between">
                      All Statuses <ChevronDown size={15} />
                    </button>
                  </label>
                  <label className="block">
                    <span className="text-xs font-bold text-gray-800 mb-2 block">Date Range</span>
                    <button type="button" className="w-full h-10 border border-[#d8dce2] bg-white rounded-md px-4 text-sm flex items-center justify-between">
                      <span>05/01/2025</span>
                      <span>→</span>
                      <span>05/21/2025</span>
                    </button>
                  </label>
                  <button
                    type="button"
                    className="justify-self-end h-10 px-4 rounded-md border border-[#d8dce2] bg-white text-sm font-bold flex items-center gap-3 hover:bg-gray-50"
                    onClick={() => {
                      loadInvoiceDrafts()
                      loadOrders()
                    }}
                  >
                    <RefreshCw size={15} />
                    Refresh
                  </button>
                </div>
              </div>

              <div className="area-tabs invoice-area-tabs mb-4">
                <button className="area-tab area-tab-active">
                  <span className="area-tab-name">Gastown</span>
                  <span className="area-tab-count">({invoiceDrafts.length})</span>
                  {invoiceBadgeCount > 0 && <span className="area-number-badge">{invoiceBadgeCount}</span>}
                </button>
                <button className="area-tab">
                  <span className="area-tab-name">Coal Harbour</span>
                  <span className="area-tab-count">(5)</span>
                </button>
              </div>

              <div className="orders-table-wrap invoice-drafts-table-wrap w-full bg-white border border-[#e2e4e7] rounded-md">
                <table className="w-full text-left text-sm">
                  <thead className="text-[11px] uppercase text-gray-500 font-semibold border-b border-gray-200 bg-white">
                    <tr>
                      <th className="py-3 pl-4 font-semibold"><SortLabel>Invoice Number</SortLabel></th>
                      <th className="py-3 font-semibold"><SortLabel>Customer</SortLabel></th>
                      <th className="py-3 font-semibold"><SortLabel>Source Order</SortLabel></th>
                      <th className="py-3 font-semibold"><SortLabel>Invoice Date</SortLabel></th>
                      <th className="py-3 font-semibold"><SortLabel>Status</SortLabel></th>
                      <th className="py-3 font-semibold"><SortLabel>Transaction Total</SortLabel></th>
                      <th className="py-3 font-semibold"><SortLabel>Last Updated</SortLabel></th>
                      <th className="py-3 pr-4 font-semibold">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-gray-100">
                    {invoiceDrafts.slice(0, 10).map((invoice) => {
                      const statusLabel = formatInvoiceStatus(invoice.status)
                      const statusClass = invoice.status === 'printed'
                        ? 'bg-[#eff8ef] text-[#006837] border-[#cfe6d2]'
                        : invoice.status === 'cancelled'
                          ? 'bg-[#fff1f1] text-[#dc2626] border-[#fecaca]'
                          : 'bg-[#eef4ff] text-[#1d4ed8] border-[#dbe7ff]'

                      return (
                        <tr key={String(invoice.invoiceId)} className="hover:bg-gray-50/70">
                          <td className="py-3 pl-4 pr-4 font-bold text-[#006837]">{invoice.invoiceNumber}</td>
                          <td className="py-3 pr-4 font-semibold text-gray-900">{invoice.customer}</td>
                          <td className="py-3 pr-4 text-gray-900">{invoice.sourceOrderId}</td>
                          <td className="py-3 pr-4 text-gray-900">{invoice.invoiceDate}</td>
                          <td className="py-3 pr-4">
                            <span className={`px-3 py-1 rounded-full text-xs font-bold border ${statusClass}`}>{statusLabel}</span>
                          </td>
                          <td className="py-3 pr-4 font-semibold text-gray-900">{formatCurrency(invoice.grandTotal)}</td>
                          <td className="py-3 pr-4 text-gray-700">{invoice.invoiceDate} 10:32 AM</td>
                          <td className="py-3 pr-4">
                            <div className="flex items-center gap-2">
                              <button className="invoice-action-button" onClick={() => openInvoiceEditor(String(invoice.sourceOrderId))} aria-label="Edit invoice draft">
                                <Pencil size={15} />
                              </button>
                              <button className="invoice-action-button" onClick={() => openInvoiceEditor(String(invoice.sourceOrderId))} aria-label="View invoice draft">
                                <Eye size={15} />
                              </button>
                              <button className="invoice-action-button" onClick={() => printInvoiceDraft(invoice.invoiceId)} aria-label="Print invoice draft">
                                <Printer size={15} />
                              </button>
                              <button className="invoice-action-button" aria-label="More actions">
                                <MoreHorizontal size={16} />
                              </button>
                            </div>
                          </td>
                        </tr>
                      )
                    })}
                  </tbody>
                </table>
              </div>

              <div className="pagination-row flex items-center justify-between pt-3 text-xs text-gray-600">
                <span>Showing {invoiceDrafts.length ? 1 : 0} to {Math.min(10, invoiceDrafts.length)} of {invoiceDrafts.length} results</span>
                <div className="flex items-center gap-3">
                  <button className="h-8 px-4 rounded border border-gray-200 bg-white text-gray-400">Previous</button>
                  <button className="h-8 w-8 rounded border bg-[#006837] text-white border-[#006837] font-bold">1</button>
                  <button className="h-8 w-8 rounded border border-gray-200 bg-white font-bold">2</button>
                  <button className="h-8 w-8 rounded border border-gray-200 bg-white font-bold">3</button>
                  <button className="h-8 px-4 rounded border border-gray-200 bg-white font-bold">Next</button>
                </div>
                <button className="h-8 px-3 rounded border border-gray-200 bg-white font-bold flex items-center gap-3">10 / page <ChevronDown size={14} /></button>
              </div>
            </div>
          ) : (
          <>
          <div className="mb-6">
            <h2 className="text-[23px] font-bold text-gray-950">Good morning, Alex.</h2>
            <p className="text-sm text-gray-500 mt-1">Here's what's happening in your areas today.</p>
          </div>

          <div className="stats-grid grid grid-cols-4 gap-4 mb-5">
            {[
              ['READY FOR INVOICING', String(readyOrderCount), 'Orders ready for invoice drafts', ClipboardCheck, 'text-[#006837]', 'bg-[#eef7ef]'],
              ['MY OPEN ORDERS', String(openOrderCount), 'All active orders in Gastown & Coal Harbour', ClipboardList, 'text-[#1f4f85]', 'bg-[#eef3fb]'],
              ['WAITING ON DEPARTMENTS', String(waitingOrderCount), 'Still being prepared', Clock, 'text-[#ff8a21]', 'bg-[#fff4e8]'],
              ['INVOICE DRAFTS TODAY', String(invoiceDraftCount), 'Created today', FileText, 'text-[#8b3fd1]', 'bg-[#f5edff]'],
            ].map(([label, value, help, Icon, color, bg]: any) => (
              <div key={label} className="bg-white rounded-md border border-[#dfe2e5] p-5 min-h-[150px]">
                <div className="flex items-center gap-4 mb-3">
                  <div className={`w-10 h-10 rounded-full ${bg} ${color} flex items-center justify-center flex-shrink-0`}>
                    <Icon size={20} />
                  </div>
                  <h3 className="text-[11px] font-bold text-gray-950 uppercase leading-tight">{label}</h3>
                </div>
                <p className={`text-[34px] leading-none font-bold mb-2 ${label === 'READY FOR INVOICING' ? 'text-[#006837]' : 'text-gray-950'}`}>{value}</p>
                <p className="text-[11px] text-gray-500 leading-relaxed">{help}</p>
              </div>
            ))}
          </div>

          <div className="filters-section mb-4">
            <div className="filters-row flex items-center justify-between mb-5">
              <div className="filter-buttons flex gap-3">
                {['Status', 'Waiting on', 'Department', 'Customer'].map((filter) => (
                  <button key={filter} className="flex items-center gap-3 border border-[#dfe2e5] bg-white rounded-md px-4 h-9 text-xs font-bold hover:bg-gray-50">
                    {filter}: All <ChevronDown size={14} className="text-gray-400" />
                  </button>
                ))}
                <button className="flex items-center gap-3 border border-[#dfe2e5] bg-white rounded-md px-4 h-9 text-xs font-bold hover:bg-gray-50">
                  More filters <ChevronDown size={14} className="text-gray-400" />
                </button>
              </div>
              <button className="flex items-center gap-3 text-sm font-medium text-gray-500 hover:text-gray-900">
                <RefreshCw size={14} /> Clear filters
              </button>
            </div>
            <div className="area-tabs">
              <button className="area-tab area-tab-active">
                <span className="area-tab-name">Gastown</span>
                <span className="area-tab-count">({totalOrderCount})</span>
              </button>
              <button className="area-tab">
                <span className="area-tab-name">Coal Harbour</span>
                <span className="area-tab-count">({coalHarbourOrderCount})</span>
              </button>
            </div>
          </div>

          <div className="orders-table-wrap w-full bg-white border border-[#e2e4e7]">
            <table className="w-full text-left text-sm">
              <thead className="text-[11px] uppercase text-gray-500 font-semibold border-b border-gray-200 bg-white">
                <tr>
                  <th className="py-3 pl-4 font-semibold"><SortLabel>Order</SortLabel></th>
                  <th className="py-3 font-semibold"><SortLabel>Customer</SortLabel></th>
                  <th className="py-3 font-semibold"><SortLabel>Status</SortLabel></th>
                  <th className="py-3 font-semibold"><SortLabel>Waiting On</SortLabel></th>
                  <th className="py-3 font-semibold"><SortLabel>Progress</SortLabel></th>
                  <th className="py-3 font-semibold"><SortLabel>Updated</SortLabel></th>
                  <th className="py-3 pr-4 font-semibold text-right"><SortLabel align="right">Invoice</SortLabel></th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100">
                {paginatedOrders.map((order) => {
                  const isReady = order.status === 'READY'
                  const progressPercent = order.total > 0 ? (order.completed / order.total) * 100 : 0
                  const isSelected = selectedOrderId === order.id
                  const isUnreadNotification = orderNeedsOverviewNotification(order) && !seenOrderNotificationKeys.has(getOrderNotificationKey(order))
                  const invoiceState = order.invoiceState || (isReady ? 'available' : 'none')
                  const invoiceLabel = getInvoiceButtonLabel(invoiceState)
                  const canUseInvoiceAction = invoiceState !== 'none'

                  return (
                    <tr
                      key={order.id}
                      onClick={() => loadOrder(order.id)}
                      className={`order-table-row cursor-pointer transition-colors ${isUnreadNotification && !isSelected ? 'unread-order-row' : 'viewed-order-row'} ${isSelected ? 'selected-order-row' : ''}`}
                    >
                      <td className="py-3 pl-4 pr-4">
                        <div className="flex items-start gap-2">
                          {isUnreadNotification && <span className="order-attention-dot" aria-hidden="true" />}
                          <div>
                            <div className="font-bold text-gray-900">#{order.id}</div>
                            {order.code && <div className="text-xs text-gray-500 mt-0.5">{order.code}</div>}
                          </div>
                        </div>
                      </td>
                      <td className="py-3 pr-4 font-semibold text-gray-900">{order.customer}</td>
                      <td className="py-3 pr-4">
                        <span className={`px-2 py-0.5 rounded text-[10px] font-bold border tracking-wide ${isReady ? 'bg-[#eff8ef] text-[#006837] border-[#cfe6d2]' : 'bg-[#fff8ef] text-[#d06b13] border-[#f3d9ba]'}`}>
                          {order.status}
                        </span>
                      </td>
                      <td className="py-3 pr-4 text-gray-600 font-medium">{order.waitingOn}</td>
                      <td className="py-3 pr-4">
                        <div className="flex items-center gap-3">
                          <div className="w-14 h-1.5 bg-gray-200 rounded-full overflow-hidden">
                            <div className={`h-full rounded-full ${isReady ? 'bg-[#006837]' : 'bg-[#ff8a21]'}`} style={{ width: `${progressPercent}%` }} />
                          </div>
                          <div>
                            <div className="text-xs font-bold text-gray-900">{order.completed} / {order.total}</div>
                            {order.unavailable > 0 && <div className="text-[11px] text-gray-500">{order.unavailable} unavailable</div>}
                            {order.shorted > 0 && <div className="text-[11px] text-gray-500">{order.shorted} shorted</div>}
                          </div>
                        </div>
                      </td>
                      <td className="py-3 pr-4 text-gray-500 text-sm">{order.updated}</td>
                      <td className="py-3 pr-4 text-right">
                        <button
                          disabled={!canUseInvoiceAction}
                          className={`min-w-[86px] px-4 py-1.5 rounded text-sm font-semibold transition-colors ${
                            invoiceState === 'generated'
                              ? 'bg-white text-gray-900 border border-gray-200 hover:bg-gray-50'
                              : invoiceState === 'stale'
                                ? 'bg-[#fff7ed] text-[#c05600] border border-[#fed7aa] hover:bg-[#ffedd5]'
                              : invoiceState === 'available'
                                ? 'bg-[#006837] text-white hover:bg-[#005a30]'
                                : 'bg-[#e6e8eb] text-gray-500 border border-gray-300 cursor-not-allowed'
                          }`}
                          onClick={(event) => {
                            event.stopPropagation()
                            if (!canUseInvoiceAction) return
                            openInvoiceEditor(order.id)
                          }}
                        >
                          {invoiceLabel}
                        </button>
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>

          <div className="pagination-row flex items-center justify-between pt-3 text-xs text-gray-600">
            <span>Showing {firstVisibleOrder}-{lastVisibleOrder} of {displayOrders.length} orders (Gastown)</span>
            <div className="flex items-center gap-3">
              <button
                className="h-8 w-8 rounded border border-gray-200 bg-white flex items-center justify-center text-gray-400 disabled:opacity-40"
                disabled={safeCurrentPage === 1}
                onClick={() => setCurrentPage((page) => Math.max(1, page - 1))}
              >
                <ChevronLeft size={15} />
              </button>
              {Array.from({ length: pageCount }, (_, index) => index + 1).map((page) => (
                <button
                  key={page}
                  className={`h-8 w-8 rounded border font-bold ${
                    safeCurrentPage === page
                      ? 'bg-[#006837] text-white border-[#006837]'
                      : 'bg-white text-gray-700 border-gray-200'
                  }`}
                  onClick={() => setCurrentPage(page)}
                >
                  {page}
                </button>
              ))}
              <button
                className="h-8 w-8 rounded border border-gray-200 bg-white flex items-center justify-center text-gray-700 disabled:opacity-40"
                disabled={safeCurrentPage === pageCount}
                onClick={() => setCurrentPage((page) => Math.min(pageCount, page + 1))}
              >
                <ChevronRight size={15} />
              </button>
            </div>
            <button className="h-8 px-3 rounded border border-gray-200 bg-white font-bold flex items-center gap-3">{pageSize} per page <ChevronDown size={14} /></button>
          </div>
          </>
          )}
        </main>
      </div>

      {showOrderPanel && (
        <aside
          className="order-detail-panel w-[400px] flex-shrink-0 bg-white border-l border-[#d8dbe0] overflow-y-auto"
          style={{ width: `min(${detailPanelWidth}px, calc(100vw - 76px))` }}
        >
          <div
            className="order-panel-resizer"
            onPointerDown={(event) => {
              event.currentTarget.setPointerCapture(event.pointerId)
              const startX = event.clientX
              const startWidth = detailPanelWidth

              const onMove = (moveEvent: PointerEvent) => {
                const nextWidth = Math.min(860, Math.max(520, startWidth + startX - moveEvent.clientX))
                setDetailPanelWidth(nextWidth)
              }

              const onUp = () => {
                window.removeEventListener('pointermove', onMove)
                window.removeEventListener('pointerup', onUp)
              }

              window.addEventListener('pointermove', onMove)
              window.addEventListener('pointerup', onUp)
            }}
            role="separator"
            aria-orientation="vertical"
            aria-label="Resize order panel"
          />
          {liveOrder ? (
            <div className="order-detail-inner p-8">
              <div className="flex justify-between items-start mb-6">
                <div className="flex items-center gap-3">
                  <h2 className="text-[23px] font-bold text-gray-950">Order #{liveOrder.orderId || selectedOrderId}</h2>
                  <span className={`text-[10px] font-bold px-2 py-1 rounded border ${isOrderFullyProcessed ? 'bg-[#eff8ef] text-[#006837] border-[#cfe6d2]' : 'bg-[#fff8ef] text-[#d06b13] border-[#f3d9ba]'}`}>
                    {isOrderFullyProcessed ? 'READY' : 'WAITING'}
                  </span>
                </div>
                <button
                  className="text-gray-900 hover:text-gray-600"
                  onClick={() => {
                    setLiveOrder(null)
                    setSelectedOrderId(null)
                  }}
                  aria-label="Close order panel"
                >
                  <X size={22} />
                </button>
              </div>

              <div className="flex items-center gap-4 mb-4">
                <div className="w-10 h-10 bg-black text-white rounded-md flex items-center justify-center text-lg font-bold">
                  {getInitials(liveOrder.customer)}
                </div>
                <div>
                  <h3 className="font-bold text-gray-900 leading-tight">{liveOrder.customer || 'Unknown Customer'}</h3>
                  <p className="text-sm text-gray-500">{formatDeliveryWindow(liveOrder.deliveryWindow) || 'Delivery window not set'}</p>
                </div>
              </div>

              <button className="flex items-center justify-center w-full gap-2 border border-gray-200 rounded py-2 text-sm font-bold text-gray-700 hover:bg-gray-50 mb-7">
                Customer details <ExternalLink size={16} className="text-gray-400" />
              </button>

              <div className="mb-7 text-sm">
                <h4 className="text-xs font-bold text-gray-950 uppercase mb-4 border-b border-gray-100 pb-2">Order Summary</h4>
                <div className="flex justify-between mb-3">
                  <span className="text-gray-600 font-medium">Ordered items</span>
                  <span className="font-bold text-gray-900">{liveOrder.items?.length || 0}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-gray-600 font-medium">Unavailable items</span>
                  <span className="font-bold text-red-600">{liveOrder.items?.filter(isUnavailableItem).length || 0}</span>
                </div>
              </div>

              {isOrderFullyProcessed && (
                <div className="bg-[#f7fbf6] border border-[#cfe6d2] rounded p-4 mb-7 flex gap-3 items-start">
                  <CheckCircle2 className="text-[#006837] mt-0.5" size={20} />
                  <div>
                    <h4 className="font-bold text-[#006837] text-sm">Ready for invoicing.</h4>
                    <p className="text-xs text-[#1d5132] mt-1">Unavailable items will be excluded from the invoice draft.</p>
                  </div>
                </div>
              )}

              <div className="mb-7">
                <h4 className="text-xs font-bold text-gray-950 uppercase mb-4 border-b border-gray-100 pb-2">Items ({liveOrder.items?.length || 0})</h4>
                <div className="grid grid-cols-12 text-[10px] font-bold text-gray-500 uppercase mb-3">
                  <div className="col-span-4">Product</div>
                  <div className="col-span-2">Dept.</div>
                  <div className="col-span-2">Ordered</div>
                  <div className="col-span-2">Actual</div>
                  <div className="col-span-2 text-right">Status</div>
                </div>
                <div className="space-y-3 mb-6">
                  {liveOrder.items?.map((item: any) => {
                    let statusText = 'WAITING'
                    let statusClasses = 'bg-gray-100 text-gray-600 border-gray-200'

                    if (isTerminalItem(item)) {
                      statusText = isUnavailableItem(item) ? 'UNAVAILABLE' : 'DONE'
                      statusClasses = !isUnavailableItem(item)
                        ? 'bg-[#eff8ef] text-[#006837] border-[#cfe6d2]'
                        : 'bg-[#fff1f1] text-[#dc2626] border-[#fecaca]'
                    }

                    return (
                      <div key={item.productCode} className="grid grid-cols-12 items-center text-xs">
                        <div className="col-span-4 font-bold text-gray-900 pr-2 truncate" title={item.description}>{item.description}</div>
                        <div className="col-span-2 text-gray-500">{formatDepartment(item.department)}</div>
                        <div className="col-span-2 font-semibold text-gray-900">{item.orderedQuantity ?? item.actualQuantity} {item.unit}</div>
                        <div className="col-span-2 font-semibold text-gray-900">{item.actualQuantity ?? '-'} {item.actualQuantity == null ? '' : item.unit}</div>
                        <div className="col-span-2 flex justify-end">
                          <span className={`px-2 py-0.5 rounded text-[10px] font-bold border ${statusClasses}`}>{statusText}</span>
                        </div>
                      </div>
                    )
                  })}
                </div>
              </div>

              <div className="mb-10">
                <button
                  disabled={!isOrderFullyProcessed}
                  className={`w-full font-bold py-3.5 rounded flex items-center justify-center gap-3 shadow-sm transition-colors ${liveInvoiceButtonClasses}`}
                  onClick={() => {
                    if (!liveOrder?.orderId || !isOrderFullyProcessed) return
                    openInvoiceEditor(String(liveOrder.orderId))
                  }}
                >
                  <FileCheck2 size={19} />
                  {liveInvoiceLabel} Invoice Draft
                </button>
                <p className="text-center text-[11px] text-gray-500 mt-3">{liveInvoiceHelpText}</p>
              </div>

              <div>
                <div className="flex items-center justify-between border-b border-gray-100 pb-2 mb-4">
                  <h4 className="text-xs font-bold text-gray-950 uppercase">Activity</h4>
                  <button className="text-xs font-medium text-[#005eb8]">View all</button>
                </div>
                <div className="space-y-4">
                  {liveOrder.items?.filter(isTerminalItem).reverse().map((item: any, idx: number) => (
                    <div key={`activity-${item.productCode}-${idx}`} className="text-sm border-l-2 border-gray-100 ml-2 pl-4 py-1 relative">
                      <div className={`absolute w-2 h-2 rounded-full -left-[5px] top-2 ${isUnavailableItem(item) ? 'bg-red-600' : 'bg-green-600'}`} />
                      <p className="font-bold text-gray-900 text-xs">System marked {item.description} as {isUnavailableItem(item) ? 'unavailable' : 'done'}</p>
                      <p className="text-[11px] text-gray-500 mt-1">System - Updated</p>
                    </div>
                  ))}
                  <div className="text-sm border-l-2 border-gray-100 ml-2 pl-4 py-1 relative">
                    <div className="absolute w-2 h-2 bg-gray-400 rounded-full -left-[5px] top-2" />
                    <p className="font-bold text-gray-900 text-xs">Order received and opened</p>
                    <p className="text-[11px] text-gray-500 mt-1">System - 11:30 AM</p>
                  </div>
                </div>
              </div>
            </div>
          ) : (
            <div className="h-full flex items-center justify-center text-gray-400 text-sm">Loading order data...</div>
          )}
        </aside>
      )}
    </div>
  )
}

export default function App() {
  const invoiceEditorMatch = window.location.pathname.match(/^\/invoice-drafts\/([^/]+)\/edit\/?$/)

  if (invoiceEditorMatch) {
    return <InvoiceDraftEditorPage invoiceId={invoiceEditorMatch[1]} />
  }

  return <DashboardApp />
}
