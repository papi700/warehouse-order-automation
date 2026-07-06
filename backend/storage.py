import json
import os
import shutil
from pathlib import Path

APP_DIR = Path(__file__).parent.resolve()
BUNDLED_DATA_DIR = APP_DIR / "data"
DATA_DIR = Path(os.environ.get("DATA_DIR", BUNDLED_DATA_DIR)).expanduser().resolve()


def ensure_data_dir():
    DATA_DIR.mkdir(parents=True, exist_ok=True)


def ensure_seed_file(source):
    ensure_data_dir()
    file = DATA_DIR / f"{source}.json"
    if file.exists():
        return file

    bundled_file = BUNDLED_DATA_DIR / f"{source}.json"
    if bundled_file.exists() and bundled_file.resolve() != file:
        shutil.copyfile(bundled_file, file)

    return file


def load_data(source):
    file = ensure_seed_file(source)
    if file.exists():
        with open(file, "r", encoding="utf-8") as f:
            content = f.read()
            if content.strip():
                return json.loads(content)
                
    # Fallback: If the file is completely empty/missing, return the correct empty type.
    return {}


def save_data(destination, data):
    # Keep it simple: Just overwrite the file with EXACTLY what is passed
    ensure_data_dir()
    file = DATA_DIR / f"{destination}.json"
    with open(file, "w", encoding="utf-8") as f:
        json.dump(data, f, indent=2)

def load_dummy_orders():
    dummy_orders = load_data("dummy_orders")
    save_data("orders", dummy_orders)

def wipe_invoices():
    save_data("invoices", {})
