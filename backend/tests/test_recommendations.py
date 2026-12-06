"""
Інтеграційні тести модуля ML-рекомендацій культур.

Покриває:
- Захист авторизацією (401) та перевірку прав доступу (403 / 404)
- Формування payload для ML-сервісу з геометрії PostGIS та plot_history з БД
- Порожню історію культур та значення за замовчуванням
- Статуси ML-відповіді (ok, limited, needs_input, abstain, error)
- Обробку таймаутів (504), мережевих збоїв та HTTP-помилок ML-сервісу (502)
- Валідацію вхідної схеми запиту від фронтенду (422)
"""
import json

import httpx
import pytest
from httpx import AsyncClient
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.deps import get_ml_http_client
from app.main import app as fastapi_app
from app.models.crop import Crop

FIELD_GEOJSON = {
    "type": "Polygon",
    "coordinates": [
        [
            [34.50, 49.59],
            [34.53, 49.59],
            [34.53, 49.62],
            [34.50, 49.62],
            [34.50, 49.59],
        ]
    ],
}

PLOT_GEOJSON = {
    "type": "Polygon",
    "coordinates": [
        [
            [34.501, 49.598],
            [34.523, 49.598],
            [34.523, 49.612],
            [34.501, 49.612],
            [34.501, 49.598],
        ]
    ],
}

SAMPLE_ML_RESPONSE = {
    "recommendation_id": "rec_e4dfccc8b25bb791ee1eb5fdb3884b42",
    "snapshot_id": "snap_5c58cd615e48634dc456a4b1155ec198",
    "status": "ok",
    "as_of_date": "2026-10-21",
    "demo": False,
    "results": [
        {
            "rank": 1,
            "crop_id": "oat",
            "name_uk": "Овес",
            "score": 0.8075,
            "score_explanation": "Центральне значення оцінки у шкалі 0–1",
            "economics": {
                "price_uah_t": None,
                "price_date": None,
                "yield_t_field": None,
                "revenue_uah_field": None,
                "costs_uah_field": None,
                "margin_uah_field": None,
            },
        }
    ],
    "warnings": [
        "Рекомендації містять умовні кандидати; врахуйте обмеження перед посівом."
    ],
}


async def _create_field_and_plot(
    async_client: AsyncClient, auth_headers: dict
) -> tuple[int, int]:
    field_resp = await async_client.post(
        "/api/v1/fields/",
        json={"name": "Поле Полтава", "geom": FIELD_GEOJSON},
        headers=auth_headers,
    )
    assert field_resp.status_code == 201, field_resp.text
    field_id = field_resp.json()["id"]

    plot_resp = await async_client.post(
        f"/api/v1/fields/{field_id}/plots/",
        json={"geom": PLOT_GEOJSON, "label": "A"},
        headers=auth_headers,
    )
    assert plot_resp.status_code == 201, plot_resp.text
    plot_id = plot_resp.json()["id"]
    return field_id, plot_id


def _override_ml_client(handler):
    transport = httpx.MockTransport(handler)

    async def _get_mock_client():
        async with httpx.AsyncClient(transport=transport) as client:
            yield client

    fastapi_app.dependency_overrides[get_ml_http_client] = _get_mock_client


