import * as THREE from "three";
import type { MapFeature, MapGeometry, Position } from "./map-search";

const vertexShader = `
varying vec3 vNormal;
varying vec3 vPosition;
varying vec2 vUv;
uniform float uMapBlend;

void main() {
  vUv = uv;
  vec3 spherePosition = position;
  vec3 mapPosition = vec3((uv.x - 0.5) * 4.9, (0.5 - uv.y) * 2.45, 0.0);
  vec3 p = mix(spherePosition, mapPosition, uMapBlend);
  vec3 sphereNormal = normalize(normalMatrix * normal);
  vec3 mapNormal = normalize(normalMatrix * vec3(0.0, 0.0, 1.0));
  vNormal = normalize(mix(sphereNormal, mapNormal, uMapBlend));
  vPosition = mix(position, vec3((uv.x - 0.5) * 3.82, (0.5 - uv.y) * 1.91, 0.0), uMapBlend);
  gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
}`;

const fragmentShader = `
precision highp float;
varying vec3 vNormal;
varying vec3 vPosition;
varying vec2 vUv;
uniform float uTime;
uniform float uZoom;

float hash(vec3 p) { return fract(sin(dot(p, vec3(127.1,311.7,74.7))) * 43758.5453); }
float noise(vec3 p) {
  vec3 i=floor(p), f=fract(p); f=f*f*(3.0-2.0*f);
  return mix(mix(mix(hash(i),hash(i+vec3(1,0,0)),f.x),mix(hash(i+vec3(0,1,0)),hash(i+vec3(1,1,0)),f.x),f.y),
             mix(mix(hash(i+vec3(0,0,1)),hash(i+vec3(1,0,1)),f.x),mix(hash(i+vec3(0,1,1)),hash(i+vec3(1,1,1)),f.x),f.y),f.z);
}
void main() {
  vec3 sphereCoord = normalize(vPosition);
  vec3 mapCoord = vec3(vUv.x * 5.8, vUv.y * 2.9, 0.0);
  vec3 coord = mix(sphereCoord * 5.0, mapCoord, smoothstep(0.28, 0.82, uZoom));
  float broad = noise(coord * vec3(1.0, 1.25, 1.0));
  float detail = noise(coord * 4.7 + vec3(3.1, 1.7, 0.0));
  float height = broad * 0.72 + detail * 0.28;
  float contourA = abs(fract(height * 12.0) - 0.5);
  float contourB = abs(fract(height * 34.0) - 0.5);
  float contour = 1.0 - smoothstep(0.025, 0.075, contourA);
  float fineContour = 1.0 - smoothstep(0.012, 0.035, contourB);

  vec3 snow = vec3(0.965, 0.978, 0.985);
  vec3 ice = vec3(0.790, 0.855, 0.910);
  vec3 paleBlue = vec3(0.600, 0.710, 0.820);
  vec3 slateBlue = vec3(0.365, 0.485, 0.635);
  vec3 deepBlue = vec3(0.235, 0.345, 0.505);

  float elevation = smoothstep(0.24, 0.82, height);
  vec3 color = mix(deepBlue, paleBlue, elevation);
  color = mix(color, ice, smoothstep(0.48, 0.88, height));
  color = mix(color, snow, smoothstep(0.76, 0.98, height));
  color = mix(color, snow, contour * 0.52);
  color = mix(color, vec3(0.92, 0.96, 0.985), fineContour * 0.20);

  vec3 normal = normalize(vNormal);
  float diffuse = 0.78 + 0.22 * max(dot(normal, normalize(vec3(-0.48, 0.62, 0.78))), 0.0);
  float sphericalLimb = pow(max(dot(normal, vec3(0.0, 0.0, 1.0)), 0.0), 0.42);
  float light = mix(1.0, diffuse, 1.0 - smoothstep(0.25, 0.85, uZoom));
  color *= light;
  color = mix(vec3(0.78, 0.85, 0.92), color, mix(sphericalLimb, 1.0, smoothstep(0.3, 0.8, uZoom)));
  gl_FragColor = vec4(color, 1.0);
}`;

