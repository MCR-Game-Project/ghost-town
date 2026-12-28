import assert from "node:assert/strict";
import * as THREE from "three";
import {errandMotion,conversationTurn,frontageErrand} from "../src/activity-motion.js";
import {faceMotion} from "../src/person-motion.js";
import {addPeople} from "../src/people.js";
const route={ax:0,az:0,bx:14,bz:0,speed:2.5,stopYaw:Math.PI,activity:"browse"};
for(const kind of ["browse","delivery"]){
 const a={...route,activity:kind};let prev=errandMotion(a,0),stages=new Set();
 for(let t=.02;t<140;t+=.02){
   const m=errandMotion(a,t);stages.add(m.stage);
   assert(m.x>=-.001&&m.x<=14.001&&m.z===0);assert(Number.isFinite(m.yaw));
   assert(m.distance>=prev.distance-.001);assert(Math.abs(m.x-prev.x)<=.051,"no teleport");
   if(m.dwell>.1){assert.equal(m.speed,0);assert(Math.abs(m.x-14)<1e-6);}
   prev=m;
 }
 assert(stages.has("approach")&&stages.has("return")&&stages.has("turn")&&stages.has(kind==="browse"?"browse":"inspect"));
}
for(const count of [2,3])for(let t=0;t<100;t+=.03){
 const p=Array.from({length:count},(_,i)=>conversationTurn(t,7,i,count));
 assert(p.filter(v=>v.speaking>0).length<=1);
 assert(p.every(v=>v.speaking>=0&&v.listening>=0&&v.gesture>=0));
 const talkers=p.map((v,i)=>faceMotion(t,123+i,{chat:true,conversation:v}));
 assert(talkers.filter(v=>v.jaw>0).length<=1);
}
assert.equal(frontageErrand({x:10,z:0,fx:0,fz:1},()=>false,()=>0),null);
const f=frontageErrand({x:10,z:0,fx:0,fz:1},()=>true,()=>.575);
assert.equal(f.z,0);assert.equal(f.stopYaw,-Math.PI);assert.equal(f.y,.575);
assert.equal(frontageErrand({x:10,z:0,fx:0,fz:1},x=>Math.abs(x-10)<1,()=>0),null);
const data={meta:{population:2500},places:[],streets:[{axis:"x",at:0,from:0,to:300,width:40}],boardwalks:[{axis:"x",at:24,from:0,to:300,width:8}],buildings:Array.from({length:8},(_,i)=>({id:"shop"+i,kind:"brick-store",facing:"-z",x:20+i*32,z:48,width:26,depth:38})),tracks:[],props:[],blocks:[]};
const colliders=data.buildings.map(b=>({minX:b.x-b.width/2,maxX:b.x+b.width/2,minZ:b.z-b.depth/2,maxZ:b.z+b.depth/2}));
const scene=new THREE.Group(),update=addPeople(data,scene,1900,colliders,false,[]);
assert(update.activities.some(a=>a.activity==="browse"));
assert(update.activities.some(a=>a.activity==="delivery"&&a.carry==="parcel"));
assert(update.activities.some(a=>a.conversation));
for(const t of [0,3,8,12,17,30,58,120]){
 update(t,{position:new THREE.Vector3(80,5,0)});
 scene.traverse(o=>{if(o.isInstancedMesh)assert(o.instanceMatrix.array.slice(0,o.count*16).every(Number.isFinite));});
}
console.log("PASS safe frontage routes, continuous braking and return, timed browsing and parcel inspection, exclusive conversation turns, live instanced actors and valid transforms");
