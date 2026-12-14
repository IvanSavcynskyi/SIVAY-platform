"""
Тести модуля Plots та PostGIS-валідації ST_Within.

Ключова логіка:
- Ділянка (Plot) має СУВОРО знаходитись всередині батьківського поля (Field).
- Якщо координати виходять за межі поля → 400 Bad Request.

Структура URL (вкладений ресурс):
  POST   /api/v1/fields/{field_id}/plots/
  GET    /api/v1/fields/{field_id}/plots/
  GET    /api/v1/fields/{field_id}/plots/{plot_id}
  DELETE /api/v1/fields/{field_id}/plots/{plot_id}
"""
import pytest
from httpx import AsyncClient

# ---------------------------------------------------------------------------
# Тестові GeoJSON-дані
# ---------------------------------------------------------------------------

# Батьківське поле: прямокутник 30.0–30.1 / 50.0–50.1
FIELD_GEOJSON = {
    "type": "Polygon",
    "coordinates": [
        [
            [30.0, 50.0],
            [30.1, 50.0],
            [30.1, 50.1],
            [30.0, 50.1],
            [30.0, 50.0],
        ]
    ],
}

# Валідна ділянка: добре всередині поля (відступ 0.01° з кожного боку)
VALID_PLOT_GEOJSON = {
    "type": "Polygon",
    "coordinates": [
        [
            [30.01, 50.01],
            [30.09, 50.01],
            [30.09, 50.09],
            [30.01, 50.09],
            [30.01, 50.01],
        ]
    ],
}

# Невалідна ділянка: повністю поза межами поля
INVALID_PLOT_GEOJSON = {
    "type": "Polygon",
    "coordinates": [
        [
            [31.0, 51.0],
            [31.1, 51.0],
            [31.1, 51.1],
            [31.0, 51.1],
            [31.0, 51.0],
        ]
    ],
}


# ---------------------------------------------------------------------------
# Допоміжна функція: створити поле та повернути його ID
# ---------------------------------------------------------------------------
async def _create_field(client: AsyncClient, headers: dict) -> int:
    resp = await client.post(
        "/api/v1/fields/",
        json={"name": "Батьківське поле", "geom": FIELD_GEOJSON},
        headers=headers,
    )
    assert resp.status_code == 201, resp.text
    return resp.json()["id"]


# ---------------------------------------------------------------------------
# Тести
# ---------------------------------------------------------------------------

@pytest.mark.asyncio
async def test_create_valid_plot(async_client: AsyncClient, auth_headers: dict):
    """
    Ділянка всередині поля:
    - ST_Within повертає True
    - Сервер відповідає 201
    - total_area розрахована PostGIS
    """
    field_id = await _create_field(async_client, auth_headers)

    response = await async_client.post(
        f"/api/v1/fields/{field_id}/plots/",
        json={"geom": VALID_PLOT_GEOJSON},
        headers=auth_headers,
    )
    assert response.status_code == 201, response.text

    data = response.json()
    assert data["field_id"] == field_id
    assert data["total_area"] is not None
    assert data["total_area"] > 0


@pytest.mark.asyncio
async def test_create_invalid_plot_outside_field(
    async_client: AsyncClient, auth_headers: dict
):
    """
    Ділянка поза межами поля:
    - ST_Within повертає False
    - Сервер відповідає 400 Bad Request
    """
    field_id = await _create_field(async_client, auth_headers)

    response = await async_client.post(
        f"/api/v1/fields/{field_id}/plots/",
        json={"geom": INVALID_PLOT_GEOJSON},
        headers=auth_headers,
    )
    assert response.status_code == 400, (
        f"Очікували 400, отримали {response.status_code}: {response.text}"
    )
    # Відповідь має містити опис помилки
    assert "detail" in response.json()


@pytest.mark.asyncio
async def test_list_plots_by_field(async_client: AsyncClient, auth_headers: dict):
    """GET /fields/{field_id}/plots/ повертає всі ділянки поля."""
    field_id = await _create_field(async_client, auth_headers)

    # Додаємо дві валідні ділянки
    for _ in range(2):
        await async_client.post(
            f"/api/v1/fields/{field_id}/plots/",
            json={"geom": VALID_PLOT_GEOJSON},
            headers=auth_headers,
        )

    response = await async_client.get(
        f"/api/v1/fields/{field_id}/plots/", headers=auth_headers
    )
    assert response.status_code == 200
    plots = response.json()
    assert isinstance(plots, list)
    assert len(plots) == 2


