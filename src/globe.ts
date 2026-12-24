import * as THREE from "three";
import { MapLayerRenderer } from "./map-layers";
import { RegionalDemLoader, type RegionalDemBounds } from "./regional-dem";

const vertexShader = `
varying vec3 vNormal;
varying vec3 vPosition;
varying vec3 vSphereCoord;
varying vec2 vUv;

void main() {
  vUv = uv;
  vSphereCoord = normalize(position);
  vec3 spherePosition = position;
  vec3 p = spherePosition;
  vNormal = normalize(normalMatrix * normal);
  vPosition = position;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
}`;

const fragmentShader = `
precision highp float;
varying vec3 vNormal;
varying vec3 vPosition;
varying vec3 vSphereCoord;
varying vec2 vUv;
uniform float uZoom;
uniform sampler2D uElevation;
uniform float uHasElevation;
uniform float uWaterVisible;
uniform sampler2D uRegionalElevation;
uniform float uHasRegionalElevation;
uniform vec4 uRegionalBounds;
uniform vec2 uRegionalTexel;
uniform vec2 uDemTexel;
uniform float uReliefExaggeration;

float globalDemMeters(vec2 uv) {
  // Global DEM is stored west-to-east, north-to-south in geographic order.
  return texture2D(uElevation, vec2(fract(uv.x), clamp(uv.y, 0.0, 1.0))).r * 20000.0 - 11000.0;
}
float regionLongitude(float longitudeDegrees) {
  // A pack ending at +180° also covers the equivalent -180° meridian.
  return uRegionalBounds.y>=179.999 && longitudeDegrees<uRegionalBounds.x
    ? longitudeDegrees+360.0 : longitudeDegrees;
}
float regionalMask(float longitudeDegrees,float latitudeDegrees) {
  float regionLon=regionLongitude(longitudeDegrees);
  float inside = step(uRegionalBounds.x,regionLon) * step(regionLon,uRegionalBounds.y)
               * step(uRegionalBounds.z,latitudeDegrees) * step(latitudeDegrees,uRegionalBounds.w);
  float edgeDistance=min(min(regionLon-uRegionalBounds.x,uRegionalBounds.y-regionLon),
                         min(latitudeDegrees-uRegionalBounds.z,uRegionalBounds.w-latitudeDegrees));
  float longitudeSampleStep=(uRegionalBounds.y-uRegionalBounds.x)*uRegionalTexel.x/max(1.0-uRegionalTexel.x,0.000001);
  float latitudeSampleStep=(uRegionalBounds.w-uRegionalBounds.z)*uRegionalTexel.y/max(1.0-uRegionalTexel.y,0.000001);
  float feather=max(max(longitudeSampleStep*4.0,latitudeSampleStep*4.0),0.000001);
  return smoothstep(0.0,feather,edgeDistance)*inside*uHasRegionalElevation;
}
float demMeters(float longitudeDegrees,float latitudeDegrees) {
  vec2 normalizedGlobalUv=vec2(
    fract((radians(longitudeDegrees)+3.14159265359)/6.28318530718),
    clamp((1.57079632679-radians(latitudeDegrees))/3.14159265359,0.0,1.0)
  );
  // ETOPO samples represent cell centers; address texture texel centers
  // rather than the outer edges of the raster.
  vec2 globalSize=1.0/uDemTexel;
  vec2 globalUv=(vec2(0.5)+normalizedGlobalUv*(globalSize-vec2(1.0)))/globalSize;
  float globalMeters=globalDemMeters(globalUv);
  if(uHasRegionalElevation<0.5)return globalMeters;
  float regionLon=regionLongitude(longitudeDegrees);
  vec2 normalizedLocalUv=vec2(
    (regionLon-uRegionalBounds.x)/max(uRegionalBounds.y-uRegionalBounds.x,0.000001),
    (uRegionalBounds.w-latitudeDegrees)/max(uRegionalBounds.w-uRegionalBounds.z,0.000001)
  );
  // Geographic bounds describe sample centers. Map them to texture texel
  // centers, not the outer texture edges, to avoid a half-sample shift.
  vec2 regionSize=1.0/uRegionalTexel;
  vec2 localUv=(vec2(0.5)+clamp(normalizedLocalUv,0.0,1.0)*(regionSize-vec2(1.0)))/regionSize;
  float regionalMeters=texture2D(uRegionalElevation,localUv).r*20000.0-11000.0;
  return mix(globalMeters,regionalMeters,regionalMask(longitudeDegrees,latitudeDegrees));
}
void main() {
  vec3 sphereCoord = normalize(vSphereCoord);
  float longitude = atan(-sphereCoord.x, sphereCoord.z);
  float latitude = asin(clamp(sphereCoord.y, -1.0, 1.0));
  float longitudeDegrees=degrees(longitude);
  float latitudeDegrees=degrees(latitude);
  float meters = demMeters(longitudeDegrees,latitudeDegrees);
  float hasDem = max(uHasElevation,regionalMask(longitudeDegrees,latitudeDegrees));
  // Without measured elevation, render a clean neutral globe rather than
  // inventing terrain or contour patterns that could be mistaken for data.
  float terrain01 = mix(0.5, clamp((meters + 11000.0) / 20000.0, 0.0, 1.0), hasDem);

  vec3 snow = vec3(0.965, 0.978, 0.985);
  vec3 ice = vec3(0.790, 0.855, 0.910);
  vec3 paleBlue = vec3(0.600, 0.710, 0.820);
  vec3 slateBlue = vec3(0.365, 0.485, 0.635);
  vec3 deepBlue = vec3(0.235, 0.345, 0.505);

  float land = smoothstep(-80.0, 180.0, meters);
  vec3 color = mix(deepBlue, paleBlue, smoothstep(0.0, 0.56, terrain01));
  color = mix(color, ice, smoothstep(0.48, 0.84, terrain01));
  color = mix(color, snow, smoothstep(0.76, 0.98, terrain01));
  // The ocean fill is controlled by the same water-layer toggle as lakes
  // and river centerlines, keeping water visibility semantically unified.
  vec3 oceanDepthColor = mix(deepBlue, paleBlue, smoothstep(-11000.0, 0.0, meters));
  vec3 oceanColor = mix(vec3(0.83, 0.88, 0.92), oceanDepthColor, uWaterVisible);
  color = mix(oceanColor, color, mix(1.0, land, hasDem));

  float contourDist = abs(fract(meters / 500.0) - 0.5);
  float contour = (1.0 - smoothstep(0.455, 0.485, contourDist)) * hasDem;
  float fineDist = abs(fract(meters / 125.0) - 0.5);
  float fineContour = (1.0 - smoothstep(0.46, 0.49, fineDist)) * hasDem;
  color = mix(color, snow, contour * 0.34);
  color = mix(color, vec3(0.90, 0.95, 0.985), fineContour * 0.10);

  // Derive a terrain normal from neighboring real elevation samples.
  // Equirectangular longitude/latitude spacing is corrected on the sphere.
  vec3 up = normalize(vPosition);
  vec3 eastCandidate = vec3(-up.z, 0.0, up.x);
  vec3 east = length(eastCandidate) < 0.01 ? vec3(1.0, 0.0, 0.0) : normalize(eastCandidate);
  // east × up points toward geographic north for the globe's lon/lat basis.
  vec3 north = normalize(cross(east, up));
  float regionalWeight=regionalMask(longitudeDegrees,latitudeDegrees);
  float regionalLonStep=radians(uRegionalBounds.y-uRegionalBounds.x)*uRegionalTexel.x/max(1.0-uRegionalTexel.x,0.000001);
  float regionalLatStep=radians(uRegionalBounds.w-uRegionalBounds.z)*uRegionalTexel.y/max(1.0-uRegionalTexel.y,0.000001);
  float globalLonStep=6.28318530718*uDemTexel.x/max(1.0-uDemTexel.x,0.000001);
  float globalLatStep=3.14159265359*uDemTexel.y/max(1.0-uDemTexel.y,0.000001);
  float lonStep=mix(globalLonStep,regionalLonStep,regionalWeight);
  float latStep=mix(globalLatStep,regionalLatStep,regionalWeight);
  float leftH = demMeters(longitudeDegrees-degrees(lonStep),latitudeDegrees);
  float rightH = demMeters(longitudeDegrees+degrees(lonStep),latitudeDegrees);
  // DEM V increases southward: north is a smaller V coordinate.
  float upH = demMeters(longitudeDegrees,latitudeDegrees+degrees(latStep));
  float downH = demMeters(longitudeDegrees,latitudeDegrees-degrees(latStep));
  float lonAngle = lonStep * max(cos(radians(latitudeDegrees)), 0.025);
  float latAngle = latStep;
  float slopeEast = ((rightH - leftH) / 6371000.0) / max(2.0 * lonAngle, 0.000001) * uReliefExaggeration;
  float slopeNorth = ((upH - downH) / 6371000.0) / max(2.0 * latAngle, 0.000001) * uReliefExaggeration;
  vec3 terrainNormal = normalize(vNormal - (normalize(normalMatrix * east) * slopeEast + normalize(normalMatrix * north) * slopeNorth) * hasDem);

  // Retain the approved soft, directional relief lighting.
  float diffuse = 0.32 + 0.68 * max(dot(terrainNormal, normalize(vec3(-0.48, 0.62, 0.78))), 0.0);
  float sphericalLimb = pow(max(dot(normalize(vNormal), vec3(0.0, 0.0, 1.0)), 0.0), 0.42);
  float light = mix(1.0, diffuse, 1.0 - smoothstep(0.25, 0.85, uZoom));
  color *= mix(1.0, light, hasDem);
  color *= mix(1.0, diffuse, 1.0 - hasDem);
  color = mix(vec3(0.78, 0.85, 0.92), color, mix(sphericalLimb, 1.0, smoothstep(0.3, 0.8, uZoom)));
  gl_FragColor = vec4(color, 1.0);
}`;

