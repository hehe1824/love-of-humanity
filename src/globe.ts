import * as THREE from "three";
import { mesh } from "topojson-client";
import type { MultiLineString } from "geojson";
import world from "world-atlas/countries-50m.json";
import { MapEngine } from "./map-engine";
import type { MapProjectionName } from "./map-engine";
import { VectorLayerManager, type VectorLayerName } from "./vector-layers";

const vertexShader = `
varying vec3 vNormal;
varying vec3 vPosition;
varying vec2 vUv;
uniform sampler2D uElevationMap;
uniform float uHasElevation;

void main() {
  vUv = uv;
  vec2 elevationSample = texture2D(uElevationMap, uv).rg;
  float elevationMeters = mix(-11000.0, 9000.0, elevationSample.r);
  float radialDisplacement = clamp(elevationMeters / 2000000.0, -0.0055, 0.0045) * uHasElevation * elevationSample.g;
  vec3 p = position + normal * radialDisplacement;
  vNormal = normalize(normalMatrix * normal);
  vPosition = p;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
}`;

const fragmentShader = `
precision highp float;
varying vec3 vNormal;
varying vec3 vPosition;
varying vec2 vUv;
uniform float uTime;
uniform float uZoom;
uniform sampler2D uElevationMap;
uniform float uHasElevation;

void main() {
  vec2 measuredSample = texture2D(uElevationMap, vUv).rg;
  float hasMeasuredElevation = step(0.5, uHasElevation) * step(0.5, measuredSample.g);

  // Use the measured elevation only for broad land/ocean relief shading.
  // Contour decoration is intentionally deferred until the base map is validated.
  float elevationMeters = measuredSample.r * 20000.0 - 11000.0;
  float land = step(0.0, elevationMeters) * hasMeasuredElevation;
  float oceanDepth = smoothstep(-11000.0, 0.0, elevationMeters);
  float landHeight = smoothstep(0.0, 9000.0, elevationMeters);

  vec3 deepOcean = vec3(0.27, 0.40, 0.55);
  vec3 shallowOcean = vec3(0.62, 0.76, 0.86);
  vec3 lowland = vec3(0.77, 0.84, 0.88);
  vec3 highland = vec3(0.96, 0.975, 0.98);
  vec3 oceanColor = mix(deepOcean, shallowOcean, oceanDepth);
  vec3 landColor = mix(lowland, highland, smoothstep(0.12, 0.78, landHeight));
  vec3 color = mix(oceanColor, landColor, land);
  color = mix(vec3(0.76, 0.84, 0.91), color, hasMeasuredElevation);

  vec3 normal = normalize(vNormal);
  float diffuse = 0.78 + 0.22 * max(dot(normal, normalize(vec3(-0.48, 0.62, 0.78))), 0.0);
  float sphericalLimb = pow(max(dot(normal, vec3(0.0, 0.0, 1.0)), 0.0), 0.42);
  float light = mix(1.0, diffuse, 1.0 - smoothstep(0.25, 0.85, uZoom));
  color *= light;
  color = mix(vec3(0.78, 0.85, 0.92), color, mix(sphericalLimb, 1.0, smoothstep(0.3, 0.8, uZoom)));
  gl_FragColor = vec4(color, 1.0);
}`;


const fallbackElevationTexture = new THREE.DataTexture(new Uint8Array([128, 128, 128, 255]), 1, 1, THREE.RGBAFormat);
fallbackElevationTexture.needsUpdate = true;

const boundaryVertexShader = `
void main() {
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}`;
const boundaryFragmentShader = `
void main() {
  gl_FragColor = vec4(0.39, 0.52, 0.66, 0.46);
}`;

function createCountryBoundaryGeometry(mapEngine: MapEngine, topology: typeof world = world): THREE.BufferGeometry {
  const boundary = mesh(topology as never, topology.objects.countries as never, (a, b) => a !== b) as MultiLineString | null;
  const positions: number[] = [];
  const uvs: number[] = [];
  const mapPositions: number[] = [];
  if (boundary) {
    for (const line of boundary.coordinates) {
      for (let i = 1; i < line.length; i += 1) {
        for (const coordinate of [line[i - 1], line[i]]) {
          const longitude = coordinate[0];
          const latitude = coordinate[1];
          const polar = THREE.MathUtils.degToRad(90 - latitude);
          const azimuth = THREE.MathUtils.degToRad(longitude + 180);
          const radius = 1.286;
          positions.push(
            -radius * Math.sin(polar) * Math.cos(azimuth),
            radius * Math.cos(polar),
            radius * Math.sin(polar) * Math.sin(azimuth)
          );
          uvs.push((longitude + 180) / 360, (latitude + 90) / 180);
          const projected = mapEngine.project(longitude, latitude);
          mapPositions.push(projected.x, projected.y, 0.004);
        }
      }
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2));
  geometry.setAttribute("aMapPosition", new THREE.Float32BufferAttribute(mapPositions, 3));
  return geometry;
}