@pytest.mark.asyncio
async def test_get_plot_by_id(async_client: AsyncClient, auth_headers: dict):
    """GET /fields/{field_id}/plots/{plot_id} повертає конкретну ділянку."""
    field_id = await _create_field(async_client, auth_headers)

    create_resp = await async_client.post(
        f"/api/v1/fields/{field_id}/plots/",
        json={"geom": VALID_PLOT_GEOJSON},
        headers=auth_headers,
    )
    plot_id = create_resp.json()["id"]

    response = await async_client.get(
        f"/api/v1/fields/{field_id}/plots/{plot_id}", headers=auth_headers
    )
    assert response.status_code == 200
    assert response.json()["id"] == plot_id


@pytest.mark.asyncio
async def test_plot_access_requires_auth(async_client: AsyncClient, auth_headers: dict):
    """Запит до ділянок без токена повертає 401."""
    field_id = await _create_field(async_client, auth_headers)

    response = await async_client.get(f"/api/v1/fields/{field_id}/plots/")
    assert response.status_code == 401


@pytest.mark.asyncio
async def test_delete_plot(async_client: AsyncClient, auth_headers: dict):
    """DELETE /fields/{field_id}/plots/{plot_id} повертає 204."""
    field_id = await _create_field(async_client, auth_headers)

    create_resp = await async_client.post(
        f"/api/v1/fields/{field_id}/plots/",
        json={"geom": VALID_PLOT_GEOJSON},
        headers=auth_headers,
    )
    plot_id = create_resp.json()["id"]

    delete_resp = await async_client.delete(
        f"/api/v1/fields/{field_id}/plots/{plot_id}", headers=auth_headers
    )
    assert delete_resp.status_code == 204

    # Ділянка більше не доступна
    get_resp = await async_client.get(
        f"/api/v1/fields/{field_id}/plots/{plot_id}", headers=auth_headers
    )
    assert get_resp.status_code == 404


@pytest.mark.asyncio
async def test_create_and_update_plot_with_label(async_client: AsyncClient, auth_headers: dict):
    """Створення та оновлення ділянки з міткою label (A, B, C...)."""
    field_id = await _create_field(async_client, auth_headers)

    create_resp = await async_client.post(
        f"/api/v1/fields/{field_id}/plots/",
        json={"geom": VALID_PLOT_GEOJSON, "label": "A"},
        headers=auth_headers,
    )
    assert create_resp.status_code == 201
    data = create_resp.json()
    assert data["label"] == "A"
    plot_id = data["id"]

    # Оновлення label через PUT
    update_resp = await async_client.put(
        f"/api/v1/fields/{field_id}/plots/{plot_id}",
        json={"label": "B"},
        headers=auth_headers,
    )
    assert update_resp.status_code == 200
    assert update_resp.json()["label"] == "B"


@pytest.mark.asyncio
async def test_update_plot_outside_field_returns_400(async_client: AsyncClient, auth_headers: dict):
    """PUT / PATCH ділянки з геометрією поза межами поля має повертати 400."""
    field_id = await _create_field(async_client, auth_headers)

    create_resp = await async_client.post(
        f"/api/v1/fields/{field_id}/plots/",
        json={"geom": VALID_PLOT_GEOJSON, "label": "A", "year": 2026},
        headers=auth_headers,
    )
    assert create_resp.status_code == 201
    plot_id = create_resp.json()["id"]

    for method in (async_client.put, async_client.patch):
        resp = await method(
            f"/api/v1/fields/{field_id}/plots/{plot_id}",
            json={"geom": INVALID_PLOT_GEOJSON},
            headers=auth_headers,
        )
        assert resp.status_code == 400


