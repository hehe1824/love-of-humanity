#!/usr/bin/env python3
"""Synthetic regional DEM tests; no network or NOAA data download required."""
import importlib.util
import pathlib
import tempfile
import unittest

import numpy as np

SCRIPT = pathlib.Path(__file__).resolve().parents[1] / "scripts" / "build-dem-regions.py"
SPEC = importlib.util.spec_from_file_location("build_dem_regions", SCRIPT)
BUILDER = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(BUILDER)


class RegionalDemBuilderTests(unittest.TestCase):
    def test_tiles_share_edges_and_use_real_source_sample_centers(self):
        # Source longitude is 0..360, while the requested region is -2.5..2.5.
        # Neither latitude nor longitude bounds are aligned to sample centers.
        lat = 5.0 - np.arange(301, dtype=np.float64) / 60.0
        lon = 357.0 + np.arange(361, dtype=np.float64) / 60.0
        elevation = np.add.outer(np.arange(lat.size, dtype=np.float32) * 1000,
                                 np.arange(lon.size, dtype=np.float32))
        region = {"name": "synthetic", "west": -2.5, "south": 0.0,
                  "east": 2.5, "north": 4.5}
        with tempfile.TemporaryDirectory() as tmp:
            old_root = BUILDER.OUT_ROOT
            BUILDER.OUT_ROOT = pathlib.Path(tmp)
            try:
                result = BUILDER.build_region(None, elevation, lat, lon, region)
                self.assertEqual(result["dimensions"], [301, 271])
                self.assertEqual(len(result["tiles"]), 4)
                self.assertAlmostEqual(result["sample_bounds"]["west"], -2.0)
                self.assertAlmostEqual(result["sample_bounds"]["east"], 3.0 - 1 / 60)
                tiles = {}
                for item in result["tiles"]:
                    raw = (BUILDER.OUT_ROOT / "synthetic" / item["file"]).read_bytes()
                    tiles[(item["x"], item["y"])] = np.frombuffer(raw, dtype="<u2").reshape(item["height"], item["width"])
                np.testing.assert_array_equal(tiles[(0, 0)][:, -1], tiles[(255, 0)][:, 0])
                np.testing.assert_array_equal(tiles[(0, 0)][-1, :], tiles[(0, 255)][0, :])
                expected_first = np.frombuffer(BUILDER.encode(elevation[30:31, 30:31]), dtype="<u2")[0]
                self.assertEqual(tiles[(0, 0)][0, 0], expected_first)
            finally:
                BUILDER.OUT_ROOT = old_root

    def test_ascending_latitude_and_negative_longitude_axis(self):
        lat = np.arange(0.0, 3.0 + 1e-8, 1 / 60.0, dtype=np.float64)
        lon = -3.0 + np.arange(181, dtype=np.float64) / 60.0
        region = {"name": "ascending", "west": -2.0, "south": 0.5,
                  "east": -0.5, "north": 2.5}
        rows, cols, selected_lat, selected_lon, _, _ = BUILDER.select_region_grid(lat, lon, region)
        self.assertTrue(np.all(np.diff(selected_lat) < 0))
        self.assertTrue(np.all(np.diff(selected_lon) > 0))
        np.testing.assert_array_equal(selected_lat, lat[rows])
        np.testing.assert_array_equal(selected_lon, lon[cols])

    def test_rejects_antimeridian_crossing_bounds(self):
        with tempfile.TemporaryDirectory() as tmp:
            path = pathlib.Path(tmp) / "regions.json"
            path.write_text('[{"name":"bad","west":170,"south":-1,"east":-170,"north":1}]', encoding="utf-8")
            with self.assertRaises(ValueError):
                BUILDER.load_regions(path)


if __name__ == "__main__":
    unittest.main()
