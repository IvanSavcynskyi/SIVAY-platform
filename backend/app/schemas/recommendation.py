from datetime import date
from typing import Any, Literal

from pydantic import BaseModel, ConfigDict, Field, field_validator

SeasonPeriod = Literal["winter", "spring", "summer"]
InputLevel = Literal["high", "low"]
IrrigationType = Literal["none", "irrigated"]
MLRecommendationStatus = Literal["ok", "limited", "needs_input", "abstain", "error"]


class TargetSeasonSchema(BaseModel):
    """Цільовий сезон урожаю для підбору культур."""

    harvest_year: int = Field(..., ge=1900, le=2100)
    include: list[SeasonPeriod] = Field(..., min_length=1)


class ManagementSchema(BaseModel):
    """Параметри агротехнології та зрошення."""

    input_level: InputLevel = "high"
    irrigation: IrrigationType = "none"


class ConstraintsSchema(BaseModel):
    """Обмеження на вибір культур."""

    excluded_crops: list[str] = Field(default_factory=list)


class RecommendationOptionsSchema(BaseModel):
    """Налаштування формату відповіді ML-сервісу."""

    max_results: int = Field(default=5, ge=1, le=50)
    language: str = "uk"


class RecommendationRequest(BaseModel):
    """Вхідна схема запиту від фронтенду (без геометрії та історії — їх дістає бекенд із БД)."""

    as_of_date: date = Field(default_factory=date.today)
    target_season: TargetSeasonSchema
    management: ManagementSchema = Field(default_factory=ManagementSchema)
    constraints: ConstraintsSchema = Field(default_factory=ConstraintsSchema)
    economics: dict[str, Any] | None = None
    personalization: dict[str, Any] | None = None
    options: RecommendationOptionsSchema = Field(
        default_factory=RecommendationOptionsSchema
    )
    # Культури, які користувач позначив для порівняння (crop_id моделі). Це позначка, а не фільтр:
    # модель завжди оцінює весь каталог.
    compare_crops: list[str] = Field(default_factory=list, max_length=50)

    @field_validator("compare_crops", mode="before")
    @classmethod
    def clean_compare_crops(cls, value: Any) -> Any:
        if value is None:
            return []
        if not isinstance(value, list):
            return value
        cleaned = [item.strip() for item in value if isinstance(item, str) and item.strip()]
        return list(dict.fromkeys(cleaned))

    @field_validator("as_of_date", mode="before")
    @classmethod
    def default_as_of_date(cls, value: Any) -> Any:
        return date.today() if value is None else value

    @field_validator("management", mode="before")
    @classmethod
    def default_management(cls, value: Any) -> Any:
        return ManagementSchema() if value is None else value

    @field_validator("constraints", mode="before")
    @classmethod
    def default_constraints(cls, value: Any) -> Any:
        return ConstraintsSchema() if value is None else value

    @field_validator("options", mode="before")
    @classmethod
    def default_options(cls, value: Any) -> Any:
        return RecommendationOptionsSchema() if value is None else value


class MLFieldSchema(BaseModel):
    """Геометрія та ідентифікатор ділянки у контракті ML-моделі."""

    field_id: str
    geometry: dict[str, Any]
    crs: str = "EPSG:4326"


class MLCropHistoryItemSchema(BaseModel):
    """Елемент історії посівів у контракті ML-моделі."""

    crop: str
    season_year: int


class MLHistoryGapItemSchema(BaseModel):
    """Елемент пропущеного/невідомого сезону у контракті ML-моделі."""

    season_year: int
    reason: str = "unknown"


class MLContractPriceSchema(BaseModel):
    """Контрактна/ринкова ціна культури у контракті EconomicsInput ML-моделі."""

    crop: str
    price: float = Field(..., gt=0)
    unit: Literal["t", "kg", "bu"] = "t"
    currency: str = "UAH"


