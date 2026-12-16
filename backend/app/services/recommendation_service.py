import asyncio
import datetime
import json
import logging
from collections.abc import Callable, Sequence
from contextlib import AbstractAsyncContextManager
from typing import Any

import httpx
import shapely.geometry
from fastapi import HTTPException, status
from geoalchemy2.shape import to_shape
from pydantic import ValidationError
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import settings
from app.core.database import AsyncSessionLocal
from app.core.ws_manager import ws_manager
from app.crud.crud_analysis import create_analysis, update_analysis_result
from app.crud.crud_field import get_field
from app.crud.crud_market_product import get_latest_market_prices
from app.crud.crud_plot import get_plot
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
    RecommendationAcceptedResponse,
    RecommendationEconomicsSchema,
    RecommendationRequest,
    RecommendationResponse,
)

SUPPORTED_GEOMETRY_TYPES = {"Polygon", "MultiPolygon"}
logger = logging.getLogger(__name__)
_background_tasks: set[asyncio.Task[Any]] = set()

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
        compare_crops=request_in.compare_crops or None,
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
            # Ціна з'явилась з парсера: «немає ціни» більше не відповідає дійсності.
            item.missing_price = False
            item.economics_issues = [
                code for code in item.economics_issues if code != "ECON_PRICE_MISSING"
            ]
            item.economics_notes_uk = [
                note for note in item.economics_notes_uk if note != "Немає ринкової ціни"
            ]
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


async def _request_ml_json(
    method: str,
    path: str,
    *,
    json_payload: dict[str, Any] | None = None,
    query_params: dict[str, Any] | None = None,
    http_client: httpx.AsyncClient | None = None,
) -> dict[str, Any]:
    """Виконує HTTP-запит до ML-сервісу з Bearer-авторизацією та повертає сирий JSON."""
    endpoint = f"{settings.MODEL_API_URL.rstrip('/')}{path}"
    headers = {"Authorization": f"Bearer {settings.SIVAY_API_KEY}"}

    async def _dispatch(client: httpx.AsyncClient) -> httpx.Response:
        return await client.request(
            method,
            endpoint,
            json=json_payload,
            params=query_params,
            headers=headers,
            timeout=settings.MODEL_API_TIMEOUT_SECONDS,
        )

    max_attempts = 2
    try:
        response: httpx.Response | None = None
        for attempt in range(1, max_attempts + 1):
            try:
                if http_client is not None:
                    response = await _dispatch(http_client)
                else:
                    async with httpx.AsyncClient(
                        timeout=settings.MODEL_API_TIMEOUT_SECONDS
                    ) as client:
                        response = await _dispatch(client)
                break
            except httpx.TimeoutException as exc:
                if attempt < max_attempts:
                    logger.warning(
                        "Таймаут запиту до ML-сервісу (%s %s), спроба %s/%s. Повторюємо запит.",
                        method,
                        endpoint,
                        attempt,
                        max_attempts,
                    )
                    continue
                raise HTTPException(
                    status_code=status.HTTP_504_GATEWAY_TIMEOUT,
                    detail="Перевищено час очікування відповіді від ML-сервісу рекомендацій",
                ) from exc

        assert response is not None
        response.raise_for_status()
        data = response.json()
        if not isinstance(data, dict):
            raise ValueError("ML-сервіс повернув не JSON-об'єкт")
        return data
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
    except ValueError as exc:
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail="Отримано некоректну відповідь від ML-сервісу рекомендацій",
        ) from exc


async def _send_ml_request(
    method: str,
    path: str,
    *,
    json_payload: dict[str, Any] | None = None,
    http_client: httpx.AsyncClient | None = None,
) -> MLRecommendationResponse:
    """Спільний HTTP-транспорт до ML-сервісу з валідацією MLRecommendationResponse."""
    response_data = await _request_ml_json(
        method,
        path,
        json_payload=json_payload,
        http_client=http_client,
    )
    try:
        return MLRecommendationResponse.model_validate(response_data)
    except ValidationError as exc:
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


