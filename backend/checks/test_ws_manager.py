"""Offline unit checks for ConnectionManager and WebSocket token extraction."""
import asyncio
import os
import sys
import unittest

os.environ.setdefault("POSTGRES_USER", "test")
os.environ.setdefault("POSTGRES_PASSWORD", "test")
os.environ.setdefault("SECRET_KEY", "ci-test-only")

if sys.platform == "win32":
    asyncio.set_event_loop_policy(asyncio.WindowsSelectorEventLoopPolicy())

from app.core.ws_manager import ConnectionManager


class _FakeWebSocket:
    def __init__(self, *, fail_send: bool = False):
        self.accepted = False
        self.sent: list[dict] = []
        self.fail_send = fail_send

    async def accept(self):
        self.accepted = True

    async def send_json(self, data: dict):
        if self.fail_send:
            raise RuntimeError("socket closed")
        self.sent.append(data)


class ConnectionManagerTests(unittest.TestCase):
    def test_connect_send_disconnect_and_prune_dead_sockets(self):
        async def _run():
            manager = ConnectionManager()
            alive_ws = _FakeWebSocket()
            dead_ws = _FakeWebSocket(fail_send=True)

            await manager.connect(1, alive_ws)
            await manager.connect(1, dead_ws)
            self.assertTrue(alive_ws.accepted)
            self.assertEqual(await manager.active_count(1), 2)

            await manager.send_personal_message(1, {"stage": "running_ml"})
            self.assertEqual(alive_ws.sent, [{"stage": "running_ml"}])
            # Мертвий сокет автоматично видалений
            self.assertEqual(await manager.active_count(1), 1)

            await manager.disconnect(1, alive_ws)
            self.assertEqual(await manager.active_count(1), 0)

        asyncio.run(_run())


if __name__ == "__main__":
    unittest.main()
