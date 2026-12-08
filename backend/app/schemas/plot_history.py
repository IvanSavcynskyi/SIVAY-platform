from pydantic import BaseModel, ConfigDict


class PlotHistoryCreate(BaseModel):
    """Схема для створення запису в історії посівів.
    plot_id НЕ включено — береться з Path-параметра URL.
    crop_id може бути None, якщо сезон пропущений / культура не вказана.
    """

    crop_id: int | None = None
    year: int


class PlotHistoryUpdate(BaseModel):
    """Схема для оновлення запису в історії посівів."""

    crop_id: int | None = None
    year: int | None = None


class PlotHistoryResponse(BaseModel):
    """Схема відповіді для запису історії посівів."""

    id: int
    plot_id: int
    crop_id: int | None = None
    year: int

    model_config = ConfigDict(from_attributes=True)
