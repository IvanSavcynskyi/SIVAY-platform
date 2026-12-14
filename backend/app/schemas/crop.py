from pydantic import BaseModel, ConfigDict


class CropResponse(BaseModel):
    """Схема відповіді для агрономічної культури (довідник)."""

    id: int
    name: str
    code: str | None = None

    model_config = ConfigDict(from_attributes=True)
