import * as THREE from "three";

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

const atmosphereVertexShader = `
varying vec3 vWorldNormal;
varying vec3 vWorldPosition;

void main() {
  vec4 worldPosition = modelMatrix * vec4(position, 1.0);
  vWorldPosition = worldPosition.xyz;
  vWorldNormal = normalize(mat3(modelMatrix) * normal);
  gl_Position = projectionMatrix * viewMatrix * worldPosition;
}`;

const atmosphereFragmentShader = `
precision highp float;
varying vec3 vWorldNormal;
varying vec3 vWorldPosition;
uniform vec3 uSunDirection;
uniform float uMapBlend;

void main() {
  vec3 normal = normalize(vWorldNormal);
  vec3 viewDirection = normalize(cameraPosition - vWorldPosition);
  vec3 sunDirection = normalize(uSunDirection);

  float viewCosine = clamp(dot(normal, viewDirection), 0.0, 1.0);
  float limb = 1.0 - viewCosine;
  float horizon = pow(limb, 2.35);
  float thinRim = pow(limb, 6.0);

  float sunFacing = max(dot(normal, sunDirection), 0.0);
  float daylight = 0.24 + 0.76 * smoothstep(-0.12, 0.72, dot(normal, sunDirection));
  float forwardScatter = pow(max(dot(viewDirection, sunDirection), 0.0), 5.0);

  vec3 horizonBlue = vec3(0.22, 0.55, 0.86);
  vec3 sunlightBlue = vec3(0.58, 0.78, 0.96);
  vec3 scatterColor = mix(horizonBlue, sunlightBlue, smoothstep(0.05, 0.85, sunFacing));
  scatterColor += vec3(0.08, 0.10, 0.12) * forwardScatter;

  float alpha = (horizon * 0.245 + thinRim * 0.12) * daylight;
  alpha *= 1.0 - smoothstep(0.18, 0.82, uMapBlend);
  gl_FragColor = vec4(scatterColor, clamp(alpha, 0.0, 0.42));
}`;

export class GlobeView {
  private renderer: THREE.WebGLRenderer;
  private scene = new THREE.Scene();
  private camera = new THREE.PerspectiveCamera(34, 1, 0.1, 100);
  private globe = new THREE.Group();
  private material: THREE.ShaderMaterial;\n  private atmosphereMaterial: THREE.ShaderMaterial;
  private frame = 0;
  private running = true;
  private reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  private observer: ResizeObserver;
  private lastTime = 0;
  private zoom = 0;
  private targetRotation = new THREE.Vector2(0, 0);
  private dragging = false;
  private lastPointer = new THREE.Vector2();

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
    sphere.renderOrder = 0;
    this.globe.add(sphere);

    // A thin, view-dependent scattering shell; it rotates with the globe and fades in map mode.
    this.atmosphereMaterial = new THREE.ShaderMaterial({
      vertexShader: atmosphereVertexShader,
      fragmentShader: atmosphereFragmentShader,
      uniforms: {
        uSunDirection: { value: new THREE.Vector3(-0.48, 0.62, 0.78).normalize() },
        uMapBlend: { value: 0 }
      },
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthTest: true,
      depthWrite: false,
      side: THREE.FrontSide,
      toneMapped: false
    });
    const atmosphere = new THREE.Mesh(
      new THREE.SphereGeometry(1.335, 96, 64),
      this.atmosphereMaterial
    );
    atmosphere.renderOrder = 2;
    this.globe.add(atmosphere);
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
      this.material.uniforms.uMapBlend.value=blend;\n      this.atmosphereMaterial.uniforms.uMapBlend.value=blend;
      this.camera.position.z=THREE.MathUtils.lerp(4.65,8.3,blend);
      this.camera.updateProjectionMatrix();
      this.globe.rotation.y = THREE.MathUtils.lerp(this.globe.rotation.y, 0, blend * 0.12);
    },{passive:false});
  }

  setTarget(latitude:number,longitude:number) {
    this.targetRotation.x = -THREE.MathUtils.degToRad(longitude);
    this.targetRotation.y = THREE.MathUtils.degToRad(latitude);
  }
  setRunning(value:boolean) { this.running=value; }
  private onVisibility = () => { if(document.hidden) cancelAnimationFrame(this.frame); else { this.lastTime=0; this.animate(0); } };

  private animate = (time:number) => {
    if (document.hidden) return;
    this.frame=requestAnimationFrame(this.animate);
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
    cancelAnimationFrame(this.frame); this.observer.disconnect();
    document.removeEventListener("visibilitychange",this.onVisibility);
    this.material.dispose(); this.atmosphereMaterial.dispose(); this.globe.traverse(o=>{if(o instanceof THREE.Mesh)o.geometry.dispose();});
    this.renderer.dispose(); this.renderer.domElement.remove();
  }
}