function createGraticuleGeometry(mapEngine: MapEngine): THREE.BufferGeometry {
  const graticule = mapEngine.graticule() as { coordinates: number[][][] };
  const positions: number[] = [];
  const mapPositions: number[] = [];
  for (const line of graticule.coordinates) {
    for (let i = 1; i < line.length; i += 1) {
      for (const coordinate of [line[i - 1], line[i]]) {
        const longitude = coordinate[0];
        const latitude = coordinate[1];
        const polar = THREE.MathUtils.degToRad(90 - latitude);
        const azimuth = THREE.MathUtils.degToRad(longitude + 180);
        const radius = 1.282;
        positions.push(
          -radius * Math.sin(polar) * Math.cos(azimuth),
          radius * Math.cos(polar),
          radius * Math.sin(polar) * Math.sin(azimuth)
        );
        const projected = mapEngine.project(longitude, latitude);
        mapPositions.push(projected.x, projected.y, 0.002);
      }
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute("aMapPosition", new THREE.Float32BufferAttribute(mapPositions, 3));
  return geometry;
}

export class GlobeView {
  private renderer: THREE.WebGLRenderer;
  private scene = new THREE.Scene();
  private camera = new THREE.PerspectiveCamera(34, 1, 0.005, 100);
  private globe = new THREE.Group();
  private mapEngine = new MapEngine();
  private vectorLayers!: VectorLayerManager;
  private boundaryLines!: THREE.LineSegments;
  private detailedBoundariesRequested = false;
  private material: THREE.ShaderMaterial;
  private boundaryMaterial: THREE.ShaderMaterial;
  private graticuleMaterial: THREE.ShaderMaterial;
  private graticuleLines!: THREE.LineSegments;
  private elevationTexture: THREE.Texture | null = null;
  private disposed = false;
  private frame = 0;
  private frameTimeout: number | undefined;
  private running = true;
  private reduced: boolean;
  private observer: ResizeObserver;
  private lastTime = 0;
  private lastRenderTime = 0;
  private zoom = 0;
  private targetRotation = new THREE.Vector2(0, 0);
  private dragging = false;
  private lastPointer = new THREE.Vector2();

  constructor(private host: HTMLElement, forceReducedMotion = false) {
    this.reduced = forceReducedMotion || window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    this.renderer = new THREE.WebGLRenderer({ alpha: true, antialias: false, powerPreference: "low-power" });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
    this.renderer.setClearColor(0x000000, 0);
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    host.appendChild(this.renderer.domElement);
    this.camera.position.set(0, 0, 4.65);
    this.material = new THREE.ShaderMaterial({
      vertexShader, fragmentShader,
      uniforms: { uTime: { value: 0 }, uZoom: { value: 0 }, uElevationMap: { value: fallbackElevationTexture }, uHasElevation: { value: 0 } }
    });
    this.loadElevationMap();
    const sphereGeometry = new THREE.SphereGeometry(1.28, 256, 192);
    this.attachProjectedMapPositions(sphereGeometry);
    const sphere = new THREE.Mesh(sphereGeometry, this.material);
    this.globe.add(sphere);
    this.boundaryMaterial = new THREE.ShaderMaterial({
      vertexShader: boundaryVertexShader,
      fragmentShader: boundaryFragmentShader,
      uniforms: { uMapBlend: { value: 0 } },
      transparent: true,
      depthWrite: false
    });
    this.boundaryLines = new THREE.LineSegments(createCountryBoundaryGeometry(this.mapEngine), this.boundaryMaterial);
    this.boundaryLines.renderOrder = 2;
    this.globe.add(this.boundaryLines);
    this.graticuleMaterial = new THREE.ShaderMaterial({
      vertexShader: boundaryVertexShader,
      fragmentShader: "void main() { gl_FragColor = vec4(0.54, 0.66, 0.78, 0.22); }",
      uniforms: { uMapBlend: { value: 0 } },
      transparent: true,
      depthWrite: false
    });
    this.graticuleLines = new THREE.LineSegments(createGraticuleGeometry(this.mapEngine), this.graticuleMaterial);
    this.graticuleLines.renderOrder = 1;
    this.globe.add(this.graticuleLines);
    this.scene.add(this.globe);
    this.vectorLayers = new VectorLayerManager(this.globe, this.mapEngine);
    void this.vectorLayers.setVisible("coastline", true).catch(error => { console.error("[Love of Humanity] Bundled coastline layer failed to load.", error); });
    this.observer = new ResizeObserver(() => this.resize());
    this.observer.observe(host);
    this.bindInput();
    this.resize();
    document.addEventListener("visibilitychange", this.onVisibility);
    this.animate(0);
  }


  setLayerVisible(name: VectorLayerName, visible: boolean) {
    return this.vectorLayers.setVisible(name, visible);
  }

  private async loadDetailedBoundaries() {
    if (this.detailedBoundariesRequested || this.disposed) return;
    this.detailedBoundariesRequested = true;
    try {
      const detailed = await import("world-atlas/countries-10m.json");
      if (this.disposed) return;
      const previous = this.boundaryLines.geometry;
      this.boundaryLines.geometry = createCountryBoundaryGeometry(this.mapEngine, detailed.default);
      previous.dispose();
    } catch {
      this.detailedBoundariesRequested = false;
    }
  }

  private attachProjectedMapPositions(geometry: THREE.BufferGeometry) {
    const uv = geometry.getAttribute("uv") as THREE.BufferAttribute;
    const positions = new Float32Array(uv.count * 3);
    for (let i = 0; i < uv.count; i += 1) {
      const longitude = uv.getX(i) * 360 - 180;
      const latitude = uv.getY(i) * 180 - 90;
      const projected = this.mapEngine.project(longitude, latitude);
      positions[i * 3] = projected.x;
      positions[i * 3 + 1] = projected.y;
      positions[i * 3 + 2] = 0;
    }
    geometry.setAttribute("aMapPosition", new THREE.BufferAttribute(positions, 3));
  }

  /** Change the mathematical world projection without changing geographic source coordinates. */
  setProjection(name: MapProjectionName) {
    this.mapEngine.setProjection(name);
    this.vectorLayers.setProjection();
    const globeMesh = this.globe.children.find(child => child instanceof THREE.Mesh) as THREE.Mesh | undefined;
    if (globeMesh) this.attachProjectedMapPositions(globeMesh.geometry);
    const previous = this.boundaryLines.geometry;
    this.boundaryLines.geometry = createCountryBoundaryGeometry(this.mapEngine);
    previous.dispose();
    const oldGraticule = this.graticuleLines.geometry;
    this.graticuleLines.geometry = createGraticuleGeometry(this.mapEngine);
    oldGraticule.dispose();
  }

  private loadElevationMap() {
    void fetch(new URL("terrain/etopo-height-u16.bin", document.baseURI))
      .then(response => {
        if (!response.ok || this.disposed) throw new Error("NOAA height texture is not bundled");
        return response.arrayBuffer();
      })
      .then(buffer => {
        if (this.disposed) return;
        const width = 4096;
        const height = 2048;
        if (buffer.byteLength !== width * height * 2 * Uint16Array.BYTES_PER_ELEMENT) {
          throw new Error("Unexpected ETOPO height texture size");
        }
        const pixels = new Uint16Array(buffer);
        const texture = new THREE.DataTexture(pixels, width, height, THREE.RGFormat, THREE.UnsignedShortType);
        texture.colorSpace = THREE.NoColorSpace;
        texture.wrapS = THREE.RepeatWrapping;
        texture.wrapT = THREE.ClampToEdgeWrapping;
        texture.minFilter = THREE.LinearMipmapLinearFilter;
        texture.magFilter = THREE.LinearFilter;
        texture.generateMipmaps = true;
        texture.needsUpdate = true;
        this.elevationTexture = texture;
        this.material.uniforms.uElevationMap.value = texture;
        this.material.uniforms.uHasElevation.value = 1;
      })
      .catch(error => {
        this.material.uniforms.uHasElevation.value = 0;
        console.error("[Love of Humanity] Local ETOPO terrain failed to load; using the neutral globe surface.", error);
      });
  }

  private resize = () => {
    const width = Math.max(1, this.host.clientWidth);
    const height = Math.max(1, this.host.clientHeight);
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(width, height, false);
  };

  private bindInput() {
    const el = this.renderer.domElement;
    el.addEventListener("pointerdown", e => { this.dragging = true; this.lastPointer.set(e.clientX,e.clientY); el.setPointerCapture(e.pointerId); });
    el.addEventListener("pointermove", e => {
      if (!this.dragging) return;
      const dx=e.clientX-this.lastPointer.x, dy=e.clientY-this.lastPointer.y;
      this.targetRotation.x += dx*0.004;
      this.targetRotation.y = THREE.MathUtils.clamp(this.targetRotation.y+dy*0.004,-1.1,1.1);
      this.lastPointer.set(e.clientX,e.clientY);
    });
    const end=()=>{this.dragging=false;};
    el.addEventListener("pointerup",end); el.addEventListener("pointercancel",end);
    el.addEventListener("wheel", e => {
      e.preventDefault();
      // Keep the globe spherical at every zoom level. Zoom by moving the camera
      // toward the surface, never by morphing vertices into a flat projection.
      this.zoom = THREE.MathUtils.clamp(this.zoom - Math.sign(e.deltaY) * 0.075, 0, 1);
      this.material.uniforms.uZoom.value = this.zoom;
      const minDistance = 1.30;
      this.camera.position.z = 4.65 * Math.pow(minDistance / 4.65, this.zoom);
      if (this.zoom > 0.78) this.loadDetailedBoundaries();
      this.camera.updateProjectionMatrix();
    },{passive:false});
  }

  setTarget(latitude:number,longitude:number) {
    this.targetRotation.x = -THREE.MathUtils.degToRad(longitude);
    this.targetRotation.y = THREE.MathUtils.degToRad(latitude);
  }

  resetView() {
    this.zoom = 0;
    this.material.uniforms.uZoom.value = 0;
    this.camera.position.z = 4.65;
    this.camera.updateProjectionMatrix();
    this.targetRotation.set(0, 0);
  }

  setRunning(value: boolean) {
    this.running = value;
    if (value && this.frameTimeout !== undefined) {
      window.clearTimeout(this.frameTimeout);
      this.frameTimeout = undefined;
      if (!document.hidden && !this.disposed) this.frame = requestAnimationFrame(this.animate);
    }
  }

  setReducedMotion(value: boolean) {
    this.reduced = value || window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (this.reduced && this.frameTimeout === undefined && !this.running) {
      cancelAnimationFrame(this.frame);
      this.frameTimeout = window.setTimeout(() => {
        this.frameTimeout = undefined;
        if (!document.hidden && !this.disposed) this.frame = requestAnimationFrame(this.animate);
      }, 250);
    } else if (!this.reduced && this.running && this.frameTimeout !== undefined) {
      window.clearTimeout(this.frameTimeout);
      this.frameTimeout = undefined;
      if (!document.hidden && !this.disposed) this.frame = requestAnimationFrame(this.animate);
    }
  }

  private onVisibility = () => {
    if (document.hidden) {
      cancelAnimationFrame(this.frame);
      if (this.frameTimeout !== undefined) window.clearTimeout(this.frameTimeout);
      this.frameTimeout = undefined;
    } else {
      this.lastTime = 0;
      this.animate(0);
    }
  };

  private animate = (time: number) => {
    if (document.hidden || this.disposed) return;
    if (this.running && !this.reduced || this.dragging) {
      this.frame = requestAnimationFrame(this.animate);
    } else {
      const delay = this.reduced ? 250 : 1000;
      this.frameTimeout = window.setTimeout(() => {
        this.frameTimeout = undefined;
        if (!document.hidden && !this.disposed) this.frame = requestAnimationFrame(this.animate);
      }, delay);
    }
    const delta=this.lastTime===0?0:Math.min((time-this.lastTime)/1000,0.05);
    this.lastTime=time;
    if (!this.reduced) {
      if(this.running && !this.dragging && this.zoom < 0.25) this.globe.rotation.y += delta*0.028;
      if(this.zoom < 0.72) {
        this.globe.rotation.y += (this.targetRotation.x-this.globe.rotation.y)*Math.min(1,delta*1.35);
        this.globe.rotation.x += (this.targetRotation.y-this.globe.rotation.x)*Math.min(1,delta*1.35);
      }
    }
    this.renderer.render(this.scene,this.camera);
  };

  dispose() {
    if (this.disposed) return;
    this.disposed = true;
    cancelAnimationFrame(this.frame);
    if (this.frameTimeout !== undefined) window.clearTimeout(this.frameTimeout);
    this.frameTimeout = undefined;
    this.observer.disconnect();
    document.removeEventListener("visibilitychange", this.onVisibility);
    this.vectorLayers.dispose();
    this.elevationTexture?.dispose();
    this.material.dispose();
    this.boundaryMaterial.dispose();
    this.graticuleMaterial.dispose();
    this.globe.traverse(object => {
      const renderable = object as THREE.Object3D & { geometry?: THREE.BufferGeometry };
      renderable.geometry?.dispose();
    });
    this.renderer.dispose();
    this.renderer.domElement.remove();
  }
}
