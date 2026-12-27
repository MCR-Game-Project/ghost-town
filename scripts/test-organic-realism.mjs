import assert from "node:assert/strict";
import * as THREE from "three";
import {upperBodyMotion} from "../src/person-motion.js";
import {makeHeadGeo,makeHairBaseGeo} from "../src/people-geo.js";
import {makeHorse} from "../src/vehicles.js";
for (const walking of [false,true]) {
 let max=0,min=1;
 for(let t=0;t<20;t+=.05){
  const p=upperBodyMotion(t,23,{walking,chat:!walking});
  assert(Object.values(p).every(Number.isFinite));
  assert(Math.abs(p.roll)<.04 && Math.abs(p.pitch)<.011 && Math.abs(p.breath)<=.011);
  assert(Math.abs(p.roll+p.headRoll)<.011);
  max=Math.max(max,p.breath);min=Math.min(min,p.breath);
 }
 assert(max>.009 && min<-.009);
}
for(const detail of ["hi","lo"]) for(const geometry of [makeHeadGeo(detail),makeHairBaseGeo(detail)]){
 for(const name of ["position","normal","color"])assert(geometry.getAttribute(name).array.every(Number.isFinite));
 geometry.computeBoundingBox();assert(geometry.boundingBox.max.y<.84&&geometry.boundingBox.min.y>-.035);
}
const horse=makeHorse(0).userData.equineRig.horses[0];let blink=false,open=false,shift=false;
for(let t=0;t<13;t+=.025){
 horse.update(t,0,0);
 blink ||= horse.eyes[0].scale.y<.25;
 open ||= horse.eyes[0].scale.y>.97;
 shift ||= Math.abs(horse.body.position.x)>.035;
 for(const l of horse.legs){
  const shoulder=new THREE.Vector3(l.x,3.62,l.z+(l.front?-.03:.06)).applyMatrix4(horse.body.matrix);
  assert(shoulder.distanceTo(l.upper.position)<1e-7);
  assert.equal(l.hoof.position.y,0);
  assert.equal(l.hoof.position.x,l.x);
 }
}
assert(blink&&open&&shift);
console.log("Organic facial surfaces, independent posture and grounded horse animation passed.");
