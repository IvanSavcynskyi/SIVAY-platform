from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.security import get_password_hash, verify_password
from app.schemas.user import UserCreate, UserUpdate
from app.models.user import User, UserRole


async def get_user_by_email(db: AsyncSession, email: str) -> User | None:
    """Повертає користувача за email або None."""
    result = await db.execute(select(User).where(User.email == email.lower().strip()))
    return result.scalar_one_or_none()


async def get_user_by_id(db: AsyncSession, user_id: int) -> User | None:
    """Повертає користувача за ID або None."""
    result = await db.execute(select(User).where(User.id == user_id))
    return result.scalar_one_or_none()


async def create_user(db: AsyncSession, user_in: UserCreate) -> User:
    """Хешує пароль та зберігає нового користувача в БД."""
    db_user = User(
        email=user_in.email.lower().strip(),
        password_hash=get_password_hash(user_in.password),
        first_name=user_in.first_name,
        last_name=user_in.last_name,
        phone_number=user_in.phone_number,
        date_of_birth=user_in.date_of_birth,
    )
    db.add(db_user)
    await db.commit()
    await db.refresh(db_user)
    return db_user


async def authenticate_user(
    db: AsyncSession, email: str, password: str
) -> User | None:
    """Повертає User якщо email та пароль вірні, інакше None."""
    user = await get_user_by_email(db, email)
    if not user or not user.password_hash:
        return None
    if not verify_password(password, user.password_hash):
        return None
    return user


async def update_user(
    db: AsyncSession, *, db_user: User, user_in: UserUpdate
) -> User:
    """Частково оновлює дані профілю користувача."""
    update_data = user_in.model_dump(exclude_unset=True)
    for field, value in update_data.items():
        setattr(db_user, field, value)

    db.add(db_user)
    await db.commit()
    await db.refresh(db_user)
    return db_user


async def change_user_password(
    db: AsyncSession, *, db_user: User, new_password: str
) -> User:
    """Оновлює хеш пароля користувача."""
    db_user.password_hash = get_password_hash(new_password)
    db.add(db_user)
    await db.commit()
    await db.refresh(db_user)
    return db_user

async def get_user_by_google_id(db: AsyncSession, google_id: str) -> User | None:
    """Повертає користувача за google_id або None."""
    result = await db.execute(select(User).where(User.google_id == google_id))
    return result.scalar_one_or_none()


async def create_google_user(
    db: AsyncSession,
    *,
    google_id: str,
    email: str,
    first_name: str | None = None,
    last_name: str | None = None,
) -> User:
    """Створює нового користувача на основі підтверджених даних Google без пароля."""
    db_user = User(
        email=email.lower().strip(),
        password_hash=None,
        google_id=google_id,
        role=UserRole.USER,
        first_name=first_name,
        last_name=last_name,
    )
    db.add(db_user)
    await db.commit()
    await db.refresh(db_user)
    return db_user


async def link_google_account(
    db: AsyncSession, *, db_user: User, google_id: str
) -> User:
    """Прив'язує google_id до вже існуючого підтвердженого користувача."""
    db_user.google_id = google_id
    db.add(db_user)
    await db.commit()
    await db.refresh(db_user)
    return db_user