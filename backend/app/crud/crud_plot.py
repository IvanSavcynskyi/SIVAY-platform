import json
from typing import Sequence

from geoalchemy2.functions import ST_Area, ST_GeomFromGeoJSON, ST_Intersection, ST_SetSRID
from geoalchemy2.types import Geography
from sqlalchemy import cast, delete, func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.crop import Crop
from app.models.field import Field
from app.models.plot import Plot
from app.models.plot_history import PlotHistory
from app.schemas.plot import PlotCreate, PlotLayoutBatchRequest, PlotUpdate

FIELD_BOUNDARY_TOLERANCE_DEG = 1e-7  


async def validate_plot_within_field(
    db: AsyncSession, *, geom_expr, field_id: int
) -> bool:
    """Перевіряє через PostGIS (ST_CoveredBy), чи знаходиться ділянка в межах батьківського поля."""
    stmt = select(
        func.ST_CoveredBy(
            geom_expr,
            func.ST_Buffer(Field.geom, FIELD_BOUNDARY_TOLERANCE_DEG),
        )
    ).where(Field.id == field_id)
    result = await db.execute(stmt)
    return bool(result.scalar())

async def validate_plots_do_not_overlap(
    db: AsyncSession, *, geom_exprs: list
) -> bool:
    """Перевіряє відсутність взаємних накладань (перетинів площі > 0) між ділянками розбивки."""
    for idx in range(len(geom_exprs)):
        for jdx in range(idx + 1, len(geom_exprs)):
            overlap_stmt = select(
                ST_Area(ST_Intersection(geom_exprs[idx], geom_exprs[jdx])) > 1e-10
            )
            result = await db.execute(overlap_stmt)
            if bool(result.scalar()):
                return False
    return True


async def create_plot(
    db: AsyncSession, *, plot_in: PlotCreate, field_id: int
) -> Plot:
    """Створює ділянку з просторовою валідацією та авторозрахунком площі."""
    geom_str = json.dumps(plot_in.geom)
    geom_expr = ST_SetSRID(ST_GeomFromGeoJSON(geom_str), 4326)

    if not await validate_plot_within_field(
        db, geom_expr=geom_expr, field_id=field_id
    ):
        raise ValueError(
            "Геометрія ділянки виходить за межі батьківського поля"
        )

    total_area = func.ST_Area(cast(geom_expr, Geography)) / 10000.0

    db_obj = Plot(
        field_id=field_id,
        year=plot_in.year,
        label=plot_in.label,
        total_area=total_area,
        geom=geom_expr,
    )
    db.add(db_obj)
    await db.commit()
    await db.refresh(db_obj)
    return db_obj


async def get_plots_by_field(
    db: AsyncSession, *, field_id: int, year: int | None = None
) -> Sequence[Plot]:
    stmt = select(Plot).where(Plot.field_id == field_id)
    if year is not None:
        stmt = stmt.where(Plot.year == year)
    stmt = stmt.order_by(Plot.year.desc(), Plot.id.asc())
    result = await db.execute(stmt)
    return result.scalars().all()


async def get_plot(db: AsyncSession, *, plot_id: int) -> Plot | None:
    stmt = select(Plot).where(Plot.id == plot_id)
    result = await db.execute(stmt)
    return result.scalars().first()


async def update_plot(
    db: AsyncSession, *, db_obj: Plot, obj_in: PlotUpdate
) -> Plot:
    update_data = obj_in.model_dump(exclude_unset=True)

    if "geom" in update_data and update_data["geom"]:
        geom_str = json.dumps(update_data.pop("geom"))
        geom_expr = ST_SetSRID(ST_GeomFromGeoJSON(geom_str), 4326)

        if not await validate_plot_within_field(
            db, geom_expr=geom_expr, field_id=db_obj.field_id
        ):
            raise ValueError(
                "Геометрія ділянки виходить за межі батьківського поля"
            )

        update_data["geom"] = geom_expr
        update_data["total_area"] = (
            func.ST_Area(cast(geom_expr, Geography)) / 10000.0
        )

    for field, value in update_data.items():
        setattr(db_obj, field, value)

    db.add(db_obj)
    await db.commit()
    await db.refresh(db_obj)
    return db_obj


async def save_field_plots_layout(
    db: AsyncSession, *, field_id: int, layout_in: PlotLayoutBatchRequest
) -> list[Plot]:
    """Атомарно зберігає розбивку поля за рік у межах однієї транзакції БД."""
    try:
        geom_exprs = [
            ST_SetSRID(ST_GeomFromGeoJSON(json.dumps(item.geom)), 4326)
            for item in layout_in.plots
        ]

        # 1. Перевірка меж кожної ділянки відносно батьківського поля
        for geom_expr in geom_exprs:
            if not await validate_plot_within_field(
                db, geom_expr=geom_expr, field_id=field_id
            ):
                raise ValueError(
                    "Одна або кілька ділянок виходять за межі батьківського поля"
                )

        # 2. Перевірка відсутності перетинів між ділянками
        if not await validate_plots_do_not_overlap(db, geom_exprs=geom_exprs):
            raise ValueError("Ділянки у розбивці перетинаються між собою")

        # 3. Перевірка існування переданих культур
        crop_ids = {
            item.crop_id for item in layout_in.plots if item.crop_id is not None
        }
        if crop_ids:
            existing_crops = await db.execute(
                select(Crop.id).where(Crop.id.in_(crop_ids))
            )
            found_ids = set(existing_crops.scalars().all())
            missing_ids = crop_ids - found_ids
            if missing_ids:
                raise ValueError(
                    f"Не знайдено культури з ID: {sorted(missing_ids)}"
                )

        # 4. Видалення старих ділянок цього поля за вказаний рік (без проміжного commit)
        await db.execute(
            delete(Plot).where(
                Plot.field_id == field_id,
                Plot.year == layout_in.year,
            )
        )
        await db.flush()

        # 5. Створення нових ділянок та їх історії за рік в одній транзакції
        created_plots: list[Plot] = []
        for item, geom_expr in zip(layout_in.plots, geom_exprs):
            total_area = func.ST_Area(cast(geom_expr, Geography)) / 10000.0
            new_plot = Plot(
                field_id=field_id,
                year=layout_in.year,
                label=item.label,
                total_area=total_area,
                geom=geom_expr,
            )
            db.add(new_plot)
            created_plots.append(new_plot)

        await db.flush()

        for new_plot, item in zip(created_plots, layout_in.plots):
            if "crop_id" in item.model_fields_set:
                db.add(
                    PlotHistory(
                        plot_id=new_plot.id,
                        crop_id=item.crop_id,
                        year=layout_in.year,
                    )
                )

        await db.commit()
        for new_plot in created_plots:
            await db.refresh(new_plot)
        return created_plots
    except Exception:
        await db.rollback()
        raise


async def delete_plot(db: AsyncSession, *, id: int) -> Plot | None:
    obj = await get_plot(db, plot_id=id)
    if obj:
        await db.delete(obj)
        await db.commit()
    return obj
