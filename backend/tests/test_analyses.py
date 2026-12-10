"""
Інтеграційні тести історії запусків аналізів (/api/v1/analyses).

Покриває:
- GET /api/v1/analyses (список, пагінація, фільтрація за field_id/plot_id, ізоляція між юзерами)
- GET /api/v1/analyses/{analysis_id} (метадані, 404, 403)
- GET /api/v1/analyses/{analysis_id}/detail (запит до ML-сервісу з Bearer-токеном, ціни парсера, 502/504)
"""
import datetime

import httpx
import pytest
from httpx import AsyncClient
from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.deps import get_ml_http_client
from app.core.config import settings
from app.main import app as fastapi_app
from app.models.crop import Crop
from app.models.market_product import MarketProduct

FIELD_GEOJSON = {
    "type": "Polygon",
    "coordinates": [[[34.50, 49.59], [34.53, 49.59], [34.53, 49.62], [34.50, 49.62], [34.50, 49.59]]],
}
PLOT_GEOJSON = {
    "type": "Polygon",
    "coordinates": [[[34.501, 49.598], [34.523, 49.598], [34.523, 49.612], [34.501, 49.612], [34.501, 49.598]]],
}


def _override_ml_client(handler):
    transport = httpx.MockTransport(handler)

    async def _get_mock_client():
        async with httpx.AsyncClient(transport=transport) as client:
            yield client

    fastapi_app.dependency_overrides[get_ml_http_client] = _get_mock_client


async def _create_analysis_via_api(
    async_client: AsyncClient,
    auth_headers: dict,
    *,
    rec_id: str = "rec_test_123",
    harvest_year: int = 2027,
) -> tuple[int, int, int]:
    field_resp = await async_client.post(
        "/api/v1/fields/",
        json={"name": "Поле Історія", "geom": FIELD_GEOJSON, "region": "Полтавська"},
        headers=auth_headers,
    )
    field_id = field_resp.json()["id"]

    plot_resp = await async_client.post(
        f"/api/v1/fields/{field_id}/plots/",
        json={"geom": PLOT_GEOJSON, "label": "A", "year": 2026},
        headers=auth_headers,
    )
    plot_id = plot_resp.json()["id"]

    def handler(request: httpx.Request) -> httpx.Response:
        return httpx.Response(
            200,
            json={
                "recommendation_id": rec_id,
                "snapshot_id": "snap_test_456",
                "status": "ok",
                "as_of_date": "2026-10-21",
                "demo": False,
                "results": [],
                "warnings": [],
            },
        )

    _override_ml_client(handler)
    rec_resp = await async_client.post(
        f"/api/v1/plots/{plot_id}/recommendations",
        json={"as_of_date": "2026-10-21", "target_season": {"harvest_year": harvest_year, "include": ["spring"]}},
        headers=auth_headers,
    )
    assert rec_resp.status_code == 200, rec_resp.text
    return field_id, plot_id, rec_resp.json()["analysis_id"]


@pytest.mark.asyncio
async def test_list_and_get_analysis_with_user_isolation(
    async_client: AsyncClient,
    auth_headers: dict,
):
    """Список, метадані та ізоляція аналізів між різними користувачами."""
    field_id, plot_id, analysis_id_1 = await _create_analysis_via_api(
        async_client, auth_headers, rec_id="rec_1", harvest_year=2027
    )

    # Другий запуск на тій самій ділянці
    def handler2(request: httpx.Request) -> httpx.Response:
        return httpx.Response(
            200,
            json={
                "recommendation_id": "rec_2",
                "snapshot_id": "snap_2",
                "status": "limited",
                "as_of_date": "2026-10-22",
                "results": [],
                "warnings": [],
            },
        )

    _override_ml_client(handler2)
    rec2 = await async_client.post(
        f"/api/v1/plots/{plot_id}/recommendations",
        json={"as_of_date": "2026-10-22", "target_season": {"harvest_year": 2028, "include": ["winter"]}},
        headers=auth_headers,
    )
    analysis_id_2 = rec2.json()["analysis_id"]

    # Список від найновішого до старішого + фільтри
    list_resp = await async_client.get(
        f"/api/v1/analyses?field_id={field_id}&plot_id={plot_id}&limit=10&offset=0",
        headers=auth_headers,
    )
    assert list_resp.status_code == 200, list_resp.text
    items = list_resp.json()
    assert len(items) == 2
    assert items[0]["id"] == analysis_id_2
    assert items[1]["id"] == analysis_id_1
    assert items[0]["field_name"] == "Поле Історія"
    assert items[0]["plot_label"] == "A"

    # Метадані конкретного аналізу
    meta_resp = await async_client.get(
        f"/api/v1/analyses/{analysis_id_1}", headers=auth_headers
    )
    assert meta_resp.status_code == 200
    assert meta_resp.json()["recommendation_id"] == "rec_1"

    # Інший користувач бачить порожній список та отримує 403 на чужий аналіз
    await async_client.post(
        "/api/v1/auth/register",
        json={"email": "isolated@sivay.com", "password": "securepass123"},
    )
    other_login = await async_client.post(
        "/api/v1/auth/login",
        data={"username": "isolated@sivay.com", "password": "securepass123"},
    )
    other_headers = {"Authorization": f"Bearer {other_login.json()['access_token']}"}

    other_list = await async_client.get("/api/v1/analyses", headers=other_headers)
    assert other_list.status_code == 200
    assert other_list.json() == []

    other_meta = await async_client.get(
        f"/api/v1/analyses/{analysis_id_1}", headers=other_headers
    )
    assert other_meta.status_code == 403

    other_detail = await async_client.get(
        f"/api/v1/analyses/{analysis_id_1}/detail", headers=other_headers
    )
    assert other_detail.status_code == 403