async def fetch_ml_recommendation_analysis(
    recommendation_id: str,
    *,
    http_client: httpx.AsyncClient | None = None,
) -> dict[str, Any]:
    """Отримує погодні метрики, індекси, знімки, issues та декомпозицію бала з ML-сервісу."""
    return await _request_ml_json(
        "GET",
        f"/recommendations/{recommendation_id}/analysis",
        http_client=http_client,
    )


async def _fetch_optional_index_observations(
    ml_field_id: str,
    index_name: str,
    *,
    http_client: httpx.AsyncClient | None = None,
) -> list[dict[str, Any]]:
    """
    Отримує масив observations з GET /v1/fields/{field_id}/indices?index=...
    Повертає [] при 404 (коли серія для поля не завантажувалась у ML-сервіс).
    """
    try:
        payload = await _request_ml_json(
            "GET",
            f"/fields/{ml_field_id}/indices",
            query_params={"index": index_name},
            http_client=http_client,
        )
        observations = (payload.get("data") or {}).get("observations")
        return observations if isinstance(observations, list) else []
    except HTTPException as exc:
        logger.debug(
            "Індекси %s для field_id=%s недоступні (%s)",
            index_name,
            ml_field_id,
            exc.detail,
        )
        return []


def _normalize_indices(
    raw_indices: Any,
    observations_by_index: dict[str, list[dict[str, Any]]] | None = None,
) -> dict[str, Any]:
    """Об'єднує зведення індексів із /analysis та масив observations (мінімум [])."""
    normalized: dict[str, Any] = {}
    if isinstance(raw_indices, dict):
        for index_name, index_payload in raw_indices.items():
            if isinstance(index_payload, dict):
                item = dict(index_payload)
                if not isinstance(item.get("observations"), list):
                    item["observations"] = []
                normalized[index_name] = item
            else:
                normalized[index_name] = index_payload

    if observations_by_index:
        for index_name, observations in observations_by_index.items():
            if not observations:
                continue
            existing = normalized.get(index_name)
            if isinstance(existing, dict):
                if not existing.get("observations"):
                    existing["observations"] = observations
            elif existing is None:
                normalized[index_name] = {"observations": observations}

    return normalized


def _merge_analysis_data(
    ml_response: MLRecommendationResponse,
    analysis_data: dict[str, Any] | None,
    observations_by_index: dict[str, list[dict[str, Any]]] | None = None,
) -> dict[str, Any]:
    """Об'єднує базову рекомендацію та дані з /analysis без перезапису economics."""
    merged = ml_response.model_dump()
    if not analysis_data:
        if observations_by_index:
            merged["indices"] = _normalize_indices({}, observations_by_index)
        return merged

    crop_map = {
        str(crop["crop_id"]): crop
        for crop in analysis_data.get("crops") or []
        if isinstance(crop, dict) and crop.get("crop_id")
    }

    for item in merged.get("results", []):
        crop_data = crop_map.get(item.get("crop_id", ""))
        if not crop_data:
            continue
        for field_name in ("gaez", "sowing", "weighted", "assessments"):
            if field_name in crop_data:
                item[field_name] = crop_data[field_name]

    merged["prepared_at"] = analysis_data.get("prepared_at")
    merged["algorithm"] = analysis_data.get("algorithm")
    merged["area_ha"] = analysis_data.get("area_ha")
    merged["region"] = analysis_data.get("region")
    merged["metrics"] = analysis_data.get("metrics") or {}
    merged["metric_dates"] = analysis_data.get("metric_dates") or {}
    merged["weather"] = analysis_data.get("weather") or {}
    merged["indices"] = _normalize_indices(
        analysis_data.get("indices"), observations_by_index
    )
    merged["images"] = analysis_data.get("images")
    merged["issues"] = analysis_data.get("issues") or []
    merged["source_errors"] = analysis_data.get("source_errors") or []

    return merged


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


