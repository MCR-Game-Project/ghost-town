import assert from "node:assert/strict";
import * as THREE from "three";
import {addRolling} from "../src/vehicles.js";
import {createDeparture} from "../src/rail-motion.js";
const route={tracks:[{id:"cbq-main",points:[[-1450,0],[1450,0]]}]};
const group=new THREE.Group(),update=addRolling(group,route,1900);
const rig=group.getObjectByName("rolling-stock").userData.railRig;
assert.equal(rig.crew.length,2);
assert(rig.crew.every(c=>c.root.name==="standing-crew"&&c.root.getObjectsByProperty("name","crew-boot").length===2));
const rods=rig.passenger.getObjectsByProperty("name","steam-coupling-rod");assert.equal(rods.length,2);
// At rest the cranks on opposite sides are quartered.
assert(Math.abs(rods[0].position.y-rods[1].position.y)>.65);
assert(Math.abs(rods[0].position.z-rods[1].position.z)>.65);
update.control.depart();update(3);const a=rig.plumes[0].particles[0].position.clone();update(4);assert(a.distanceTo(rig.plumes[0].particles[0].position)>.1);
const d=createDeparture(720);d.update(20);d.depart();d.update(24);
assert.equal(d.distanceAt(19),0);assert(d.distanceAt(24)>d.distanceAt(23));assert.equal(d.distanceAt(1000),720);
console.log("PASS standing crew, quartered rods, continuous exhaust emission history");
