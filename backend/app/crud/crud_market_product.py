import math
from typing import Any, Sequence

from sqlalchemy import (
    Column,
    Date,
    Integer,
    MetaData,
    String,
    Table,
    Text,
    Time,
    select,
    text,
)
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.crop import Crop
from app.models.market_product import MarketProduct

# Окрема метадата для зовнішньої таблиці парсера, щоб Alembic не намагався нею керувати
_parser_metadata = MetaData()
crop_agrotender_table = Table(
    "crop_agrotender",
    _parser_metadata,
    Column("id", Integer, primary_key=True),
    Column("trade_date", Date),
    Column("trade_time", Time),
    Column("company", String),
    Column("crop", String),
    Column("basis_type", String),
    Column("price_producer", Text),
    Column("price_intermediary", Text),
    Column("price_non_vat_payer", Text),
    Column("region", String),
    Column("transport", String),
)


def parse_parser_price(raw_value: Any) -> float | None:
    """Безпечно парсить текстову або числову ціну з crop_agrotender у float."""
    if raw_value is None or isinstance(raw_value, bool):
        return None

    if isinstance(raw_value, (int, float)):
        numeric = float(raw_value)
        return numeric if math.isfinite(numeric) else None

    cleaned = (
        str(raw_value)
        .strip()
        .replace("\u00a0", "")
        .replace(" ", "")
        .replace(",", ".")
    )
    if not cleaned:
        return None

    try:
        numeric = float(cleaned)
    except ValueError:
        return None

    return numeric if math.isfinite(numeric) else None


async def get_market_products(
    db: AsyncSession, *, limit: int = 100, offset: int = 0
) -> Sequence[MarketProduct]:
    """Повертає список товарних позицій із пагінацією."""
    stmt = select(MarketProduct).order_by(MarketProduct.id).limit(limit).offset(offset)
    result = await db.execute(stmt)
    return result.scalars().all()


async def get_market_product_by_id(
    db: AsyncSession, *, product_id: int
) -> MarketProduct | None:
    """Повертає товарну позицію за ID."""
    stmt = select(MarketProduct).where(MarketProduct.id == product_id)
    result = await db.execute(stmt)
    return result.scalars().first()


async def get_market_products_by_crop_id(
    db: AsyncSession, *, crop_id: int, limit: int = 100, offset: int = 0
) -> Sequence[MarketProduct]:
    """Повертає товарні позиції, прив'язані до конкретної культури."""
    stmt = (
        select(MarketProduct)
        .where(MarketProduct.crop_id == crop_id)
        .order_by(MarketProduct.id)
        .limit(limit)
        .offset(offset)
    )
    result = await db.execute(stmt)
    return result.scalars().all()


async def get_latest_market_prices(
    db: AsyncSession, *, region: str | None = None
) -> dict[str, dict[str, Any]]:
    """Повертає найсвіжіші ціни парсера з crop_agrotender, згруповані за кодом/назвою культури.

    Зв'язка: market_products.name == crop_agrotender.crop та market_products.crop_id -> crops.id.
    Якщо вказано region поля, пріоритет надається цінам цього регіону з фолбеком на загальноукраїнські.
    """
    table_check = await db.execute(text("SELECT to_regclass('crop_agrotender')"))
    if table_check.scalar() is None:
        return {}

    stmt = (
        select(
            Crop.code,
            Crop.name,
            crop_agrotender_table.c.trade_date,
            crop_agrotender_table.c.region,
            crop_agrotender_table.c.price_producer,
            crop_agrotender_table.c.price_non_vat_payer,
        )
        .select_from(
            crop_agrotender_table.join(
                MarketProduct,
                MarketProduct.name == crop_agrotender_table.c.crop,
            ).join(Crop, Crop.id == MarketProduct.crop_id)
        )
        .order_by(
            crop_agrotender_table.c.trade_date.desc(),
            crop_agrotender_table.c.trade_time.desc().nulls_last(),
            crop_agrotender_table.c.id.desc(),
        )
    )

    result = await db.execute(stmt)
    rows = result.all()

    normalized_region = region.strip().lower() if region else None
    regional_prices: dict[str, dict[str, Any]] = {}
    fallback_prices: dict[str, dict[str, Any]] = {}

    for crop_code, crop_name, trade_date, row_region, raw_producer, raw_non_vat in rows:
        key = crop_code or crop_name
        parsed_price = parse_parser_price(raw_producer)
        if parsed_price is None:
            parsed_price = parse_parser_price(raw_non_vat)
        if not key or parsed_price is None:
            continue

        entry = {
            "price_uah_t": parsed_price,
            "price_date": trade_date.isoformat() if trade_date else None,
        }

        if (
            normalized_region
            and row_region
            and row_region.strip().lower() == normalized_region
            and key not in regional_prices
        ):
            regional_prices[key] = entry

        if key not in fallback_prices:
            fallback_prices[key] = entry

    return {**fallback_prices, **regional_prices}
