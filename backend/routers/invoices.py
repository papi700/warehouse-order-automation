from fastapi import APIRouter, HTTPException, status

from invoice_service import invoice_key, load_invoices, patch_invoice, save_invoices


router = APIRouter(prefix="/api/v1/invoices", tags=["invoices"])


@router.get("/")
def get_invoices():
    return load_invoices()


@router.get("/{invoice_id}")
def get_invoice(invoice_id: str):
    invoices = load_invoices()
    invoice = invoices.get(invoice_key(invoice_id))
    if invoice:
        return invoice
    raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Invoice Not Found")


@router.patch("/{invoice_id}")
def update_invoice(invoice_id: str, invoice_update: dict):
    invoices = load_invoices()
    key = invoice_key(invoice_id)
    invoice = invoices.get(key)
    if not invoice:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Invoice Not Found")

    updated_invoice = patch_invoice(invoice, invoice_update)
    invoices[key] = updated_invoice
    save_invoices(invoices)
    return updated_invoice
