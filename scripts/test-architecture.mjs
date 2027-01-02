import assert from "node:assert/strict";
import fs from "node:fs";
import * as THREE from "three";
import {buildTown} from "../src/town.js";
import {architecturalProfile} from "../src/architecture-profile.js";
import {correctLandmarks} from "../src/historic-landmarks.js";
import {correctHistoricParks} from "../src/historic-parks.js";
import {disposeObjects} from "../src/dispose-town.js";
import {mirrorPlat} from "../src/orient.js";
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
 }
 disposeObjects([...parent.children]);return {faces:Math.round(faces),meshes};
}

const base={id:"any-town-home",name:"Sample house",use:"dwelling",kind:"house",material:"frame",x:0,z:0,width:28,depth:36,stories:2,facing:"+z",paint:"cream",year:"1885",porch:true,confidence:"inferred",party:[]};
const samples=[
 {...base,stories:1.5},
 {...base,id:"any-town-ranch",year:"1962",stories:1,porch:false},
 {...base,id:"any-town-chapel",kind:"church",material:"brick",use:"worship",width:36,depth:60,stories:1,steeple:true,porch:false},
 {...base,id:"any-town-school",kind:"school",material:"brick",width:64,depth:42,stories:2,facade:{cupola:true}},
 {...base,id:"any-town-factory",kind:"factory",material:"brick",width:75,depth:48,stories:2,year:"1920"},
 {...base,id:"any-town-garage",kind:"garage",material:"frame",width:20,depth:24,stories:1,year:"1975"},
 {...base,id:"any-town-station",kind:"station",width:70,depth:28,stories:1},
 {...base,id:"any-town-apartments",kind:"apartment",width:85,depth:45,material:"brick",stories:4,year:"1960"},
 {...base,id:"any-town-shop",kind:"commercial",width:30,depth:55,stories:2,material:"brick"}
].map((b,i)=>({...b,x:i*120}));
const p=samples.map(b=>architecturalProfile(b,1980));
assert.deepEqual(p.map(v=>v.family),["residential","residential","worship","institution","industrial","utility","transport","apartment","commercial"]);
assert.equal(p[1].plan,"ranch");assert.equal(p[1].roof,"side-gable");assert.equal(p[2].steeple,true);
assert.equal(p[3].cupola,true);assert.equal(p[4].roof,"flat");assert.equal(p[7].floors,4);
assert.equal(architecturalProfile({...base,plan:"gable-ell"},1900),null);
assert.equal(architecturalProfile({...base,facade:{photoMatch:true}},1900),null);
assert.equal(architecturalProfile({...base,facadeSpec:{type:"custom"}},1900),null);
assert.equal(architecturalProfile({...base,width:0},1900),null);
assert.deepEqual(architecturalProfile({...base,x:5000,z:-7000},1900),architecturalProfile(base,1900));
assert.deepEqual(architecturalProfile(base,1900),architecturalProfile(base,2020));
assert.equal(architecturalProfile({...base,facade:{roof:"hip",windowBays:4}},1900).frontBays,4);
assert.equal(architecturalProfile({...base,facade:{roof:"hip",windowBays:4}},1900).roof,"hip");
console.log("PASS profile and source precedence across town-independent records");
const result=geom(samples,1980);assert(result.faces>5000);console.log("PASS 9 synthetic building types/eras",result);
// Check geometry of front-window reveal in an actual rendered building rather than a flat wall.
// Use a window center away from the mullion and test that it lies behind the exterior plane.
const test={...base,id:"window-reveal",porch:false,plan:"gable-front",x:0,z:0};
const d=getData(1900);d.meta.oriented=true;
const group=new THREE.Group();const g=buildTown({...d,buildings:[test]},group,{buildingsOnly:true}).changeGroups.get(test.id).group;
group.updateMatrixWorld(true);
const profile=architecturalProfile(test,1900),gap=test.width/profile.frontBays;
const xx=-test.width/2+gap*.5+.28, yy=profile.foundation+profile.floorH*.56+.3;
const ray=new THREE.Raycaster(new THREE.Vector3(xx,yy,test.depth/2+5),new THREE.Vector3(0,0,-1));
const hits=ray.intersectObject(g,true);
assert(hits.length,"window is visible");assert(hits[0].point.z<test.depth/2-.12,"window must be recessed, not painted on wall: "+hits[0].point.z);
console.log("PASS actual window recess",test.depth/2-hits[0].point.z,"feet");
disposeObjects(group.children);group.clear();
for(const year of [1870,1880,1900,1931,1970,2010]){
 const d=getData(year),inArea=b=>((b.x>=-1250&&b.x<=960&&Math.abs(b.z)<=800)||(Math.abs(b.x-1150)<220&&Math.abs(b.z-791)<170));
 const buildings=d.buildings.filter(inArea),eligible=buildings.filter(b=>architecturalProfile(b,year)?.renderer==="envelope");
 const families=Object.fromEntries([...new Set(eligible.map(b=>architecturalProfile(b,year).family))].map(f=>[f,eligible.filter(b=>architecturalProfile(b,year).family===f).length]));
 const checked=geom(eligible.slice(0,40),year,{...d,buildings});
 console.log("PASS",year,"central district",buildings.length,"eligible",eligible.length,JSON.stringify(families),checked);
}
// Full scene regression uses the actual town (not just separately rendered building groups).
const city=mirrorPlat(getData(1900)),parent=new THREE.Group(),model=buildTown(city,parent);
assert.equal(model.picks.children.length,city.buildings.length);
for(const id of ["street-life","street-life-face","street-life-cloth"]){
 const p=city.places.find(v=>v.id===id);assert(p,id);
 assert([p.x,p.z,...p.look].every(Number.isFinite));
}
console.log("PASS street-life face and clothing destinations in actual mirrored town");
assert(model.movingRoutes.length>0);
for(const id of ["horse-traffic","horse-harness","horse-close"]){const p=city.places.find(p=>p.id===id);assert(p,id);assert([p.x,p.z,...p.look].every(Number.isFinite));}
const wagonNodes=[];parent.traverse(o=>{if(o.userData?.equineRig?.wheels)wagonNodes.push(o);});
assert(wagonNodes.length>0);model.update(0,{position:new THREE.Vector3(0,5,0)});
const initial=wagonNodes.map(o=>o.parent.position.clone());
model.update(5,{position:new THREE.Vector3(0,5,0)});
assert(wagonNodes.some((o,i)=>!o.parent.position.equals(initial[i])));
console.log("PASS animated teams and harness review destinations in actual mirrored 1900 town");
let faces=0;parent.traverse(o=>{if(o.isMesh){const geo=o.geometry;faces+=(geo.index?.count||geo.attributes.position.count)/3;}});
console.log("PASS full scene selection",model.picks.children.length,"triangles",Math.round(faces));
disposeObjects(parent.children);