const DEM_WIDTH = 4320;
const DEM_HEIGHT = 2160;
const DEM_URL = "/data/earth-dem-5min.u16";

export class GlobeView {
  private renderer: THREE.WebGLRenderer;
  private scene = new THREE.Scene();
  private camera = new THREE.PerspectiveCamera(34, 1, 0.01, 100000);
  private globe = new THREE.Group();
  private material: THREE.ShaderMaterial;
  private frame: number | undefined;
  private idleTimer: number | undefined;
  private running = true;
  private reduced: boolean;
  private observer: ResizeObserver;
  private lastTime = 0;
  private zoom = 0;
  private targetZoom = 0;
  private targetRotation = new THREE.Vector2(0, 0);
  private dragging = false;
  private lastPointer = new THREE.Vector2();
  private elevationTexture: THREE.DataTexture | null = null;
  private emptyRegionalTexture:THREE.DataTexture;
  private regionalDemLoader=new RegionalDemLoader();
  private regionalDemTexture:THREE.DataTexture|null=null;
  private regionalDemName:string|null=null;
  private regionalBounds:RegionalDemBounds|null=null;
  private regionalCheckPending=false;
  private regionalPendingId=0;
  private regionalRequestId=0;
  private lastRegionalCheck:{latitude:number;longitude:number}|null=null;
  private regionalZoomActive=false;
  private mapLayers: MapLayerRenderer;
  private disposed = false;

