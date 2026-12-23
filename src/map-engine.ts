import {
  geoContains,
  geoDistance,
  geoEqualEarth,
  geoEquirectangular,
  geoGraticule10,
  geoMercator,
  geoNaturalEarth1,
  geoInterpolate,
  type GeoPermissibleObjects,
  type GeoProjection
} from "d3-geo";

export type MapProjectionName = "natural-earth" | "equal-earth" | "equirectangular" | "mercator";
export interface ProjectedPoint { x: number; y: number }
export interface GeographicPoint { longitude: number; latitude: number }

const MAP_WIDTH = 4.9;
const MAP_HEIGHT = 2.45;
const EARTH_RADIUS_KM = 6371.0088;

function projectionFactory(name: MapProjectionName): GeoProjection {
  switch (name) {
    case "equal-earth": return geoEqualEarth();
    case "equirectangular": return geoEquirectangular();
    case "mercator": return geoMercator();
    case "natural-earth":
    default: return geoNaturalEarth1();
  }
}

/**
 * Shared geographic engine for globe-to-map morphing and flat-map interaction.
 * All coordinates enter as WGS84 longitude/latitude in degrees.
 */
export class MapEngine {
  private projectionName: MapProjectionName;
  private projection: GeoProjection;

  constructor(name: MapProjectionName = "natural-earth") {
    this.projectionName = name;
    this.projection = this.createProjection(name);
  }

  private createProjection(name: MapProjectionName): GeoProjection {
    return projectionFactory(name).fitSize([MAP_WIDTH, MAP_HEIGHT], { type: "Sphere" });
  }

  get name(): MapProjectionName { return this.projectionName; }

  setProjection(name: MapProjectionName): void {
    if (name === this.projectionName) return;
    this.projectionName = name;
    this.projection = this.createProjection(name);
  }

  project(longitude: number, latitude: number): ProjectedPoint {
    const lon = Math.max(-180, Math.min(180, longitude));
    const maxLatitude = this.projectionName === "mercator" ? 85.05112878 : 89.999;
    const lat = Math.max(-maxLatitude, Math.min(maxLatitude, latitude));
    const point = this.projection([lon, lat]);
    if (!point || !Number.isFinite(point[0]) || !Number.isFinite(point[1])) return { x: 0, y: 0 };
    return { x: point[0] - MAP_WIDTH / 2, y: MAP_HEIGHT / 2 - point[1] };
  }

  unproject(x: number, y: number): GeographicPoint | null {
    const invert = this.projection.invert;
    if (!invert) return null;
    const point = invert.call(this.projection, [x + MAP_WIDTH / 2, MAP_HEIGHT / 2 - y]);
    if (!point || !Number.isFinite(point[0]) || !Number.isFinite(point[1])) return null;
    return { longitude: point[0], latitude: point[1] };
  }

  contains(geometry: GeoPermissibleObjects, longitude: number, latitude: number): boolean {
    return geoContains(geometry, [longitude, latitude]);
  }

  distanceKm(a: GeographicPoint, b: GeographicPoint): number {
    return geoDistance([a.longitude, a.latitude], [b.longitude, b.latitude]) * EARTH_RADIUS_KM;
  }

  interpolate(a: GeographicPoint, b: GeographicPoint, fraction: number): GeographicPoint {
    const point = geoInterpolate([a.longitude, a.latitude], [b.longitude, b.latitude])(
      Math.max(0, Math.min(1, fraction))
    );
    return { longitude: point[0], latitude: point[1] };
  }

  graticule(): GeoPermissibleObjects {
    return geoGraticule10();
  }
}

export const mapDimensions = { width: MAP_WIDTH, height: MAP_HEIGHT };
