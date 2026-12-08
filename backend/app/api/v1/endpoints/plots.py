from typing import Annotated, Any

from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.deps import get_current_user
from app.core.database import get_db
from app.crud.crud_field import get_field
from app.crud.crud_plot import (
    create_plot,
    delete_plot,
    get_plot,
    get_plots_by_field,
    save_field_plots_layout,
    update_plot,
)
from app.models.user import User
from app.schemas.plot import (
    PlotCreate,
    PlotLayoutBatchRequest,
    PlotResponse,
    PlotUpdate,
)

router = APIRouter()


async def verify_field_access(db: AsyncSession, field_id: int, user_id: int):
    """Перевіряє існування поля та належність поточному користувачу."""
    field = await get_field(db=db, field_id=field_id)
    if not field:
        raise HTTPException(status_code=404, detail="Поле не знайдено")
    if field.user_id != user_id:
        raise HTTPException(status_code=403, detail="Немає доступу до цього поля")
    return field


@router.post("/", response_model=PlotResponse, status_code=status.HTTP_201_CREATED)
async def create_new_plot(
    *,
    db: Annotated[AsyncSession, Depends(get_db)],
    field_id: int,
    plot_in: PlotCreate,
    current_user: Annotated[User, Depends(get_current_user)],
) -> Any:
    """Створення ділянки у конкретному полі."""
    await verify_field_access(db, field_id, current_user.id)
    try:
        return await create_plot(db=db, plot_in=plot_in, field_id=field_id)
    except ValueError as e:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST, detail=str(e)
        )


@router.get("/", response_model=list[PlotResponse])
async def read_plots_by_field(
    *,
    db: Annotated[AsyncSession, Depends(get_db)],
    field_id: int,
    current_user: Annotated[User, Depends(get_current_user)],
    year: int | None = Query(default=None, ge=1900, le=2100),
) -> Any:
    """Отримання ділянок конкретного поля (опціонально з фільтрацією за роком)."""
    await verify_field_access(db, field_id, current_user.id)
    return await get_plots_by_field(db=db, field_id=field_id, year=year)


@router.put("/batch", response_model=list[PlotResponse])
async def save_plots_layout_batch(
    *,
    db: Annotated[AsyncSession, Depends(get_db)],
    field_id: int,
    layout_in: PlotLayoutBatchRequest,
    current_user: Annotated[User, Depends(get_current_user)],
) -> Any:
    """Атомарне збереження розбивки поля на ділянки за конкретний рік."""
    await verify_field_access(db, field_id, current_user.id)
    try:
        return await save_field_plots_layout(
            db=db, field_id=field_id, layout_in=layout_in
        )
    except ValueError as e:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST, detail=str(e)
        )


@router.get("/{plot_id}", response_model=PlotResponse)
async def read_plot(
    *,
    db: Annotated[AsyncSession, Depends(get_db)],
    field_id: int,
    plot_id: int,
    current_user: Annotated[User, Depends(get_current_user)],
) -> Any:
    """Отримання деталей ділянки за ID."""
    await verify_field_access(db, field_id, current_user.id)
    plot = await get_plot(db=db, plot_id=plot_id)
    if not plot:
        raise HTTPException(status_code=404, detail="Ділянку не знайдено")
    if plot.field_id != field_id:
        raise HTTPException(status_code=404, detail="Ділянку не знайдено у цьому полі")
    return plot


async def _update_plot_handler(
    *,
    db: AsyncSession,
    field_id: int,
    plot_id: int,
    plot_in: PlotUpdate,
    user_id: int,
) -> Any:
    await verify_field_access(db, field_id, user_id)
    plot = await get_plot(db=db, plot_id=plot_id)
    if not plot:
        raise HTTPException(status_code=404, detail="Ділянку не знайдено")
    if plot.field_id != field_id:
        raise HTTPException(status_code=404, detail="Ділянку не знайдено у цьому полі")
    try:
        return await update_plot(db=db, db_obj=plot, obj_in=plot_in)
    except ValueError as e:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST, detail=str(e)
        )


@router.put("/{plot_id}", response_model=PlotResponse)
async def update_existing_plot(
    *,
    db: Annotated[AsyncSession, Depends(get_db)],
    field_id: int,
    plot_id: int,
    plot_in: PlotUpdate,
    current_user: Annotated[User, Depends(get_current_user)],
) -> Any:
    """Оновлення існуючої ділянки (з PostGIS-перевіркою меж батьківського поля)."""
    return await _update_plot_handler(
        db=db,
        field_id=field_id,
        plot_id=plot_id,
        plot_in=plot_in,
        user_id=current_user.id,
    )


@router.patch("/{plot_id}", response_model=PlotResponse)
async def patch_existing_plot(
    *,
    db: Annotated[AsyncSession, Depends(get_db)],
    field_id: int,
    plot_id: int,
    plot_in: PlotUpdate,
    current_user: Annotated[User, Depends(get_current_user)],
) -> Any:
    """Часткове оновлення існуючої ділянки (з PostGIS-перевіркою меж батьківського поля)."""
    return await _update_plot_handler(
        db=db,
        field_id=field_id,
        plot_id=plot_id,
        plot_in=plot_in,
        user_id=current_user.id,
    )


@router.delete("/{plot_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_existing_plot(
    *,
    db: Annotated[AsyncSession, Depends(get_db)],
    field_id: int,
    plot_id: int,
    current_user: Annotated[User, Depends(get_current_user)],
) -> None:
    """Видалення ділянки."""
    await verify_field_access(db, field_id, current_user.id)
    plot = await get_plot(db=db, plot_id=plot_id)
    if not plot:
        raise HTTPException(status_code=404, detail="Ділянку не знайдено")
    if plot.field_id != field_id:
        raise HTTPException(status_code=404, detail="Ділянку не знайдено у цьому полі")
    await delete_plot(db=db, id=plot_id)
