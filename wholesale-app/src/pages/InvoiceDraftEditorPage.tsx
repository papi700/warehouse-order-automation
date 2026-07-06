import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { getInvoiceDraft, markInvoicePrinted, updateInvoiceDraft, type InvoiceDraft, type InvoiceItem } from '../api/invoices'

type Props = {
  invoiceId: string
}

const editableColumns = ['quantity', 'unitPrice'] as const

const toNumber = (value: string | number) => {
  const parsed = Number(value)
  return Number.isFinite(parsed) ? parsed : 0
}

const money = (value: number) => Math.round(value * 100) / 100

const formatMoney = (value: number) =>
  new Intl.NumberFormat('en-CA', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(value || 0)

const formatInvoiceDate = (date?: string) => {
  if (!date) return ''
  const [year, month, day] = date.split('-')
  if (!year || !month || !day) return date
  return `${month}/${day}/${year}  10:32:18:45`
}

const recalculateItem = (item: InvoiceItem): InvoiceItem => ({
  ...item,
  quantity: toNumber(item.quantity),
  unitPrice: toNumber(item.unitPrice),
  lineTotal: money(toNumber(item.quantity) * toNumber(item.unitPrice)),
})

const focusCell = (rowIndex: number, column: string) => {
  const input = document.querySelector<HTMLInputElement>(`[data-invoice-cell="${rowIndex}-${column}"]`)
  input?.focus()
}

const API_BASE_URL = 'http://127.0.0.1:8000/api/v1'

const parseStaleNotice = (value: unknown) => {
  if (!value) return null
  try {
    const parsed = typeof value === 'string' ? JSON.parse(value) : value
    return parsed && typeof parsed === 'object' && 'orderId' in parsed
      ? parsed as { orderId: string; updatedAt?: number }
      : null
  } catch {
    return null
  }
}

export default function InvoiceDraftEditorPage({ invoiceId }: Props) {
  const [invoice, setInvoice] = useState<InvoiceDraft | null>(null)
  const [items, setItems] = useState<InvoiceItem[]>([])
  const [invoiceDate, setInvoiceDate] = useState('')
  const [poNumber, setPoNumber] = useState('MAIN KITCHEN')
  const [copies, setCopies] = useState('+01')
  const [isSaving, setIsSaving] = useState(false)
  const [isStaleClosed, setIsStaleClosed] = useState(false)
  const [message, setMessage] = useState('')
  const [error, setError] = useState('')
  const selectedCell = useRef({ row: 0, column: 'quantity' })
  const staleCloseStarted = useRef(false)
  const openedAt = useRef(Date.now())

  const closeBecauseSourceOrderChanged = useCallback(() => {
    if (staleCloseStarted.current) return
    staleCloseStarted.current = true
    setIsStaleClosed(true)
    setError('This invoice draft was closed because the source order changed. Reopen it from the wholesale dashboard to update the draft.')
    window.close()
  }, [])

  const checkSourceOrderFreshness = useCallback(async (sourceOrderId: string) => {
    try {
      const res = await fetch(`${API_BASE_URL}/orders/${sourceOrderId}`)
      if (!res.ok) return
      const sourceOrder = await res.json()
      if (sourceOrder?.invoiceNeedsUpdate) {
        closeBecauseSourceOrderChanged()
      }
    } catch (err) {
      console.error('Failed to check invoice source order freshness:', err)
    }
  }, [closeBecauseSourceOrderChanged])

  useEffect(() => {
    let active = true

    getInvoiceDraft(invoiceId)
      .then((draft) => {
        if (!active) return
        setInvoice(draft)
        setItems((draft.items || []).map(recalculateItem))
        setInvoiceDate(draft.invoiceDate || '')
        checkSourceOrderFreshness(String(draft.sourceOrderId || invoiceId))
      })
      .catch((err) => {
        if (!active) return
        console.error('Failed to load invoice draft:', err)
        setError('Unable to load invoice draft.')
      })

    return () => {
      active = false
    }
  }, [checkSourceOrderFreshness, invoiceId])

  useEffect(() => {
    const ws = new WebSocket('ws://127.0.0.1:8000/api/v1/orders/ws')

    ws.onmessage = (event) => {
      const data = JSON.parse(event.data)
      const sourceOrderId = String(invoice?.sourceOrderId || invoiceId)

      if (data.event === 'ITEMS_BATCH_PATCHED' && String(data.orderId) === sourceOrderId) {
        ws.close()
        closeBecauseSourceOrderChanged()
      }
    }

    return () => ws.close()
  }, [closeBecauseSourceOrderChanged, invoice?.sourceOrderId, invoiceId])

  useEffect(() => {
    const sourceOrderId = String(invoice?.sourceOrderId || invoiceId)

    const intervalId = window.setInterval(async () => {
      if (staleCloseStarted.current) return
      const localNotice = parseStaleNotice(localStorage.getItem('invoice-source-order-updated'))
      if (localNotice && String(localNotice.orderId) === sourceOrderId && (localNotice.updatedAt || 0) >= openedAt.current) {
        closeBecauseSourceOrderChanged()
        return
      }
      checkSourceOrderFreshness(sourceOrderId)
    }, 250)

    return () => window.clearInterval(intervalId)
  }, [checkSourceOrderFreshness, closeBecauseSourceOrderChanged, invoice?.sourceOrderId, invoiceId])

  useEffect(() => {
    const sourceOrderId = String(invoice?.sourceOrderId || invoiceId)
    let channel: BroadcastChannel | null = null

    const handleNotice = (value: unknown) => {
      const notice = parseStaleNotice(value)
      if (notice && String(notice.orderId) === sourceOrderId && (notice.updatedAt || 0) >= openedAt.current) {
        closeBecauseSourceOrderChanged()
      }
    }

    const handleStorage = (event: StorageEvent) => {
      if (event.key === 'invoice-source-order-updated') {
        handleNotice(event.newValue)
      }
    }

    try {
      channel = new BroadcastChannel('invoice-source-order-updates')
      channel.onmessage = (event) => handleNotice(event.data)
    } catch (err) {
      console.error('Failed to listen for invoice stale broadcasts:', err)
    }

    window.addEventListener('storage', handleStorage)
    handleNotice(localStorage.getItem('invoice-source-order-updated'))

    return () => {
      channel?.close()
      window.removeEventListener('storage', handleStorage)
    }
  }, [closeBecauseSourceOrderChanged, invoice?.sourceOrderId, invoiceId])

  const totals = useMemo(() => {
    const subtotal = money(items.reduce((sum, item) => sum + money(toNumber(item.quantity) * toNumber(item.unitPrice)), 0))
    const feesTotal = money((invoice?.fees || []).reduce((sum, fee) => sum + toNumber(fee.amount), 0))
    const taxTotal = money(invoice?.taxTotal || 0)
    return {
      subtotal,
      feesTotal,
      taxTotal,
      grandTotal: money(subtotal + feesTotal + taxTotal),
    }
  }, [invoice?.fees, invoice?.taxTotal, items])

  const updateItem = (rowIndex: number, field: 'quantity' | 'unitPrice', value: string) => {
    setItems((currentItems) =>
      currentItems.map((item, index) => {
        if (index !== rowIndex) return item
        return recalculateItem({ ...item, [field]: toNumber(value) })
      }),
    )
  }

  const handleCellKeyDown = (event: React.KeyboardEvent<HTMLInputElement>, rowIndex: number, column: 'quantity' | 'unitPrice') => {
    const columnIndex = editableColumns.indexOf(column)

    if (event.key === 'Enter') {
      event.preventDefault()
      focusCell(Math.min(items.length - 1, rowIndex + 1), column)
    }

    if (event.key === 'ArrowDown') {
      event.preventDefault()
      focusCell(Math.min(items.length - 1, rowIndex + 1), column)
    }

    if (event.key === 'ArrowUp') {
      event.preventDefault()
      focusCell(Math.max(0, rowIndex - 1), column)
    }

    if (event.key === 'ArrowLeft' && event.currentTarget.selectionStart === 0) {
      event.preventDefault()
      focusCell(rowIndex, editableColumns[Math.max(0, columnIndex - 1)])
    }

    if (event.key === 'ArrowRight' && event.currentTarget.selectionStart === event.currentTarget.value.length) {
      event.preventDefault()
      focusCell(rowIndex, editableColumns[Math.min(editableColumns.length - 1, columnIndex + 1)])
    }
  }

  const saveDraft = async () => {
    if (!invoice) return
    setIsSaving(true)
    setMessage('')
    setError('')

    try {
      const updated = await updateInvoiceDraft(String(invoice.invoiceId), {
        invoiceDate,
        status: invoice.status,
        fees: invoice.fees,
        taxTotal: invoice.taxTotal,
        items: items.map(recalculateItem),
      })
      setInvoice(updated)
      setItems((updated.items || []).map(recalculateItem))
      setMessage('Draft saved.')
    } catch (err) {
      console.error('Failed to save invoice draft:', err)
      setError('Save failed. Please try again.')
    } finally {
      setIsSaving(false)
    }
  }

  const closeWindow = () => {
    window.close()
    window.setTimeout(() => {
      if (!window.closed) setMessage('You can close this popup window when finished.')
    }, 150)
  }

  const printHardcopy = async () => {
    if (!invoice) return
    setMessage('')
    setError('')

    try {
      const updated = await markInvoicePrinted(String(invoice.invoiceId))
      setInvoice(updated)
      setItems((updated.items || []).map(recalculateItem))
      setMessage('Invoice marked as printed.')
      localStorage.setItem('invoice-status-updated', JSON.stringify({ invoiceId: String(invoice.invoiceId), status: 'printed', updatedAt: Date.now() }))
    } catch (err) {
      console.error('Failed to mark invoice printed:', err)
      setError('Print status update failed.')
    }
  }

  if (isStaleClosed) {
    return (
      <div className="sage-page">
        <div className="sage-window">
          <div className="sage-titlebar">
            <div className="sage-title-left">
              <span className="sage-app-icon">▧</span>
              <span>Invoice Detail</span>
            </div>
          </div>
          <div className="sage-loading sage-error">{error}</div>
        </div>
      </div>
    )
  }

  if (error && !invoice) {
    return (
      <div className="sage-page">
        <div className="sage-window">
          <div className="sage-titlebar">
            <span className="sage-app-icon">▧</span>
            <span>Invoice Detail</span>
          </div>
          <div className="sage-loading sage-error">{error}</div>
        </div>
      </div>
    )
  }

  if (!invoice) {
    return (
      <div className="sage-page">
        <div className="sage-window">
          <div className="sage-titlebar">
            <div className="sage-title-left">
              <span className="sage-app-icon">▧</span>
              <span>Invoice Detail</span>
            </div>
            <div className="sage-window-controls" aria-hidden="true">
              <span>−</span>
              <span>□</span>
              <span>×</span>
            </div>
          </div>
          <div className="sage-content sage-placeholder-content">
            <div className="sage-top-grid sage-loading-grid">
              <label>Invoice Number</label>
              <input value="" readOnly />
              <label>Date</label>
              <input value="" readOnly />
              <button className="sage-combo-button" type="button">▼</button>
              <div className="sage-spacer" />
              <label className="sage-copies-label">Copies</label>
              <input className="sage-copies-input" value="+01" readOnly />
              <button className="sage-combo-button" type="button">▼</button>
              <button className="sage-print-button" type="button">Print Hardcopy</button>

              <label>Customer Number</label>
              <input value="" readOnly />
              <input className="sage-customer-name" value="Loading invoice draft..." readOnly />
            </div>

            <div className="sage-table-shell">
              <table className="sage-grid-table">
                <thead>
                  <tr>
                    <th>Item Number</th>
                    <th>Description</th>
                    <th>Quantity</th>
                    <th>Price</th>
                    <th>Total</th>
                  </tr>
                </thead>
              </table>
              <div className="sage-empty-grid" aria-hidden="true" />
            </div>

            <div className="sage-footer">
              <div className="sage-actions">
                <button type="button" disabled>Save Draft</button>
                <button type="button" disabled>Recalculate</button>
                <button type="button" disabled>Close</button>
              </div>
              <div className="sage-footer-fields">
                <label>P.O. Number</label>
                <input value="MAIN KITCHEN" readOnly />
                <label>Transaction Total</label>
                <div className="sage-transaction-total">$0.00</div>
              </div>
            </div>
          </div>
        </div>
      </div>
    )
  }

  return (
    <div className="sage-page">
      <div className="sage-window">
        <div className="sage-titlebar">
          <div className="sage-title-left">
            <span className="sage-app-icon">▧</span>
            <span>Invoice Detail</span>
          </div>
          <div className="sage-window-controls" aria-hidden="true">
            <span>−</span>
            <span>□</span>
            <span>×</span>
          </div>
        </div>

        <div className="sage-content">
          <div className="sage-top-grid">
            <label>Invoice Number</label>
            <input value={String(invoice.invoiceNumber).replace('DRAFT-', '')} readOnly />

            <label>Date</label>
            <input value={formatInvoiceDate(invoiceDate)} readOnly />
            <button className="sage-combo-button" type="button">▼</button>

            <div className="sage-spacer" />

            <label className="sage-copies-label">Copies</label>
            <input className="sage-copies-input" value={copies} onChange={(event) => setCopies(event.target.value)} />
            <button className="sage-combo-button" type="button">▼</button>
            <button className="sage-print-button" type="button" onClick={printHardcopy}>Print Hardcopy</button>

            <label>Customer Number</label>
            <input value="2912" readOnly />
            <input className="sage-customer-name" value={invoice.customer || ''} readOnly />
          </div>

          <div className="sage-table-shell">
            <table className="sage-grid-table">
              <thead>
                <tr>
                  <th>Item Number</th>
                  <th>Description</th>
                  <th>Quantity</th>
                  <th>Price</th>
                  <th>Total</th>
                </tr>
              </thead>
              <tbody>
                {items.map((item, rowIndex) => (
                  <tr key={`${item.productCode}-${rowIndex}`}>
                    <td className={selectedCell.current.row === rowIndex ? 'sage-selected-cell' : ''}>
                      {(item.productCode || '').toUpperCase()}
                    </td>
                    <td>{(item.description || '').toUpperCase()}</td>
                    <td>
                      <input
                        data-invoice-cell={`${rowIndex}-quantity`}
                        value={String(item.quantity)}
                        inputMode="decimal"
                        onFocus={(event) => {
                          selectedCell.current = { row: rowIndex, column: 'quantity' }
                          event.currentTarget.select()
                        }}
                        onChange={(event) => updateItem(rowIndex, 'quantity', event.target.value)}
                        onKeyDown={(event) => handleCellKeyDown(event, rowIndex, 'quantity')}
                      />
                    </td>
                    <td>
                      <input
                        data-invoice-cell={`${rowIndex}-unitPrice`}
                        value={String(item.unitPrice)}
                        inputMode="decimal"
                        onFocus={(event) => {
                          selectedCell.current = { row: rowIndex, column: 'unitPrice' }
                          event.currentTarget.select()
                        }}
                        onChange={(event) => updateItem(rowIndex, 'unitPrice', event.target.value)}
                        onKeyDown={(event) => handleCellKeyDown(event, rowIndex, 'unitPrice')}
                      />
                    </td>
                    <td className="sage-total-cell">{formatMoney(item.lineTotal)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            <div className="sage-empty-grid" aria-hidden="true" />
          </div>

          <div className="sage-footer">
            <div className="sage-actions">
              <button type="button" onClick={saveDraft} disabled={isSaving}>
                {isSaving ? 'Saving...' : 'Save Draft'}
              </button>
              <button type="button" onClick={() => setItems((currentItems) => currentItems.map(recalculateItem))}>
                Recalculate
              </button>
              <button type="button" onClick={closeWindow}>Close</button>
              {(message || error) && <span className={error ? 'sage-status sage-error' : 'sage-status'}>{error || message}</span>}
            </div>

            <div className="sage-footer-fields">
              <label>P.O. Number</label>
              <input value={poNumber} onChange={(event) => setPoNumber(event.target.value)} />
              <label>Transaction Total</label>
              <div className="sage-transaction-total">${formatMoney(totals.grandTotal)}</div>
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}
