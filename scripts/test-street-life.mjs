import assert from "node:assert/strict";
import * as THREE from "three";
import {routeMotion,gaitForDistance,safePath,estimatedStreetCount,legIK} from "../src/street-life.js";
import {addPeople,peopleEraFor} from "../src/people.js";
import {makeHeadGeo,makeHairBaseGeo,makeHandGeo} from "../src/people-geo.js";
const a={ax:0,az:0,bx:40,bz:0,x:20,z:0,speed:3,yaw:Math.PI/2};
let prev=routeMotion(a,0);
for(let t=.02;t<80;t+=.02){const next=routeMotion(a,t);assert(next.x>=0&&next.x<=40);assert(Math.abs(next.x-prev.x)<.061);assert(next.distance>=prev.distance-.0001);assert(Number.isFinite(next.yaw));prev=next;}
assert(!safePath(0,0,30,0,(x)=>Math.abs(x-15)>1.5));assert(safePath(0,0,30,0,()=>true));
for(let d=0;d<10;d+=.01){const g=gaitForDistance(d,3,1,"none");assert(Object.values(g.left).every(v=>typeof v==="boolean"||Number.isFinite(v)));assert(g.left.contact||g.right.contact);}
const station=legIK(.75,0);assert(Math.abs(station.hip+station.knee+station.ankle)<1e-8);
assert.equal(estimatedStreetCount({meta:{population:580}},1900),10);
assert.equal(estimatedStreetCount({meta:{population:0}},1900),0);
assert.equal(estimatedStreetCount({buildings:Array(12).fill({kind:"brick-store"})},1900),9);
assert.equal(peopleEraFor(1915),"edwardian");assert.equal(peopleEraFor(1925),"jazz");
for(const name of [makeHeadGeo,makeHairBaseGeo,makeHandGeo]){const hi=name("hi"),lo=name("lo");assert(hi.getAttribute("position").count>lo.getAttribute("position").count);for(const a of [hi,lo]){assert(a.getAttribute("normal"));assert(a.getAttribute("position").array.every(Number.isFinite));}}
const data={meta:{population:1160},streets:[{axis:"x",at:0,from:0,to:300,width:40}],boardwalks:[{axis:"x",at:21,from:0,to:300,width:8},{axis:"x",at:-21,from:0,to:300,width:8}],buildings:[],tracks:[],props:[],blocks:[]};
const scene=new THREE.Group(),update=addPeople(data,scene,1900,[],false,[]);
assert.equal(typeof update,"function");
for(const t of [0,.1,1,15,45,80]){update(t,{position:new THREE.Vector3(20,5,0)});let instances=0;scene.traverse(o=>{if(o.isInstancedMesh){instances+=o.count;for(let i=0;i<o.count*16;i++)assert(Number.isFinite(o.instanceMatrix.array[i]));}});assert(instances>0);}
console.log("PASS distance-based walk and turn continuity, valid IK and stance contact, route obstacle sampling, population-based counts, 1910s clothing, anatomically detailed geometry and rendered instance transforms");
