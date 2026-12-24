#!/usr/bin/env python3
"""Small synthetic regression test for regional DEM tiling (no NOAA download)."""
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
    def test_tiles_share_edges_and_cover_grid(self):
        lat = 1.0 - np.arange(260, dtype=np.float64) / 60.0
        lon = np.arange(260, dtype=np.float64) / 60.0
        elevation = np.add.outer(np.arange(260, dtype=np.float32) * 1000,
                                 np.arange(260, dtype=np.float32))
        region = {"name": "synthetic", "west": 0.0, "south": lat[-1],
                  "east": lon[-1], "north": lat[0]}
        with tempfile.TemporaryDirectory() as tmp:
            old_root = BUILDER.OUT_ROOT
            BUILDER.OUT_ROOT = pathlib.Path(tmp)
            try:
                result = BUILDER.build_region(None, elevation, lat, lon, region)
                self.assertEqual(result["dimensions"], [260, 260])
                self.assertEqual(len(result["tiles"]), 4)
                tiles = {}
                for item in result["tiles"]:
                    raw = (BUILDER.OUT_ROOT / "synthetic" / item["file"]).read_bytes()
                    tiles[(item["x"], item["y"])] = np.frombuffer(raw, dtype="<u2").reshape(item["height"], item["width"])
                np.testing.assert_array_equal(tiles[(0, 0)][:, -1], tiles[(255, 0)][:, 0])
                np.testing.assert_array_equal(tiles[(0, 0)][-1, :], tiles[(0, 255)][0, :])
                self.assertEqual(tiles[(0, 0)][0, 0], BUILDER.encode(elevation[:1, :1]).__len__() * 0 +
                                 np.frombuffer(BUILDER.encode(elevation[:1, :1]), dtype="<u2")[0])
            finally:
                BUILDER.OUT_ROOT = old_root

    def test_rejects_unaligned_coordinates(self):
        with self.assertRaises(RuntimeError):
            BUILDER.nearest_indices(np.array([0.0, 1 / 60, 2 / 60]), np.array([0.001]), "test")


if __name__ == "__main__":
    unittest.main()
