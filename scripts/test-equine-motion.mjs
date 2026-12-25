import assert from "node:assert/strict";
import * as THREE from "three";
import {hoofMotion,solveLowerLeg,ovalRoute,ovalPose,wheelAngle,routeForWagon} from "../src/equine-motion.js";
import {makeWagon,makeHorse,horseMixFor} from "../src/vehicles.js";
for(const speed of [4.6,9])for(const scale of [1,1.08]){
 let contact=0,swing=0;
 for(let d=0;d<50;d+=.02)for(let i=0;i<4;i++){
  const a=hoofMotion(d,speed,i,scale),b=hoofMotion(d+.001,speed,i,scale);
  assert(a.lift>=0&&a.lift<1.0);
  if(a.contact&&b.contact){assert(Math.abs(b.z-a.z+.001)<1e-6);assert(a.lift===0);contact++;}
  if(!a.contact)swing++;
 }
 assert(contact>0&&swing>0);
}
const a=solveLowerLeg(2.6,0,.4,.3,1.23,1.34,1),b=solveLowerLeg(2.6,0,.4,.3,1.23,1.34,-1);
assert(a.z>b.z);assert(Math.abs(Math.hypot(a.y-2.6,a.z)-1.23)<1e-7);
for(const axis of ["x","z"]){
 const route=ovalRoute({axis,at:12,from:0,to:160,radius:11,speed:4.6,phase:31});
 let prev=ovalPose(route,0);
 for(let t=.01;t<240;t+=.01){const p=ovalPose(route,t);assert(Math.hypot(p.x-prev.x,p.z-prev.z)<.047);assert(Math.abs(Math.sin((p.yaw-prev.yaw)/2))<.004);assert(Math.abs(p.turnRadians-prev.turnRadians)<.005);assert(Math.abs((axis==="x"?p.z:p.x)-12)<=11.000001);prev=p;}
}
const data={streets:[{name:"Market",axis:"x",at:30,width:70,from:-300,to:300},{name:"Cross",axis:"z",at:0,width:60,from:-100,to:100}]};
const route=routeForWagon(data,{x:-100,z:30});assert(route&&route.to<-30);assert.equal(routeForWagon(data,{x:-100,z:30},new Set(["Market"])),null);
for(const kind of ["farm","freight","surrey","buggy"]){
 const obj=makeWagon(kind,2),rig=obj.userData.equineRig;
 assert.equal(rig.wheels.length,4);assert.equal(rig.horses.length,["farm","freight"].includes(kind)?2:1);assert(rig.links.length>=4);
 const box=new THREE.Box3().setFromObject(obj);assert(box.min.y>-.03&&box.max.y<8.5&&box.max.z<15&&box.min.z>-7);
 let prior=rig.horses[0].legs[0].hoof.position.clone();
 rig.update(1,4.6,4.6);assert(!rig.horses[0].legs[0].hoof.position.equals(prior));
 assert(Math.abs(rig.wheels[0].wheel.rotation.x-wheelAngle(4.6,rig.wheels[0].r))<1e-8);
 rig.update(2,9.2,4.6,-.07,-.3);assert(obj.getObjectByName("pivoting-front-axle").rotation.y<0);
 for(const h of rig.horses){
  const bit=h.anchor("bit",1,obj),trace=h.anchor("trace",-1,obj);
  assert([...bit.toArray(),...trace.toArray()].every(Number.isFinite));
  for(let t=0;t<5;t+=.12){rig.update(t,t*4.6,4.6);for(const l of h.legs)assert(l.hoof.position.y>=0);}
 }
 obj.traverse(o=>{if(o.isMesh){assert(o.geometry.attributes.position.array.every(Number.isFinite));assert(o.geometry.attributes.normal.array.every(Number.isFinite));}});
}
const saddle=makeHorse(0);assert.equal(saddle.userData.equineRig.horses.length,1);
assert.deepEqual(horseMixFor(1940),{wagons:[],horses:[]});
console.log("PASS four-beat walking, diagonal trot, planted stance, IK, finite-radius road loops, axle steering, distance-driven wheels, articulated harness anchors, all four wagon types, 1940 cutoff");
