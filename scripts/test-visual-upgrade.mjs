// Verify the high-detail landmark scope against the checked-in production data.
// Mock the canvas only; the complete Three.js town and its updates are real.
import fs from "node:fs";
import assert from "node:assert/strict";
import * as THREE from "three";
import {buildTown} from "../src/town.js";
import {disposeObjects} from "../src/dispose-town.js";
import {isEastMainLandmark} from "../src/east-main-landmark.js";
const gradient={addColorStop(){}};
globalThis.ImageData=class {constructor(w,h){this.width=w;this.height=h;this.data=new Uint8ClampedArray(w*h*4)}};
globalThis.document={createElement(){const canvas={width:1,height:1};const ctx=new Proxy({
  canvas,measureText(t){return {width:String(t).length*18}},createLinearGradient(){return gradient},
  createRadialGradient(){return gradient},createPattern(){return {}},
  createImageData(w,h){return new ImageData(w,h)},getImageData(x,y,w,h){return new ImageData(w,h)},
},{get(t,p){return p in t?t[p]:()=>{}},set(t,p,v){t[p]=v;return true}});canvas.getContext=()=>ctx;return canvas;}};
const main=fs.readFileSync(new URL("../src/main.js",import.meta.url),"utf8");
const data=(year)=>JSON.parse(fs.readFileSync(new URL(`../public/data/bushnell-${year}.json`,import.meta.url)));
const patch=new Function(main.slice(main.indexOf("function applyTownPatch("),main.indexOf("function disposeTown("))+";return applyTownPatch;")();
for(const year of [1900,1931]){
  const town=data(1880);
  patch(town,data("rural-1880"));
  for(const stop of [1890,1900,1905,1910,1920].filter(y=>y<=year)){
    patch(town,data(stop));
    if(stop===1920)patch(town,data("rural-1920"));
  }
  town.meta={...town.meta,shownYear:year===1900?1900:1920,sliderYear:year};
  const expected=year===1900?10:0;
  assert.equal(town.buildings.filter(b=>isEastMainLandmark(b,year)).length,expected);
  const group=new THREE.Group();
  const model=buildTown(town,group);
  assert.equal(group.children.filter(o=>o.name.startsWith("East Main plate glass:")).length,expected);
  assert.equal(model.picks.children.length,town.buildings.length);
  const camera=new THREE.PerspectiveCamera();
  camera.position.set(48,5.5,160);model.update(1,camera);
  console.log(`PASS ${year}: ${model.picks.children.length} selectable buildings and ${expected} detailed East Main shopfronts`);
  disposeObjects(group.children);
  group.clear();
}