async def _emit_analysis_progress(
    *,
    user_id: int,
    analysis_id: int,
    plot_id: int,
    field_id: int,
    stage: str,
    status_value: str,
    message: str | None = None,
    recommendation_id: str | None = None,
    result: dict[str, Any] | None = None,
    error: str | None = None,
) -> None:
    payload: dict[str, Any] = {
        "type": "analysis_progress",
        "analysis_id": analysis_id,
        "plot_id": plot_id,
        "field_id": field_id,
        "stage": stage,
        "status": status_value,
    }
    if message is not None:
        payload["message"] = message
    if recommendation_id is not None:
        payload["recommendation_id"] = recommendation_id
    if result is not None:
        payload["result"] = result
    if error is not None:
        payload["error"] = error
    await ws_manager.send_personal_message(user_id, payload)


async def run_plot_recommendations_task(
    *,
    analysis_id: int,
    plot_id: int,
    field_id: int,
    user_id: int,
    request_in: RecommendationRequest,
    session_factory: Callable[[], AbstractAsyncContextManager[AsyncSession]] = AsyncSessionLocal,
    ml_client_factory: Callable[[], AbstractAsyncContextManager[httpx.AsyncClient]] | None = None,
) -> None:
    """Фонова задача розрахунку ML-рекомендацій із публікацією прогресу через WebSocket."""
    try:
        async with session_factory() as db:
            await _emit_analysis_progress(
                user_id=user_id,
                analysis_id=analysis_id,
                plot_id=plot_id,
                field_id=field_id,
                stage="fetching_prices",
                status_value="processing",
                message="Отримуємо історію ділянки та актуальні ринкові ціни...",
            )

            plot = await get_plot(db, plot_id=plot_id)
            if not plot:
                raise ValueError("Ділянку не знайдено")

            history_records = await get_history_with_crops_by_plot_id(db, plot_id=plot_id)
            field = await get_field(db, field_id=field_id)
            market_prices = await get_latest_market_prices(
                db, region=field.region if field else None
            )

            ml_request = build_ml_request(
                plot=plot,
                history_records=history_records,
                request_in=request_in,
                market_prices=market_prices,
            )

            await _emit_analysis_progress(
                user_id=user_id,
                analysis_id=analysis_id,
                plot_id=plot_id,
                field_id=field_id,
                stage="running_ml",
                status_value="processing",
                message="Виконуємо ML-аналіз та підбір культур...",
            )

            if ml_client_factory is not None:
                async with ml_client_factory() as client:
                    ml_response = await call_ml_recommendations_api(
                        ml_request, http_client=client
                    )
            else:
                ml_response = await call_ml_recommendations_api(ml_request)

            ml_response = apply_market_prices_fallback(ml_response, market_prices)

            await update_analysis_result(
                db,
                analysis_id=analysis_id,
                status=ml_response.status,
                recommendation_id=ml_response.recommendation_id,
                snapshot_id=ml_response.snapshot_id,
                as_of_date=_resolve_as_of_date(
                    ml_response.as_of_date, request_in.as_of_date
                ),
            )

            result_payload = RecommendationResponse(
                analysis_id=analysis_id,
                plot_id=plot_id,
                field_id=field_id,
                **ml_response.model_dump(),
            )
            await _emit_analysis_progress(
                user_id=user_id,
                analysis_id=analysis_id,
                plot_id=plot_id,
                field_id=field_id,
                stage="completed",
                status_value=ml_response.status,
                message="Аналіз успішно завершено.",
                recommendation_id=ml_response.recommendation_id,
                result=result_payload.model_dump(mode="json"),
            )
    except Exception as exc:
        error_detail = exc.detail if isinstance(exc, HTTPException) else str(exc)
        logger.error(
            "Помилка фонового аналізу analysis_id=%s plot_id=%s: %s",
            analysis_id,
            plot_id,
            error_detail,
        )
        try:
            async with session_factory() as err_db:
                await update_analysis_result(
                    err_db,
                    analysis_id=analysis_id,
                    status="failed",
                )
        except Exception as db_exc:
            logger.error(
                "Не вдалося оновити статус failed для analysis_id=%s: %s",
                analysis_id,
                db_exc,
            )

        await _emit_analysis_progress(
            user_id=user_id,
            analysis_id=analysis_id,
            plot_id=plot_id,
            field_id=field_id,
            stage="failed",
            status_value="failed",
            error=str(error_detail),
        )


