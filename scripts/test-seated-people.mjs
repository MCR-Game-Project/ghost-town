import assert from "node:assert/strict";
import * as THREE from "three";
import {makeWagon,makeMovingCar,paletteFor,addRolling} from "../src/vehicles.js";
function inspect(rig){
 const {root,neck,torso,head,pivot}=rig;
 root.updateWorldMatrix(true,true);
 const n=new THREE.Box3().setFromObject(neck,true),t=new THREE.Box3().setFromObject(torso,true),h=new THREE.Box3().setFromObject(head,true);
 assert(n.intersectsBox(t),"neck must overlap torso");
 assert(n.intersectsBox(h),"neck must overlap head");
 assert(n.max.y-h.min.y>.06,"head must not hover over neck");
 const before=pivot.rotation.y;rig.update(2.7);assert.notEqual(pivot.rotation.y,before);
 root.traverse(o=>{if(o.isMesh)assert(o.geometry.attributes.position.array.every(Number.isFinite));});
}
for(const kind of ["farm","freight","surrey","buggy"]){
 const wagon=makeWagon(kind,2),rig=wagon.userData.equineRig;
 inspect(rig.driver);const before=rig.driver.grip(-1,wagon);rig.update(2,8,5,.05,.3);
 assert(rig.driver.grip(-1,wagon).distanceTo(before)<.25);
}
for(const style of ["runabout","tee","sedan31","finned","modern"]){
 const car=makeMovingCar(style,paletteFor(style,2),2);inspect(car.userData.automobileRig.driver);
}
for(const year of [1870,1890,1900,1931,1957]){
 const root=new THREE.Group(),stops=[];
 addRolling(root,{tracks:[{id:"cbq-main",points:[[-600,0],[600,0]]}]},year,(...a)=>stops.push(a));
 assert.equal(stops[0][0],"train-close");assert(root.children.length===1);
 let glass=false;root.traverse(o=>{if(o.isMesh){assert(o.geometry.attributes.position.array.every(Number.isFinite));if(o.material.name==="Thin automotive glazing")glass=true;}});
 assert(glass,"passenger coach has true glazing");
}
console.log("PASS connected seated heads, articulated arms and grip transforms, period cars, five rail eras, transparent train windows and review destinations");