@pytest.mark.asyncio
async def test_recommendations_success_with_db_geometry_and_history(
    async_client: AsyncClient,
    auth_headers: dict,
    db_session: AsyncSession,
):
    """Успішний запит підтягує геометрію та історію культур із БД і повертає результат ML."""
    field_id, plot_id = await _create_field_and_plot(async_client, auth_headers)

    soy = Crop(name="Соя")
    wheat = Crop(name="Пшениця озима")
    db_session.add_all([soy, wheat])
    await db_session.commit()
    await db_session.refresh(soy)
    await db_session.refresh(wheat)

    resp_2025 = await async_client.post(
        f"/api/v1/plots/{plot_id}/history/",
        json={"crop_id": soy.id, "year": 2025},
        headers=auth_headers,
    )
    assert resp_2025.status_code == 201
    resp_2026 = await async_client.post(
        f"/api/v1/plots/{plot_id}/history/",
        json={"crop_id": wheat.id, "year": 2026},
        headers=auth_headers,
    )
    assert resp_2026.status_code == 201

    captured: dict = {}

    def handler(request: httpx.Request) -> httpx.Response:
        captured["method"] = request.method
        captured["url"] = str(request.url)
        captured["body"] = json.loads(request.content.decode("utf-8"))
        return httpx.Response(200, json=SAMPLE_ML_RESPONSE)

    _override_ml_client(handler)

    frontend_payload = {
        "as_of_date": "2026-10-21",
        "target_season": {"harvest_year": 2027, "include": ["spring"]},
        "management": {"input_level": "high", "irrigation": "none"},
        "constraints": {"excluded_crops": ["sunflower"]},
        "options": {"max_results": 5, "language": "uk"},
    }
    response = await async_client.post(
        f"/api/v1/plots/{plot_id}/recommendations",
        json=frontend_payload,
        headers=auth_headers,
    )
    assert response.status_code == 200, response.text

    # Перевіряємо запит, сформований для зовнішнього ML-сервісу
    assert captured["method"] == "POST"
    assert captured["url"] == "https://model.sivay.tech/v1/recommendations"
    ml_body = captured["body"]
    assert ml_body["field"]["field_id"] == str(plot_id)
    assert ml_body["field"]["crs"] == "EPSG:4326"
    assert ml_body["field"]["geometry"]["type"] == "Polygon"
    assert len(ml_body["field"]["geometry"]["coordinates"][0]) == 5
    assert ml_body["as_of_date"] == "2026-10-21"
    assert ml_body["target_season"] == {"harvest_year": 2027, "include": ["spring"]}
    assert ml_body["crop_history"] == [
        {"crop": "soybean", "year": 2025},
        {"crop": "wheat_winter", "year": 2026},
    ]
    assert ml_body["management"] == {"input_level": "high", "irrigation": "none"}
    assert ml_body["constraints"] == {"excluded_crops": ["sunflower"]}
    assert ml_body["options"] == {"max_results": 5, "language": "uk"}
    assert "economics" not in ml_body
    assert "personalization" not in ml_body

    # Перевіряємо відповідь для фронтенду
    data = response.json()
    assert data["plot_id"] == plot_id
    assert data["field_id"] == field_id
    assert data["recommendation_id"] == SAMPLE_ML_RESPONSE["recommendation_id"]
    assert data["status"] == "ok"
    assert len(data["results"]) == 1
    assert data["results"][0]["crop_id"] == "oat"
    assert data["results"][0]["name_uk"] == "Овес"
    assert len(data["warnings"]) == 1


@pytest.mark.asyncio
async def test_recommendations_empty_history_and_defaults(
    async_client: AsyncClient,
    auth_headers: dict,
):
    """Якщо історія посівів порожня — передається [], а опціональні поля отримують дефолти."""
    _, plot_id = await _create_field_and_plot(async_client, auth_headers)

    captured: dict = {}

    def handler(request: httpx.Request) -> httpx.Response:
        captured["body"] = json.loads(request.content.decode("utf-8"))
        return httpx.Response(200, json=SAMPLE_ML_RESPONSE)

    _override_ml_client(handler)

    response = await async_client.post(
        f"/api/v1/plots/{plot_id}/recommendations",
        json={
            "target_season": {"harvest_year": 2027, "include": ["winter", "spring"]},
            "economics": {"currency": "UAH"},
            "personalization": {"risk_profile": "balanced"},
        },
        headers=auth_headers,
    )
    assert response.status_code == 200, response.text

    ml_body = captured["body"]
    assert ml_body["crop_history"] == []
    assert ml_body["management"] == {"input_level": "high", "irrigation": "none"}
    assert ml_body["constraints"] == {"excluded_crops": []}
    assert ml_body["options"] == {"max_results": 5, "language": "uk"}
    assert ml_body["economics"] == {"currency": "UAH"}
    assert ml_body["personalization"] == {"risk_profile": "balanced"}


@pytest.mark.asyncio
@pytest.mark.parametrize(
    "ml_status",
    ["limited", "needs_input", "abstain", "error"],
)
async def test_recommendations_handles_non_ok_model_statuses(
    async_client: AsyncClient,
    auth_headers: dict,
    ml_status: str,
):
    """Статуси limited, needs_input, abstain, error повертаються у структурованій схемі."""
    _, plot_id = await _create_field_and_plot(async_client, auth_headers)

    def handler(request: httpx.Request) -> httpx.Response:
        return httpx.Response(
            200,
            json={
                "recommendation_id": "rec_status_test",
                "status": ml_status,
                "results": None,
                "warnings": ["Потрібні додаткові дані"],
                "missing_inputs": ["soil_ph"] if ml_status == "needs_input" else None,
            },
        )

    _override_ml_client(handler)

    response = await async_client.post(
        f"/api/v1/plots/{plot_id}/recommendations",
        json={"target_season": {"harvest_year": 2027, "include": ["spring"]}},
        headers=auth_headers,
    )
    assert response.status_code == 200, response.text
    data = response.json()
    assert data["status"] == ml_status
    assert data["results"] == []
    assert data["warnings"] == ["Потрібні додаткові дані"]


