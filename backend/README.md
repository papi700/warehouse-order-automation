## Render deployment

Render's Python runtime currently defaults to Python 3.14.3. This backend uses `3.14` in `.python-version` so Render can apply the latest Python 3.14 patch release, while `pyproject.toml` keeps the project constrained to the Python 3.14 minor line.

Use the backend directory as the Render service root.

Build command:

```bash
uv sync --locked
```

Start command:

```bash
uv run uvicorn main:app --host 0.0.0.0 --port $PORT --workers 1
```

Keep the backend at one Render instance and one uvicorn worker while it uses JSON files for storage. Multiple writers can corrupt or overwrite file-based state.

Persistent disk environment variable:

```bash
DATA_DIR=/var/data
```

Allowed frontend origins:

```bash
ALLOWED_ORIGINS=https://your-wholesale-app.vercel.app,https://your-department-app.vercel.app
```

Local development defaults are already allowed for `localhost:5173`, `localhost:5174`, `127.0.0.1:5173`, and `127.0.0.1:5174`.

Demo reset token:

```bash
RESET_TOKEN=choose-a-long-random-secret
```

Reset command:

```bash
curl -X POST https://your-backend.onrender.com/api/v1/storage-reset -H "X-Reset-Token: choose-a-long-random-secret"
```

If `RESET_TOKEN` is not set, the reset endpoint remains open. That is convenient for local development, but Render should always set it.
