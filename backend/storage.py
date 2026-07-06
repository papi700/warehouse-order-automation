from pathlib import Path
import json

DATA_DIR = Path(__file__).parent.resolve() / "data" 

def load_data(source):
    file = DATA_DIR / f"{source}.json"
    if file.exists():
        with open(file, "r") as f:
            content = f.read()
            if content.strip():
                return json.loads(content)
                
    # Fallback: If the file is completely empty/missing, return the correct empty type.
    return {}

def save_data(destination, data):
    # Keep it simple: Just overwrite the file with EXACTLY what is passed
    file = DATA_DIR / f"{destination}.json"
    with open(file, "w") as f:
        json.dump(data, f, indent=2)

def load_dummy_orders():
    dummy_orders = load_data("dummy_orders")
    save_data("orders", dummy_orders)

def wipe_invoices():
    save_data("invoices", {})
