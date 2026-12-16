from collections.abc import Callable
from contextlib import AbstractAsyncContextManager
from typing import Annotated, Any

import httpx
from fastapi import APIRouter, Depends, status
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.deps import (
    get_bg_session_factory,
    get_current_user,
    get_ml_client_factory,
    verify_plot_access,
)
from app.core.database import get_db
from app.models.user import User
from app.schemas.recommendation import (
    RecommendationAcceptedResponse,
    RecommendationRequest,
)
from app.services.recommendation_service import start_plot_recommendations_background

router = APIRouter()


@router.post(
    "/recommendations",
    response_model=RecommendationAcceptedResponse,
    status_code=status.HTTP_202_ACCEPTED,
)
async def request_plot_recommendations(
    *,
    db: Annotated[AsyncSession, Depends(get_db)],
    plot_id: int,
    request_in: RecommendationRequest,
    current_user: Annotated[User, Depends(get_current_user)],
    session_factory: Annotated[
        Callable[[], AbstractAsyncContextManager[AsyncSession]],
        Depends(get_bg_session_factory),
    ],
    ml_client_factory: Annotated[
        Callable[[], AbstractAsyncContextManager[httpx.AsyncClient]],
        Depends(get_ml_client_factory),
    ],
) -> Any:
    """Ставить розрахунок ML-рекомендацій у фонову задачу та одразу повертає 202 Accepted."""
    plot = await verify_plot_access(db, plot_id, current_user.id)
    return await start_plot_recommendations_background(
        db=db,
        plot=plot,
        user_id=current_user.id,
        request_in=request_in,
        session_factory=session_factory,
        ml_client_factory=ml_client_factory,
    )
