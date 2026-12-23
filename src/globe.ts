import * as THREE from "three";

const vertexShader = `
varying vec3 vNormal;
varying vec3 vPosition;
varying vec2 vUv;
void main() {
  vUv = uv;
  vNormal = normalize(normalMatrix * normal);
  vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
  vPosition = position;
  gl_Position = projectionMatrix * mvPosition;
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
  vec3 n=normalize(vPosition);
  float land=noise(n*vec3(5.0,8.0,5.0)+vec3(0.0,0.0,uTime*0.006));
  float detail=noise(n*vec3(28.0,34.0,28.0));
  float height=land*0.72+detail*0.28;
  float band=abs(fract(height*13.0)-0.5);
  float contour=smoothstep(0.045,0.012,band);
  float fineBand=abs(fract(height*38.0)-0.5);
  float fine=smoothstep(0.025,0.008,fineBand)*0.18;
  vec3 cream=vec3(0.957,0.918,0.878);
  vec3 peach=vec3(0.925,0.784,0.722);
  vec3 mauve=vec3(0.753,0.718,0.745);
  vec3 mist=vec3(0.475,0.537,0.655);
  vec3 deep=vec3(0.243,0.314,0.475);
  float palette= smoothstep(0.08,0.92,n.y*0.5+0.5);
  vec3 color=mix(mix(deep,mist,palette),mix(peach,cream,palette),smoothstep(0.22,0.82,n.y*0.5+0.5));
  color=mix(color,mauve,0.22*(1.0-abs(n.y)));
  color=mix(color,color*0.91,0.12*height);
  color=mix(color,vec3(0.97,0.92,0.87),contour*0.62+fine);
  float light=0.72+0.28*max(dot(normalize(vNormal),normalize(vec3(-0.45,0.55,0.8))),0.0);
  float limb=pow(max(dot(normalize(vNormal),vec3(0.0,0.0,1.0)),0.0),0.35);
  color*=light;
  color=mix(vec3(0.20,0.27,0.39),color,limb);
  gl_FragColor=vec4(color,1.0);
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
  private dragging = false;
  private lastPointer = new THREE.Vector2();

  constructor(private host: HTMLElement) {
    this.renderer = new THREE.WebGLRenderer({ alpha: true, antialias: false, powerPreference: "low-power" });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
    this.renderer.setClearColor(0x000000, 0);
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    host.appendChild(this.renderer.domElement);
    this.camera.position.set(0, 0, 4.2);
    this.material = new THREE.ShaderMaterial({
      vertexShader, fragmentShader,
      uniforms: { uTime: { value: 0 }, uZoom: { value: 0 } }
    });
    const sphere = new THREE.Mesh(new THREE.SphereGeometry(1.28, 96, 64), this.material);
    this.globe.add(sphere);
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
      this.zoom=THREE.MathUtils.clamp(this.zoom+Math.sign(e.deltaY)*0.08,0,0.65);
      this.camera.position.z=4.2-this.zoom*1.7;
      this.material.uniforms.uZoom.value=this.zoom;
    },{passive:false});
  }

  setTarget(latitude:number,longitude:number) {
    this.targetRotation.x = -THREE.MathUtils.degToRad(longitude);
    this.targetRotation.y = THREE.MathUtils.degToRad(latitude);
  }
  setRunning(value:boolean) { this.running=value; }
  private onVisibility = () => { if(document.hidden) cancelAnimationFrame(this.frame); else this.animate(0); };

  private animate = (time:number) => {
    if (document.hidden) return;
    this.frame=requestAnimationFrame(this.animate);
    const delta=Math.min((time-this.lastTime)/1000,0.05);
    this.lastTime=time;
    if (!this.reduced) {
      if(this.running && !this.dragging) this.globe.rotation.y += delta*0.035;
      this.globe.rotation.y += (this.targetRotation.x-this.globe.rotation.y)*Math.min(1,delta*1.6);
      this.globe.rotation.x += (this.targetRotation.y-this.globe.rotation.x)*Math.min(1,delta*1.6);
    }
    this.material.uniforms.uTime.value=time*0.001;
    this.renderer.render(this.scene,this.camera);
  };

  dispose() {
    cancelAnimationFrame(this.frame); this.observer.disconnect();
    document.removeEventListener("visibilitychange",this.onVisibility);
    this.material.dispose(); this.globe.traverse(o=>{if(o instanceof THREE.Mesh)o.geometry.dispose();});
    this.renderer.dispose(); this.renderer.domElement.remove();
  }
}