  constructor(private host: HTMLElement, reducedMotion?: boolean) {
    this.reduced = reducedMotion ?? window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    this.renderer = new THREE.WebGLRenderer({ alpha: true, antialias: false, powerPreference: "low-power" });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
    this.renderer.setClearColor(0x000000, 0);
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    host.appendChild(this.renderer.domElement);
    this.camera.position.set(0, 0, 4.65);
    this.emptyRegionalTexture=new THREE.DataTexture(new Uint16Array([32768]),1,1,THREE.RedFormat,THREE.UnsignedShortType);
    this.emptyRegionalTexture.needsUpdate=true;
    this.material = new THREE.ShaderMaterial({
      vertexShader, fragmentShader,
      uniforms: {
        uZoom: { value: 0 },
        uElevation: { value: new THREE.DataTexture(new Uint16Array([32768]), 1, 1, THREE.RedFormat, THREE.UnsignedShortType) },
        uHasElevation: { value: 0 },
        uWaterVisible: { value: 1 },
        uRegionalElevation: { value: this.emptyRegionalTexture },
        uHasRegionalElevation: { value: 0 },
        uRegionalBounds: { value: new THREE.Vector4(0,0,0,0) },
        uRegionalTexel: { value: new THREE.Vector2(1,1) },
        uDemTexel: { value: new THREE.Vector2(1 / DEM_WIDTH, 1 / DEM_HEIGHT) },
        uReliefExaggeration: { value: 7.0 }
      }
    });
    const fallbackTexture = this.material.uniforms.uElevation.value as THREE.DataTexture;
    fallbackTexture.needsUpdate = true;
    fallbackTexture.magFilter = THREE.LinearFilter;
    fallbackTexture.minFilter = THREE.LinearFilter;
    fallbackTexture.wrapS = THREE.RepeatWrapping;
    fallbackTexture.wrapT = THREE.ClampToEdgeWrapping;
    const sphereGeometry = new THREE.SphereGeometry(1.28, 192, 128);
    sphereGeometry.rotateY(-Math.PI / 2);
    const sphere = new THREE.Mesh(sphereGeometry, this.material);
    this.globe.add(sphere);
    this.scene.add(this.globe);
    this.mapLayers = new MapLayerRenderer(this.globe,()=>this.wake());
    // Main applies persisted layer visibility after construction; disabled
    // layers must not trigger unnecessary local asset reads here.
    this.observer = new ResizeObserver(() => this.resize());
    this.observer.observe(host);
    this.bindInput();
    this.resize();
    document.addEventListener("visibilitychange", this.onVisibility);
    this.wake();
    void this.loadElevationData();
  }

