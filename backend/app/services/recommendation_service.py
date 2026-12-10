import datetime
import json
import logging
from collections.abc import Sequence
from typing import Any

import httpx
import shapely.geometry
from fastapi import HTTPException, status
from geoalchemy2.shape import to_shape
from pydantic import ValidationError
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import settings
from app.crud.crud_analysis import create_analysis
from app.crud.crud_field import get_field
from app.crud.crud_market_product import get_latest_market_prices
from app.crud.crud_plot_history import get_history_with_crops_by_plot_id
from app.models.analysis import Analysis
from app.models.plot import Plot
from app.models.plot_history import PlotHistory
from app.schemas.analysis import AnalysisDetailResponse
from app.schemas.recommendation import (
    MLCropHistoryItemSchema,
    MLFieldSchema,
    MLHistoryGapItemSchema,
    MLRecommendationRequest,
    MLRecommendationResponse,
    RecommendationEconomicsSchema,
    RecommendationRequest,
    RecommendationResponse,
)

SUPPORTED_GEOMETRY_TYPES = {"Polygon", "MultiPolygon"}

logger = logging.getLogger(__name__)

# Точний мапінг 19 культур БД у коди каталогу ML-моделі
UKRAINIAN_CROP_TO_ML_CODE: dict[str, str] = {
    "пшениця озима": "wheat_winter",
    "пшениця яра": "wheat_spring",
    "пшениця тверда": "wheat_durum",
    "кукурудза": "maize_grain",
    "ячмінь озимий": "barley_winter",
    "ячмінь ярий": "barley_spring",
    "жито": "rye",
    "овес": "oat",
    "просо": "millet",
    "гречка": "buckwheat",
    "сорго": "sorghum",
    "тритикале": "triticale",
    "соя": "soybean",
    "горох": "pea_dry",
    "соняшник": "sunflower",
    "ріпак озимий": "rapeseed_winter",
    "ріпак ярий": "rapeseed_spring",
    "гірчиця": "mustard",
    "цукровий буряк": "sugar_beet",
    # Додаткові аліаси
    "пшениця": "wheat_winter",
    "ячмінь": "barley_spring",
    "ріпак": "rapeseed_winter",
}


def geometry_to_geojson(geom: Any) -> dict[str, Any]:
    """Конвертує геометрію PostGIS (або dict) у валідний GeoJSON словник Polygon/MultiPolygon."""
    if geom is None:
        raise ValueError("Геометрія ділянки відсутня")

    if isinstance(geom, dict):
        geojson = geom
    else:
        shape = to_shape(geom)
        geojson = json.loads(json.dumps(shapely.geometry.mapping(shape)))

    geom_type = geojson.get("type")
    if geom_type not in SUPPORTED_GEOMETRY_TYPES:
        raise ValueError(
            f"Непідтримуваний тип геометрії '{geom_type}'. Очікується Polygon або MultiPolygon."
        )

    return {
        "type": geom_type,
        "coordinates": geojson["coordinates"],
    }


VALID_ML_CROP_CODES: set[str] = set(UKRAINIAN_CROP_TO_ML_CODE.values())


def map_crop_name_to_ml_code(crop_name: str, crop_code: str | None = None) -> str | None:
    """Повертає валідний код культури для ML-моделі або None, якщо код невідомий."""
    if crop_code and crop_code.strip():
        return crop_code.strip()
    normalized = crop_name.strip().lower()
    if normalized in UKRAINIAN_CROP_TO_ML_CODE:
        return UKRAINIAN_CROP_TO_ML_CODE[normalized]
    if normalized in VALID_ML_CROP_CODES:
        return normalized
    return None


def split_history_and_gaps(
    history_records: Sequence[PlotHistory],
) -> tuple[list[MLCropHistoryItemSchema], list[MLHistoryGapItemSchema]]:
    """Розділяє історію посівів на заповнені сезони (crop_history) та пропуски (history_gaps)."""
    crop_history: list[MLCropHistoryItemSchema] = []
    history_gaps: list[MLHistoryGapItemSchema] = []

    for record in sorted(history_records, key=lambda r: r.year):
        if record.crop_id is None or record.crop is None:
            history_gaps.append(
                MLHistoryGapItemSchema(season_year=record.year, reason="unknown")
            )
            continue

        ml_code = map_crop_name_to_ml_code(record.crop.name, record.crop.code)
        if ml_code is None:
            logger.warning(
                "Культура id=%s name=%r не має коду ML-каталогу — передаємо рік %s у history_gaps",
                record.crop_id,
                record.crop.name,
                record.year,
            )
            history_gaps.append(
                MLHistoryGapItemSchema(season_year=record.year, reason="unknown")
            )
            continue

        crop_history.append(
            MLCropHistoryItemSchema(
                crop=ml_code,
                season_year=record.year,
            )
        )

    return crop_history, history_gaps


