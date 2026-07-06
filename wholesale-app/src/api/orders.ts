import { apiUrl } from '../config'

export const generateInvoiceDraft = async (orderId: string) => {
  const res = await fetch(apiUrl(`/orders/${orderId}/generate-invoice`), { method: 'POST' })
  if (!res.ok) throw new Error(`Failed to generate invoice for order ${orderId}: ${res.status}`)
  return res.json()
}
