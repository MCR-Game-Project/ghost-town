import assert from "node:assert/strict";
import {planWorksites,occupationPose} from "../src/occupation-worksites.js";
const buildings=[
 {id:"a",name:"Livery",kind:"barn",x:0,z:0,width:30,depth:20,facing:"+z"},
 {id:"b",name:"Freight House",kind:"shed",x:100,z:0,width:30,depth:20,facing:"+z"},
 {id:"c",name:"General Store",kind:"brick-store",x:200,z:0,width:30,depth:20,facing:"+z"}
];
const clear=(x,z)=>!buildings.some(b=>Math.abs(b.x-x)<b.width/2+1&&Math.abs(b.z-z)<b.depth/2+1);
const plans=planWorksites(buildings,1900,clear,()=>0);
assert.deepEqual(plans.map(p=>p.buildingId),["a","b","c"]);
assert.equal(planWorksites(buildings,1900,()=>false,()=>0).length,0);
assert.equal(planWorksites(buildings,1950,clear,()=>0).length,0);
for(const [kind,period] of [["smith",3.4],["freight",8],["merchant",6.8]]){
 assert.deepEqual(occupationPose(kind,0),occupationPose(kind,period));
 for(let t=0;t<period;t+=.01){const p=occupationPose(kind,t);assert(p.lift>=0&&p.lift<=1);assert(Object.values(p).every(Number.isFinite));}
 assert(occupationPose(kind,1.6).lift>.4);
}
console.log("PASS reusable occupation classification, placement rejection, period gating, continuous timed contact and lifting poses");
// Live rig and mesh integration against generic town records.
const THREE=await import("three");
const {addPeople,peopleBand}=await import("../src/people.js");
assert.notEqual(peopleBand(1900,580),peopleBand(1900,2320));
const data={meta:{population:2500},places:[],buildings,streets:[],tracks:[],props:[],blocks:[]};
const colliders=buildings.map(b=>({minX:b.x-b.width/2,maxX:b.x+b.width/2,minZ:b.z-b.depth/2,maxZ:b.z+b.depth/2}));
const scene=new THREE.Group(),update=addPeople(data,scene,1900,colliders,false);
const tools=[],sites=[];scene.traverse(o=>{if(o.userData?.occupationTool)tools.push(o);if(o.userData?.occupation)sites.push(o);});
assert.equal(sites.length,3);
for(const [kind,period,id] of [["smith",3.4,"occupation-blacksmith"],["freight",8,"occupation-freight"],["merchant",6.8,"occupation-merchant"]]){
 const tool=tools.find(o=>o.userData.occupationTool===kind),site=sites.find(o=>o.userData.occupation===kind);
 assert(tool&&site);assert(data.places.some(p=>p.id===id));
 const position=()=>tool.matrixAutoUpdate?tool.position.clone():new THREE.Vector3().setFromMatrixPosition(tool.matrix);
 update(0);const contact=position();update(1.6);assert(position().y>contact.y+.15);
 update(period);assert(position().distanceTo(contact)<1e-6);assert(site.position.y>1.8&&site.position.y<5);
}
console.log("PASS actual worksite meshes and animated rig contacts, review destinations, production population behavior");
