import assert from "node:assert/strict";
import fs from "node:fs";
import * as THREE from "three";
import {buildTown} from "../src/town.js";
import {correctLandmarks} from "../src/historic-landmarks.js";
import {disposeObjects} from "../src/dispose-town.js";
import {mirrorPlat} from "../src/orient.js";
// Real Three geometry; canvas textures are test stand-ins, not screenshots.
const grad={addColorStop(){}};
globalThis.ImageData=class{constructor(w,h){this.width=w;this.height=h;this.data=new Uint8ClampedArray(w*h*4)}};
globalThis.document={createElement(){const canvas={width:1,height:1};const ctx=new Proxy({canvas,measureText(t){return {width:String(t).length*18}},createLinearGradient(){return grad},createRadialGradient(){return grad},createPattern(){return {}},createImageData(w,h){return new ImageData(w,h)},getImageData(x,y,w,h){return new ImageData(w,h)}},{get(t,p){return p in t?t[p]:()=>{}},set(t,p,v){t[p]=v;return true}});canvas.getContext=()=>ctx;return canvas;}};
const read=n=>JSON.parse(fs.readFileSync(new URL("../public/data/bushnell-"+n+".json",import.meta.url),"utf8"));
const source=fs.readFileSync(new URL("../src/main.js",import.meta.url),"utf8");
const patch=new Function(source.slice(source.indexOf("function applyTownPatch("),source.indexOf("function disposeTown()"))+";return applyTownPatch;")();
const years=[1854,1860,1870,1880,1890,1900,1905,1910,1920,1940,1950,1960,1970];
const layers=Object.fromEntries([...years,"rural-1880"].map(n=>[n,read(n)]));
function getData(year){
 const data=structuredClone(layers[1880]),built=years.filter(y=>y<=year).at(-1);
 if(built<1880)patch(data,layers[built]);
 else{
  patch(data,{extendStreets:["Davis","Barnes","Hurst","Hail","Gridley","Wells","Twyman"].map(name=>({name:name+" Street",from:-1871}))});
  patch(data,layers["rural-1880"]);
  for(const y of years.filter(y=>y>=1890&&y<=built))patch(data,layers[y]);
 }
 correctLandmarks(data,year);data.meta={...data.meta,shownYear:built,sliderYear:year};return data;
}
import {ballFactoryActive,factoryBayKind} from "../src/factory-profile.js";
import {addFactoryDisplay} from "../src/factory-display.js";
import {displayMaterials} from "../src/storefront-interior.js";
assert.equal(factoryBayKind(1880,1),"high-wheel");assert.equal(factoryBayKind(1900,1),"bicycle");assert.equal(factoryBayKind(1939,0),"wagon");
for(const width of [2,5,10,14])for(const bay of [0,1]){
 let count=0;addFactoryDisplay((mat,g)=>{count++;g.computeBoundingBox();const b=g.boundingBox;assert(b.min.z<0&&b.max.z<0);assert(b.min.x>=-width/2-.05&&b.max.x<=width/2+.05);assert(b.min.y>0);assert(mat.isMaterial);g.dispose();},displayMaterials({}),{width,depth:5.8,year:1900,bay});
 assert(count>15&&count<150);
}
for(const year of [1870,1880,1890,1900,1910,1925,1939,1940,1950,1970]){
 const data=mirrorPlat(getData(year)),buildings=data.buildings.filter(b=>b.id==="ball-bros"||b.id==="ball-bros-gridley");
 const active=year>=1880&&year<1940;
 assert.equal(data.places.some(p=>p.id==="ball-bros-bicycles"),active);
 for(const b of buildings)assert.equal(ballFactoryActive(b,year),active);
 if(!buildings.length)continue;
 const group=new THREE.Group(),result=buildTown({...data,buildings},group,{buildingsOnly:true});group.updateMatrixWorld(true);
 const main=buildings.find(b=>b.id==="ball-bros");
 if(active&&main){
  const g=result.changeGroups.get(main.id).group;let panes=0;
  g.traverse(o=>{if(o.isMesh&&o.material.name==="Angle-dependent plate glass")panes++;});assert(panes>0,"factory glazing "+year);
  for(const p of data.places.filter(p=>p.id.startsWith("ball-bros-"))){
   const position=new THREE.Vector3(p.x,4.5,p.z),target=new THREE.Vector3(p.look[0],4.5,p.look[1]),ray=new THREE.Raycaster(position,target.clone().sub(position).normalize());
   const hits=ray.intersectObject(g,true);
   assert(hits.length,"view ray intersects building "+p.id);
   assert(hits.some(h=>h.object.material.name==="Angle-dependent plate glass"),"view ray reaches factory glass "+year+" "+p.id);
   // Nearby line of sight must hit the glazing before any opaque surface;
   // this rules out old solid wall/stock texture behind the facade.
   const off=new THREE.Vector3(.57,0,0);ray.set(position.clone().add(off),target.clone().sub(position).normalize());
   const sight=ray.intersectObject(g,true);assert(sight[0]?.object.material.name==="Angle-dependent plate glass","unobstructed factory window "+year+" "+p.id);
  }
 }
 // Test the existing i===1 double doorway and transom on the cream
 // facade. The factory shell must not obscure the original doorway geometry.
 // Probe the first rendered surface, not just whether hidden glass exists.
 if(main?.facade?.ballCream){
  const g=result.changeGroups.get(main.id).group;
  const angle=({"+z":0,"-z":Math.PI,"+x":Math.PI/2,"-x":-Math.PI/2})[main.facing]+(main.rotation||0)*Math.PI/180;
  const transform=new THREE.Matrix4().makeRotationY(angle).setPosition(main.x,0,main.z),inv=transform.clone().invert();
  const sw=main.width*.94/4,cx=-main.width*.94/2+1.5*sw,fz=main.depth/2;
  const probes=[
   {name:"left door glass",x:cx-sw*.14,y:5.2,z:fz-.155,shop:true},
   {name:"right door glass",x:cx+sw*.14,y:5.2,z:fz-.155,shop:true},
   {name:"center door frame",x:cx,y:5.2,z:fz-.02},
   {name:"door reveal",x:cx+sw*.30,y:5.2,z:fz-.22},
   {name:"door transom glass",x:cx+sw*.28,y:9.55,z:fz-.10}
  ];
  for(const p of probes){
   const ray=new THREE.Raycaster(new THREE.Vector3(p.x,p.y,fz+12).applyMatrix4(transform),new THREE.Vector3(0,0,-1).transformDirection(transform));
   const hit=ray.intersectObject(g,true)[0];
   assert(hit,year+" "+p.name+" is missing");
   const depth=hit.point.clone().applyMatrix4(inv).z;
   assert(Math.abs(depth-p.z)<.012,year+" "+p.name+" blocked: first surface "+depth.toFixed(3)+" vs expected "+p.z.toFixed(3));
   if(p.shop)assert(hit.object.material.userData.isShopGlass,year+" "+p.name+" must show the original door glass");
  }
  console.log("PASS unobstructed cream facade doorway, frame, reveal and transom",year);
 }
 const corner=buildings.find(b=>b.id==="ball-bros-gridley");
 if(active&&corner?.facade?.mcpCorner){
   const g=result.changeGroups.get(corner.id).group;
   // Gridley street is on the +X side after mirroring; inspect an existing lower sash.
   const ray=new THREE.Raycaster(new THREE.Vector3(corner.x+corner.width/2+10,5.6,corner.z-.35),new THREE.Vector3(-1,0,0));
   const hits=ray.intersectObject(g,true);
   assert.equal(hits[0]?.object.material.name,"Angle-dependent plate glass","side sash has a real interior "+year);
 }
 disposeObjects(group.children);console.log("PASS Ball Brothers actual geometry + era gating",year);
}