export class GlobeView {
  private renderer: THREE.WebGLRenderer;
  private scene = new THREE.Scene();
  private camera = new THREE.PerspectiveCamera(34, 1, 0.1, 100);
  private globe = new THREE.Group();
  private material: THREE.ShaderMaterial;
  private frame = 0;
  private running = true;
  private reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  private observer: ResizeObserver;
  private lastTime = 0;
  private zoom = 0;
  private targetRotation = new THREE.Vector2(0, 0);
  private cameraTargetZ = 4.65;
  private focusActive = false;
  private focusSequence = 0;
  private focusRotationRate = 1.35;
  private focusCameraRate = 2.2;
  private overlayReveal = { value: 1 };
  private revealSequence = 0;
  private dragging = false;
  private lastPointer = new THREE.Vector2();
  private knowledgeMarker?: THREE.Mesh<THREE.SphereGeometry, THREE.MeshBasicMaterial>;
  private mapOverlay = new THREE.Group();
  private readonly overlayVertexShader = `
    uniform float uMapBlend;
    void main() {
      vec3 direction = normalize(position);
      float latitude = asin(clamp(direction.y, -1.0, 1.0));
      float longitude = atan(direction.x, direction.z);
      vec3 mapPosition = vec3((mod(longitude / 6.28318530718 + 1.25, 1.0) - 0.5) * 4.9, -latitude / 3.14159265359 * 2.45, 0.0);
      vec3 p = mix(position, mapPosition, uMapBlend);
      gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
    }
  `;
  private readonly overlayFragmentShader = `
    uniform vec3 uColor;
    uniform float uOpacity;
    uniform float uReveal;
    void main() { gl_FragColor = vec4(uColor, uOpacity * uReveal); }
  `;
  private readonly pointVertexShader = `
    uniform float uMapBlend;
    uniform float uSize;
    void main() {
      vec3 direction = normalize(position);
      float latitude = asin(clamp(direction.y, -1.0, 1.0));
      float longitude = atan(direction.x, direction.z);
      vec3 mapPosition = vec3((mod(longitude / 6.28318530718 + 1.25, 1.0) - 0.5) * 4.9, -latitude / 3.14159265359 * 2.45, 0.0);
      vec3 p = mix(position, mapPosition, uMapBlend);
      vec4 mvPosition = modelViewMatrix * vec4(p, 1.0);
      gl_Position = projectionMatrix * mvPosition;
      gl_PointSize = uSize * (1.0 / max(1.0, -mvPosition.z * 0.28));
    }
  `;
  private readonly pointFragmentShader = `
    uniform vec3 uColor;
    uniform float uOpacity;
    uniform float uReveal;
    void main() {
      float d = length(gl_PointCoord - vec2(0.5));
      float alpha = 1.0 - smoothstep(0.34, 0.5, d);
      if (alpha < 0.02) discard;
      gl_FragColor = vec4(uColor, uOpacity * alpha * uReveal);
    }
  `;

