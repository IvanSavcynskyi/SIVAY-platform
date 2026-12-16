from typing import Annotated

import jwt
from fastapi import APIRouter, Depends, Query, WebSocket, WebSocketDisconnect, status
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import settings
from app.core.database import get_db
from app.core.ws_manager import ws_manager
from app.crud.user import get_user_by_id
from app.schemas.token import TokenPayload

router = APIRouter()


def _extract_ws_token(websocket: WebSocket, query_token: str | None) -> str | None:
    if query_token and query_token.strip():
        return query_token.strip()

    for cookie_name in ("access_token", "sivay_access_token"):
        raw_cookie = websocket.cookies.get(cookie_name)
        if raw_cookie and raw_cookie.strip():
            token = raw_cookie.strip()
            if token.lower().startswith("bearer "):
                token = token[7:].strip()
            if token:
                return token
    return None


@router.websocket("/ws")
async def websocket_endpoint(
    websocket: WebSocket,
    db: Annotated[AsyncSession, Depends(get_db)],
    token: str | None = Query(default=None),
) -> None:
    """Авторизований WebSocket-канал для отримання прогресу ML-рекомендацій у реальному часі."""
    raw_token = _extract_ws_token(websocket, token)
    if not raw_token:
        await websocket.close(code=status.WS_1008_POLICY_VIOLATION)
        return

    try:
        payload = jwt.decode(
            raw_token, settings.SECRET_KEY, algorithms=[settings.ALGORITHM]
        )
        token_data = TokenPayload(sub=payload.get("sub"))
        if token_data.sub is None:
            await websocket.close(code=status.WS_1008_POLICY_VIOLATION)
            return
        user_id = int(token_data.sub)
    except (jwt.PyJWTError, ValueError):
        await websocket.close(code=status.WS_1008_POLICY_VIOLATION)
        return

    user = await get_user_by_id(db, user_id=user_id)
    if user is None:
        await websocket.close(code=status.WS_1008_POLICY_VIOLATION)
        return

    await ws_manager.connect(user.id, websocket)
    try:
        while True:
            # Очікуємо повідомлення/пінги від клієнта до розриву з'єднання
            await websocket.receive_text()
    except WebSocketDisconnect:
        pass
    finally:
        await ws_manager.disconnect(user.id, websocket)
