import assert from "node:assert/strict";
import fs from "node:fs";
import * as THREE from "three";
import {buildTown} from "../src/town.js";
import {commercialProfile} from "../src/commercial-profile.js";
import {correctLandmarks} from "../src/historic-landmarks.js";
import {disposeObjects} from "../src/dispose-town.js";
// Real Three geometry; canvas textures are test stand-ins, not screenshots.
const grad={addColorStop(){}};
globalThis.ImageData=class{constructor(w,h){this.width=w;this.height=h;this.data=new Uint8ClampedArray(w*h*4)}};
globalThis.document={createElement(){const canvas={width:1,height:1};const ctx=new Proxy({canvas,measureText(t){return {width:String(t).length*18}},createLinearGradient(){return grad},createRadialGradient(){return grad},createPattern(){return {}},createImageData(w,h){return new ImageData(w,h)},getImageData(x,y,w,h){return new ImageData(w,h)}},{get(t,p){return p in t?t[p]:()=>{}},set(t,p,v){t[p]=v;return true}});canvas.getContext=()=>ctx;return canvas;}};
const read=n=>JSON.parse(fs.readFileSync(new URL("../public/data/bushnell-"+n+".json",import.meta.url)));
const years=[1854,1860,1870,1880,1890,1900,1905,1910,1920,1940,1950,1960,1970,1980,2010];
function getData(y){
 const data=read(1880),model=years.filter(v=>v<=y).at(-1);
 const apply=p=>{if(p.keep)data.buildings=data.buildings.filter(b=>p.keep.includes(b.id));data.buildings=data.buildings.filter(b=>!(p.remove||[]).includes(b.id));for(const u of p.update||[]){const b=data.buildings.find(b=>b.id===u.id);if(b)Object.assign(b,u)}data.buildings.push(...p.add||[]);};
 if(model<1880)apply(read(model));else for(const n of years.filter(v=>v>=1890&&v<=model))apply(read(n));
 correctLandmarks(data,y);data.meta={...data.meta,shownYear:model,sliderYear:y};return data;
}
function geom(buildings,year,data=getData(year)){
 const parent=new THREE.Group();
 const result=buildTown({...data,buildings},parent,{buildingsOnly:true});
 let faces=0,meshes=0;
 parent.traverse(o=>{if(o.isMesh){meshes++;const g=o.geometry;faces+=(g.index?.count||g.attributes.position.count)/3;assert(Number.isFinite(g.attributes.position.array[0]),o.name);}});
 assert.equal(result.changeGroups.size,buildings.length);
 for(const b of buildings){
   const g=result.changeGroups.get(b.id)?.group;
   assert(g?.children.length>0,b.id);
   if(b.id.startsWith("new-town-")) assert(g.children.some(o=>o.name === "Commercial facade glazing: "+b.id),b.id+" glazing");
 }
 disposeObjects([...parent.children]);return {faces:Math.round(faces),meshes};
}
// Demonstrate identical rules using invented IDs and explicit records,
// unrelated to Bushnell's actual places and businesses.
const basic={id:"new-town-bakery",name:"Little Oven",use:"bakery",kind:"brick-store",material:"brick",brick:"red",x:0,z:0,width:24,depth:50,stories:2,facing:"+z",paint:"cream",year:"1908",confidence:"inferred"};
const modern={...basic,id:"new-town-bank",name:"Community Bank",use:"bank",kind:"commercial",year:"1964",stories:1,width:36};
const recorded={...basic,id:"new-town-recorded",facade:{bays:3,upperBays:4,arches:"flat",photoMatch:true,door:"left"}};
assert.equal(commercialProfile(basic,1910).trade,"bread");assert.equal(commercialProfile(modern,1980).style,"modern");
assert.equal(commercialProfile(recorded,1910).facade.upperBays,4);assert.equal(commercialProfile(recorded,1910).facade.door,"left");
assert.equal(commercialProfile({...basic,facade:{groundArch:"round"}},1910),null);
assert.equal(commercialProfile({...basic,kind:"house"},1910),null);
assert.deepEqual(commercialProfile({...basic,x:10000,z:-20000},1910),commercialProfile(basic,1910));
assert.equal(commercialProfile(basic,2020).style,"historic");
console.log("PASS transfer to unrelated towns, material/era and recorded-facade precedence",geom([basic,modern,recorded],1980));
for(const year of [1880,1900,1931,1970,2010]){
 const d=getData(year),blocks=[[-840,-420],[-420,0],[0,420]];
 const results=blocks.map(([a,z])=>{
  const front=d.buildings.filter(b=>b.x>a&&b.x<z&&b.z< -185&&b.z> -280);
  const commercial=front.filter(b=>commercialProfile(b,year));
  assert(commercial.length>0,"missing commercial block "+year+" "+a);
  return {total:front.length,automatic:commercial.length,...geom(front,year,d)};
 });
 console.log("PASS block 300/400/500",year,JSON.stringify(results));
}

for(const year of [1900,1931]){
 const d=getData(year),parent=new THREE.Group(),model=buildTown(d,parent);
 assert.equal(model.picks.children.length,d.buildings.length);
 const glass=parent.children.filter(o=>o.name.startsWith("Commercial facade glazing:"));
 assert(glass.length>=20,"missing detailed storefronts "+year);
 const camera=new THREE.PerspectiveCamera();camera.position.set(48,5.5,160);model.update(1,camera);
 console.log("PASS full-town selection and animation",year,model.picks.children.length,glass.length);
 disposeObjects(parent.children);parent.clear();
}
