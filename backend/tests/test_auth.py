"""
Тести модуля авторизації.
Покриває: реєстрацію, логін, профіль, зміну пароля, Google-вхід, прив'язку та rate limit.
"""
import pytest
from google.oauth2 import id_token
from httpx import AsyncClient

from app.core.config import settings
from app.core.rate_limit import _REQUEST_BUCKETS


@pytest.fixture(autouse=True)
def _clear_rate_limit_buckets():
    """Очищає лічильники rate-limit до й після кожного тесту, щоб тести не ловили 429."""
    _REQUEST_BUCKETS.clear()
    yield
    _REQUEST_BUCKETS.clear()


@pytest.mark.asyncio
async def test_register_success(async_client: AsyncClient):
    """Успішна реєстрація повертає 201 та email у відповіді."""
    response = await async_client.post(
        "/api/v1/auth/register",
        json={"email": "new@sivay.com", "password": "strongpass1"},
    )
    assert response.status_code == 201
    data = response.json()
    assert data["email"] == "new@sivay.com"
    assert "id" in data
    # Пароль не має потрапляти у відповідь
    assert "password" not in data
    assert "password_hash" not in data


@pytest.mark.asyncio
async def test_register_duplicate_email(async_client: AsyncClient):
    """Повторна реєстрація з тим самим email повертає 400."""
    payload = {"email": "dup@sivay.com", "password": "strongpass1"}
    await async_client.post("/api/v1/auth/register", json=payload)

    response = await async_client.post("/api/v1/auth/register", json=payload)
    assert response.status_code == 400


@pytest.mark.asyncio
async def test_login_success(async_client: AsyncClient):
    """Успішний логін повертає JWT-токен."""
    await async_client.post(
        "/api/v1/auth/register",
        json={"email": "login@sivay.com", "password": "strongpass1"},
    )
    response = await async_client.post(
        "/api/v1/auth/login",
        data={"username": "login@sivay.com", "password": "strongpass1"},
    )
    assert response.status_code == 200
    data = response.json()
    assert "access_token" in data
    assert data["token_type"] == "bearer"


@pytest.mark.asyncio
async def test_login_wrong_password(async_client: AsyncClient):
    """Логін з неправильним паролем повертає 401."""
    await async_client.post(
        "/api/v1/auth/register",
        json={"email": "wrongpass@sivay.com", "password": "correctpass"},
    )
    response = await async_client.post(
        "/api/v1/auth/login",
        data={"username": "wrongpass@sivay.com", "password": "wrongpassword"},
    )
    assert response.status_code == 401


@pytest.mark.asyncio
async def test_get_me_authenticated(async_client: AsyncClient, auth_headers: dict):
    """GET /me повертає профіль поточного юзера при наявному токені."""
    response = await async_client.get("/api/v1/auth/me", headers=auth_headers)
    assert response.status_code == 200
    assert "email" in response.json()


@pytest.mark.asyncio
async def test_get_me_unauthenticated(async_client: AsyncClient):
    """GET /me без токена повертає 401."""
    response = await async_client.get("/api/v1/auth/me")
    assert response.status_code == 401


@pytest.mark.asyncio
async def test_patch_me_profile_and_email_conflict(
    async_client: AsyncClient, auth_headers: dict
):
    """PATCH /auth/me оновлює профіль та повертає 409 при спробі зайняти чужий email."""
    await async_client.post(
        "/api/v1/auth/register",
        json={"email": "taken@sivay.com", "password": "strongpass1"},
    )

    update_resp = await async_client.patch(
        "/api/v1/auth/me",
        json={
            "first_name": "Олександр",
            "last_name": "Коваленко",
            "phone_number": "+380991234567",
            "date_of_birth": "1995-05-12",
        },
        headers=auth_headers,
    )
    assert update_resp.status_code == 200, update_resp.text
    updated = update_resp.json()
    assert updated["first_name"] == "Олександр"
    assert updated["last_name"] == "Коваленко"
    assert updated["phone_number"] == "+380991234567"
    assert updated["date_of_birth"] == "1995-05-12"

    conflict_resp = await async_client.patch(
        "/api/v1/auth/me",
        json={"email": "taken@sivay.com"},
        headers=auth_headers,
    )
    assert conflict_resp.status_code == 409


@pytest.mark.asyncio
async def test_change_password_success_and_wrong_current(
    async_client: AsyncClient, auth_headers: dict
):
    """POST /auth/change-password: 400 на невірний старий пароль, 200 і успішний логін з новим."""
    wrong_resp = await async_client.post(
        "/api/v1/auth/change-password",
        json={"current_password": "wrongoldpassword", "new_password": "newstrongpass99"},
        headers=auth_headers,
    )
    assert wrong_resp.status_code == 400

    ok_resp = await async_client.post(
        "/api/v1/auth/change-password",
        json={"current_password": "securepass123", "new_password": "newstrongpass99"},
        headers=auth_headers,
    )
    assert ok_resp.status_code == 200

    # Старий пароль більше не працює
    old_login = await async_client.post(
        "/api/v1/auth/login",
        data={"username": "testuser@sivay.com", "password": "securepass123"},
    )
    assert old_login.status_code == 401

    # Новий пароль працює
    new_login = await async_client.post(
        "/api/v1/auth/login",
        data={"username": "testuser@sivay.com", "password": "newstrongpass99"},
    )
    assert new_login.status_code == 200
    assert "access_token" in new_login.json()