  private async loadElevationData() {
    try {
      const response = await fetch(DEM_URL);
      if (!response.ok) throw new Error(`DEM request failed: ${response.status}`);
      const buffer = await response.arrayBuffer();
      const expected = DEM_WIDTH * DEM_HEIGHT * 2;
      if (buffer.byteLength !== expected) throw new Error(`DEM size mismatch: expected ${expected}, received ${buffer.byteLength}`);
      const values = new Uint16Array(buffer);
      const texture = new THREE.DataTexture(values, DEM_WIDTH, DEM_HEIGHT, THREE.RedFormat, THREE.UnsignedShortType);
      texture.magFilter = THREE.LinearFilter;
      texture.minFilter = THREE.LinearFilter;
      texture.wrapS = THREE.RepeatWrapping;
      texture.wrapT = THREE.ClampToEdgeWrapping;
      texture.generateMipmaps = false;
      texture.unpackAlignment = 2;
      texture.needsUpdate = true;
      if (this.disposed) { texture.dispose(); return; }
      const old = this.material.uniforms.uElevation.value as THREE.DataTexture;
      this.material.uniforms.uElevation.value = texture;
      this.material.uniforms.uHasElevation.value = 1;
      old.dispose();
      this.elevationTexture = texture;
      this.wake();
    } catch (error) {
      console.info("Measured elevation data unavailable; rendering a neutral globe without synthetic terrain.", error);
    }
  }

  private resize = () => {
    const width = Math.max(1, this.host.clientWidth);
    const height = Math.max(1, this.host.clientHeight);
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(width, height, false);
    this.wake();
  };

  private bindInput() {
    const el = this.renderer.domElement;
    el.addEventListener("pointerdown", e => {
      this.dragging = true;
      this.lastPointer.set(e.clientX,e.clientY);
      el.setPointerCapture(e.pointerId);
      this.wake();
    });
    el.addEventListener("pointermove", e => {
      if (!this.dragging) return;
      const dx=e.clientX-this.lastPointer.x, dy=e.clientY-this.lastPointer.y;
      this.targetRotation.x += dx*0.004;
      this.targetRotation.y = THREE.MathUtils.clamp(this.targetRotation.y+dy*0.004,-1.1,1.1);
      this.lastPointer.set(e.clientX,e.clientY);
    });
    const end=()=>{this.dragging=false;this.wake();};
    el.addEventListener("pointerup",end); el.addEventListener("pointercancel",end);
    el.addEventListener("wheel", e => {
      e.preventDefault();
      this.targetZoom=THREE.MathUtils.clamp(this.targetZoom-Math.sign(e.deltaY)*0.075,0,1);
      this.wake();
    },{passive:false});
  }

  setTarget(latitude:number,longitude:number) {
    this.targetRotation.x = THREE.MathUtils.degToRad(longitude);
    this.targetRotation.y = THREE.MathUtils.degToRad(latitude);
    this.wake();
  }

  focusLocation(latitude:number,longitude:number,zoom=0.56) {
    this.targetRotation.x = THREE.MathUtils.degToRad(longitude);
    this.targetRotation.y = THREE.MathUtils.degToRad(latitude);
    this.targetZoom=THREE.MathUtils.clamp(zoom,0.12,0.98);
    this.wake();
  }