class MLRecommendationRequest(BaseModel):
    """Повний payload запиту до зовнішнього ML-сервісу."""

    field: MLFieldSchema
    as_of_date: date
    target_season: TargetSeasonSchema
    crop_history: list[MLCropHistoryItemSchema] = Field(default_factory=list)
    history_gaps: list[MLHistoryGapItemSchema] = Field(default_factory=list)
    management: ManagementSchema = Field(default_factory=ManagementSchema)
    constraints: ConstraintsSchema = Field(default_factory=ConstraintsSchema)
    economics: dict[str, Any] | None = None
    personalization: dict[str, Any] | None = None
    options: RecommendationOptionsSchema = Field(
        default_factory=RecommendationOptionsSchema
    )
    # None (а не []), щоб поле не потрапляло в запит, коли вибору немає.
    compare_crops: list[str] | None = None


class RecommendationEconomicsSchema(BaseModel):
    """Економічні показники рекомендованої культури."""

    price_uah_t: float | None = None
    price_date: date | str | None = None
    yield_t_field: float | None = None
    revenue_uah_field: float | None = None
    costs_uah_field: float | None = None
    margin_uah_field: float | None = None

    model_config = ConfigDict(extra="allow")


class RecommendationResultItemSchema(BaseModel):
    """Окрема рекомендована культура з рейтингом та поясненням."""

    rank: int
    crop_id: str
    name_uk: str | None = None
    score: float | None = None
    score_lo: float | None = None
    score_hi: float | None = None
    score_explanation: str | None = None
    # Підсумковий рейтинг R = (1 - w)*S + w*M, індекс придатності S і вигідності M (0-100).
    rating_index: float | None = None
    suitability_index: float | None = None
    profit_index: float | None = None
    suitability_rank: int | None = None
    margin_rank: int | None = None
    is_profitable: bool | None = None
    missing_price: bool = False
    economics_issues: list[str] = Field(default_factory=list)
    economics_notes_uk: list[str] = Field(default_factory=list)
    economics_preliminary: bool = False
    weather_applied: bool = False
    rotation_applied: bool = False
    saturated: bool = False
    is_selected: bool = False
    economics: RecommendationEconomicsSchema | None = None
    gaez: dict[str, Any] | Any | None = None
    sowing: dict[str, Any] | None = None
    weighted: dict[str, Any] | Any | None = None
    assessments: list[Any] | dict[str, Any] | Any | None = None

    model_config = ConfigDict(extra="allow")
   

class SelectedNotRankedSchema(BaseModel):
    """Обрана користувачем культура, яка не отримала місця в рейтингу."""

    crop_id: str
    name_uk: str | None = None
    reason: str

    model_config = ConfigDict(extra="allow")


class MLRecommendationResponse(BaseModel):
    """Сира схема відповіді від зовнішнього ML-сервісу."""

    recommendation_id: str | None = None
    snapshot_id: str | None = None
    status: MLRecommendationStatus
    verdict: str | None = None
    as_of_date: date | str | None = None
    demo: bool = False
    results: list[RecommendationResultItemSchema] = Field(default_factory=list)
    warnings: list[str] = Field(default_factory=list)
    message: str | None = None
    detail: Any = None
    missing_inputs: list[str] | None = None
    # None, коли відповідає стара версія моделі без цих полів.
    rank_total: int | None = None
    primary_ok: bool | None = None
    no_profitable_crop: bool | None = None
    economics_unknown: bool | None = None
    selected_not_ranked: list[SelectedNotRankedSchema] = Field(default_factory=list)
    rating_weights: dict[str, float] = Field(default_factory=dict)

    model_config = ConfigDict(extra="allow")


    
    @field_validator("results", "warnings", "selected_not_ranked", mode="before")
    @classmethod
    def coerce_none_to_list(cls, value: Any) -> Any:
            return [] if value is None else value
    

class RecommendationAcceptedResponse(BaseModel):
    """Відповідь 202 Accepted після запуску фонової задачі розрахунку рекомендацій."""

    analysis_id: int
    plot_id: int
    field_id: int
    status: str = "processing"


class RecommendationResponse(MLRecommendationResponse):
    """Відформатована відповідь рекомендацій для фронтенду."""

    analysis_id: int
    plot_id: int
    field_id: int
