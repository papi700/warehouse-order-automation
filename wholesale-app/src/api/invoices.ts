import { apiUrl } from '../config'

export type InvoiceItem = {
  productCode: string
  description: string
  quantity: number
  unit: string
  unitPrice: number
  lineTotal: number
  available?: boolean
  status?: string
}

export type InvoiceDraft = {
  invoiceId: string | number
  invoiceNumber: string
  status: string
  sourceOrderId: string | number
  invoiceDate: string
  customer: string
  currency: string
  items: InvoiceItem[]
  fees: Array<{ name: string; amount: number }>
  subtotal: number
  feesTotal: number
  taxTotal: number
  grandTotal: number
}

export const getInvoiceDraft = async (invoiceId: string): Promise<InvoiceDraft> => {
  const res = await fetch(apiUrl(`/invoices/${invoiceId}`))
  if (!res.ok) throw new Error(`Failed to load invoice ${invoiceId}: ${res.status}`)
  return res.json()
}

export const getInvoiceDrafts = async (): Promise<Record<string, InvoiceDraft>> => {
  const res = await fetch(apiUrl('/invoices'))
  if (!res.ok) throw new Error(`Failed to load invoices: ${res.status}`)
  return res.json()
}

export const updateInvoiceDraft = async (invoiceId: string, patch: Partial<InvoiceDraft>): Promise<InvoiceDraft> => {
  const res = await fetch(apiUrl(`/invoices/${invoiceId}`), {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(patch),
  })
  if (!res.ok) throw new Error(`Failed to save invoice ${invoiceId}: ${res.status}`)
  return res.json()
}

export const markInvoicePrinted = async (invoiceId: string): Promise<InvoiceDraft> => {
  return updateInvoiceDraft(invoiceId, { status: 'printed' })
}
