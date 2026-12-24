import assert from "node:assert/strict";
import * as THREE from "three";
import {faceMotion,clothMotion,GARMENTS,garmentDelta,faceDelta,addMotionTargets} from "../src/person-motion.js";
import {makeSkirtFullGeo,makeHeadGeo,makeEyelidsGeo} from "../src/people-geo.js";
import {addPeople} from "../src/people.js";
const samples=Array.from({length:2000},(_,i)=>faceMotion(i*.02,311,{chat:true}));
assert(samples.some(v=>v.blink>.9));assert(samples.some(v=>v.jaw>.4));assert(samples.some(v=>v.jaw===0));
assert(samples.some(v=>v.smile>.35));assert.notDeepEqual(faceMotion(4,1),faceMotion(4,2));
assert.deepEqual(faceMotion(4,1),faceMotion(4,1));
for(const {blink,smile,jaw,brow,gazeX,gazeY,nod} of samples){assert([blink,smile,jaw,brow].every(v=>v>=0&&v<=1));assert([gazeX,gazeY,nod].every(Number.isFinite));}
assert.equal(faceMotion(15,311,{chat:false}).jaw,0);
const open=faceDelta(.1,.42,.3,"eye",0);assert(open[1]<0);
for(const kind of Object.keys(GARMENTS))for(let mode=0;mode<4;mode++){
  const {top,bottom}=GARMENTS[kind];
  assert(Math.hypot(...garmentDelta(.3,top,.3,kind,mode))<1e-8);
  assert(Math.hypot(...garmentDelta(.3,bottom,.3,kind,mode))<=.26);
  assert(Math.hypot(...garmentDelta(.3,bottom,.3,kind,mode))>0);
}
assert.notDeepEqual(clothMotion(4,311),clothMotion(4,311,{walking:true,swing:1,weight:-.4,speed:3,phase:.5}));
const geo=addMotionTargets(makeSkirtFullGeo(),4,(x,y,z,m)=>garmentDelta(x,y,z,"full",m));
assert.equal(geo.morphAttributes.normal.length,4);
for(const kind of ["position","normal"])for(const target of geo.morphAttributes[kind])assert(target.array.every(Number.isFinite));
const head=addMotionTargets(makeHeadGeo("lo"),2,(x,y,z,m)=>faceDelta(x,y,z,"head",m));assert(head.morphAttributes.position[0].array.some(x=>Math.abs(x)>.004));
assert(makeEyelidsGeo().attributes.position.count>0);

const data={meta:{population:2320},places:[],streets:[{axis:"x",at:0,from:0,to:300,width:40}],boardwalks:[{axis:"x",at:21,from:0,to:300,width:8},{axis:"x",at:-21,from:0,to:300,width:8}],buildings:[],tracks:[],props:[],blocks:[]};
const scene=new THREE.Group(),update=addPeople(data,scene,1900,[],false,[]);
const cam={position:new THREE.Vector3(25,5,0)};
update(0,cam);
let meshes=[];scene.traverse(o=>{if(o.isInstancedMesh&&o.morphTexture)meshes.push(o);});
assert(meshes.length>=4);assert(meshes.some(o=>o.geometry.morphAttributes.position.length===4));
const snapshots=meshes.map(o=>Array.from(o.morphTexture.image.data));
update(5,cam);
for(const o of meshes){assert.equal(o.morphTexture.image.data.length,o.morphTexture.image.width*o.morphTexture.image.height);assert(o.morphTexture.image.data.every(Number.isFinite));assert(o.count<=o.morphTexture.image.height);}
assert(meshes.some((o,i)=>o.morphTexture.image.data.some((v,j)=>v!==snapshots[i][j])));
console.log("PASS deterministic blink, gaze, expression and conversation timing; anchored garment deformation, finite morph normals; actual animated instanced morph textures and LOD capacity");
