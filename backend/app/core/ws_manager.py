import asyncio
import logging
from collections import defaultdict
from typing import Any

from fastapi import WebSocket

logger = logging.getLogger(__name__)


class ConnectionManager:
    """Керує активними WebSocket-підключеннями користувачів за user_id."""

    def __init__(self) -> None:
        self._connections: dict[int, set[WebSocket]] = defaultdict(set)
        self._lock = asyncio.Lock()

    async def connect(self, user_id: int, websocket: WebSocket) -> None:
        await websocket.accept()
        async with self._lock:
            self._connections[user_id].add(websocket)

    async def disconnect(self, user_id: int, websocket: WebSocket) -> None:
        async with self._lock:
            sockets = self._connections.get(user_id)
            if not sockets:
                return
            sockets.discard(websocket)
            if not sockets:
                self._connections.pop(user_id, None)

    async def active_count(self, user_id: int) -> int:
        async with self._lock:
            return len(self._connections.get(user_id, ()))

    async def send_personal_message(self, user_id: int, message: dict[str, Any]) -> None:
        async with self._lock:
            sockets = list(self._connections.get(user_id, ()))

        if not sockets:
            return

        stale: list[WebSocket] = []
        for websocket in sockets:
            try:
                await websocket.send_json(message)
            except Exception as exc:
                logger.debug("Не вдалося надіслати WS-повідомлення user_id=%s: %s", user_id, exc)
                stale.append(websocket)

        if stale:
            async with self._lock:
                user_sockets = self._connections.get(user_id)
                if user_sockets:
                    for ws in stale:
                        user_sockets.discard(ws)
                    if not user_sockets:
                        self._connections.pop(user_id, None)


ws_manager = ConnectionManager()
