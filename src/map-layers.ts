import * as THREE from "three";

export type MapLayerId =
  | "water"
  | "rivers"
  | "boundaries"
  | "roads"
  | "railways"
  | "settlements";

type Position = [number, number] | [number, number, number];
type GeoJsonGeometry =
  | { type: "Point"; coordinates: Position }
  | { type: "MultiPoint"; coordinates: Position[] }
  | { type: "LineString"; coordinates: Position[] }
  | { type: "MultiLineString"; coordinates: Position[][] }
  | { type: "Polygon"; coordinates: Position[][] }
  | { type: "MultiPolygon"; coordinates: Position[][][] }
  | { type: "GeometryCollection"; geometries: GeoJsonGeometry[] };

interface GeoJsonFeature {
  type: "Feature";
  geometry: GeoJsonGeometry | null;
  properties?: Record<string, string | number | boolean | null>;
}
interface GeoJsonCollection {
  type: "FeatureCollection";
  features: GeoJsonFeature[];
}

interface LayerDefinition {
  id: MapLayerId;
  file: string;
  color: number;
  opacity: number;
  width: number;
  minZoom: number;
  maxZoom: number;
}

const DEFINITIONS: LayerDefinition[] = [
  { id: "water", file: "water.geojson", color: 0x8fc6df, opacity: 0.78, width: 1.8, minZoom: 0, maxZoom: 1 },
  { id: "rivers", file: "rivers.geojson", color: 0x5aaed2, opacity: 0.92, width: 1.7, minZoom: 0, maxZoom: 1 },
  { id: "boundaries", file: "boundaries.geojson", color: 0x8a9eae, opacity: 0.62, width: 1.0, minZoom: 0, maxZoom: 1 },
  { id: "roads", file: "roads.geojson", color: 0xe9c5a7, opacity: 0.95, width: 1.35, minZoom: 0.25, maxZoom: 1 },
  { id: "railways", file: "railways.geojson", color: 0x8495a4, opacity: 0.85, width: 1.0, minZoom: 0.45, maxZoom: 1 },
  { id: "settlements", file: "settlements.geojson", color: 0x526b7c, opacity: 1, width: 1, minZoom: 0.08, maxZoom: 1 }
];

const RADIUS = 1.292;
const MAP_WIDTH = 4.9;
const MAP_HEIGHT = 2.45;

const overlayVertexShader = `
uniform float uMapBlend;
attribute vec2 aGeo;
void main() {
  float lon = radians(aGeo.x);
  float lat = radians(aGeo.y);
  vec3 spherePosition = vec3(-cos(lat) * sin(lon), sin(lat), cos(lat) * cos(lon)) * ${RADIUS.toFixed(3)};
  vec3 mapPosition = vec3((aGeo.x / 360.0) * ${MAP_WIDTH.toFixed(2)}, (aGeo.y / 180.0) * ${MAP_HEIGHT.toFixed(2)}, 0.015);
  vec3 p = mix(spherePosition, mapPosition, uMapBlend);
  gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
  gl_PointSize = 4.0;
}`;

const overlayFragmentShader = `
uniform vec3 uColor;
uniform float uOpacity;
void main() { gl_FragColor = vec4(uColor, uOpacity); }`;

function lineArrays(coordinates: Position[][]): { positions: number[]; geo: number[] } {
  const positions: number[] = [];
  const geo: number[] = [];
  for (const line of coordinates) {
    let previous: Position | null = null;
    for (const point of line) {
      const longitude = point[0];
      const latitude = point[1];
      if (!Number.isFinite(longitude) || !Number.isFinite(latitude) || latitude < -90 || latitude > 90) {
        previous = null;
        continue;
      }
      if (previous && Math.abs(longitude - previous[0]) > 180) previous = null;
      if (previous) {
        for (const p of [previous, point]) {
          const lon = THREE.MathUtils.degToRad(p[0]);
          const lat = THREE.MathUtils.degToRad(p[1]);
          positions.push(-Math.cos(lat) * Math.sin(lon) * RADIUS, Math.sin(lat) * RADIUS, Math.cos(lat) * Math.cos(lon) * RADIUS);
          geo.push(p[0], p[1]);
        }
      }
      previous = point;
    }
  }
  return { positions, geo };
}

function pointArrays(points: Position[]): { positions: number[]; geo: number[] } {
  const positions: number[] = [];
  const geo: number[] = [];
  for (const point of points) {
    const lonDeg = point[0], latDeg = point[1];
    if (!Number.isFinite(lonDeg) || !Number.isFinite(latDeg) || latDeg < -90 || latDeg > 90) continue;
    const lon = THREE.MathUtils.degToRad(lonDeg), lat = THREE.MathUtils.degToRad(latDeg);
    positions.push(-Math.cos(lat) * Math.sin(lon) * RADIUS, Math.sin(lat) * RADIUS, Math.cos(lat) * Math.cos(lon) * RADIUS);
    geo.push(lonDeg, latDeg);
  }
  return { positions, geo };
}

