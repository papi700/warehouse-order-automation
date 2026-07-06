from fastapi import FastAPI

from routers.orders import router as orders_router

from routers.invoices import router as invoices_router

from storage import load_dummy_orders, wipe_invoices

from fastapi.middleware.cors import CORSMiddleware


app = FastAPI()

# This tells FastAPI to accept requests from your React frontend
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"], # In production, you'd put "http://localhost:5173" here
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

@app.post("/api/v1/storage-reset")
def reset_storage():
    load_dummy_orders()
    wipe_invoices()
    return "Storage, reset!"

app.include_router(orders_router)

app.include_router(invoices_router)