@pytest.mark.asyncio
async def test_google_auth_register_and_relogin_same_sub(
    async_client: AsyncClient, monkeypatch: pytest.MonkeyPatch
):
    """Новий Google-користувач реєструється з роллю user, а повторний вхід не створює дублікат."""
    monkeypatch.setattr(settings, "GOOGLE_CLIENT_ID", "test-google-client-id")

    def fake_verify(credential: str, request, audience: str):
        assert credential == "valid-google-token"
        assert audience == "test-google-client-id"
        return {
            "sub": "google-sub-123",
            "email": "Google.User@sivay.com",
            "email_verified": True,
            "iss": "https://accounts.google.com",
            "given_name": "Тарас",
            "family_name": "Шевченко",
        }

    monkeypatch.setattr(id_token, "verify_oauth2_token", fake_verify)

    resp1 = await async_client.post(
        "/api/v1/auth/google",
        json={"credential": "valid-google-token"},
    )
    assert resp1.status_code == 200, resp1.text
    token_data = resp1.json()
    assert "access_token" in token_data
    assert token_data["token_type"] == "bearer"

    me_resp1 = await async_client.get(
        "/api/v1/auth/me",
        headers={"Authorization": f"Bearer {token_data['access_token']}"},
    )
    assert me_resp1.status_code == 200, me_resp1.text
    me1 = me_resp1.json()
    assert me1["email"] == "google.user@sivay.com"
    assert me1["role"] == "user"
    assert me1["first_name"] == "Тарас"
    assert me1["last_name"] == "Шевченко"
    assert me1["google_connected"] is True
    assert me1["has_password"] is False
    assert me1["phone_number"] is None
    assert me1["date_of_birth"] is None

    # Повторний вхід із тим самим sub повертає токен для того ж користувача (без дубліката)
    resp2 = await async_client.post(
        "/api/v1/auth/google",
        json={"credential": "valid-google-token"},
    )
    assert resp2.status_code == 200
    me_resp2 = await async_client.get(
        "/api/v1/auth/me",
        headers={"Authorization": f"Bearer {resp2.json()['access_token']}"},
    )
    assert me_resp2.status_code == 200
    assert me_resp2.json()["id"] == me1["id"]


@pytest.mark.asyncio
async def test_google_auth_conflict_and_safe_link(
    async_client: AsyncClient, monkeypatch: pytest.MonkeyPatch
):
    """Наявний email без google_id дає 409, а /google/link прив'язує лише після перевірки пароля."""
    monkeypatch.setattr(settings, "GOOGLE_CLIENT_ID", "test-google-client-id")

    reg_resp = await async_client.post(
        "/api/v1/auth/register",
        json={"email": "existing@sivay.com", "password": "strongpassword1"},
    )
    assert reg_resp.status_code == 201
    existing_id = reg_resp.json()["id"]

    monkeypatch.setattr(
        id_token,
        "verify_oauth2_token",
        lambda credential, request, audience: {
            "sub": "google-sub-999",
            "email": "existing@sivay.com",
            "email_verified": True,
            "iss": "accounts.google.com",
            "given_name": "Іван",
            "family_name": "Франко",
        },
    )

    # Автоматично не прив'язує -> 409 Conflict
    conflict_resp = await async_client.post(
        "/api/v1/auth/google",
        json={"credential": "valid-google-token"},
    )
    assert conflict_resp.status_code == 409

    # Невірний пароль при прив'язці -> 401 Unauthorized
    bad_link_resp = await async_client.post(
        "/api/v1/auth/google/link",
        json={"credential": "valid-google-token", "password": "wrong-password"},
    )
    assert bad_link_resp.status_code == 401

    # Вірний пароль -> 200 + JWT і прив'язаний профіль
    ok_link_resp = await async_client.post(
        "/api/v1/auth/google/link",
        json={"credential": "valid-google-token", "password": "strongpassword1"},
    )
    assert ok_link_resp.status_code == 200, ok_link_resp.text
    link_token = ok_link_resp.json()["access_token"]

    me_resp = await async_client.get(
        "/api/v1/auth/me",
        headers={"Authorization": f"Bearer {link_token}"},
    )
    assert me_resp.status_code == 200
    me = me_resp.json()
    assert me["id"] == existing_id
    assert me["google_connected"] is True
    assert me["has_password"] is True

    # Після прив'язки звичайний /auth/google входить без 409
    relogin_resp = await async_client.post(
        "/api/v1/auth/google",
        json={"credential": "valid-google-token"},
    )
    assert relogin_resp.status_code == 200


