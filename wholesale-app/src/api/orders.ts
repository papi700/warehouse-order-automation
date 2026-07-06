const API_BASE_URL = 'http://127.0.0.1:8000/api/v1'

export const generateInvoiceDraft = async (orderId: string) => {
  const res = await fetch(`${API_BASE_URL}/orders/${orderId}/generate-invoice`, { method: 'POST' })
  if (!res.ok) throw new Error(`Failed to generate invoice for order ${orderId}: ${res.status}`)
  return res.json()
}
