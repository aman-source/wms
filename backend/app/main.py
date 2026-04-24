from fastapi import FastAPI

app = FastAPI(title="Warden WMS", version="0.1.0")


@app.get("/healthz")
async def health() -> dict:
    return {"status": "ok"}
