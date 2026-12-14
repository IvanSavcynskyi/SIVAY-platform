"""Offline unit checks for ML recommendation schemas and service logic."""
import os
import unittest

os.environ.setdefault("POSTGRES_USER", "test")
os.environ.setdefault("POSTGRES_PASSWORD", "test")
os.environ.setdefault("SECRET_KEY", "ci-test-only")
os.environ.setdefault("SIVAY_API_KEY", "ci-test-api-key")

from app.core.config import settings
from app.crud.crud_market_product import parse_parser_price
from app.models.crop import Crop
from app.models.plot import Plot
from app.models.plot_history import PlotHistory
from app.schemas.recommendation import RecommendationRequest
from app.services.recommendation_service import (
    apply_market_prices_fallback,
    build_ml_request,
    geometry_to_geojson,
    map_crop_name_to_ml_code,
)
from app.schemas.recommendation import MLRecommendationResponse


class RecommendationServiceTests(unittest.TestCase):
    def test_default_model_api_url_and_api_key(self):
        self.assertEqual(settings.MODEL_API_URL, "https://model.sivay.tech/v1")
        self.assertEqual(settings.MODEL_API_TIMEOUT_SECONDS, 55.0)
        self.assertTrue(hasattr(settings, "SIVAY_API_KEY"))

    def test_geometry_to_geojson_supports_polygon_and_multipolygon(self):
        poly_dict = {
            "type": "Polygon",
            "coordinates": [[[34.501, 49.598], [34.523, 49.598], [34.523, 49.612], [34.501, 49.612], [34.501, 49.598]]],
        }
        self.assertEqual(geometry_to_geojson(poly_dict)["type"], "Polygon")

        multi_dict = {"type": "MultiPolygon", "coordinates": [poly_dict["coordinates"]]}
        self.assertEqual(geometry_to_geojson(multi_dict)["type"], "MultiPolygon")

    def test_all_19_crop_codes_and_history_gaps(self):
        expected = {
            "Пшениця озима": "wheat_winter",
            "Пшениця яра": "wheat_spring",
            "Пшениця тверда": "wheat_durum",
            "Кукурудза": "maize_grain",
            "Ячмінь озимий": "barley_winter",
            "Ячмінь ярий": "barley_spring",
            "Жито": "rye",
            "Овес": "oat",
            "Просо": "millet",
            "Гречка": "buckwheat",
            "Сорго": "sorghum",
            "Тритикале": "triticale",
            "Соя": "soybean",
            "Горох": "pea_dry",
            "Соняшник": "sunflower",
            "Ріпак озимий": "rapeseed_winter",
            "Ріпак ярий": "rapeseed_spring",
            "Гірчиця": "mustard",
            "Цукровий буряк": "sugar_beet",
        }
        for uk_name, ml_code in expected.items():
            self.assertEqual(map_crop_name_to_ml_code(uk_name), ml_code)

        plot = Plot(
            id=42,
            field_id=10,
            year=2026,
            label="A",
            geom={
                "type": "Polygon",
                "coordinates": [[[34.501, 49.598], [34.523, 49.598], [34.523, 49.612], [34.501, 49.612], [34.501, 49.598]]],
            },
        )
        h_gap = PlotHistory(id=1, plot_id=42, crop_id=None, year=2024, crop=None)
        h_unmapped = PlotHistory(id=3, plot_id=42, crop_id=99, year=2023, crop=Crop(id=99, name="Невідома культура", code=None))
        h_corn = PlotHistory(id=2, plot_id=42, crop_id=4, year=2025, crop=Crop(id=4, name="Кукурудза", code="maize_grain"))
        req = RecommendationRequest.model_validate(
            {"as_of_date": "2026-10-21", "target_season": {"harvest_year": 2027, "include": ["spring"]}}
        )
        ml_req = build_ml_request(
            plot=plot,
            history_records=[h_corn, h_gap, h_unmapped],
            request_in=req,
            market_prices={"oat": {"price_uah_t": 7250.0, "price_date": "2026-10-20"}},
        )
        dumped = ml_req.model_dump(mode="json", exclude_none=True)
        self.assertEqual(dumped["crop_history"], [{"crop": "maize_grain", "season_year": 2025}])
        self.assertEqual(
            dumped["history_gaps"],
            [
                {"season_year": 2023, "reason": "unknown"},
                {"season_year": 2024, "reason": "unknown"},
            ],
        )
        self.assertEqual(
            dumped["economics"]["contract_prices"],
            [{"crop": "oat", "price": 7250.0, "unit": "t", "currency": "UAH"}],
        )

    def test_market_prices_fallback_fills_null_economics(self):
        ml_resp = MLRecommendationResponse.model_validate(
            {
                "status": "ok",
                "results": [
                    {
                        "rank": 1,
                        "crop_id": "oat",
                        "name_uk": "Овес",
                        "economics": {"price_uah_t": None, "price_date": None, "yield_t_field": 5.0},
                    }
                ],
                "warnings": [],
            }
        )
        enriched = apply_market_prices_fallback(
            ml_resp, {"oat": {"price_uah_t": 7000.0, "price_date": "2026-10-20"}}
        )
        self.assertEqual(enriched.results[0].economics.price_uah_t, 7000.0)
        self.assertEqual(enriched.results[0].economics.price_date, "2026-10-20")
        self.assertEqual(enriched.results[0].economics.revenue_uah_field, 35000.0)

    def test_parse_parser_price_handles_text_formats(self):
        self.assertEqual(parse_parser_price("10 500"), 10500.0)
        self.assertEqual(parse_parser_price("10500,50"), 10500.5)
        self.assertEqual(parse_parser_price("7\u00a0250,25"), 7250.25)
        self.assertEqual(parse_parser_price(6800), 6800.0)
        self.assertIsNone(parse_parser_price(None))
        self.assertIsNone(parse_parser_price(""))
        self.assertIsNone(parse_parser_price("   "))
        self.assertIsNone(parse_parser_price("-"))
        self.assertIsNone(parse_parser_price("н/д"))


if __name__ == "__main__":
    unittest.main()
