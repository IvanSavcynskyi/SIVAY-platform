import json
from collections.abc import Sequence
from typing import Any

import httpx
import shapely.geometry
from fastapi import HTTPException, status
from geoalchemy2.shape import to_shape
from pydantic import ValidationError
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import settings
from app.crud.crud_plot_history import get_history_with_crops_by_plot_id
from app.models.plot import Plot
from app.models.plot_history import PlotHistory
from app.schemas.recommendation import (
    MLCropHistoryItemSchema,
    MLFieldSchema,
    MLRecommendationRequest,
    MLRecommendationResponse,
    RecommendationRequest,
    RecommendationResponse,
)

SUPPORTED_GEOMETRY_TYPES = {"Polygon", "MultiPolygon"}

UKRAINIAN_CROP_TO_ML_CODE: dict[str, str] = {
    "соя": "soybean",
    "пшениця": "wheat_winter",
    "пшениця озима": "wheat_winter",
    "пшениця яра": "wheat_spring",
    "кукурудза": "corn",
    "соняшник": "sunflower",
    "ріпак": "rapeseed_winter",
    "ріпак озимий": "rapeseed_winter",
    "ріпак ярий": "rapeseed_spring",
    "ячмінь": "barley_spring",
    "ячмінь озимий": "barley_winter",
    "ячмінь ярий": "barley_spring",
    "горох": "peas",
    "гречка": "buckwheat",
    "овес": "oat",
    "жито": "rye",
    "цукровий буряк": "sugar_beet",
}


def geometry_to_geojson(geom: Any) -> dict[str, Any]:
    """Конвертує геометрію PostGIS (або dict) у валідний GeoJSON словник Polygon/MultiPolygon."""
    if geom is None:
        raise ValueError("Геометрія ділянки відсутня")

    if isinstance(geom, dict):
        geojson = geom
    else:
        shape = to_shape(geom)
        # Convert nested coordinate tuples produced by shapely.geometry.mapping into plain lists
        geojson = json.loads(json.dumps(shapely.geometry.mapping(shape)))

    geom_type = geojson.get("type")
    if geom_type not in SUPPORTED_GEOMETRY_TYPES:
        raise ValueError(
            f"Непідтримуваний тип геометрії '{geom_type}'. Очікується Polygon або MultiPolygon."
        )

    return geojson


def map_crop_name_to_ml_code(crop_name: str) -> str:
    """Перетворює назву культури з БД у код культури для ML-моделі."""
    normalized = crop_name.strip().lower()
    return UKRAINIAN_CROP_TO_ML_CODE.get(normalized, crop_name.strip())


def build_crop_history(
    history_records: Sequence[PlotHistory],
) -> list[MLCropHistoryItemSchema]:
    """Формує відсортований за роком список історії культур для ML-сервісу."""
    items: list[MLCropHistoryItemSchema] = []
    for record in sorted(history_records, key=lambda r: r.year):
        if record.crop is None:
            continue
        items.append(
            MLCropHistoryItemSchema(
                crop=map_crop_name_to_ml_code(record.crop.name),
                year=record.year,
            )
        )
    return items


def build_ml_request(
    *,
    plot: Plot,
    history_records: Sequence[PlotHistory],
    request_in: RecommendationRequest,
) -> MLRecommendationRequest:
    """Формує повний payload запиту до зовнішнього ML-сервісу з даних БД і фронтенду."""
    geometry = geometry_to_geojson(plot.geom)
    crop_history = build_crop_history(history_records)

    return MLRecommendationRequest(
        field=MLFieldSchema(
            field_id=str(plot.id),
            geometry=geometry,
            crs="EPSG:4326",
        ),
        as_of_date=request_in.as_of_date,
        target_season=request_in.target_season,
        crop_history=crop_history,
        management=request_in.management,
        constraints=request_in.constraints,
        economics=request_in.economics,
        personalization=request_in.personalization,
        options=request_in.options,
    )


async def call_ml_recommendations_api(
    ml_request: MLRecommendationRequest,
    *,
    http_client: httpx.AsyncClient | None = None,
) -> MLRecommendationResponse:
    """Асинхронно відправляє запит на ML-сервіс та обробляє мережеві/HTTP помилки."""
    endpoint = f"{settings.MODEL_API_URL.rstrip('/')}/recommendations"
    payload = ml_request.model_dump(mode="json", exclude_none=True)

    async def _send(client: httpx.AsyncClient) -> httpx.Response:
        return await client.post(endpoint, json=payload)

    try:
        if http_client is not None:
            response = await _send(http_client)
        else:
            async with httpx.AsyncClient(
                timeout=settings.MODEL_API_TIMEOUT_SECONDS
            ) as client:
                response = await _send(client)

        response.raise_for_status()
        response_data = response.json()
        return MLRecommendationResponse.model_validate(response_data)
    except httpx.TimeoutException as exc:
        raise HTTPException(
            status_code=status.HTTP_504_GATEWAY_TIMEOUT,
            detail="Перевищено час очікування відповіді від ML-сервісу рекомендацій",
        ) from exc
    except httpx.HTTPStatusError as exc:
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail=f"ML-сервіс повернув помилку (HTTP {exc.response.status_code})",
        ) from exc
    except httpx.RequestError as exc:
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail="Не вдалося з'єднатися з ML-сервісом рекомендацій",
        ) from exc
    except (ValueError, ValidationError) as exc:
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail="Отримано некоректну відповідь від ML-сервісу рекомендацій",
        ) from exc


async def get_plot_recommendations(
    db: AsyncSession,
    *,
    plot: Plot,
    request_in: RecommendationRequest,
    http_client: httpx.AsyncClient | None = None,
) -> RecommendationResponse:
    """Отримує історію ділянки, звертається до ML-моделі та повертає відповідь для фронтенду."""
    history_records = await get_history_with_crops_by_plot_id(db, plot_id=plot.id)
    try:
        ml_request = build_ml_request(
            plot=plot,
            history_records=history_records,
            request_in=request_in,
        )
    except ValueError as exc:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            detail=str(exc),
        ) from exc

    ml_response = await call_ml_recommendations_api(
        ml_request, http_client=http_client
    )

    return RecommendationResponse(
        plot_id=plot.id,
        field_id=plot.field_id,
        **ml_response.model_dump(),
    )
