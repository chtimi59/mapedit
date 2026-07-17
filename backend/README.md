# Install and run

The backend uses [uv](https://docs.astral.sh/uv/) for dependency
management.

```bash
cd backend
uv sync --native-tls
```

```bash
uv run --native-tls uvicorn app.main:app --port 8000
```
or
```bash
uv run --native-tls uvicorn app.main:app --port 8000 --reload
```


# test

```bash
uv run pytest -s
```