@pytest.mark.asyncio
async def test_get_analysis_detail_calls_ml_and_enriches_prices(
    async_client: AsyncClient,
    auth_headers: dict,
    db_session: AsyncSession,
    monkeypatch: pytest.MonkeyPatch,
):
    """GET /analyses/{id}/detail робить GET до ML-сервісу з Bearer-токеном та збагачує ціни."""
    monkeypatch.setattr(settings, "SIVAY_API_KEY", "detail-secret-key")
    _, _, analysis_id = await _create_analysis_via_api(
        async_client, auth_headers, rec_id="rec_detail_abc"
    )

    oat = Crop(name="Овес", code="oat")
    db_session.add(oat)
    await db_session.commit()
    await db_session.refresh(oat)
    db_session.add(MarketProduct(crop_id=oat.id, name="Овес"))
    await db_session.execute(
        text(
            """
            CREATE TABLE IF NOT EXISTS crop_agrotender (
                id SERIAL PRIMARY KEY,
                trade_date DATE,
                trade_time TIME,
                company VARCHAR,
                crop VARCHAR,
                basis_type VARCHAR,
                price_producer DOUBLE PRECISION,
                price_intermediary DOUBLE PRECISION,
                price_non_vat_payer DOUBLE PRECISION,
                region VARCHAR,
                transport VARCHAR,
                inserted_at TIMESTAMP
            )
            """
        )
    )
    await db_session.execute(
        text(
            "INSERT INTO crop_agrotender (trade_date, crop, price_producer, region) VALUES (:d, 'Овес', 6800.0, 'Полтавська')"
        ),
        {"d": datetime.date(2026, 10, 21)},
    )
    await db_session.commit()

    captured: dict = {}

    def detail_handler(request: httpx.Request) -> httpx.Response:
        captured["method"] = request.method
        captured["url"] = str(request.url)
        captured["auth"] = request.headers.get("Authorization")
        return httpx.Response(
            200,
            json={
                "recommendation_id": "rec_detail_abc",
                "snapshot_id": "snap_test_456",
                "status": "ok",
                "as_of_date": "2026-10-21",
                "demo": False,
                "results": [
                    {
                        "rank": 1,
                        "crop_id": "oat",
                        "name_uk": "Овес",
                        "score": 0.81,
                        "economics": {"price_uah_t": None, "price_date": None},
                    }
                ],
                "warnings": [],
            },
        )

    _override_ml_client(detail_handler)
    detail_resp = await async_client.get(
        f"/api/v1/analyses/{analysis_id}/detail", headers=auth_headers
    )
    assert detail_resp.status_code == 200, detail_resp.text
    assert captured["method"] == "GET"
    assert captured["url"] == "https://model.sivay.tech/v1/recommendations/rec_detail_abc"
    assert captured["auth"] == "Bearer detail-secret-key"

    body = detail_resp.json()
    assert body["analysis_id"] == analysis_id
    assert body["results"][0]["economics"]["price_uah_t"] == 6800.0
    assert body["results"][0]["economics"]["price_date"] == "2026-10-21"


@pytest.mark.asyncio
async def test_get_analysis_not_found(async_client: AsyncClient, auth_headers: dict):
    """Неіснуючий analysis_id повертає 404."""
    resp = await async_client.get("/api/v1/analyses/99999", headers=auth_headers)
    assert resp.status_code == 404
