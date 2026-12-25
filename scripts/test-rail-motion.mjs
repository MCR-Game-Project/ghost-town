import assert from "node:assert/strict";
import * as THREE from "three";
import {departureMotion} from "../src/rail-motion.js";
import {addRolling,makeMovingCar,paletteFor} from "../src/vehicles.js";
for(const d of [100,720]){
 const p=departureMotion(d);let prev=0;
 for(let t=0;t<p.duration;t+=.1){const x=p.at(t);assert(x.distance>=prev&&x.distance<=d);assert(x.speed>=0&&x.speed<=23+.001);prev=x.distance;}
 assert.equal(p.at(10000).distance,d);assert.equal(p.at(10000).speed,0);
}
for(const year of [1870,1900,1931,1957]){
 const scene=new THREE.Group(),update=addRolling(scene,{tracks:[{id:"cbq-main",points:[[-1450,0],[1450,0]]}]},year);
 const rig=scene.getObjectByName("rolling-stock").userData.railRig;
 assert(update.control.available);assert(rig.wheels.length>8);
 update(0);const rod=rig.passenger.getObjectByName("steam-coupling-rod"),y=rod?.position.y;
 update.control.depart();update(4);assert(rig.passenger.position.x>10);assert(rig.wheels.every(w=>Math.abs(w.pivot.rotation.x*w.r-rig.passenger.position.x)<1e-6));
 if(rod)assert(Math.abs(rod.position.y-y)>.01);
 update(1000);assert.equal(update.control.state,"arrived");assert.equal(rig.passenger.position.x,720);
 update.control.reset();update(1001);assert.equal(rig.passenger.position.x,0);
}
for(const style of ["runabout","sedan31","finned"]){
 const car=makeMovingCar(style,paletteFor(style,0),0),r=car.userData.automobileRig;
 assert(r.passenger);assert.equal(r.passenger.arms.length,2);
 assert.equal(r.passenger.root.getObjectsByProperty("name","resting-hand").length,2);
 r.update({elapsed:8,distance:10,speed:9,curvature:0,turnRadians:0});
 assert(Number.isFinite(r.passenger.pivot.rotation.y));
}
console.log("PASS smooth train departure and reset, rolling axles, connecting rods, and era-sized passengers");