  constructor(private host: HTMLElement) {
    this.renderer = new THREE.WebGLRenderer({ alpha: true, antialias: false, powerPreference: "low-power" });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
    this.renderer.setClearColor(0x000000, 0);
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    host.appendChild(this.renderer.domElement);
    this.camera.position.set(0, 0, 4.65);
    this.material = new THREE.ShaderMaterial({
      vertexShader, fragmentShader,
      uniforms: { uTime: { value: 0 }, uZoom: { value: 0 }, uMapBlend: { value: 0 } }
    });
    const sphere = new THREE.Mesh(new THREE.SphereGeometry(1.28, 128, 96), this.material);
    this.globe.add(sphere);
    this.globe.add(this.mapOverlay);
    this.scene.add(this.globe);
    this.observer = new ResizeObserver(() => this.resize());
    this.observer.observe(host);
    this.bindInput();
    this.resize();
    document.addEventListener("visibilitychange", this.onVisibility);
    this.animate(0);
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
      if (!this.dragging || this.zoom > 0.72) return;
      const dx=e.clientX-this.lastPointer.x, dy=e.clientY-this.lastPointer.y;
      this.targetRotation.x += dx*0.004;
      this.targetRotation.y = THREE.MathUtils.clamp(this.targetRotation.y+dy*0.004,-1.1,1.1);
      this.lastPointer.set(e.clientX,e.clientY);
    });
    const end=()=>{this.dragging=false;};
    el.addEventListener("pointerup",end); el.addEventListener("pointercancel",end);
    el.addEventListener("wheel", e => {
      e.preventDefault();
      this.zoom=THREE.MathUtils.clamp(this.zoom+Math.sign(e.deltaY)*0.075,0,1);
      const blend=THREE.MathUtils.smoothstep(this.zoom,0.34,0.88);
      this.material.uniforms.uZoom.value=this.zoom;
      this.material.uniforms.uMapBlend.value=blend;
      this.cameraTargetZ=THREE.MathUtils.lerp(4.65,8.3,blend);
      this.camera.position.z=this.cameraTargetZ;
      this.camera.updateProjectionMatrix();
      this.globe.rotation.y = THREE.MathUtils.lerp(this.globe.rotation.y, 0, blend * 0.12);
    },{passive:false});
  }

  setTarget(latitude:number,longitude:number) {
    this.targetRotation.x = -THREE.MathUtils.degToRad(longitude);
    this.targetRotation.y = THREE.MathUtils.degToRad(latitude);
  }

  /**
   * Rotate the globe to a geographic feature, then move the camera closer.
   * Resolves only after both movements have settled so the knowledge card can
   * be revealed as a separate final phase.
   */
  focusTo(
    latitude:number,
    longitude:number,
    style: { distance?: number; rotationSpeed?: number; cameraSpeed?: number } = {}
  ): Promise<void> {
    const sequence = ++this.focusSequence;
    this.focusActive = true;
    this.focusRotationRate = THREE.MathUtils.clamp(style.rotationSpeed ?? 1.25, 0.65, 2.0);
    this.focusCameraRate = THREE.MathUtils.clamp(style.cameraSpeed ?? 2.2, 1.0, 3.5);
    const destination = THREE.MathUtils.clamp(style.distance ?? 3.15, 2.65, 3.85);
    const desiredLongitude = -THREE.MathUtils.degToRad(longitude);
    const currentLongitude = this.globe.rotation.y;
    this.targetRotation.x = currentLongitude + Math.atan2(
      Math.sin(desiredLongitude - currentLongitude),
      Math.cos(desiredLongitude - currentLongitude)
    );
    this.targetRotation.y = THREE.MathUtils.clamp(
      THREE.MathUtils.degToRad(latitude), -1.45, 1.45
    );

    // First return to the neutral spherical framing while rotating; only
    // after the target is facing forward does the camera move closer.
    this.zoom = 0;
    this.material.uniforms.uZoom.value = 0;
    this.material.uniforms.uMapBlend.value = 0;
    this.cameraTargetZ = 4.65;

    if (this.reduced) {
      this.globe.rotation.y = this.targetRotation.x;
      this.globe.rotation.x = this.targetRotation.y;
      this.camera.position.z = destination;
      this.cameraTargetZ = destination;
      return Promise.resolve();
    }

    return new Promise<void>(resolve => {
      const waitForRotation = () => {
        if (sequence !== this.focusSequence) { resolve(); return; }
        const rotationSettled =
          Math.abs(this.globe.rotation.y - this.targetRotation.x) < 0.008 &&
          Math.abs(this.globe.rotation.x - this.targetRotation.y) < 0.008;
        const framingSettled = Math.abs(this.camera.position.z - 4.65) < 0.035;
        if (rotationSettled && framingSettled) {
          this.cameraTargetZ = destination;
          const waitForApproach = () => {
            if (sequence !== this.focusSequence) { resolve(); return; }
            if (Math.abs(this.camera.position.z - destination) < 0.035) resolve();
            else requestAnimationFrame(waitForApproach);
          };
          requestAnimationFrame(waitForApproach);
          return;
        }
        requestAnimationFrame(waitForRotation);
      };
      waitForRotation();
    });
  }

  /** Fade map geometry in only after the camera has reached its destination. */
  revealMapFeatures(durationMs = 850): Promise<void> {
    const sequence = ++this.revealSequence;
    if (this.reduced || durationMs <= 0) {
      this.overlayReveal.value = 1;
      return Promise.resolve();
    }
    this.overlayReveal.value = 0;
    return new Promise(resolve => {
      const start = performance.now();
      const tick = (now: number) => {
        if (sequence !== this.revealSequence) { resolve(); return; }
        const progress = Math.min(1, (now - start) / durationMs);
        const eased = 1 - Math.pow(1 - progress, 3);
        this.overlayReveal.value = eased;
        if (progress >= 1) resolve();
        else requestAnimationFrame(tick);
      };
      requestAnimationFrame(tick);
    });
  }

  /** Return to the normal globe framing and resume ambient rotation. */
  releaseFocus() {
    this.focusSequence++;
    this.focusActive = false;
    this.cameraTargetZ = 4.65;
    this.targetRotation.set(0, 0);
    if (this.reduced) {
      this.globe.rotation.set(0, 0, 0);
      this.camera.position.z = this.cameraTargetZ;
    }
  }
  private toSphere(position: Position, radius = 1.292): THREE.Vector3 {
    const [longitude, latitude] = position;
    const lat = THREE.MathUtils.degToRad(latitude);
    const lon = THREE.MathUtils.degToRad(longitude);
    return new THREE.Vector3(
      Math.cos(lat) * Math.sin(lon),
      Math.sin(lat),
      Math.cos(lat) * Math.cos(lon)
    ).multiplyScalar(radius);
  }

  private overlayMaterial(color: number, opacity: number): THREE.ShaderMaterial {
    return new THREE.ShaderMaterial({
      vertexShader: this.overlayVertexShader,
      fragmentShader: this.overlayFragmentShader,
      uniforms: {
        uMapBlend: this.material.uniforms.uMapBlend,
        uColor: { value: new THREE.Color(color) },
        uOpacity: { value: opacity },
        uReveal: this.overlayReveal
      },
      transparent: opacity < 1,
      depthTest: true,
      depthWrite: false,
      side: THREE.DoubleSide
    });
  }

  private disposeOverlay() {
    this.mapOverlay.traverse(object => {
      if (object instanceof THREE.Mesh || object instanceof THREE.Line || object instanceof THREE.Points) {
        object.geometry.dispose();
        const materials = Array.isArray(object.material) ? object.material : [object.material];
        materials.forEach(material => material.dispose());
      }
    });
    this.mapOverlay.clear();
  }

  private addPoint(position: Position, color = 0xe99b61, _radius = 0.018) {
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute("position", new THREE.Float32BufferAttribute(this.toSphere(position, 1.305).toArray(), 3));
    const material = new THREE.ShaderMaterial({
      vertexShader: this.pointVertexShader,
      fragmentShader: this.pointFragmentShader,
      uniforms: {
        uMapBlend: this.material.uniforms.uMapBlend,
        uColor: { value: new THREE.Color(color) },
        uOpacity: { value: 1.0 },
        uReveal: this.overlayReveal,
        uSize: { value: 18.0 }
      },
      transparent: true,
      depthTest: true,
      depthWrite: false
    });
    const marker = new THREE.Points(geometry, material);
    marker.renderOrder = 5;
    this.mapOverlay.add(marker);
  }

  private addRoute(coordinates: Position[], color = 0xd88b58) {
    if (coordinates.length < 2) return;
    const points: THREE.Vector3[] = [];
    for (let i = 0; i < coordinates.length - 1; i++) {
      const start = this.toSphere(coordinates[i], 1.291).normalize();
      const end = this.toSphere(coordinates[i + 1], 1.291).normalize();
      const angle = start.angleTo(end);
      const steps = Math.max(8, Math.ceil(angle * 36));
      for (let step = 0; step < steps; step++) {
        const t = step / steps;
        const point = new THREE.Vector3().copy(start).lerp(end, t);
        if (angle > 0.0001) {
          const sinAngle = Math.sin(angle);
          if (Math.abs(sinAngle) > 0.00001) {
            point.copy(start).multiplyScalar(Math.sin((1 - t) * angle) / sinAngle)
              .addScaledVector(end, Math.sin(t * angle) / sinAngle);
          }
        }
        points.push(point.normalize().multiplyScalar(1.291));
      }
    }
    points.push(this.toSphere(coordinates[coordinates.length - 1], 1.291));
    const curve = new THREE.CatmullRomCurve3(points, false, "centripetal");
    const geometry = new THREE.TubeGeometry(curve, Math.max(24, points.length * 2), 0.0032, 5, false);
    const line = new THREE.Mesh(geometry, this.overlayMaterial(color, 0.96));
    line.renderOrder = 4;
    this.mapOverlay.add(line);
  }

  private addPolygon(rings: Position[][], color = 0x78a6c5) {
    const cleanRings = rings
      .map(ring => ring.length > 1 && ring[0][0] === ring[ring.length - 1][0] && ring[0][1] === ring[ring.length - 1][1] ? ring.slice(0, -1) : ring)
      .filter(ring => ring.length >= 3);
    if (!cleanRings.length) return;
    const contour = cleanRings[0].map(([longitude, latitude]) => new THREE.Vector2(longitude, latitude));
    const holes = cleanRings.slice(1).map(ring => ring.map(([longitude, latitude]) => new THREE.Vector2(longitude, latitude)));
    const triangles = THREE.ShapeUtils.triangulateShape(contour, holes);
    const flat = [...contour, ...holes.flat()];
    const vertices: number[] = [];
    const indices: number[] = [];
    // Subdivide each planar triangulation cell before projecting it onto the
    // sphere; otherwise long triangle chords can sink beneath the globe.
    for (const triangle of triangles) {
      const a = flat[triangle[0]], b = flat[triangle[1]], c = flat[triangle[2]];
      const edge = Math.max(a.distanceTo(b), b.distanceTo(c), c.distanceTo(a));
      const steps = Math.max(3, Math.min(24, Math.ceil(edge / 1.5)));
      const grid = new Map<string, number>();
      for (let i = 0; i <= steps; i++) {
        for (let j = 0; j <= steps - i; j++) {
          const u = i / steps, v = j / steps;
          const longitude = a.x * (1 - u - v) + b.x * u + c.x * v;
          const latitude = a.y * (1 - u - v) + b.y * u + c.y * v;
          const point = this.toSphere([longitude, latitude], 1.286);
          grid.set(`${i},${j}`, vertices.length / 3);
          vertices.push(point.x, point.y, point.z);
        }
      }
      for (let i = 0; i < steps; i++) {
        for (let j = 0; j < steps - i; j++) {
          const p0 = grid.get(`${i},${j}`)!;
          const p1 = grid.get(`${i + 1},${j}`)!;
          const p2 = grid.get(`${i},${j + 1}`)!;
          indices.push(p0, p1, p2);
          if (i + j < steps - 1) {
            const p3 = grid.get(`${i + 1},${j + 1}`)!;
            indices.push(p1, p3, p2);
          }
        }
      }
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute("position", new THREE.Float32BufferAttribute(vertices, 3));
    geometry.setIndex(indices);
    const fill = new THREE.Mesh(geometry, this.overlayMaterial(color, 0.22));
    fill.renderOrder = 2;
    this.mapOverlay.add(fill);
    for (const ring of cleanRings) this.addRoute([...ring, ring[0]], 0x6e9dbb);
  }

  private renderGeometry(geometry: MapGeometry) {
    switch (geometry.type) {
      case "Point":
        this.addPoint(geometry.coordinates);
        break;
      case "MultiPoint":
        geometry.coordinates.forEach(point => this.addPoint(point));
        break;
      case "LineString":
        this.addRoute(geometry.coordinates);
        if (geometry.coordinates.length) {
          this.addPoint(geometry.coordinates[0], 0xf0a66d);
          this.addPoint(geometry.coordinates[geometry.coordinates.length - 1], 0xf0a66d);
        }
        break;
      case "MultiLineString":
        geometry.coordinates.forEach(line => {
          this.addRoute(line);
          if (line.length) {
            this.addPoint(line[0], 0xf0a66d);
            this.addPoint(line[line.length - 1], 0xf0a66d);
          }
        });
        break;
      case "Polygon":
        this.addPolygon(geometry.coordinates);
        break;
      case "MultiPolygon":
        geometry.coordinates.forEach(polygon => this.addPolygon(polygon));
        break;
    }
  }

  setMapFeatures(features: readonly MapFeature[]) {
    this.revealSequence++;
    this.clearMarker();
    this.disposeOverlay();
    this.overlayReveal.value = 0;
    features.forEach(feature => this.renderGeometry(feature.geometry));
  }

  clearMapFeatures() {
    this.revealSequence++;
    this.overlayReveal.value = 1;
    this.disposeOverlay();
  }

  setMarker(latitude:number,longitude:number) {
    this.clearMarker();
    const marker = new THREE.Mesh(
      new THREE.SphereGeometry(0.024, 16, 12),
      new THREE.MeshBasicMaterial({ color: 0xf0a66d, transparent: true, opacity: 0.98, depthTest: true })
    );
    marker.position.copy(this.toSphere([longitude, latitude], 1.305));
    marker.renderOrder = 5;
    this.knowledgeMarker = marker;
    this.globe.add(marker);
  }

  clearMarker() {
    if (!this.knowledgeMarker) return;
    this.globe.remove(this.knowledgeMarker);
    this.knowledgeMarker.geometry.dispose();
    this.knowledgeMarker.material.dispose();
    this.knowledgeMarker = undefined;
  }

  setRunning(value:boolean) { this.running=value; }
  private onVisibility = () => { if(document.hidden) cancelAnimationFrame(this.frame); else { this.lastTime=0; this.animate(0); } };

  private animate = (time:number) => {
    if (document.hidden) return;
    this.frame=requestAnimationFrame(this.animate);
    const delta=this.lastTime===0?0:Math.min((time-this.lastTime)/1000,0.05);
    this.lastTime=time;
    if (!this.reduced) {
      if(this.running && !this.dragging && this.zoom < 0.25 && !this.focusActive) this.globe.rotation.y += delta*0.028;
      if(this.zoom < 0.72 || this.focusActive) {
        this.globe.rotation.y += (this.targetRotation.x-this.globe.rotation.y)*Math.min(1,delta*this.focusRotationRate);
        this.globe.rotation.x += (this.targetRotation.y-this.globe.rotation.x)*Math.min(1,delta*this.focusRotationRate);
      }
    }
    if (Math.abs(this.camera.position.z - this.cameraTargetZ) > 0.001) {
      this.camera.position.z += (this.cameraTargetZ - this.camera.position.z) * Math.min(1, delta * this.focusCameraRate);
    }
    this.renderer.render(this.scene,this.camera);
  };

  dispose() {
    cancelAnimationFrame(this.frame); this.observer.disconnect();
    document.removeEventListener("visibilitychange",this.onVisibility);
    this.disposeOverlay();
    this.material.dispose(); this.globe.traverse(o=>{if(o instanceof THREE.Mesh){o.geometry.dispose();if(o.material instanceof THREE.Material)o.material.dispose();}});
    this.renderer.dispose(); this.renderer.domElement.remove();
  }
}