  private updateZoom(delta:number) {
    this.zoom=THREE.MathUtils.lerp(this.zoom,this.targetZoom,Math.min(1,delta*2.2));
    this.material.uniforms.uZoom.value=this.zoom;
    this.mapLayers.setZoom(this.zoom);
    // Keep the globe spherical at every scale. Increase globe scale while moving
    // the camera outward by the same factor, exponentially reducing altitude.
    // This preserves a surface-facing camera and avoids flying through the globe.
    const scale=Math.exp(this.zoom*6.0);
    const altitude=3.37*Math.exp(-this.zoom*6.0);
    this.globe.scale.setScalar(scale);
    this.camera.position.set(0,0,scale*(1.28+altitude));
    this.updateRegionalDem();
  }

  private clearRegionalDem():void {
    this.regionalRequestId++;
    this.regionalDemName=null;
    this.regionalBounds=null;
    this.lastRegionalCheck=null;
    this.material.uniforms.uHasRegionalElevation.value=0;
    this.material.uniforms.uRegionalElevation.value=this.emptyRegionalTexture;
    this.material.uniforms.uRegionalBounds.value.set(0,0,0,0);
    this.material.uniforms.uRegionalTexel.value.set(1,1);
    const previous=this.regionalDemTexture;
    this.regionalDemTexture=null;
    previous?.dispose();
  }

  private updateRegionalDem():void {
    if(this.zoom<0.45){
      if(this.regionalZoomActive||this.regionalDemTexture)this.clearRegionalDem();
      this.regionalZoomActive=false;
      return;
    }
    this.regionalZoomActive=true;
    const latitude=THREE.MathUtils.clamp(THREE.MathUtils.radToDeg(this.targetRotation.y),-90,90);
    const longitude=((THREE.MathUtils.radToDeg(this.targetRotation.x)+180)%360+360)%360-180;
    const contains=(bounds:RegionalDemBounds,lat:number,lon:number)=>
      (lon>=bounds.west&&lon<=bounds.east||(lon===-180&&bounds.east===180))&&
      lat>=bounds.south&&lat<=bounds.north;
    if(this.regionalBounds&&contains(this.regionalBounds,latitude,longitude))return;
    if(this.regionalBounds)this.clearRegionalDem();
    if(this.regionalCheckPending)return;
    if(this.lastRegionalCheck&&Math.abs(latitude-this.lastRegionalCheck.latitude)<0.05&&
       Math.abs(longitude-this.lastRegionalCheck.longitude)<0.05)return;
    this.lastRegionalCheck={latitude,longitude};
    const request=++this.regionalRequestId;
    this.regionalPendingId=request;
    this.regionalCheckPending=true;
    void this.regionalDemLoader.loadForLocation(latitude,longitude,this.renderer.capabilities.maxTextureSize).then(result=>{
      if(!result)return;
      if(this.disposed||request!==this.regionalRequestId){result.texture.dispose();return;}
      const currentLatitude=THREE.MathUtils.clamp(THREE.MathUtils.radToDeg(this.targetRotation.y),-90,90);
      const currentLongitude=((THREE.MathUtils.radToDeg(this.targetRotation.x)+180)%360+360)%360-180;
      if(!contains(result.region.sample_bounds,currentLatitude,currentLongitude)){
        result.texture.dispose();
        this.lastRegionalCheck=null;
        return;
      }
      const maxTextureSize=this.renderer.capabilities.maxTextureSize;
      if(result.texture.image.width>maxTextureSize||result.texture.image.height>maxTextureSize){
        result.texture.dispose();
        console.warn("Regional DEM exceeds this GPU's maximum texture size:",result.name);
        return;
      }
      const previous=this.regionalDemTexture;
      this.material.uniforms.uRegionalElevation.value=result.texture;
      this.material.uniforms.uHasRegionalElevation.value=1;
      this.material.uniforms.uRegionalBounds.value.copy(result.bounds);
      this.material.uniforms.uRegionalTexel.value.copy(result.texel);
      this.regionalDemTexture=result.texture;
      this.regionalDemName=result.name;
      this.regionalBounds=result.region.sample_bounds;
      previous?.dispose();
      this.wake();
    }).catch(error=>{
      console.warn("Optional regional DEM could not be loaded; global elevation remains active.",error);
    }).finally(()=>{
      if(this.regionalPendingId===request){
        this.regionalCheckPending=false;
        this.regionalPendingId=0;
      }
    });
  }

  setRunning(value:boolean) { this.running=value; this.wake(); }
  setReducedMotion(value:boolean) { this.reduced=value; this.wake(); }
  resetView() {
    this.targetZoom=0;
    this.targetRotation.set(0,0);
    this.wake();
  }
  async setLayerVisible(id: import("./map-layers").MapLayerId, visible: boolean): Promise<void> {
    if(id==="water")this.material.uniforms.uWaterVisible.value=visible?1:0;
    this.mapLayers.setLayerVisible(id, visible);
    this.wake();
  }
  setMapLayerVisible(id: import("./map-layers").MapLayerId, visible: boolean) {
    void this.setLayerVisible(id, visible);
  }

