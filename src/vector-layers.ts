import * as THREE from "three";
import type { MapEngine } from "./map-engine";

export type VectorLayerName =
  | "coastline"
  | "admin0-boundaries"
  | "admin1-boundaries"
  | "rivers"
  | "lakes"
  | "populated-places";

interface GeoFeature {
  geometry: { type: string; coordinates: unknown } | null;
  properties?: Record<string, unknown>;
}
interface FeatureCollection {
  type: "FeatureCollection";
  features: GeoFeature[];
}
export type MapLayerVisibility = Record<VectorLayerName, boolean>;

const lineVertexShader = `
uniform float uMapBlend;
attribute vec3 aMapPosition;
void main() {
  vec3 p = mix(position, aMapPosition, uMapBlend);
  gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
}`;
const pointVertexShader = `
uniform float uMapBlend;
attribute vec3 aMapPosition;
void main() {
  vec3 p = mix(position, aMapPosition, uMapBlend);
  gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
  gl_PointSize = 3.0;
}`;
const pointFragmentShader = `
void main() {
  vec2 p = gl_PointCoord - vec2(0.5);
  if (dot(p, p) > 0.22) discard;
  gl_FragColor = vec4(0.31, 0.45, 0.62, 0.8);
}`;

const styles: Record<VectorLayerName, { color: THREE.ColorRepresentation; opacity: number }> = {
  coastline: { color: 0x496684, opacity: 0.62 },
  "admin0-boundaries": { color: 0x6f88a2, opacity: 0.44 },
  "admin1-boundaries": { color: 0x8499af, opacity: 0.32 },
  rivers: { color: 0x8ba9c2, opacity: 0.48 },
  lakes: { color: 0x9db8ce, opacity: 0.42 },
  "populated-places": { color: 0x496684, opacity: 0.8 }
};

function collectLines(geometry: GeoFeature["geometry"]): number[][][] {
  if (!geometry) return [];
  const coordinates = geometry.coordinates as any;
  switch (geometry.type) {
    case "LineString": return [coordinates as number[][]];
    case "MultiLineString": return coordinates as number[][][];
    case "Polygon": return coordinates as number[][][];
    case "MultiPolygon": return (coordinates as number[][][][]).flat(1);
    case "GeometryCollection": return [];
    default: return [];
  }
}

function spherePoint(longitude: number, latitude: number, radius: number): THREE.Vector3 {
  const polar = THREE.MathUtils.degToRad(90 - latitude);
  const azimuth = THREE.MathUtils.degToRad(longitude + 180);
  return new THREE.Vector3(
    -radius * Math.sin(polar) * Math.cos(azimuth),
    radius * Math.cos(polar),
    radius * Math.sin(polar) * Math.sin(azimuth)
  );
}

export class VectorLayerManager {
  private data = new Map<VectorLayerName, FeatureCollection>();
  private objects = new Map<VectorLayerName, THREE.Object3D>();
  private loading = new Map<VectorLayerName, Promise<void>>();
  private visibility = new Map<VectorLayerName, boolean>();
  private mapBlend = 0;
  private disposed = false;

  constructor(private readonly host: THREE.Group, private readonly mapEngine: MapEngine) {}

  async setVisible(name: VectorLayerName, visible: boolean): Promise<void> {
    if (this.disposed) return;
    this.visibility.set(name, visible);
    const existing = this.objects.get(name);
    if (!visible) {
      if (existing) existing.visible = false;
      return;
    }
    await this.load(name);
    if (this.disposed) return;
    const object = this.objects.get(name);
    if (object) object.visible = this.visibility.get(name) === true;
  }

  setProjection(): void {
    if (this.disposed) return;
    for (const name of this.data.keys()) this.rebuild(name);
  }

  setMapBlend(value: number): void {
    this.mapBlend = value;
    for (const object of this.objects.values()) {
      const material = (object as THREE.LineSegments | THREE.Points).material;
      if (material instanceof THREE.ShaderMaterial) material.uniforms.uMapBlend.value = value;
    }
  }

