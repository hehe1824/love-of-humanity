import { describe, expect, it } from "vitest";
import { MapEngine } from "./map-engine";

describe("MapEngine", () => {
  it("projects and inverses geographic coordinates", () => {
    for (const projection of ["natural-earth", "equal-earth", "equirectangular", "mercator"] as const) {
      const engine = new MapEngine(projection);
      const projected = engine.project(121.4737, 31.2304);
      const restored = engine.unproject(projected.x, projected.y);
      expect(restored).not.toBeNull();
      expect(restored!.longitude).toBeCloseTo(121.4737, 3);
      expect(restored!.latitude).toBeCloseTo(31.2304, 3);
    }
  });

  it("returns a stable great-circle distance", () => {
    const engine = new MapEngine();
    const distance = engine.distanceKm({ longitude: 0, latitude: 0 }, { longitude: 1, latitude: 0 });
    expect(distance).toBeGreaterThan(111);
    expect(distance).toBeLessThan(112);
  });

  it("interpolates geographic positions along a great circle", () => {
    const engine = new MapEngine();
    const midpoint = engine.interpolate(
      { longitude: 0, latitude: 0 },
      { longitude: 10, latitude: 0 },
      0.5
    );
    expect(midpoint.longitude).toBeCloseTo(5, 5);
    expect(midpoint.latitude).toBeCloseTo(0, 5);
  });
});
