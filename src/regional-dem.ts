import * as THREE from "three";

export interface RegionalDemTile {
  file:string; x:number; y:number; width:number; height:number; bytes:number; sha256:string;
}
export interface RegionalDemBounds { west:number; east:number; south:number; north:number; }
export interface RegionalDemRegion {
  name:string;
  sample_bounds:RegionalDemBounds;
  dimensions:[number,number];
  tiles:RegionalDemTile[];
}
interface RegionalDemManifest { regions:RegionalDemRegion[]; }
export interface RegionalDemTileSamples { tile:RegionalDemTile; samples:Uint16Array; }
export interface LoadedRegionalDem {
  name:string;
  region:RegionalDemRegion;
  texture:THREE.DataTexture;
  bounds:THREE.Vector4;
  texel:THREE.Vector2;
}

const MAX_TEXTURE_EDGE=8192;
const MAX_TEXTURE_SAMPLES=16_777_216;
const TILE_BATCH_SIZE=8;

/** Reassemble a tiled height field, verifying full coverage and shared-edge equality. */
export function stitchRegionTiles(region:RegionalDemRegion, tiles:RegionalDemTileSamples[]):Uint16Array {
  const [width,height]=region.dimensions;
  if(!Number.isInteger(width)||!Number.isInteger(height)||width<2||height<2||
     width>MAX_TEXTURE_EDGE||height>MAX_TEXTURE_EDGE||width*height>MAX_TEXTURE_SAMPLES){
    throw new Error("Regional DEM dimensions exceed the safe GPU texture budget");
  }
  const output=new Uint16Array(width*height);
  const covered=new Uint8Array(width*height);
  for(const {tile,samples} of tiles){
    if(!Number.isInteger(tile.x)||!Number.isInteger(tile.y)||!Number.isInteger(tile.width)||!Number.isInteger(tile.height)||
       tile.x<0||tile.y<0||tile.width<2||tile.height<2||tile.x+tile.width>width||tile.y+tile.height>height||
       samples.length!==tile.width*tile.height){
      throw new Error("Regional DEM tile dimensions or offsets are invalid: "+tile.file);
    }
    for(let row=0;row<tile.height;row++){
      const sourceStart=row*tile.width;
      const targetStart=(tile.y+row)*width+tile.x;
      for(let column=0;column<tile.width;column++){
        const target=targetStart+column;
        const value=samples[sourceStart+column];
        if(covered[target]&&output[target]!==value){
          throw new Error("Regional DEM shared tile border mismatch at "+tile.file);
        }
        output[target]=value;
        covered[target]=1;
      }
    }
  }
  for(let index=0;index<covered.length;index++){
    if(!covered[index])throw new Error("Regional DEM tile set has an uncovered sample at index "+index);
  }
  return output;
}

export class RegionalDemLoader {
  private manifestPromise:Promise<RegionalDemManifest|null>|null=null;
  private pending=new Map<string,Promise<LoadedRegionalDem>>();

  private loadManifest():Promise<RegionalDemManifest|null> {
    if(!this.manifestPromise){
      this.manifestPromise=(async()=>{
        const response=await fetch("/data/dem-regions/manifest.json");
        if(!response.ok)return null;
        const manifest=await response.json() as RegionalDemManifest;
        if(!manifest||!Array.isArray(manifest.regions))throw new Error("Invalid regional DEM manifest");
        return manifest;
      })().catch(error=>{
        console.info("No optional regional DEM packs are installed; using global elevation.",error);
        return null;
      });
    }
    return this.manifestPromise;
  }

  async loadForLocation(latitude:number,longitude:number,maxTextureSize=MAX_TEXTURE_EDGE):Promise<LoadedRegionalDem|null> {
    const manifest=await this.loadManifest();
    if(!manifest)return null;
    const longitudeCandidates=longitude===-180?[-180,180]:[longitude];
    const region=manifest.regions.find(item=>{
      const b=item.sample_bounds;
      return longitudeCandidates.some(lon=>lon>=b.west&&lon<=b.east)&&latitude>=b.south&&latitude<=b.north;
    });
    if(!region)return null;
    const [regionWidth,regionHeight]=region.dimensions;
    if(regionWidth>maxTextureSize||regionHeight>maxTextureSize){
      throw new Error("Regional DEM exceeds this GPU's maximum texture size: "+region.name);
    }
    const pending=this.pending.get(region.name);
    if(pending)return pending;
    const task=this.loadRegion(region);
    this.pending.set(region.name,task);
    try{return await task;}finally{this.pending.delete(region.name);}
  }

  private async loadRegion(region:RegionalDemRegion):Promise<LoadedRegionalDem> {
    if(!Array.isArray(region.tiles)||!region.tiles.length)throw new Error("Regional DEM pack has no tiles: "+region.name);
    const tileSamples:RegionalDemTileSamples[]=[];
    for(let offset=0;offset<region.tiles.length;offset+=TILE_BATCH_SIZE){
      const batch=region.tiles.slice(offset,offset+TILE_BATCH_SIZE);
      const loaded=await Promise.all(batch.map(async tile=>{
        const response=await fetch("/data/dem-regions/"+encodeURIComponent(region.name)+"/"+encodeURIComponent(tile.file));
        if(!response.ok)throw new Error("Regional DEM tile unavailable: "+tile.file+" ("+response.status+")");
        const buffer=await response.arrayBuffer();
        if(buffer.byteLength!==tile.bytes||buffer.byteLength!==tile.width*tile.height*2){
          throw new Error("Regional DEM tile byte count mismatch: "+tile.file);
        }
        if(buffer.byteLength%2!==0)throw new Error("Regional DEM tile is not uint16-aligned: "+tile.file);
        const digest=await crypto.subtle.digest("SHA-256",buffer);
        const checksum=Array.from(new Uint8Array(digest),byte=>byte.toString(16).padStart(2,"0")).join("");
        if(checksum!==tile.sha256)throw new Error("Regional DEM tile checksum mismatch: "+tile.file);
        const view=new DataView(buffer);
        const samples=new Uint16Array(buffer.byteLength/2);
        for(let index=0;index<samples.length;index++)samples[index]=view.getUint16(index*2,true);
        return {tile,samples};
      }));
      tileSamples.push(...loaded);
    }
    const [width,height]=region.dimensions;
    const samples=stitchRegionTiles(region,tileSamples);
    const texture=new THREE.DataTexture(samples,width,height,THREE.RedFormat,THREE.UnsignedShortType);
    texture.magFilter=THREE.LinearFilter;
    texture.minFilter=THREE.LinearFilter;
    texture.wrapS=THREE.ClampToEdgeWrapping;
    texture.wrapT=THREE.ClampToEdgeWrapping;
    texture.generateMipmaps=false;
    texture.flipY=false;
    texture.unpackAlignment=2;
    texture.needsUpdate=true;
    const b=region.sample_bounds;
    return {
      name:region.name,region,texture,
      bounds:new THREE.Vector4(b.west,b.east,b.south,b.north),
      texel:new THREE.Vector2(1/width,1/height)
    };
  }
}
