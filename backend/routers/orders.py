from fastapi import APIRouter, HTTPException, status, WebSocket, WebSocketDisconnect

from  storage import load_data, save_data
from  websocket.connection_manager import manager
from config import is_allowed_origin
from invoice_service import build_invoice_draft, is_invoice_ready, load_invoices, save_invoices, update_invoice_from_order

router = APIRouter(prefix="/api/v1/orders", tags=["orders"])

def normalize_order_id(order_id) -> str:
    return str(order_id)

def refresh_order_status(order: dict) -> None:
    invoice_ready = is_invoice_ready(order)
    order["invoiceReady"] = invoice_ready
    if invoice_ready:
        order["status"] = "ready_for_invoice"
    elif any(item.get("status") == "filled" for item in order.get("items", [])):
        order["status"] = "waiting_on_departments"
    else:
        order["status"] = "pending"

@router.get("/")
def get_orders():
    return load_data("orders")

@router.get("/{order_id}")
def get_order(order_id: str):
    orders = load_data("orders")
    normalized_order_id = normalize_order_id(order_id)
    if orders.get(normalized_order_id):
        return orders.get(normalized_order_id)
    raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Order Not Found")
    

@router.patch("/{order_id}/items")
async def update_item(order_id: str, order_update: dict):
    orders = load_data("orders")
    normalized_order_id = normalize_order_id(order_id)
    stored_order = orders.get(normalized_order_id)
    
    if stored_order:
        updates_map = {
            item.get("productCode"): item 
            for item in order_update.get("items", [])
        }
        
        ordered_items = stored_order.get("items", [])
        
        # 1. Create a list to track ONLY the items we touch
        actually_changed_items = [] 
        
        for item in ordered_items:
            prod_code = item.get("productCode")
            
            if prod_code in updates_map:
                submitted = updates_map[prod_code]
                
                is_available = submitted.get("available")
                item["available"] = is_available
                item["actualQuantity"] = submitted.get("actualQuantity", item.get("orderedQuantity")) if is_available else 0.00
                
                item["lineTotal"] = item["actualQuantity"] * item.get("unitPrice", 0.0)
                item["status"] = "filled" if is_available else "missing"
                
                # 2. Append the modified item to our new list
                actually_changed_items.append(item)
                
        refresh_order_status(stored_order)
        invoices = load_invoices()
        if actually_changed_items and invoices.get(normalized_order_id):
            stored_order["invoiceGenerated"] = True
            stored_order["invoiceNeedsUpdate"] = True
        orders[normalized_order_id] = stored_order
        save_data("orders", orders)
        
        await manager.broadcast({
            "event": "ITEMS_BATCH_PATCHED",
            "orderId": normalized_order_id,
            "order": stored_order,
            
            # 3. Broadcast ONLY the items that changed
            "updatedItems": actually_changed_items 
        })
        
        return orders
        
    raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Order Not Found")

@router.post("/{order_id}/generate-invoice")
def generate_invoice(order_id: str):
    orders = load_data("orders")
    normalized_order_id = normalize_order_id(order_id)
    order = orders.get(normalized_order_id)

    if not order:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Order Not Found")

    refresh_order_status(order)
    if not is_invoice_ready(order):
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Order is not ready for invoice")

    invoices = load_invoices()
    existing_invoice = invoices.get(normalized_order_id)
    if existing_invoice:
        if order.get("invoiceNeedsUpdate"):
            updated_invoice = update_invoice_from_order(existing_invoice, normalized_order_id, order)
            invoices[normalized_order_id] = updated_invoice
            order["invoiceNeedsUpdate"] = False
            order["invoiceGenerated"] = True
            orders[normalized_order_id] = order
            save_data("orders", orders)
            save_invoices(invoices)
            return updated_invoice

        order["invoiceNeedsUpdate"] = False
        order["invoiceGenerated"] = True
        orders[normalized_order_id] = order
        save_data("orders", orders)
        return existing_invoice

    invoice = build_invoice_draft(normalized_order_id, order)
    invoices[normalized_order_id] = invoice
    order["invoiceGenerated"] = True
    order["invoiceNeedsUpdate"] = False
    orders[normalized_order_id] = order
    save_data("orders", orders)
    save_invoices(invoices)
    return invoice

@router.websocket("/ws")
async def websocket_endpoint(websocket: WebSocket):
    if not is_allowed_origin(websocket.headers.get("origin")):
        await websocket.close(code=status.WS_1008_POLICY_VIOLATION)
        return

    # 1. App 1 connects to the URL. 
    # We pass that connection to the Manager to put it on the "Guest List".
    await manager.connect(websocket)
    
    try:
        # 2. We enter an infinite loop. 
        # This is what keeps the connection ALIVE and open, 
        # waiting to send or receive data indefinitely.
        while True:
            # We pause here and listen. 
            # Even if App 1 never sends a message, this line prevents 
            # the server from hanging up the phone.
            data = await websocket.receive_text()
            
    except WebSocketDisconnect:
        # 3. If App 1 closes the browser tab, the connection breaks.
        # We catch that disconnect and remove them from the Guest List.
        manager.disconnect(websocket)