  private async load(name: VectorLayerName): Promise<void> {
    if (this.data.has(name)) return;
    const active = this.loading.get(name);
    if (active) return active;
    const task = (async () => {
      const response = await fetch(new URL(`geodata/${name}.geojson.gz`, document.baseURI));
      if (!response.ok || !response.body) throw new Error(`Map layer unavailable: ${name}`);
      if (this.disposed) return;
      const stream = response.body.pipeThrough(new DecompressionStream("gzip"));
      const collection = await new Response(stream).json() as FeatureCollection;
      if (this.disposed) return;
      if (collection.type !== "FeatureCollection" || !Array.isArray(collection.features)) {
        throw new Error(`Invalid GeoJSON layer: ${name}`);
      }
      this.data.set(name, collection);
      this.rebuild(name);
    })().finally(() => this.loading.delete(name));
    this.loading.set(name, task);
    return task;
  }

  private rebuild(name: VectorLayerName): void {
    if (this.disposed) return;
    const collection = this.data.get(name);
    if (!collection) return;
    const previous = this.objects.get(name);
    const wasVisible = this.visibility.get(name) ?? previous?.visible ?? true;
    if (previous) {
      this.host.remove(previous);
      const material = (previous as THREE.LineSegments | THREE.Points).material;
      const geometry = (previous as THREE.LineSegments | THREE.Points).geometry;
      geometry.dispose();
      if (Array.isArray(material)) material.forEach(item => item.dispose());
      else material.dispose();
    }

    const positions: number[] = [];
    const projected: number[] = [];
    if (name === "populated-places") {
      for (const feature of collection.features) {
        if (feature.geometry?.type !== "Point") continue;
        const rank = Number(feature.properties?.scalerank ?? feature.properties?.SCALERANK ?? 99);
        if (rank > 5) continue;
        const coordinate = feature.geometry.coordinates as number[];
        const longitude = coordinate[0], latitude = coordinate[1];
        const sphere = spherePoint(longitude, latitude, 1.292);
        const map = this.mapEngine.project(longitude, latitude);
        positions.push(sphere.x, sphere.y, sphere.z);
        projected.push(map.x, map.y, 0.006);
      }
    } else {
      for (const feature of collection.features) {
        for (const line of collectLines(feature.geometry)) {
          for (let i = 1; i < line.length; i += 1) {
            for (const coordinate of [line[i - 1], line[i]]) {
              const longitude = coordinate[0], latitude = coordinate[1];
              const sphere = spherePoint(longitude, latitude, 1.291);
              const map = this.mapEngine.project(longitude, latitude);
              positions.push(sphere.x, sphere.y, sphere.z);
              projected.push(map.x, map.y, 0.005);
            }
          }
        }
      }
    }

    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
    geometry.setAttribute("aMapPosition", new THREE.Float32BufferAttribute(projected, 3));
    const material = name === "populated-places"
      ? new THREE.ShaderMaterial({
          vertexShader: pointVertexShader,
          fragmentShader: pointFragmentShader,
          uniforms: { uMapBlend: { value: this.mapBlend } },
          transparent: true,
          depthWrite: false
        })
      : new THREE.ShaderMaterial({
          vertexShader: lineVertexShader,
          fragmentShader: `void main() { gl_FragColor = vec4(${new THREE.Color(styles[name].color).r.toFixed(4)}, ${new THREE.Color(styles[name].color).g.toFixed(4)}, ${new THREE.Color(styles[name].color).b.toFixed(4)}, ${styles[name].opacity.toFixed(2)}); }`,
          uniforms: { uMapBlend: { value: this.mapBlend } },
          transparent: true,
          depthWrite: false
        });
    const object = name === "populated-places"
      ? new THREE.Points(geometry, material)
      : new THREE.LineSegments(geometry, material);
    object.visible = wasVisible;
    object.renderOrder = name === "populated-places" ? 4 : 3;
    this.objects.set(name, object);
    this.host.add(object);
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    for (const object of this.objects.values()) {
      this.host.remove(object);
      const renderable = object as THREE.LineSegments | THREE.Points;
      renderable.geometry.dispose();
      const material = renderable.material;
      if (Array.isArray(material)) material.forEach(item => item.dispose());
      else material.dispose();
    }
    this.objects.clear();
    this.data.clear();
    this.visibility.clear();
    this.loading.clear();
  }
}
