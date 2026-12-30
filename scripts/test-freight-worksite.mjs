import assert from "node:assert/strict";
import fs from "node:fs";
import * as THREE from "three";
import {addPeople} from "../src/people.js";
import {planWorksites,FREIGHT_WORKSITE_RADIUS,FREIGHT_TRACK_CLEARANCE,freightTrackClear} from "../src/occupation-worksites.js";
import {mirrorPlat} from "../src/orient.js";
import {correctLandmarks} from "../src/historic-landmarks.js";
import {disposeObjects} from "../src/dispose-town.js";

const house={id:"fixture-freight",name:"Freight House",kind:"shed",use:"railroad freight house",x:0,z:24,width:50,depth:24,facing:"-z"};
const tracks=[{points:[[-200,0],[200,0]]}];
let platformExemption=false;
const clear=(x,z,allowPlatform)=>{platformExemption ||= !!allowPlatform; return !(Math.abs(x)<27&&Math.abs(z-24)<14);};
const safe=planWorksites([house],1900,clear,()=>0,tracks).find(p=>p.occupation==="freight");
assert(safe,"safe loading side exists");
assert(!platformExemption,"freight never uses narrow pedestrian platform clearance");
assert(Math.abs(safe.z)>=FREIGHT_TRACK_CLEARANCE,"whole freight worksite clears straight rail");
assert(!freightTrackClear(tracks,0,13.49));
assert(freightTrackClear(tracks,0,13.51));
const diagonal=[{points:[[0,0],[100,100]]}];
assert(!freightTrackClear(diagonal,50,59));
assert(!freightTrackClear(diagonal,-5,-5),"clearance at a segment endpoint");
assert(freightTrackClear(diagonal,-12,-12));
const denseTracks=Array.from({length:21},(_,i)=>({points:[[-200,-80+i*8],[200,-80+i*8]]}));
assert(!planWorksites([house],1900,()=>true,()=>0,denseTracks).some(p=>p.occupation==="freight"),"omit unsafe site instead of putting it on a track");
console.log("PASS strict freight clearance, segment geometry, and safe fallback");

// Match the actual production mount's historical layers, including track
// removals, rural additions, and orientation. Test every slider year, not
// merely a 1900 fixture. The test uses real Three worksite/actor meshes.
const read=n=>JSON.parse(fs.readFileSync(new URL("../public/data/bushnell-"+n+".json",import.meta.url),"utf8"));
const source=fs.readFileSync(new URL("../src/main.js",import.meta.url),"utf8");
const patch=new Function(source.slice(source.indexOf("function applyTownPatch("),source.indexOf("function disposeTown()"))+";return applyTownPatch;")();
const years=[1854,1860,1870,1880,1890,1900,1905,1910,1920];
const layers=Object.fromEntries([...years,"rural-1880"].map(n=>[n,read(n)]));
function dataFor(year){
 const data=structuredClone(layers[1880]),built=years.filter(y=>y<=year).at(-1);
 if(built<1880)patch(data,layers[built]);
 else{
  patch(data,{extendStreets:["Davis","Barnes","Hurst","Hail","Gridley","Wells","Twyman"].map(name=>({name:name+" Street",from:-1871}))});
  patch(data,layers["rural-1880"]);
  for(const y of years.filter(y=>y>=1890&&y<=built))patch(data,layers[y]);
 }
 correctLandmarks(data,year);data.meta={...data.meta,shownYear:built,sliderYear:year};return mirrorPlat(data);
}
const facing={"+z":0,"-z":Math.PI,"+x":Math.PI/2,"-x":-Math.PI/2};
function footprint(b){
 const rot=(facing[b.facing]??0)+(b.rotation||0)*Math.PI/180;
 const w=Math.abs(Math.cos(rot))*b.width/2+Math.abs(Math.sin(rot))*b.depth/2;
 const d=Math.abs(Math.sin(rot))*b.width/2+Math.abs(Math.cos(rot))*b.depth/2;
 return {minX:b.x-w,maxX:b.x+w,minZ:b.z-d,maxZ:b.z+d};
}
// Independent geometric distance calculation for the measured render bounds.
function railDistance(tracks,x,z){
 let min=Infinity;
 for(const {points} of tracks)for(let i=1;i<points.length;i++){
  const a=new THREE.Vector3(points[i-1][0],0,points[i-1][1]),b=new THREE.Vector3(points[i][0],0,points[i][1]);
  const line=new THREE.Line3(a,b),p=new THREE.Vector3(x,0,z);
  min=Math.min(min,line.closestPointToPoint(p,true,new THREE.Vector3()).distanceTo(p));
 }
 return min;
}
let placed=0,absent=0,minClearance=Infinity;
for(let year=1854;year<=1925;year++){
 const data=dataFor(year),scene=new THREE.Group(),update=addPeople(data,scene,year,data.buildings.map(footprint),false,data.trees||[]);
 const sites=[],tools=[];
 scene.traverse(o=>{if(o.userData?.occupation==="freight")sites.push(o);if(o.userData?.occupationTool==="freight")tools.push(o);});
 assert.equal(sites.length,tools.length,year+" worksite and tool paired");
 if(year===1900){
  assert.equal(sites.length,1,"1900 must show the freight worker, not just hide it");
  assert.equal(sites[0].userData.buildingId,"freight-house");
  assert(data.places.some(p=>p.id==="occupation-freight"),"1900 freight review destination");
 }
 if(!sites.length){absent++;disposeObjects(scene.children);continue;}
 placed++;
 const [x,z]=sites[0].userData.workerOrigin;
 const distance=railDistance(data.tracks,x,z);
 assert(distance>=FREIGHT_TRACK_CLEARANCE-1e-7,year+" worker and swept envelope clear all tracks");
 minClearance=Math.min(minClearance,distance);
 // Axis-aligned bounds are deliberately conservative. Verify that every corner
 // of the actual bench, spare crate, and lifted crate lies in the reserved disk.
 for(const time of [0,.6,1.2,2.1,2.7,4.9,5.8,6.9,7.9,8]){
  update(time);scene.updateMatrixWorld(true);
  for(const obj of [sites[0],tools[0]]){
   const bound=new THREE.Box3().setFromObject(obj);
   for(const px of [bound.min.x,bound.max.x])for(const pz of [bound.min.z,bound.max.z]){
    assert(Math.hypot(px-x,pz-z)<=FREIGHT_WORKSITE_RADIUS,year+" actual worksite geometry inside swept radius");
    assert(railDistance(data.tracks,px,pz)>=9-1e-7,year+" crate/table completely off ballast and buffer");
   }
  }
 }
 if(year===1900||years.includes(year)||year===1925)console.log("PASS",year,sites[0].userData.buildingId,"worker center",x,z,"rail centerline distance",distance.toFixed(2),"ft");
 disposeObjects(scene.children);
}
assert(placed>0);
console.log("PASS all 72 slider years 1854–1925;",placed,"freight scenes,",absent,"without a freight scene; minimum placed centerline distance",minClearance.toFixed(2),"ft");

