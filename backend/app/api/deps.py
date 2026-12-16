from collections.abc import AsyncGenerator, Callable
from contextlib import AbstractAsyncContextManager, asynccontextmanager
from typing import Annotated

import httpx
import jwt
from fastapi import Depends, HTTPException, status
from fastapi.security import OAuth2PasswordBearer
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import settings
from app.core.database import AsyncSessionLocal, get_db
from app.crud.crud_field import get_field
from app.crud.crud_plot import get_plot
from app.crud.user import get_user_by_id
from app.models.plot import Plot
from app.models.user import User
from app.schemas.token import TokenPayload

reusable_oauth2 = OAuth2PasswordBearer(tokenUrl="/api/v1/auth/login")


async def get_current_user(
    db: Annotated[AsyncSession, Depends(get_db)],
    token: Annotated[str, Depends(reusable_oauth2)],
) -> User:
    """Декодує JWT, знаходить і повертає поточного користувача."""
    credentials_exception = HTTPException(
        status_code=status.HTTP_401_UNAUTHORIZED,
        detail="Could not validate credentials",
        headers={"WWW-Authenticate": "Bearer"},
    )
    try:
        payload = jwt.decode(
            token, settings.SECRET_KEY, algorithms=[settings.ALGORITHM]
        )
        token_data = TokenPayload(sub=payload.get("sub"))
        if token_data.sub is None:
            raise credentials_exception
    except jwt.PyJWTError:
        raise credentials_exception

    user = await get_user_by_id(db, user_id=int(token_data.sub))
    if user is None:
        raise credentials_exception
    return user


async def verify_plot_access(
    db: AsyncSession, plot_id: int, user_id: int
) -> Plot:
    """Перевіряє існування ділянки та доступ поточного користувача через батьківське поле."""
    plot = await get_plot(db=db, plot_id=plot_id)
    if not plot:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Ділянку не знайдено",
        )

    field = await get_field(db=db, field_id=plot.field_id)
    if not field or field.user_id != user_id:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Немає доступу до цієї ділянки",
        )

    return plot


async def get_ml_http_client() -> AsyncGenerator[httpx.AsyncClient, None]:
    """Повертає асинхронний HTTP-клієнт для запитів до зовнішнього ML-сервісу."""
    async with httpx.AsyncClient(
        timeout=settings.MODEL_API_TIMEOUT_SECONDS
    ) as client:
        yield client


def get_bg_session_factory() -> Callable[[], AbstractAsyncContextManager[AsyncSession]]:
    """Повертає фабрику сесій БД для фонових задач (можна перевизначити в тестах)."""
    return AsyncSessionLocal


def get_ml_client_factory() -> Callable[[], AbstractAsyncContextManager[httpx.AsyncClient]]:
    """Повертає фабрику HTTP-клієнтів для фонових задач (можна перевизначити в тестах)."""

    @asynccontextmanager
    async def _factory() -> AsyncGenerator[httpx.AsyncClient, None]:
        async with httpx.AsyncClient(
            timeout=settings.MODEL_API_TIMEOUT_SECONDS
        ) as client:
            yield client

    return _factory
