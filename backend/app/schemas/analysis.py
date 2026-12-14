from datetime import date, datetime
from typing import Any

from pydantic import BaseModel, ConfigDict, Field

from app.schemas.recommendation import MLRecommendationResponse


class AnalysisResponse(BaseModel):
    """Метадані запуску аналізу, збережені у нашій БД."""

    id: int
    field_id: int
    plot_id: int | None = None
    field_name: str | None = None
    plot_label: str | None = None
    recommendation_id: str | None = None
    snapshot_id: str | None = None
    status: str
    harvest_year: int
    as_of_date: date
    created_at: datetime

    model_config = ConfigDict(from_attributes=True)

    @classmethod
    def from_orm_with_relations(cls, analysis) -> "AnalysisResponse":
        return cls(
            id=analysis.id,
            field_id=analysis.field_id,
            plot_id=analysis.plot_id,
            field_name=analysis.field.name if analysis.field else None,
            plot_label=analysis.plot.label if analysis.plot else None,
            recommendation_id=analysis.recommendation_id,
            snapshot_id=analysis.snapshot_id,
            status=analysis.status,
            harvest_year=analysis.harvest_year,
            as_of_date=analysis.as_of_date,
            created_at=analysis.created_at,
        )


class AnalysisDetailResponse(MLRecommendationResponse):
    """Повні деталі збереженого аналізу з ML-сервісу + метадані нашої БД."""

    analysis_id: int
    field_id: int
    plot_id: int | None = None
    field_name: str | None = None
    plot_label: str | None = None
    harvest_year: int
    created_at: datetime

    prepared_at: datetime | str | None = None
    algorithm: str | None = None
    area_ha: float | None = None
    region: str | None = None
    metrics: dict[str, Any] = Field(default_factory=dict)
    metric_dates: dict[str, Any] = Field(default_factory=dict)
    weather: dict[str, Any] | Any = Field(default_factory=dict)
    indices: dict[str, Any] = Field(default_factory=dict)
    images: list[Any] | dict[str, Any] | None = None
    issues: list[Any] = Field(default_factory=list)
    source_errors: list[dict[str, Any]] = Field(default_factory=list)