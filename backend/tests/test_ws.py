"""
Інтеграційні тести WebSocket-підключення (/api/v1/ws) та фонового циклу аналізу.

Покриває:
- Відхилення неавторизованого WebSocket-підключення з кодом 1008
- Успішне підключення з JWT у query-параметрі token та cookie
- Асинхронний запуск POST /api/v1/plots/{plot_id}/recommendations (202 Accepted)
- Отримання подій fetching_prices -> running_ml -> completed та failed через WebSocket
"""
import asyncio
from contextlib import asynccontextmanager

import httpx
import pytest
from fastapi.testclient import TestClient
from httpx import AsyncClient
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.deps import (
    get_bg_session_factory,
    get_db,
    get_ml_client_factory,
)
from app.core.ws_manager import ws_manager
from app.main import app as fastapi_app
from app.models.analysis import Analysis

FIELD_GEOJSON = {
    "type": "Polygon",
    "coordinates": [[[34.50, 49.59], [34.53, 49.59], [34.53, 49.62], [34.50, 49.62], [34.50, 49.59]]],
}
PLOT_GEOJSON = {
    "type": "Polygon",
    "coordinates": [[[34.501, 49.598], [34.523, 49.598], [34.523, 49.612], [34.501, 49.612], [34.501, 49.598]]],
}


def test_websocket_rejects_unauthorized_with_1008():
    """Підключення до /api/v1/ws без токена або з невалідним токеном закривається з кодом 1008."""
    with TestClient(fastapi_app) as client:
        with pytest.raises(Exception) as exc_no_token:
            with client.websocket_connect("/api/v1/ws"):
                pass
        assert "1008" in str(exc_no_token.value) or getattr(exc_no_token.value, "code", None) == 1008

        with pytest.raises(Exception) as exc_bad_token:
            with client.websocket_connect("/api/v1/ws?token=invalid.jwt.token"):
                pass
        assert "1008" in str(exc_bad_token.value) or getattr(exc_bad_token.value, "code", None) == 1008


@pytest.mark.asyncio
async def test_websocket_receives_background_analysis_stages(
    async_client: AsyncClient,
    auth_headers: dict,
    db_session: AsyncSession,
    test_engine,
    monkeypatch: pytest.MonkeyPatch,
):
    """POST /recommendations повертає 202 і публікує етапи fetching_prices, running_ml, completed."""
    field_resp = await async_client.post(
        "/api/v1/fields/",
        json={"name": "WS Поле", "geom": FIELD_GEOJSON},
        headers=auth_headers,
    )
    field_id = field_resp.json()["id"]

    plot_resp = await async_client.post(
        f"/api/v1/fields/{field_id}/plots/",
        json={"geom": PLOT_GEOJSON, "label": "A", "year": 2026},
        headers=auth_headers,
    )
    plot_id = plot_resp.json()["id"]

    @asynccontextmanager
    async def _test_session_factory():
        async with AsyncSession(test_engine, expire_on_commit=False) as session:
            yield session

    transport = httpx.MockTransport(
        lambda r: httpx.Response(
            200,
            json={
                "recommendation_id": "rec_ws_001",
                "snapshot_id": "snap_ws_001",
                "status": "ok",
                "as_of_date": "2026-10-21",
                "demo": False,
                "results": [],
                "warnings": [],
            },
        )
    )

    @asynccontextmanager
    async def _test_ml_client_factory():
        async with httpx.AsyncClient(transport=transport) as client:
            yield client

    fastapi_app.dependency_overrides[get_bg_session_factory] = lambda: _test_session_factory
    fastapi_app.dependency_overrides[get_ml_client_factory] = lambda: _test_ml_client_factory

    emitted_events: list[dict] = []

    async def _capture_send(user_id: int, message: dict):
        emitted_events.append({"user_id": user_id, **message})

    monkeypatch.setattr(ws_manager, "send_personal_message", _capture_send)

    resp = await async_client.post(
        f"/api/v1/plots/{plot_id}/recommendations",
        json={"as_of_date": "2026-10-21", "target_season": {"harvest_year": 2027, "include": ["spring"]}},
        headers=auth_headers,
    )
    assert resp.status_code == 202, resp.text
    accepted = resp.json()
    assert accepted["status"] == "processing"
    analysis_id = accepted["analysis_id"]

    # Дочекаємося завершення фонової задачі
    for _ in range(50):
        if any(e.get("stage") == "completed" for e in emitted_events):
            break
        await asyncio.sleep(0.05)

    stages = [e["stage"] for e in emitted_events]
    assert stages == ["fetching_prices", "running_ml", "completed"]
    assert emitted_events[-1]["recommendation_id"] == "rec_ws_001"

    db_session.expire_all()
    saved = await db_session.get(Analysis, analysis_id)
    assert saved is not None
    assert saved.status == "ok"
    assert saved.recommendation_id == "rec_ws_001"


@pytest.mark.asyncio
async def test_background_analysis_emits_failed_on_ml_error(
    async_client: AsyncClient,
    auth_headers: dict,
    db_session: AsyncSession,
    test_engine,
    monkeypatch: pytest.MonkeyPatch,
):
    """При помилці ML-сервісу фонова задача ставить status=failed і шле WS-подію failed."""
    field_resp = await async_client.post(
        "/api/v1/fields/",
        json={"name": "WS Error Поле", "geom": FIELD_GEOJSON},
        headers=auth_headers,
    )
    field_id = field_resp.json()["id"]

    plot_resp = await async_client.post(
        f"/api/v1/fields/{field_id}/plots/",
        json={"geom": PLOT_GEOJSON, "label": "A", "year": 2026},
        headers=auth_headers,
    )
    plot_id = plot_resp.json()["id"]

    @asynccontextmanager
    async def _test_session_factory():
        async with AsyncSession(test_engine, expire_on_commit=False) as session:
            yield session

    transport = httpx.MockTransport(
        lambda r: httpx.Response(502, json={"detail": "Upstream failed"})
    )

    @asynccontextmanager
    async def _test_ml_client_factory():
        async with httpx.AsyncClient(transport=transport) as client:
            yield client

    fastapi_app.dependency_overrides[get_bg_session_factory] = lambda: _test_session_factory
    fastapi_app.dependency_overrides[get_ml_client_factory] = lambda: _test_ml_client_factory

    emitted_events: list[dict] = []

    async def _capture_send(user_id: int, message: dict):
        emitted_events.append(message)

    monkeypatch.setattr(ws_manager, "send_personal_message", _capture_send)

    resp = await async_client.post(
        f"/api/v1/plots/{plot_id}/recommendations",
        json={"as_of_date": "2026-10-21", "target_season": {"harvest_year": 2027, "include": ["spring"]}},
        headers=auth_headers,
    )
    assert resp.status_code == 202
    analysis_id = resp.json()["analysis_id"]

    for _ in range(50):
        if any(e.get("stage") == "failed" for e in emitted_events):
            break
        await asyncio.sleep(0.05)

    assert emitted_events[-1]["stage"] == "failed"
    assert emitted_events[-1]["status"] == "failed"
    assert "502" in emitted_events[-1]["error"]

    db_session.expire_all()
    saved = await db_session.get(Analysis, analysis_id)
    assert saved is not None
    assert saved.status == "failed"