def build_ml_request(
    *,
    plot: Plot,
    history_records: Sequence[PlotHistory],
    request_in: RecommendationRequest,
    market_prices: dict[str, dict[str, Any]] | None = None,
) -> MLRecommendationRequest:
    """Формує повний payload запиту до зовнішнього ML-сервісу з даних БД і фронтенду."""
    geometry = geometry_to_geojson(plot.geom)
    crop_history, history_gaps = split_history_and_gaps(history_records)

    economics_payload: dict[str, Any] | None = (
        dict(request_in.economics) if request_in.economics is not None else None
    )
    if market_prices:
        contract_prices = [
            {
                "crop": crop_code,
                "price": price_info["price_uah_t"],
                "unit": "t",
                "currency": "UAH",
            }
            for crop_code, price_info in market_prices.items()
            if price_info.get("price_uah_t") and price_info["price_uah_t"] > 0
        ]
        if contract_prices:
            if economics_payload is None:
                economics_payload = {"currency": "UAH"}
            economics_payload.setdefault("currency", "UAH")
            economics_payload.setdefault("contract_prices", contract_prices)

    return MLRecommendationRequest(
        field=MLFieldSchema(
            field_id=str(plot.id),
            geometry=geometry,
            crs="EPSG:4326",
        ),
        as_of_date=request_in.as_of_date,
        target_season=request_in.target_season,
        crop_history=crop_history,
        history_gaps=history_gaps,
        management=request_in.management,
        constraints=request_in.constraints,
        economics=economics_payload,
        personalization=request_in.personalization,
        options=request_in.options,
    )


def apply_market_prices_fallback(
    ml_response: MLRecommendationResponse,
    market_prices: dict[str, dict[str, Any]],
) -> MLRecommendationResponse:
    """Підставляє ціни парсера у відповідь, якщо ML-модель повернула null у блоці economics."""
    if not market_prices or not ml_response.results:
        return ml_response

    for item in ml_response.results:
        price_info = market_prices.get(item.crop_id)
        if not price_info:
            continue

        if item.economics is None:
            item.economics = RecommendationEconomicsSchema()

        if item.economics.price_uah_t is None:
            item.economics.price_uah_t = price_info["price_uah_t"]
        if item.economics.price_date is None:
            item.economics.price_date = price_info["price_date"]
        if (
            item.economics.yield_t_field is not None
            and item.economics.revenue_uah_field is None
            and item.economics.price_uah_t is not None
        ):
            item.economics.revenue_uah_field = round(
                item.economics.yield_t_field * item.economics.price_uah_t, 2
            )

    return ml_response


async def _send_ml_request(
    method: str,
    path: str,
    *,
    json_payload: dict[str, Any] | None = None,
    http_client: httpx.AsyncClient | None = None,
) -> MLRecommendationResponse:
    """Спільний HTTP-транспорт до ML-сервісу з Bearer-авторизацією та обробкою помилок."""
    endpoint = f"{settings.MODEL_API_URL.rstrip('/')}{path}"
    headers = {"Authorization": f"Bearer {settings.SIVAY_API_KEY}"}

    async def _dispatch(client: httpx.AsyncClient) -> httpx.Response:
        return await client.request(
            method,
            endpoint,
            json=json_payload,
            headers=headers,
        )

    try:
        if http_client is not None:
            response = await _dispatch(http_client)
        else:
            async with httpx.AsyncClient(
                timeout=settings.MODEL_API_TIMEOUT_SECONDS
            ) as client:
                response = await _dispatch(client)

        response.raise_for_status()
        response_data = response.json()
        return MLRecommendationResponse.model_validate(response_data)
    except httpx.TimeoutException as exc:
        raise HTTPException(
            status_code=status.HTTP_504_GATEWAY_TIMEOUT,
            detail="Перевищено час очікування відповіді від ML-сервісу рекомендацій",
        ) from exc
    except httpx.HTTPStatusError as exc:
        response_text = exc.response.text
        logger.error(
            "ML-сервіс повернув помилку HTTP %s на %s %s. Payload: %s | Response: %s",
            exc.response.status_code,
            method,
            endpoint,
            json.dumps(json_payload, ensure_ascii=False) if json_payload is not None else None,
            response_text,
        )
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail=f"ML-сервіс повернув помилку (HTTP {exc.response.status_code}): {response_text}",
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


