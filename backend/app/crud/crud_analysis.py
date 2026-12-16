from datetime import date
from typing import Sequence

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from app.models.analysis import Analysis


async def create_analysis(
    db: AsyncSession,
    *,
    user_id: int,
    field_id: int,
    plot_id: int | None,
    recommendation_id: str | None,
    snapshot_id: str | None,
    status: str,
    harvest_year: int,
    as_of_date: date,
) -> Analysis:
    """Зберігає запис про запуск ML-аналізу в реєстр БД."""
    db_obj = Analysis(
        user_id=user_id,
        field_id=field_id,
        plot_id=plot_id,
        recommendation_id=recommendation_id,
        snapshot_id=snapshot_id,
        status=status,
        harvest_year=harvest_year,
        as_of_date=as_of_date,
    )
    db.add(db_obj)
    await db.commit()
    await db.refresh(db_obj)
    return db_obj


async def update_analysis_result(
    db: AsyncSession,
    *,
    analysis_id: int,
    status: str,
    recommendation_id: str | None = None,
    snapshot_id: str | None = None,
    as_of_date: date | None = None,
) -> Analysis | None:
    """Оновлює статус та метадані аналізу після завершення фонової задачі."""
    stmt = select(Analysis).where(Analysis.id == analysis_id)
    result = await db.execute(stmt)
    db_obj = result.scalars().first()
    if not db_obj:
        return None

    db_obj.status = status
    if recommendation_id is not None:
        db_obj.recommendation_id = recommendation_id
    if snapshot_id is not None:
        db_obj.snapshot_id = snapshot_id
    if as_of_date is not None:
        db_obj.as_of_date = as_of_date

    db.add(db_obj)
    await db.commit()
    await db.refresh(db_obj)
    return db_obj


async def get_analyses_by_user(
    db: AsyncSession,
    *,
    user_id: int,
    field_id: int | None = None,
    plot_id: int | None = None,
    limit: int = 50,
    offset: int = 0,
) -> Sequence[Analysis]:
    """Повертає історію запусків аналізів користувача від найновіших до старіших."""
    stmt = (
        select(Analysis)
        .options(selectinload(Analysis.field), selectinload(Analysis.plot))
        .where(Analysis.user_id == user_id)
    )
    if field_id is not None:
        stmt = stmt.where(Analysis.field_id == field_id)
    if plot_id is not None:
        stmt = stmt.where(Analysis.plot_id == plot_id)

    stmt = stmt.order_by(Analysis.created_at.desc(), Analysis.id.desc()).limit(limit).offset(offset)
    result = await db.execute(stmt)
    return result.scalars().all()


async def get_analysis_by_id(
    db: AsyncSession, *, analysis_id: int
) -> Analysis | None:
    """Повертає метадані аналізу за ID разом із прив'язаним полем та ділянкою."""
    stmt = (
        select(Analysis)
        .options(selectinload(Analysis.field), selectinload(Analysis.plot))
        .where(Analysis.id == analysis_id)
    )
    result = await db.execute(stmt)
    return result.scalars().first()