function collectLines(geometry: GeoJsonGeometry, output: Position[][]): void {
  switch (geometry.type) {
    case "LineString": output.push(geometry.coordinates); break;
    case "MultiLineString": output.push(...geometry.coordinates); break;
    case "Polygon": output.push(...geometry.coordinates); break;
    case "MultiPolygon": for (const polygon of geometry.coordinates) output.push(...polygon); break;
    case "GeometryCollection": for (const child of geometry.geometries) collectLines(child, output); break;
    default: break;
  }
}

function collectPoints(geometry: GeoJsonGeometry, output: Position[]): void {
  switch (geometry.type) {
    case "Point": output.push(geometry.coordinates); break;
    case "MultiPoint": output.push(...geometry.coordinates); break;
    case "GeometryCollection": for (const child of geometry.geometries) collectPoints(child, output); break;
    default: break;
  }
}

/**
 * Loads optional, locally bundled GeoJSON overlays. Missing files are treated as
 * absent optional layers; malformed data is reported and does not break the globe.
 * Geometry is kept in geographic coordinates so the same features morph with the
 * globe's sphere-to-equirectangular transition.
 */
export class MapLayerRenderer {
  readonly group = new THREE.Group();
  private materials = new Map<MapLayerId, THREE.ShaderMaterial>();
  private objects = new Map<MapLayerId, THREE.Object3D>();
  private visible = new Map<MapLayerId, boolean>();
  private loaded = new Set<MapLayerId>();
  private disposed = false;

  constructor(private globe: THREE.Group) {
    this.group.name = "geographic-overlays";
    this.globe.add(this.group);
    for (const definition of DEFINITIONS) {
      const material = new THREE.ShaderMaterial({
        vertexShader: overlayVertexShader,
        fragmentShader: overlayFragmentShader,
        transparent: definition.opacity < 1,
        depthWrite: false,
        uniforms: {
          uMapBlend: { value: 0 },
          uColor: { value: new THREE.Color(definition.color) },
          uOpacity: { value: definition.opacity }
        }
      });
      this.materials.set(definition.id, material);
      this.visible.set(definition.id, true);
    }
  }

  async load(): Promise<void> {
    await Promise.all(DEFINITIONS.map(definition => this.loadLayer(definition)));
  }

  private async loadLayer(definition: LayerDefinition): Promise<void> {
    try {
      const response = await fetch(`/data/map/layers/${definition.file}`);
      if (!response.ok) {
        if (response.status !== 404) console.warn(`Map layer ${definition.id} failed: HTTP ${response.status}`);
        return;
      }
      const data = await response.json() as GeoJsonCollection;
      if (data.type !== "FeatureCollection" || !Array.isArray(data.features)) {
        throw new Error("Expected a GeoJSON FeatureCollection");
      }

      const lines: Position[][] = [];
      const points: Position[] = [];
      for (const feature of data.features) {
        if (!feature || feature.type !== "Feature" || !feature.geometry) continue;
        collectLines(feature.geometry, lines);
        collectPoints(feature.geometry, points);
      }
      const geometries: THREE.BufferGeometry[] = [];
      if (lines.length) {
        const arrays = lineArrays(lines);
        if (arrays.geo.length >= 4) {
          const geometry = new THREE.BufferGeometry();
          geometry.setAttribute("position", new THREE.Float32BufferAttribute(arrays.positions, 3));
          geometry.setAttribute("aGeo", new THREE.Float32BufferAttribute(arrays.geo, 2));
          geometries.push(geometry);
        }
      }
      if (points.length && definition.id === "settlements") {
        const valid = points.filter(p => Number.isFinite(p[0]) && Number.isFinite(p[1]) && p[1] >= -90 && p[1] <= 90);
        const arrays = pointArrays(valid);
        if (arrays.geo.length) {
          const geometry = new THREE.BufferGeometry();
          geometry.setAttribute("position", new THREE.Float32BufferAttribute(arrays.positions, 3));
          geometry.setAttribute("aGeo", new THREE.Float32BufferAttribute(arrays.geo, 2));
          geometries.push(geometry);
        }
      }
      if (!geometries.length) return;
      const group = new THREE.Group();
      for (const geometry of geometries) {
        const object = definition.id === "settlements"
          ? new THREE.Points(geometry, this.materials.get(definition.id)!)
          : new THREE.LineSegments(geometry, this.materials.get(definition.id)!);
        group.add(object);
      }
      group.visible = this.visible.get(definition.id) ?? true;
      this.objects.set(definition.id, group);
      this.group.add(group);
      this.loaded.add(definition.id);
    } catch (error) {
      console.warn(`Map layer ${definition.id} could not be loaded.`, error);
    }
  }

  setProjectionBlend(value: number): void {
    const blend = THREE.MathUtils.clamp(value, 0, 1);
    for (const material of this.materials.values()) material.uniforms.uMapBlend.value = blend;
  }

  setLayerVisible(id: MapLayerId, value: boolean): void {
    this.visible.set(id, value);
    const object = this.objects.get(id);
    if (object) object.visible = value;
  }

  isLayerLoaded(id: MapLayerId): boolean { return this.loaded.has(id); }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    for (const object of this.objects.values()) {
      object.traverse(child => {
        const renderable = child as THREE.Line | THREE.Points;
        if (renderable.geometry) renderable.geometry.dispose();
      });
    }
    for (const material of this.materials.values()) material.dispose();
    this.group.removeFromParent();
    this.objects.clear();
    this.materials.clear();
  }
}