async def call_ml_recommendations_api(
    ml_request: MLRecommendationRequest,
    *,
    http_client: httpx.AsyncClient | None = None,
) -> MLRecommendationResponse:
    """Асинхронно відправляє POST-запит на ML-сервіс для генерації рекомендацій."""
    payload = ml_request.model_dump(mode="json", exclude_none=True)
    return await _send_ml_request(
        "POST",
        "/recommendations",
        json_payload=payload,
        http_client=http_client,
    )


async def fetch_ml_recommendation_by_id(
    recommendation_id: str,
    *,
    http_client: httpx.AsyncClient | None = None,
) -> MLRecommendationResponse:
    """Отримує збережені деталі рекомендації з ML-сервісу за recommendation_id."""
    return await _send_ml_request(
        "GET",
        f"/recommendations/{recommendation_id}",
        http_client=http_client,
    )


def _resolve_as_of_date(
    ml_as_of_date: datetime.date | str | None, fallback: datetime.date
) -> datetime.date:
    if isinstance(ml_as_of_date, datetime.date):
        return ml_as_of_date
    if isinstance(ml_as_of_date, str):
        try:
            return datetime.date.fromisoformat(ml_as_of_date)
        except ValueError:
            pass
    return fallback


async def get_plot_recommendations(
    db: AsyncSession,
    *,
    plot: Plot,
    user_id: int,
    request_in: RecommendationRequest,
    http_client: httpx.AsyncClient | None = None,
) -> RecommendationResponse:
    """Отримує історію ділянки, ціни парсера, звертається до ML-моделі та зберігає запуск у БД."""
    history_records = await get_history_with_crops_by_plot_id(db, plot_id=plot.id)
    field = await get_field(db, field_id=plot.field_id)
    market_prices = await get_latest_market_prices(
        db, region=field.region if field else None
    )

    try:
        ml_request = build_ml_request(
            plot=plot,
            history_records=history_records,
            request_in=request_in,
            market_prices=market_prices,
        )
    except ValueError as exc:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            detail=str(exc),
        ) from exc

    ml_response = await call_ml_recommendations_api(
        ml_request, http_client=http_client
    )
    ml_response = apply_market_prices_fallback(ml_response, market_prices)

    analysis = await create_analysis(
        db,
        user_id=user_id,
        field_id=plot.field_id,
        plot_id=plot.id,
        recommendation_id=ml_response.recommendation_id,
        snapshot_id=ml_response.snapshot_id,
        status=ml_response.status,
        harvest_year=request_in.target_season.harvest_year,
        as_of_date=_resolve_as_of_date(ml_response.as_of_date, request_in.as_of_date),
    )

    return RecommendationResponse(
        analysis_id=analysis.id,
        plot_id=plot.id,
        field_id=plot.field_id,
        **ml_response.model_dump(),
    )


async def get_analysis_detail(
    db: AsyncSession,
    *,
    analysis: Analysis,
    http_client: httpx.AsyncClient | None = None,
) -> AnalysisDetailResponse:
    """Завантажує повні деталі рекомендації з ML-сервісу та збагачує цінами парсера."""
    if not analysis.recommendation_id:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Для цього аналізу відсутній ідентифікатор рекомендації ML-сервісу",
        )

    ml_response = await fetch_ml_recommendation_by_id(
        analysis.recommendation_id, http_client=http_client
    )
    region = analysis.field.region if analysis.field else None
    market_prices = await get_latest_market_prices(db, region=region)
    ml_response = apply_market_prices_fallback(ml_response, market_prices)

    return AnalysisDetailResponse(
        analysis_id=analysis.id,
        field_id=analysis.field_id,
        plot_id=analysis.plot_id,
        field_name=analysis.field.name if analysis.field else None,
        plot_label=analysis.plot.label if analysis.plot else None,
        harvest_year=analysis.harvest_year,
        created_at=analysis.created_at,
        **ml_response.model_dump(),
    )
