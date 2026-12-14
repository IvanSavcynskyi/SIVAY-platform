"""
Інтеграційні тести модуля ML-рекомендацій культур.

Покриває:
- Захист авторизацією (401) та перевірку прав доступу (403 / 404)
- Передачу заголовка Authorization: Bearer <SIVAY_API_KEY> до ML-сервісу
- Мапінг кодів усіх культур (включно з maize_grain, pea_dry) та history_gaps (crop_id=None)
- Вибірку актуальних цін із market_products + crop_agrotender з урахуванням region та фолбек у economics
- Обробку статусів ML-відповіді (ok, limited, needs_input, abstain, error)
- Обробку таймаутів (504), мережевих збоїв та HTTP-помилок ML-сервісу (502)
- Валідацію вхідної схеми запиту від фронтенду (422)
"""
import datetime
import json

import httpx
import pytest
from httpx import AsyncClient
from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.deps import get_ml_http_client
from app.core.config import settings
from app.main import app as fastapi_app
from app.models.analysis import Analysis
from app.models.crop import Crop
from app.models.market_product import MarketProduct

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
                "yield_t_field": 10.0,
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
    async_client: AsyncClient,
    auth_headers: dict,
    *,
    region: str | None = "Полтавська",
    year: int = 2026,
) -> tuple[int, int]:
    field_resp = await async_client.post(
        "/api/v1/fields/",
        json={"name": "Поле Полтава", "geom": FIELD_GEOJSON, "region": region},
        headers=auth_headers,
    )
    assert field_resp.status_code == 201, field_resp.text
    field_id = field_resp.json()["id"]

    plot_resp = await async_client.post(
        f"/api/v1/fields/{field_id}/plots/",
        json={"geom": PLOT_GEOJSON, "label": "A", "year": year},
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
async def test_recommendations_success_with_bearer_codes_gaps_and_parser_prices(
    async_client: AsyncClient,
    auth_headers: dict,
    db_session: AsyncSession,
    monkeypatch: pytest.MonkeyPatch,
):
    """Перевіряє Bearer-токен, коди культур, history_gaps та підстановку цін парсера."""
    monkeypatch.setattr(settings, "SIVAY_API_KEY", "test-sivay-secret-token")

    field_id, plot_id = await _create_field_and_plot(
        async_client, auth_headers, region="Полтавська", year=2026
    )

    # Створюємо культури з правильними кодами каталогу
    corn = Crop(name="Кукурудза", code="maize_grain")
    oat = Crop(name="Овес", code="oat")
    pea = Crop(name="Горох", code=None)  # перевіряємо також фолбек мапінгу -> pea_dry
    db_session.add_all([corn, oat, pea])
    await db_session.commit()
    await db_session.refresh(corn)
    await db_session.refresh(oat)
    await db_session.refresh(pea)

    # Створюємо позицію market_products і зовнішню таблицю парсера crop_agrotender
    db_session.add(MarketProduct(crop_id=oat.id, name="Овес продовольчий"))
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
                price_producer TEXT,
                price_intermediary TEXT,
                price_non_vat_payer TEXT,
                region VARCHAR,
                transport VARCHAR,
                inserted_at TIMESTAMP
            )
            """
        )
    )
    await db_session.execute(
        text(
            """
            INSERT INTO crop_agrotender (trade_date, crop, price_producer, price_non_vat_payer, region)
            VALUES
                (:d_old, 'Овес продовольчий', '6 100', '5 900', 'Київська'),
                (:d_invalid, 'Овес продовольчий', '-', NULL, 'Полтавська'),
                (:d_new, 'Овес продовольчий', '7 250,50', '7 000', 'Полтавська')
            """
        ),
        {
            "d_old": datetime.date(2026, 10, 10),
            "d_invalid": datetime.date(2026, 10, 21),
            "d_new": datetime.date(2026, 10, 20),
        },
    )
    await db_session.commit()

    # Історія: 2024 (пропуск -> history_gaps), 2025 (Горох -> pea_dry), 2026 (Кукурудза -> maize_grain)
    assert (
        await async_client.post(
            f"/api/v1/plots/{plot_id}/history/",
            json={"crop_id": None, "year": 2024},
            headers=auth_headers,
        )
    ).status_code == 201
    assert (
        await async_client.post(
            f"/api/v1/plots/{plot_id}/history/",
            json={"crop_id": pea.id, "year": 2025},
            headers=auth_headers,
        )
    ).status_code == 201
    assert (
        await async_client.post(
            f"/api/v1/plots/{plot_id}/history/",
            json={"crop_id": corn.id, "year": 2026},
            headers=auth_headers,
        )
    ).status_code == 201

    captured: dict = {}

    def handler(request: httpx.Request) -> httpx.Response:
        captured["method"] = request.method
        captured["url"] = str(request.url)
        captured["auth"] = request.headers.get("Authorization")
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

    # Перевіряємо Authorization: Bearer <SIVAY_API_KEY> та сформований ML-запит
    assert captured["method"] == "POST"
    assert captured["url"] == "https://model.sivay.tech/v1/recommendations"
    assert captured["auth"] == "Bearer test-sivay-secret-token"

    ml_body = captured["body"]
    assert ml_body["field"]["field_id"] == str(plot_id)
    assert ml_body["field"]["crs"] == "EPSG:4326"
    assert ml_body["field"]["geometry"]["type"] == "Polygon"
    assert ml_body["crop_history"] == [
        {"crop": "pea_dry", "season_year": 2025},
        {"crop": "maize_grain", "season_year": 2026},
    ]
    assert ml_body["history_gaps"] == [
        {"season_year": 2024, "reason": "unknown"},
    ]
    assert ml_body["economics"]["contract_prices"] == [
        {"crop": "oat", "price": 7250.5, "unit": "t", "currency": "UAH"}
    ]

    # Перевіряємо, що ціна парсера підставилась у відповідь фронтенду там, де модель повернула null
    data = response.json()
    assert isinstance(data["analysis_id"], int)
    assert data["plot_id"] == plot_id
    assert data["field_id"] == field_id
    assert data["status"] == "ok"
    econ = data["results"][0]["economics"]
    assert econ["price_uah_t"] == 7250.5
    assert econ["price_date"] == "2026-10-20"
    assert econ["revenue_uah_field"] == 72505.0

    # Перевіряємо, що запис аналізу збережено в БД (analyses)
    saved_analysis = await db_session.get(Analysis, data["analysis_id"])
    assert saved_analysis is not None
    assert saved_analysis.field_id == field_id
    assert saved_analysis.plot_id == plot_id
    assert saved_analysis.recommendation_id == SAMPLE_ML_RESPONSE["recommendation_id"]
    assert saved_analysis.snapshot_id == SAMPLE_ML_RESPONSE["snapshot_id"]
    assert saved_analysis.status == "ok"
    assert saved_analysis.harvest_year == 2027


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
    assert ml_body["history_gaps"] == []
    assert ml_body["management"] == {"input_level": "high", "irrigation": "none"}
    assert ml_body["constraints"] == {"excluded_crops": []}
    assert ml_body["options"] == {"max_results": 5, "language": "uk"}
    assert ml_body["economics"]["currency"] == "UAH"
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
async def test_recommendations_timeout_retries_once_and_succeeds(
    async_client: AsyncClient,
    auth_headers: dict,
):
    """При першому таймауті виконується 1 повторний запит, і при успіху повертається 200."""
    _, plot_id = await _create_field_and_plot(async_client, auth_headers)
    attempts = {"count": 0}

    def handler(request: httpx.Request) -> httpx.Response:
        attempts["count"] += 1
        if attempts["count"] == 1:
            raise httpx.ReadTimeout("First attempt timed out", request=request)
        return httpx.Response(200, json=SAMPLE_ML_RESPONSE)

    _override_ml_client(handler)

    response = await async_client.post(
        f"/api/v1/plots/{plot_id}/recommendations",
        json={"target_season": {"harvest_year": 2027, "include": ["spring"]}},
        headers=auth_headers,
    )
    assert response.status_code == 200, response.text
    assert attempts["count"] == 2


@pytest.mark.asyncio
async def test_recommendations_timeout_returns_504(
    async_client: AsyncClient,
    auth_headers: dict,
):
    """Якщо обидві спроби падають по таймауту — повертається 504 Gateway Timeout."""
    _, plot_id = await _create_field_and_plot(async_client, auth_headers)
    attempts = {"count": 0}

    def handler(request: httpx.Request) -> httpx.Response:
        attempts["count"] += 1
        raise httpx.ReadTimeout("Timed out", request=request)

    _override_ml_client(handler)

    response = await async_client.post(
        f"/api/v1/plots/{plot_id}/recommendations",
        json={"target_season": {"harvest_year": 2027, "include": ["spring"]}},
        headers=auth_headers,
    )
    assert response.status_code == 504
    assert attempts["count"] == 2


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
    """HTTP 500/422 від ML-сервісу не ретраїться і мапиться у 502 Bad Gateway."""
    _, plot_id = await _create_field_and_plot(async_client, auth_headers)
    attempts = {"count": 0}

    def handler(request: httpx.Request) -> httpx.Response:
        attempts["count"] += 1
        return httpx.Response(422, json={"detail": [{"loc": ["body", "economics"], "msg": "Extra inputs are not permitted"}]})

    _override_ml_client(handler)

    response = await async_client.post(
        f"/api/v1/plots/{plot_id}/recommendations",
        json={"target_season": {"harvest_year": 2027, "include": ["spring"]}},
        headers=auth_headers,
    )
    assert response.status_code == 502
    assert attempts["count"] == 1
    assert "Extra inputs are not permitted" in response.json()["detail"]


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
            "options": {"max_results": 51},
        },
        headers=auth_headers,
    )
    assert response.status_code == 422


MODEL_RESPONSE_WITH_RATING = {
    **SAMPLE_ML_RESPONSE,
    "results": [
        {
            "rank": 1,
            "crop_id": "soybean",
            "name_uk": "Соя",
            "score": 1.0,
            "rating_index": 100.0,
            "suitability_index": 100.0,
            "profit_index": 100.0,
            "is_profitable": True,
            "is_selected": False,
            "economics": {"price_uah_t": 15000.0, "margin_uah_field": 385503.0},
        },
        {
            "rank": 8,
            "crop_id": "maize_grain",
            "name_uk": "Кукурудза",
            "score": 1.0,
            "rating_index": None,
            "suitability_index": 100.0,
            "profit_index": None,
            "is_profitable": None,
            "missing_price": True,
            "economics_notes_uk": ["Немає ринкової ціни"],
            "is_selected": True,
            "economics": {},
        },
    ],
    "rank_total": 12,
    "primary_ok": True,
    "no_profitable_crop": False,
    "economics_unknown": False,
    "selected_not_ranked": [
        {"crop_id": "millet", "name_uk": None, "reason": "Модель поки не оцінює цю культуру."}
    ],
    "rating_weights": {"suitability": 0.6, "profit": 0.4},
}


@pytest.mark.asyncio
async def test_recommendations_forward_compare_crops_and_return_rating_fields(
    async_client: AsyncClient,
    auth_headers: dict,
):
    """compare_crops іде до моделі, а нові поля рейтингу доходять до фронтенду без втрат."""
    _, plot_id = await _create_field_and_plot(async_client, auth_headers)
    captured: dict = {}

    def handler(request: httpx.Request) -> httpx.Response:
        captured["body"] = json.loads(request.content.decode("utf-8"))
        return httpx.Response(200, json=MODEL_RESPONSE_WITH_RATING)

    _override_ml_client(handler)

    response = await async_client.post(
        f"/api/v1/plots/{plot_id}/recommendations",
        json={
            "target_season": {"harvest_year": 2027, "include": ["spring"]},
            "compare_crops": ["maize_grain", "millet"],
            "options": {"max_results": 50, "language": "uk"},
        },
        headers=auth_headers,
    )
    assert response.status_code == 200, response.text

    ml_body = captured["body"]
    assert ml_body["compare_crops"] == ["maize_grain", "millet"]
    assert ml_body["options"] == {"max_results": 50, "language": "uk"}
    # Вибір не перетворюється на виключення: модель оцінює весь каталог.
    assert ml_body["constraints"] == {"excluded_crops": []}

    data = response.json()
    assert data["rank_total"] == 12
    assert data["primary_ok"] is True
    assert data["rating_weights"] == {"suitability": 0.6, "profit": 0.4}
    assert data["selected_not_ranked"] == [
        {"crop_id": "millet", "name_uk": None, "reason": "Модель поки не оцінює цю культуру."}
    ]
    soy, maize = data["results"]
    assert soy["rating_index"] == 100.0 and soy["is_profitable"] is True
    assert maize["rank"] == 8 and maize["is_selected"] is True
    assert maize["rating_index"] is None and maize["profit_index"] is None
    assert maize["is_profitable"] is None and maize["missing_price"] is True


@pytest.mark.asyncio
async def test_recommendations_without_selection_do_not_send_compare_crops(
    async_client: AsyncClient,
    auth_headers: dict,
):
    """Без вибору культур поле не надсилається, тож стара версія моделі лишається сумісною."""
    _, plot_id = await _create_field_and_plot(async_client, auth_headers)
    captured: dict = {}

    def handler(request: httpx.Request) -> httpx.Response:
        captured["body"] = json.loads(request.content.decode("utf-8"))
        return httpx.Response(200, json=SAMPLE_ML_RESPONSE)

    _override_ml_client(handler)

    response = await async_client.post(
        f"/api/v1/plots/{plot_id}/recommendations",
        json={"target_season": {"harvest_year": 2027, "include": ["spring"]}},
        headers=auth_headers,
    )
    assert response.status_code == 200, response.text
    assert "compare_crops" not in captured["body"]
    data = response.json()
    # Стара відповідь моделі без нових полів лишається валідною.
    assert data["rank_total"] is None
    assert data["selected_not_ranked"] == []
    assert data["results"][0]["rating_index"] is None