@pytest.mark.asyncio
async def test_recommendations_requires_auth(
    async_client: AsyncClient,
    auth_headers: dict,
):
    """Запит без токена повертає 401."""
    _, plot_id = await _create_field_and_plot(async_client, auth_headers)
    response = await async_client.post(
        f"/api/v1/plots/{plot_id}/recommendations",
        json={"target_season": {"harvest_year": 2027, "include": ["spring"]}},
    )
    assert response.status_code == 401


@pytest.mark.asyncio
async def test_recommendations_forbidden_for_other_user(
    async_client: AsyncClient,
    auth_headers: dict,
):
    """Інший користувач отримує 403 при спробі запросити рекомендації для чужої ділянки."""
    _, plot_id = await _create_field_and_plot(async_client, auth_headers)

    await async_client.post(
        "/api/v1/auth/register",
        json={"email": "otheruser@sivay.com", "password": "securepass123"},
    )
    login_resp = await async_client.post(
        "/api/v1/auth/login",
        data={"username": "otheruser@sivay.com", "password": "securepass123"},
    )
    other_headers = {"Authorization": f"Bearer {login_resp.json()['access_token']}"}

    response = await async_client.post(
        f"/api/v1/plots/{plot_id}/recommendations",
        json={"target_season": {"harvest_year": 2027, "include": ["spring"]}},
        headers=other_headers,
    )
    assert response.status_code == 403


@pytest.mark.asyncio
async def test_recommendations_plot_not_found(
    async_client: AsyncClient,
    auth_headers: dict,
):
    """Неіснуюча ділянка повертає 404."""
    response = await async_client.post(
        "/api/v1/plots/99999/recommendations",
        json={"target_season": {"harvest_year": 2027, "include": ["spring"]}},
        headers=auth_headers,
    )
    assert response.status_code == 404


@pytest.mark.asyncio
async def test_recommendations_timeout_returns_504(
    async_client: AsyncClient,
    auth_headers: dict,
):
    """Таймаут зовнішнього ML-сервісу мапиться у 504 Gateway Timeout."""
    _, plot_id = await _create_field_and_plot(async_client, auth_headers)

    def handler(request: httpx.Request) -> httpx.Response:
        raise httpx.ReadTimeout("Timed out", request=request)

    _override_ml_client(handler)

    response = await async_client.post(
        f"/api/v1/plots/{plot_id}/recommendations",
        json={"target_season": {"harvest_year": 2027, "include": ["spring"]}},
        headers=auth_headers,
    )
    assert response.status_code == 504


@pytest.mark.asyncio
async def test_recommendations_network_error_returns_502(
    async_client: AsyncClient,
    auth_headers: dict,
):
    """Мережева помилка з'єднання з ML-сервісом мапиться у 502 Bad Gateway."""
    _, plot_id = await _create_field_and_plot(async_client, auth_headers)

    def handler(request: httpx.Request) -> httpx.Response:
        raise httpx.ConnectError("Connection refused", request=request)

    _override_ml_client(handler)

    response = await async_client.post(
        f"/api/v1/plots/{plot_id}/recommendations",
        json={"target_season": {"harvest_year": 2027, "include": ["spring"]}},
        headers=auth_headers,
    )
    assert response.status_code == 502


@pytest.mark.asyncio
async def test_recommendations_upstream_http_error_returns_502(
    async_client: AsyncClient,
    auth_headers: dict,
):
    """HTTP 500/422 від ML-сервісу мапиться у 502 Bad Gateway."""
    _, plot_id = await _create_field_and_plot(async_client, auth_headers)

    def handler(request: httpx.Request) -> httpx.Response:
        return httpx.Response(503, json={"detail": "Service unavailable"})

    _override_ml_client(handler)

    response = await async_client.post(
        f"/api/v1/plots/{plot_id}/recommendations",
        json={"target_season": {"harvest_year": 2027, "include": ["spring"]}},
        headers=auth_headers,
    )
    assert response.status_code == 502


@pytest.mark.asyncio
async def test_recommendations_invalid_frontend_payload_returns_422(
    async_client: AsyncClient,
    auth_headers: dict,
):
    """Некоректні параметри запиту від фронтенду відхиляються зі статусом 422."""
    _, plot_id = await _create_field_and_plot(async_client, auth_headers)

    response = await async_client.post(
        f"/api/v1/plots/{plot_id}/recommendations",
        json={
            "target_season": {"harvest_year": 2027, "include": []},
            "options": {"max_results": 10},
        },
        headers=auth_headers,
    )
    assert response.status_code == 422