async def start_plot_recommendations_background(
    db: AsyncSession,
    *,
    plot: Plot,
    user_id: int,
    request_in: RecommendationRequest,
    session_factory: Callable[[], AbstractAsyncContextManager[AsyncSession]] = AsyncSessionLocal,
    ml_client_factory: Callable[[], AbstractAsyncContextManager[httpx.AsyncClient]] | None = None,
) -> RecommendationAcceptedResponse:
    """Створює запис аналізу зі статусом processing і запускає фонову задачу."""
    analysis = await create_analysis(
        db,
        user_id=user_id,
        field_id=plot.field_id,
        plot_id=plot.id,
        recommendation_id=None,
        snapshot_id=None,
        status="processing",
        harvest_year=request_in.target_season.harvest_year,
        as_of_date=request_in.as_of_date,
    )

    task = asyncio.create_task(
        run_plot_recommendations_task(
            analysis_id=analysis.id,
            plot_id=plot.id,
            field_id=plot.field_id,
            user_id=user_id,
            request_in=request_in,
            session_factory=session_factory,
            ml_client_factory=ml_client_factory,
        )
    )
    _background_tasks.add(task)
    task.add_done_callback(_background_tasks.discard)

    return RecommendationAcceptedResponse(
        analysis_id=analysis.id,
        plot_id=plot.id,
        field_id=plot.field_id,
        status="processing",
    )


async def get_plot_recommendations(
    db: AsyncSession,
    *,
    plot: Plot,
    user_id: int,
    request_in: RecommendationRequest,
    http_client: httpx.AsyncClient | None = None,
) -> RecommendationResponse:
    """Синхронний хелпер розрахунку рекомендацій (за потреби прямого виклику)."""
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
    """Завантажує рекомендацію та /analysis з ML-сервісу й збагачує цінами парсера."""
    if analysis.status == "processing":
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Аналіз ще виконується",
        )
    if not analysis.recommendation_id:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Для цього аналізу відсутній ідентифікатор рекомендації ML-сервісу",
        )

    ml_response, analysis_result = await asyncio.gather(
        fetch_ml_recommendation_by_id(
            analysis.recommendation_id, http_client=http_client
        ),
        fetch_ml_recommendation_analysis(
            analysis.recommendation_id, http_client=http_client
        ),
        return_exceptions=True,
    )

    if isinstance(ml_response, BaseException):
        raise ml_response

    if isinstance(analysis_result, Exception):
        logger.warning(
            "Не вдалося отримати /analysis для recommendation_id=%s: %s",
            analysis.recommendation_id,
            analysis_result,
        )
        analysis_data: dict[str, Any] | None = None
    elif isinstance(analysis_result, BaseException):
        raise analysis_result
    else:
        analysis_data = analysis_result

    ml_field_id = (
        (analysis_data or {}).get("field", {}).get("field_id")
        if isinstance((analysis_data or {}).get("field"), dict)
        else None
    ) or (str(analysis.plot_id) if analysis.plot_id is not None else None)

    observations_by_index: dict[str, list[dict[str, Any]]] | None = None
    if ml_field_id:
        ndvi_obs, ndmi_obs = await asyncio.gather(
            _fetch_optional_index_observations(
                ml_field_id, "NDVI", http_client=http_client
            ),
            _fetch_optional_index_observations(
                ml_field_id, "NDMI", http_client=http_client
            ),
        )
        observations_by_index = {"NDVI": ndvi_obs, "NDMI": ndmi_obs}

    region = analysis.field.region if analysis.field else None
    market_prices = await get_latest_market_prices(db, region=region)
    ml_response = apply_market_prices_fallback(ml_response, market_prices)

    merged_payload = _merge_analysis_data(
        ml_response, analysis_data, observations_by_index
    )

    return AnalysisDetailResponse(
        analysis_id=analysis.id,
        field_id=analysis.field_id,
        plot_id=analysis.plot_id,
        field_name=analysis.field.name if analysis.field else None,
        plot_label=analysis.plot.label if analysis.plot else None,
        harvest_year=analysis.harvest_year,
        created_at=analysis.created_at,
        **merged_payload,
    )