  private isIdleSpinActive():boolean {
    return !this.reduced&&this.running&&!this.dragging&&this.zoom<0.25;
  }

  private needsContinuousFrames():boolean {
    const yawDelta=Math.atan2(Math.sin(this.targetRotation.x-this.globe.rotation.y),Math.cos(this.targetRotation.x-this.globe.rotation.y));
    const pitchDelta=this.targetRotation.y-this.globe.rotation.x;
    const zoomDelta=this.targetZoom-this.zoom;
    // Only user-driven movement and active transitions need full refresh rate.
    return this.dragging||Math.abs(yawDelta)>0.0005||Math.abs(pitchDelta)>0.0005||Math.abs(zoomDelta)>0.0005;
  }

  private scheduleNextFrame():void {
    if(this.disposed||document.hidden)return;
    if(this.needsContinuousFrames()){
      this.frame=requestAnimationFrame(this.animate);
      return;
    }
    if(this.isIdleSpinActive()){
      // Decorative wallpaper rotation is capped at ~30 FPS. It is intentionally
      // lower priority than direct interaction to reduce idle GPU wakeups.
      this.idleTimer=window.setTimeout(()=>{
        this.idleTimer=undefined;
        if(!this.disposed&&!document.hidden)this.frame=requestAnimationFrame(this.animate);
      },33);
    }
    // True standby: render the settled frame once, then schedule nothing.
    // Input, resize, visibility changes and external state updates call wake().
  }

  private wake():void {
    if(this.disposed||document.hidden)return;
    if(this.idleTimer!==undefined){window.clearTimeout(this.idleTimer);this.idleTimer=undefined;}
    if(this.frame!==undefined){cancelAnimationFrame(this.frame);this.frame=undefined;}
    this.lastTime=0;
    this.frame=requestAnimationFrame(this.animate);
  }

  private onVisibility = () => {
    if(document.hidden){
      if(this.frame!==undefined){cancelAnimationFrame(this.frame);this.frame=undefined;}
      if(this.idleTimer!==undefined){window.clearTimeout(this.idleTimer);this.idleTimer=undefined;}
    }else{
      this.wake();
    }
  };

  private animate = (time:number) => {
    this.frame=undefined;
    if(document.hidden||this.disposed)return;
    const delta=this.lastTime===0?0:Math.min((time-this.lastTime)/1000,0.05);
    this.lastTime=time;
    this.updateZoom(delta);
    // User-requested focus and drag targets must still work when the OS asks
    // for reduced motion; only the decorative idle spin is suppressed.
    if (!this.reduced && this.running && !this.dragging && this.zoom < 0.25) {
      this.globe.rotation.y += delta*0.028;
    }
    if(!this.dragging) {
      // Always complete a requested focus animation, including close-up searches.
      // Use the shortest angular path across the +/-180 degree longitude seam.
      const yawDelta = Math.atan2(Math.sin(this.targetRotation.x-this.globe.rotation.y), Math.cos(this.targetRotation.x-this.globe.rotation.y));
      this.globe.rotation.y += yawDelta*Math.min(1,delta*1.35);
      this.globe.rotation.x += (this.targetRotation.y-this.globe.rotation.x)*Math.min(1,delta*1.35);
    }
    this.renderer.render(this.scene,this.camera);
    this.scheduleNextFrame();
  };

  dispose() {
    this.disposed = true;
    if(this.frame!==undefined)cancelAnimationFrame(this.frame);
    if(this.idleTimer!==undefined)window.clearTimeout(this.idleTimer);
    this.observer.disconnect();
    document.removeEventListener("visibilitychange",this.onVisibility);
    this.mapLayers.dispose();
    this.regionalRequestId++;
    if(this.regionalDemTexture)this.regionalDemTexture.dispose();
    this.emptyRegionalTexture.dispose();
    this.material.dispose();
    (this.material.uniforms.uElevation.value as THREE.DataTexture).dispose();
    this.globe.traverse(o=>{if(o instanceof THREE.Mesh)o.geometry.dispose();});
    this.renderer.dispose(); this.renderer.domElement.remove();
  }
}