// Verify the real renderer as well, so its complete building colliders,
// generated trees, and platform/prop handling can't invalidate the placement.
const grad={addColorStop(){}};
globalThis.ImageData=class{constructor(w,h){this.width=w;this.height=h;this.data=new Uint8ClampedArray(w*h*4)}};
globalThis.document={createElement(){const canvas={width:1,height:1};const ctx=new Proxy({canvas,measureText(t){return {width:String(t).length*18}},createLinearGradient(){return grad},createRadialGradient(){return grad},createPattern(){return {}},createImageData(w,h){return new ImageData(w,h)},getImageData(x,y,w,h){return new ImageData(w,h)}},{get(t,p){return p in t?t[p]:()=>{}},set(t,p,v){t[p]=v;return true}});canvas.getContext=()=>ctx;return canvas;}};
const {buildTown}=await import("../src/town.js");
for(const year of [1880,1900,1920]){
 const data=dataFor(year),scene=new THREE.Group(),model=buildTown(data,scene);
 let site,tool;
 scene.traverse(o=>{if(o.userData?.occupation==="freight")site=o;if(o.userData?.occupationTool==="freight")tool=o;});
 assert(site&&tool,year+" full scene retains a freight worker");
 assert.equal(site.userData.buildingId,"freight-house");
 const [x,z]=site.userData.workerOrigin;
 const distance=railDistance(data.tracks,x,z);
 assert(distance>=FREIGHT_TRACK_CLEARANCE-1e-7,year+" full scene clearance");
 const dest=data.places.find(p=>p.id==="occupation-freight");
 assert(dest&&railDistance(data.tracks,dest.x,dest.z)>=9-1e-7,year+" freight camera destination off ballast");
 for(const t of [0,1.6,2.7,5.4,8]){
  model.update(t);scene.updateMatrixWorld(true);
  for(const obj of [site,tool]){
   const bounds=new THREE.Box3().setFromObject(obj);
   for(const px of [bounds.min.x,bounds.max.x])for(const pz of [bounds.min.z,bounds.max.z]){
    assert(Math.hypot(px-x,pz-z)<=FREIGHT_WORKSITE_RADIUS);
    assert(railDistance(data.tracks,px,pz)>=9-1e-7);
   }
  }
 }
 console.log("PASS full rendered town",year,site.userData.buildingId,"worker center",x,z,"rail distance",distance.toFixed(2),"ft");
 disposeObjects(scene.children);
}
