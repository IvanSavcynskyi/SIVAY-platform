"""Offline unit checks for ML recommendation schemas and service logic."""
import asyncio
import os
import sys
import unittest

os.environ.setdefault("POSTGRES_USER", "test")
os.environ.setdefault("POSTGRES_PASSWORD", "test")
os.environ.setdefault("SECRET_KEY", "ci-test-only")

if sys.platform == "win32":
    asyncio.set_event_loop_policy(asyncio.WindowsSelectorEventLoopPolicy())

import httpx
from fastapi import HTTPException
from geoalchemy2.shape import from_shape
from shapely.geometry import MultiPolygon, Polygon

from app.core.config import settings
from app.models.crop import Crop
from app.models.plot import Plot
from app.models.plot_history import PlotHistory
from app.schemas.recommendation import RecommendationRequest
from app.services.recommendation_service import (
    build_ml_request,
    call_ml_recommendations_api,
    geometry_to_geojson,
    map_crop_name_to_ml_code,
)


class RecommendationServiceTests(unittest.TestCase):
    def test_default_model_api_url(self):
        self.assertEqual(settings.MODEL_API_URL, "https://model.sivay.tech/v1")

    def test_geometry_to_geojson_supports_polygon_and_multipolygon(self):
        poly = Polygon(
            [(34.501, 49.598), (34.523, 49.598), (34.523, 49.612), (34.501, 49.612), (34.501, 49.598)]
        )
        geojson_poly = geometry_to_geojson(from_shape(poly, srid=4326))
        self.assertEqual(geojson_poly["type"], "Polygon")
        self.assertIsInstance(geojson_poly["coordinates"], list)

        multipoly = MultiPolygon([poly])
        geojson_multi = geometry_to_geojson(from_shape(multipoly, srid=4326))
        self.assertEqual(geojson_multi["type"], "MultiPolygon")

    def test_crop_mapping_and_build_ml_request(self):
        self.assertEqual(map_crop_name_to_ml_code("Соя"), "soybean")
        self.assertEqual(map_crop_name_to_ml_code("Пшениця озима"), "wheat_winter")
        self.assertEqual(map_crop_name_to_ml_code("wheat_winter"), "wheat_winter")

        poly = Polygon(
            [(34.501, 49.598), (34.523, 49.598), (34.523, 49.612), (34.501, 49.612), (34.501, 49.598)]
        )
        plot = Plot(id=42, field_id=10, label="A", geom=from_shape(poly, srid=4326))
        h2026 = PlotHistory(id=2, plot_id=42, crop_id=2, year=2026, crop=Crop(id=2, name="Пшениця озима"))
        h2025 = PlotHistory(id=1, plot_id=42, crop_id=1, year=2025, crop=Crop(id=1, name="Соя"))

        req = RecommendationRequest.model_validate(
            {
                "as_of_date": "2026-10-21",
                "target_season": {"harvest_year": 2027, "include": ["spring"]},
            }
        )
        ml_req = build_ml_request(plot=plot, history_records=[h2026, h2025], request_in=req)
        dumped = ml_req.model_dump(mode="json", exclude_none=True)

        self.assertEqual(dumped["field"]["field_id"], "42")
        self.assertEqual(dumped["field"]["crs"], "EPSG:4326")
        self.assertEqual(
            dumped["crop_history"],
            [{"crop": "soybean", "year": 2025}, {"crop": "wheat_winter", "year": 2026}],
        )

    def test_call_ml_api_success_and_error_mapping(self):
        poly = Polygon(
            [(34.501, 49.598), (34.523, 49.598), (34.523, 49.612), (34.501, 49.612), (34.501, 49.598)]
        )
        plot = Plot(id=1, field_id=1, geom=from_shape(poly, srid=4326))
        req = RecommendationRequest.model_validate(
            {"target_season": {"harvest_year": 2027, "include": ["spring"]}}
        )
        ml_req = build_ml_request(plot=plot, history_records=[], request_in=req)

        async def _run():
            ok_transport = httpx.MockTransport(
                lambda r: httpx.Response(200, json={"status": "ok", "results": [], "warnings": []})
            )
            async with httpx.AsyncClient(transport=ok_transport) as client:
                res = await call_ml_recommendations_api(ml_req, http_client=client)
                self.assertEqual(res.status, "ok")

            def raise_timeout(request: httpx.Request) -> httpx.Response:
                raise httpx.ReadTimeout("timeout", request=request)

            async with httpx.AsyncClient(transport=httpx.MockTransport(raise_timeout)) as client:
                with self.assertRaises(HTTPException) as ctx:
                    await call_ml_recommendations_api(ml_req, http_client=client)
                self.assertEqual(ctx.exception.status_code, 504)

            bad_http = httpx.MockTransport(lambda r: httpx.Response(502, text="bad"))
            async with httpx.AsyncClient(transport=bad_http) as client:
                with self.assertRaises(HTTPException) as ctx:
                    await call_ml_recommendations_api(ml_req, http_client=client)
                self.assertEqual(ctx.exception.status_code, 502)

        asyncio.run(_run())


if __name__ == "__main__":
    unittest.main()
