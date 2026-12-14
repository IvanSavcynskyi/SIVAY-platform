from typing import Annotated, Any

import httpx
from fastapi import APIRouter, Depends, status
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.deps import get_current_user, get_ml_http_client, verify_plot_access
from app.core.database import get_db
from app.models.user import User
from app.schemas.recommendation import RecommendationRequest, RecommendationResponse
from app.services.recommendation_service import get_plot_recommendations

router = APIRouter()


@router.post(
    "/recommendations",
    response_model=RecommendationResponse,
    status_code=status.HTTP_200_OK,
)
async def request_plot_recommendations(
    *,
    db: Annotated[AsyncSession, Depends(get_db)],
    plot_id: int,
    request_in: RecommendationRequest,
    current_user: Annotated[User, Depends(get_current_user)],
    http_client: Annotated[httpx.AsyncClient, Depends(get_ml_http_client)],
) -> Any:
    """Отримує ML-рекомендації культур для ділянки на основі її геометрії та історії посівів."""
    plot = await verify_plot_access(db, plot_id, current_user.id)
    return await get_plot_recommendations(
        db=db,
        plot=plot,
        user_id=current_user.id,
        request_in=request_in,
        http_client=http_client,
    )
