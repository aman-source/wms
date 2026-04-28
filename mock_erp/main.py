"""Mock ERP server for local dev and integration tests.

Receives inbound webhooks from the WMS (shipment-confirmation, receipt-confirmation,
inventory-update) and logs them. Exposes endpoints to query received events.

Run: uvicorn mock_erp.main:app --port 9000
"""
import logging
from collections import defaultdict
from datetime import datetime, timezone

from fastapi import FastAPI, Request

logging.basicConfig(level=logging.INFO)
logger = logging.getLogger("mock_erp")

app = FastAPI(title="Mock ERP", version="1.0.0")

# In-memory store: event_type → list of received payloads
_events: dict[str, list[dict]] = defaultdict(list)


@app.post("/wms")
async def receive_wms_event(request: Request) -> dict:
    """Receive any WMS outbound event and log it."""
    body = await request.json()
    event_type = body.get("event_type", "unknown")
    entry = {
        "received_at": datetime.now(timezone.utc).isoformat(),
        "event_type": event_type,
        "payload": body,
    }
    _events[event_type].append(entry)
    logger.info("WMS event received: %s", event_type)
    return {"status": "ok", "event_type": event_type}


@app.get("/events")
async def list_events(event_type: str | None = None) -> dict:
    """List all received events, optionally filtered by event_type."""
    if event_type:
        return {"events": _events.get(event_type, []), "count": len(_events.get(event_type, []))}
    all_events = [e for events in _events.values() for e in events]
    all_events.sort(key=lambda e: e["received_at"])
    return {"events": all_events, "count": len(all_events)}


@app.delete("/events")
async def clear_events() -> dict:
    """Clear all stored events (for test resets)."""
    _events.clear()
    return {"status": "cleared"}


@app.get("/healthz")
async def health() -> dict:
    return {"status": "ok"}
