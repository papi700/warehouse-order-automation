from datetime import datetime

from storage import load_data, save_data


HANDLED_ITEM_STATUSES = {"filled", "missing", "short_picked", "completed", "unavailable"}
EDITABLE_INVOICE_FIELDS = {"invoiceDate", "status", "items", "fees", "taxTotal"}


def money(value) -> float:
    return round(float(value or 0), 2)


def normalize_order_id(order_id) -> str:
    return str(order_id)


def is_invoice_ready(order: dict) -> bool:
    items = order.get("items", [])
    return bool(items) and all(item.get("status") in HANDLED_ITEM_STATUSES for item in items)


def normalize_invoice_store(invoices) -> dict:
    if isinstance(invoices, dict):
        return invoices

    normalized = {}
    if isinstance(invoices, list):
        for invoice in invoices:
            invoice_id = invoice.get("sourceOrderId") or invoice.get("invoiceId")
            if invoice_id is not None:
                normalized[normalize_order_id(invoice_id)] = invoice
    return normalized


def load_invoices() -> dict:
    return normalize_invoice_store(load_data("invoices"))


def save_invoices(invoices: dict) -> None:
    save_data("invoices", invoices)


def invoice_key(invoice_id) -> str:
    return normalize_order_id(invoice_id)


def build_invoice_item(order_item: dict) -> dict:
    available = bool(order_item.get("available", True)) and order_item.get("status") != "missing"
    quantity = order_item.get("actualQuantity", 0) if available else 0
    unit_price = money(order_item.get("unitPrice"))

    return {
        "productCode": order_item.get("productCode"),
        "description": order_item.get("description"),
        "quantity": quantity,
        "unit": order_item.get("unit"),
        "unitPrice": unit_price,
        "lineTotal": money(quantity * unit_price),
        "available": available,
        "status": "filled",
    }


def build_invoice_draft(order_id: str, order: dict) -> dict:
    invoice = {
        "invoiceId": int(order_id) if str(order_id).isdigit() else order_id,
        "invoiceNumber": f"DRAFT-{order_id}",
        "status": "draft",
        "sourceOrderId": int(order_id) if str(order_id).isdigit() else order_id,
        "invoiceDate": datetime.now().strftime("%Y-%m-%d"),
        "customer": order.get("customer"),
        "currency": "CAD",
        "items": [
            build_invoice_item(item)
            for item in order.get("items", [])
            if bool(item.get("available", True)) and item.get("status") != "missing"
        ],
        "fees": [
            {
                "name": "Fuel Surcharge",
                "amount": 8.00,
            }
        ],
        "subtotal": 0,
        "feesTotal": 8.00,
        "taxTotal": 0.00,
        "grandTotal": 0,
    }
    return recalculate_invoice(invoice)


def update_invoice_from_order(existing_invoice: dict, order_id: str, order: dict) -> dict:
    existing_items_by_code = {
        item.get("productCode"): item
        for item in existing_invoice.get("items", [])
    }
    next_items = []

    for order_item in order.get("items", []):
        if not bool(order_item.get("available", True)) or order_item.get("status") == "missing":
            continue
        next_item = build_invoice_item(order_item)
        existing_item = existing_items_by_code.get(order_item.get("productCode"))
        if existing_item:
            next_item["unitPrice"] = money(existing_item.get("unitPrice"))
        next_items.append(next_item)

    updated_invoice = {
        **existing_invoice,
        "invoiceId": int(order_id) if str(order_id).isdigit() else order_id,
        "invoiceNumber": existing_invoice.get("invoiceNumber") or f"DRAFT-{order_id}",
        "status": "draft",
        "sourceOrderId": int(order_id) if str(order_id).isdigit() else order_id,
        "items": next_items,
    }
    return recalculate_invoice(updated_invoice)


def recalculate_invoice(invoice: dict) -> dict:
    for item in invoice.get("items", []):
        item["quantity"] = money(item.get("quantity"))
        item["unitPrice"] = money(item.get("unitPrice"))
        item["lineTotal"] = money(item["quantity"] * item["unitPrice"])

    for fee in invoice.get("fees", []):
        fee["amount"] = money(fee.get("amount"))

    invoice["subtotal"] = money(sum(item.get("lineTotal", 0) for item in invoice.get("items", [])))
    invoice["feesTotal"] = money(sum(fee.get("amount", 0) for fee in invoice.get("fees", [])))
    invoice["taxTotal"] = money(invoice.get("taxTotal"))
    invoice["grandTotal"] = money(invoice["subtotal"] + invoice["feesTotal"] + invoice["taxTotal"])
    return invoice


def patch_invoice(invoice: dict, patch: dict) -> dict:
    updated = {**invoice}
    for field, value in patch.items():
        if field in EDITABLE_INVOICE_FIELDS:
            updated[field] = value
    return recalculate_invoice(updated)