// Exercise the actual production location menu assembly.
const {commercialProfile}=await import("../src/commercial-profile.js");
const main=fs.readFileSync(new URL('../src/main.js',import.meta.url),'utf8');
const patchCode=main.slice(main.indexOf('function applyTownPatch'),main.indexOf('function disposeTown'));
const dataCode=main.slice(main.indexOf('  const data = structuredClone(townSource);',main.indexOf('function mountTown')),main.indexOf('  town = data;',main.indexOf('function mountTown')));
const yearCode=main.slice(main.indexOf('function builtTownYear'),main.indexOf('function applyTownPatch'));
const townSource=read(1880),productionYears=[1854,1860,1870,1890,1900,1905,1910,1920,1940,1950,1960,1970,1980,2010];
const townPatches=Object.fromEntries(productionYears.map(y=>[y,read(y)]));
townPatches.rural1880=read('rural-1880');
for(const year of [1920,1950,1970]){const patch=townPatches[year],extra=read('rural-'+year);patch.add=[...(patch.add||[]),...(extra.add||[])];patch.streets=[...(patch.streets||[]),...(extra.streets||[])];if(extra.remove?.length)patch.remove=[...(patch.remove||[]),...extra.remove];}
const makeArea=new Function('townSource','townPatches','mirrorPlat','correctLandmarks','commercialProfile','architecturalProfile','correctHistoricParks',yearCode+patchCode+';return (sliderYear)=>{const builtYear=builtTownYear(sliderYear);'+dataCode+';data.meta={...data.meta,shownYear:builtYear,sliderYear};return mirrorPlat(data);}')(townSource,townPatches,mirrorPlat,correctLandmarks,commercialProfile,architecturalProfile,correctHistoricParks);
for(const yr of [1880,1900,1931,1970]){
 const actual=makeArea(yr),dest=actual.places.filter(p=>p.id.startsWith("architecture-"));
 assert(dest.some(p=>p.id==="architecture-residential"));
 assert(dest.some(p=>p.id==="architecture-industrial"));
 assert(dest.some(p=>p.id==="architecture-institution"||p.id==="architecture-school-site"));
 assert(new Set(actual.places.map(p=>p.id)).size===actual.places.length);
 for(const p of dest)assert(Number.isFinite(p.x)&&Number.isFinite(p.z),p.id);
 console.log("PASS production navigation",yr,dest.map(p=>p.id).join(", "));
}
const {planTimeChange,animateTimeChange}=await import("../src/time-change.js");
const before={...getData(1880),buildings:[],meta:{sliderYear:1880,oriented:true}},after={...before,buildings:[test],meta:{sliderYear:1890,oriented:true}};
const plan=planTimeChange(before,after,{x:0,z:0});
assert.equal(plan.incoming[0].kind,"construction");
const animated=new THREE.Group(),incoming=buildTown(after,animated,{buildingsOnly:true}).changeGroups;
animated.updateMatrixWorld(true);
const animation=animateTimeChange({plan,incoming,outgoing:new Map(),parent:animated,now:0,detailed:true});
assert(animation.update(1000));assert(animation.update(2400));animation.finish();
assert.equal(incoming.get(test.id).group.parent,animated);
console.log("PASS generated building construction transition");
disposeObjects(animated.children);

// Generated architectural forms are part of the actual town renderer, not just the detail workshop.
const ornamentBase={...base,id:"independent-ornament-town",x:0,z:0,porch:false,plan:"gable-front"};
const ornamentPlain=geom([ornamentBase],1900);
const ornamentDetailed=geom([{...ornamentBase,facade:{ornament:{bay:true,turret:true,gableTrim:true}}}],1900);
assert(ornamentDetailed.faces>ornamentPlain.faces+500,"detailed geometry must increase real mesh detail");
const porchPlain=geom([{...ornamentBase,porch:true}],1900);
const porchRounded=geom([{...ornamentBase,porch:true,facade:{ornament:{porchStyle:"rounded",gableTrim:true}}}],1900);
assert(porchRounded.faces>porchPlain.faces,"rounded porch and gable trim must be rendered");
console.log("PASS actual town renderer ornamental bay, turret, gable and rounded porch");
