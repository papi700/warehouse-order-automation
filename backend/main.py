from fastapi import FastAPI, Header, HTTPException, status

from routers.orders import router as orders_router

from routers.invoices import router as invoices_router

from storage import load_dummy_orders, wipe_invoices
from config import ALLOWED_ORIGINS, is_reset_token_valid

from fastapi.middleware.cors import CORSMiddleware


app = FastAPI()

app.add_middleware(
    CORSMiddleware,
    allow_origins=ALLOWED_ORIGINS,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

@app.post("/api/v1/storage-reset")
def reset_storage(x_reset_token: str | None = Header(default=None)):
    if not is_reset_token_valid(x_reset_token):
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Invalid reset token")

    load_dummy_orders()
    wipe_invoices()
    return "Storage, reset!"

app.include_router(orders_router)

app.include_router(invoices_router)
