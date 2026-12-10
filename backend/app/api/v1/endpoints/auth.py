from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, status
from fastapi.security import OAuth2PasswordRequestForm
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.deps import get_current_user
from app.core.database import get_db
from app.core.security import create_access_token, verify_password
from app.crud.user import (
    authenticate_user,
    change_user_password,
    create_user,
    get_user_by_email,
    update_user,
)
from app.models.user import User
from app.schemas.token import Token
from app.schemas.user import (
    MessageResponse,
    UserCreate,
    UserPasswordChange,
    UserResponse,
    UserUpdate,
)

router = APIRouter()


@router.post("/register", response_model=UserResponse, status_code=status.HTTP_201_CREATED)
async def register(
    user_in: UserCreate,
    db: Annotated[AsyncSession, Depends(get_db)],
) -> User:
    """Реєстрація нового користувача."""
    existing_user = await get_user_by_email(db, email=user_in.email)
    if existing_user:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Користувач із таким email вже існує",
        )
    return await create_user(db, user_in=user_in)


@router.post("/login", response_model=Token)
async def login(
    form_data: Annotated[OAuth2PasswordRequestForm, Depends()],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> Token:
    """Автентифікація та видача JWT-токена."""
    user = await authenticate_user(db, email=form_data.username, password=form_data.password)
    if not user:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Неправильний email або пароль",
            headers={"WWW-Authenticate": "Bearer"},
        )
    access_token = create_access_token(subject=str(user.id))
    return Token(access_token=access_token, token_type="bearer")


@router.get("/me", response_model=UserResponse)
async def read_current_user(
    current_user: Annotated[User, Depends(get_current_user)],
) -> User:
    """Повертає профіль поточного авторизованого користувача."""
    return current_user


@router.patch("/me", response_model=UserResponse)
async def update_current_user_profile(
    *,
    db: Annotated[AsyncSession, Depends(get_db)],
    user_in: UserUpdate,
    current_user: Annotated[User, Depends(get_current_user)],
) -> User:
    """Часткове оновлення профілю поточного користувача."""
    if user_in.email is not None and user_in.email != current_user.email:
        existing_user = await get_user_by_email(db, email=user_in.email)
        if existing_user and existing_user.id != current_user.id:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail="Користувач із таким email вже існує",
            )
    return await update_user(db, db_user=current_user, user_in=user_in)


@router.post("/change-password", response_model=MessageResponse)
async def change_current_user_password(
    *,
    db: Annotated[AsyncSession, Depends(get_db)],
    password_in: UserPasswordChange,
    current_user: Annotated[User, Depends(get_current_user)],
) -> MessageResponse:
    """Зміна пароля поточного користувача з перевіркою старого пароля."""
    if not verify_password(password_in.current_password, current_user.password_hash):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Неправильний поточний пароль",
        )
    await change_user_password(
        db, db_user=current_user, new_password=password_in.new_password
    )
    return MessageResponse(message="Пароль успішно змінено")