@pytest.mark.asyncio
async def test_atomic_batch_layout_per_year_and_rollback(
    async_client: AsyncClient,
    auth_headers: dict,
    seeded_crop: int,
):
    """Атомарне збереження розбивки за роками та повний rollback при невалідній розбивці."""
    field_id = await _create_field(async_client, auth_headers)

    # Початкова ділянка для 2025 року (не має затиратися змінами 2026)
    resp_2025 = await async_client.post(
        f"/api/v1/fields/{field_id}/plots/",
        json={"geom": VALID_PLOT_GEOJSON, "label": "A", "year": 2025},
        headers=auth_headers,
    )
    assert resp_2025.status_code == 201

    # Дві суміжні ділянки в межах поля (30.0–30.1 / 50.0–50.1) для 2026 року
    left_half = {
        "type": "Polygon",
        "coordinates": [[[30.0, 50.0], [30.05, 50.0], [30.05, 50.1], [30.0, 50.1], [30.0, 50.0]]],
    }
    right_half = {
        "type": "Polygon",
        "coordinates": [[[30.05, 50.0], [30.1, 50.0], [30.1, 50.1], [30.05, 50.1], [30.05, 50.0]]],
    }

    batch_ok = await async_client.put(
        f"/api/v1/fields/{field_id}/plots/batch",
        json={
            "year": 2026,
            "plots": [
                {"label": "A", "geom": left_half, "crop_id": seeded_crop},
                {"label": "B", "geom": right_half, "crop_id": None},
            ],
        },
        headers=auth_headers,
    )
    assert batch_ok.status_code == 200, batch_ok.text
    created_2026 = batch_ok.json()
    assert len(created_2026) == 2

    # 2025 рік не змінився
    plots_2025 = await async_client.get(
        f"/api/v1/fields/{field_id}/plots/?year=2025", headers=auth_headers
    )
    assert len(plots_2025.json()) == 1

    # Невалідний batch (друга ділянка виходить за межі поля) -> 400 і повний rollback
    batch_fail = await async_client.put(
        f"/api/v1/fields/{field_id}/plots/batch",
        json={
            "year": 2026,
            "plots": [
                {"label": "X", "geom": left_half},
                {"label": "Y", "geom": INVALID_PLOT_GEOJSON},
            ],
        },
        headers=auth_headers,
    )
    assert batch_fail.status_code == 400

    # Ділянки 2026 року залишилися без змін (A, B, а не X)
    plots_2026_after = await async_client.get(
        f"/api/v1/fields/{field_id}/plots/?year=2026", headers=auth_headers
    )
    labels_2026 = [p["label"] for p in plots_2026_after.json()]
    assert labels_2026 == ["A", "B"]
@pytest.mark.asyncio
async def test_batch_layout_allows_float64_epsilon_on_diagonal_boundary(
    async_client: AsyncClient, auth_headers: dict
):
    """Допускає похибку float64 (~1e-12°) на діагональній межі, але блокує реальний вихід."""
    diagonal_field = {
        "type": "Polygon",
        "coordinates": [[[30.0, 50.0], [30.1, 50.0], [30.1, 50.1], [30.0, 50.0]]],
    }
    field_resp = await async_client.post(
        "/api/v1/fields/",
        json={"name": "Діагональне поле", "geom": diagonal_field},
        headers=auth_headers,
    )
    assert field_resp.status_code == 201, field_resp.text
    field_id = field_resp.json()["id"]

    # Імітуємо мікрозсув точки перетину на 1e-12° назовні від діагоналі (30.0,50.0)->(30.1,50.1)
    eps = 1e-12
    split_a = {
        "type": "Polygon",
        "coordinates": [
            [[30.0, 50.0], [30.05, 50.0], [30.05 - eps, 50.05 + eps], [30.0, 50.0]]
        ],
    }
    split_b = {
        "type": "Polygon",
        "coordinates": [
            [[30.05, 50.0], [30.1, 50.0], [30.1, 50.1], [30.05 - eps, 50.05 + eps], [30.05, 50.0]]
        ],
    }

    ok_resp = await async_client.put(
        f"/api/v1/fields/{field_id}/plots/batch",
        json={
            "year": 2026,
            "plots": [
                {"label": "A", "geom": split_a},
                {"label": "B", "geom": split_b},
            ],
        },
        headers=auth_headers,
    )
    assert ok_resp.status_code == 200, ok_resp.text

  
    real_outside = {
        "type": "Polygon",
        "coordinates": [
            [[30.0, 50.0], [30.05, 50.0], [30.05 - 1e-4, 50.05 + 1e-4], [30.0, 50.0]]
        ],
    }
    fail_resp = await async_client.put(
        f"/api/v1/fields/{field_id}/plots/batch",
        json={"year": 2026, "plots": [{"label": "A", "geom": real_outside}]},
        headers=auth_headers,
    )
    assert fail_resp.status_code == 400