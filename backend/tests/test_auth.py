"""
Тести модуля авторизації.
Покриває: реєстрацію, логін, неправильний пароль.
"""
import pytest
from httpx import AsyncClient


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
