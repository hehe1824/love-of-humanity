import { describe, expect, it } from "vitest";
import { stitchRegionTiles, type RegionalDemRegion, type RegionalDemTileSamples } from "./regional-dem";

const region:RegionalDemRegion={
  name:"synthetic",
  sample_bounds:{west:0,east:2,south:0,north:2},
  dimensions:[3,3],
  tiles:[
    {file:"left.u16",x:0,y:0,width:2,height:3,bytes:12,sha256:"0".repeat(64)},
    {file:"right.u16",x:1,y:0,width:2,height:3,bytes:12,sha256:"0".repeat(64)}
  ]
};

describe("regional DEM tile stitching",()=>{
  it("reassembles tiles with a shared one-sample border",()=>{
    const tiles:RegionalDemTileSamples[]=[
      {tile:region.tiles[0],samples:new Uint16Array([1,2,4,5,7,8])},
      {tile:region.tiles[1],samples:new Uint16Array([2,3,5,6,8,9])}
    ];
    expect(Array.from(stitchRegionTiles(region,tiles))).toEqual([1,2,3,4,5,6,7,8,9]);
  });

  it("rejects mismatched shared-edge samples instead of hiding cracks",()=>{
    const tiles:RegionalDemTileSamples[]=[
      {tile:region.tiles[0],samples:new Uint16Array([1,2,4,5,7,8])},
      {tile:region.tiles[1],samples:new Uint16Array([99,3,5,6,8,9])}
    ];
    expect(()=>stitchRegionTiles(region,tiles)).toThrow(/shared tile border mismatch/);
  });

  it("rejects uncovered samples",()=>{
    const single={...region.tiles[0],width:2,height:2,bytes:8,sha256:"0".repeat(64)};
    expect(()=>stitchRegionTiles({...region,tiles:[single]},[
      {tile:single,samples:new Uint16Array([1,2,4,5])}
    ])).toThrow(/uncovered sample/);
  });

  it("rejects oversized textures before allocating them",()=>{
    expect(()=>stitchRegionTiles({...region,dimensions:[9000,9000]},[])).toThrow(/safe GPU texture budget/);
  });
});