@pytest.mark.asyncio
async def test_google_auth_invalid_token_issuer_or_unverified_email(
    async_client: AsyncClient, monkeypatch: pytest.MonkeyPatch
):
    """Невалідний токен, невірний iss або email_verified=False повертають 401."""
    monkeypatch.setattr(settings, "GOOGLE_CLIENT_ID", "test-google-client-id")

    # 1. Google verify_oauth2_token кидає ValueError (невалідний / прострочений токен)
    def raise_invalid(credential, request, audience):
        raise ValueError("Token expired")

    monkeypatch.setattr(id_token, "verify_oauth2_token", raise_invalid)
    resp_expired = await async_client.post(
        "/api/v1/auth/google", json={"credential": "expired-token"}
    )
    assert resp_expired.status_code == 401

    # 2. Невірний issuer (iss)
    monkeypatch.setattr(
        id_token,
        "verify_oauth2_token",
        lambda credential, request, audience: {
            "sub": "sub-1",
            "email": "user@sivay.com",
            "email_verified": True,
            "iss": "https://evil.example.com",
        },
    )
    resp_iss = await async_client.post(
        "/api/v1/auth/google", json={"credential": "bad-iss-token"}
    )
    assert resp_iss.status_code == 401

    # 3. Непідтверджений email (email_verified=False)
    monkeypatch.setattr(
        id_token,
        "verify_oauth2_token",
        lambda credential, request, audience: {
            "sub": "sub-1",
            "email": "user@sivay.com",
            "email_verified": False,
            "iss": "https://accounts.google.com",
        },
    )
    resp_unverified = await async_client.post(
        "/api/v1/auth/google", json={"credential": "unverified-email-token"}
    )
    assert resp_unverified.status_code == 401


@pytest.mark.asyncio
async def test_google_auth_validation_error_422(async_client: AsyncClient):
    """Порожнє тіло або порожній credential повертають 422."""
    resp_empty_obj = await async_client.post("/api/v1/auth/google", json={})
    assert resp_empty_obj.status_code == 422

    resp_empty_cred = await async_client.post(
        "/api/v1/auth/google", json={"credential": ""}
    )
    assert resp_empty_cred.status_code == 422


@pytest.mark.asyncio
async def test_google_only_user_cannot_login_with_password_or_change_password(
    async_client: AsyncClient, monkeypatch: pytest.MonkeyPatch
):
    """Google-only користувач без пароля отримує 401 на /login та 400 на /change-password (не 500)."""
    monkeypatch.setattr(settings, "GOOGLE_CLIENT_ID", "test-google-client-id")
    monkeypatch.setattr(
        id_token,
        "verify_oauth2_token",
        lambda credential, request, audience: {
            "sub": "google-only-sub",
            "email": "googleonly@sivay.com",
            "email_verified": True,
            "iss": "https://accounts.google.com",
        },
    )

    google_resp = await async_client.post(
        "/api/v1/auth/google",
        json={"credential": "valid-google-token"},
    )
    assert google_resp.status_code == 200
    token = google_resp.json()["access_token"]

    login_resp = await async_client.post(
        "/api/v1/auth/login",
        data={"username": "googleonly@sivay.com", "password": "any-password"},
    )
    assert login_resp.status_code == 401

    change_pw_resp = await async_client.post(
        "/api/v1/auth/change-password",
        json={"current_password": "any-password", "new_password": "newstrongpass99"},
        headers={"Authorization": f"Bearer {token}"},
    )
    assert change_pw_resp.status_code == 400


@pytest.mark.asyncio
async def test_google_auth_rate_limit_429(
    async_client: AsyncClient, monkeypatch: pytest.MonkeyPatch
):
    """Перевищення частоти запитів до /auth/google повертає 429 із Retry-After."""
    monkeypatch.setattr(settings, "GOOGLE_CLIENT_ID", "test-google-client-id")
    monkeypatch.setattr(settings, "AUTH_RATE_LIMIT_MAX_REQUESTS", 2)
    monkeypatch.setattr(settings, "AUTH_RATE_LIMIT_WINDOW_SECONDS", 60)

    def raise_invalid(credential, request, audience):
        raise ValueError("Invalid token")

    monkeypatch.setattr(id_token, "verify_oauth2_token", raise_invalid)

    for _ in range(2):
        resp = await async_client.post(
            "/api/v1/auth/google", json={"credential": "bad-token"}
        )
        assert resp.status_code == 401

    limited_resp = await async_client.post(
        "/api/v1/auth/google", json={"credential": "bad-token"}
    )
    assert limited_resp.status_code == 429
    assert "retry-after" in limited_resp.headers