from typing import Annotated, Any

import httpx
from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.deps import get_current_user, get_ml_http_client
from app.core.database import get_db
from app.crud.crud_analysis import get_analyses_by_user, get_analysis_by_id
from app.models.analysis import Analysis
from app.models.user import User
from app.schemas.analysis import AnalysisDetailResponse, AnalysisResponse
from app.services.recommendation_service import get_analysis_detail

router = APIRouter()


async def _get_owned_analysis(
    db: AsyncSession, analysis_id: int, user_id: int
) -> Analysis:
    """Перевіряє існування аналізу та належність поточному користувачу."""
    analysis = await get_analysis_by_id(db, analysis_id=analysis_id)
    if not analysis:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Аналіз не знайдено",
        )
    if analysis.user_id != user_id:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Немає доступу до цього аналізу",
        )
    return analysis


@router.get("", response_model=list[AnalysisResponse])
async def read_user_analyses(
    *,
    db: Annotated[AsyncSession, Depends(get_db)],
    current_user: Annotated[User, Depends(get_current_user)],
    field_id: int | None = Query(default=None),
    plot_id: int | None = Query(default=None),
    limit: int = Query(default=50, ge=1, le=200),
    offset: int = Query(default=0, ge=0),
) -> Any:
    """Повертає історію запусків аналізів поточного користувача."""
    analyses = await get_analyses_by_user(
        db,
        user_id=current_user.id,
        field_id=field_id,
        plot_id=plot_id,
        limit=limit,
        offset=offset,
    )
    return [AnalysisResponse.from_orm_with_relations(a) for a in analyses]


@router.get("/{analysis_id}", response_model=AnalysisResponse)
async def read_analysis_metadata(
    *,
    db: Annotated[AsyncSession, Depends(get_db)],
    analysis_id: int,
    current_user: Annotated[User, Depends(get_current_user)],
) -> Any:
    """Повертає метадані конкретного аналізу з БД."""
    analysis = await _get_owned_analysis(db, analysis_id, current_user.id)
    return AnalysisResponse.from_orm_with_relations(analysis)


@router.get("/{analysis_id}/detail", response_model=AnalysisDetailResponse)
async def read_analysis_detail(
    *,
    db: Annotated[AsyncSession, Depends(get_db)],
    analysis_id: int,
    current_user: Annotated[User, Depends(get_current_user)],
    http_client: Annotated[httpx.AsyncClient, Depends(get_ml_http_client)],
) -> Any:
    """Отримує повні деталі рекомендації з ML-сервісу та збагачує цінами парсера."""
    analysis = await _get_owned_analysis(db, analysis_id, current_user.id)
    return await get_analysis_detail(
        db=db,
        analysis=analysis,
        http_client=http_client,
    )
