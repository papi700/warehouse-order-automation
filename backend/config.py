import os
import secrets


DEFAULT_ALLOWED_ORIGINS = (
    "http://localhost:5173",
    "http://localhost:5174",
    "http://127.0.0.1:5173",
    "http://127.0.0.1:5174",
)


def parse_csv_env(name: str, default: tuple[str, ...] = ()) -> list[str]:
    value = os.environ.get(name, "")
    entries = [entry.strip() for entry in value.split(",") if entry.strip()]
    return entries or list(default)


ALLOWED_ORIGINS = parse_csv_env("ALLOWED_ORIGINS", DEFAULT_ALLOWED_ORIGINS)
RESET_TOKEN = os.environ.get("RESET_TOKEN", "").strip()


def is_allowed_origin(origin: str | None) -> bool:
    if not origin:
        return True
    return origin in ALLOWED_ORIGINS


def is_reset_token_valid(token: str | None) -> bool:
    if not RESET_TOKEN:
        return True
    return bool(token) and secrets.compare_digest(token, RESET_TOKEN)
