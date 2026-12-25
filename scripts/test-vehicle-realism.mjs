import assert from "node:assert/strict";
import * as THREE from "three";
import {makeMovingCar,paletteFor,addRolling} from "../src/vehicles.js";
import {handGesture,handCurlDelta} from "../src/person-motion.js";
for(const style of ["runabout","touring","teeBrass","tee","sedan20s","sedan31","sedan34","pickupA","rounded","fifties","finned","sixties","pickup40s","pickup60s","modern"]){
 const obj=makeMovingCar(style,paletteFor(style,2),2),rig=obj.userData.automobileRig;
 assert(rig.steering?.wheel,style);
 const gripTest=()=>{
  obj.updateWorldMatrix(true,true);
  for(const side of [-1,1]){
   const grip=rig.driver.grip(side,rig.steering.wheel);
   assert(Math.abs(Math.hypot(grip.x,grip.y)-rig.steering.r)<1e-5,style+" hand on wheel");
   assert(Math.abs(grip.z)<1e-5,style+" wheel depth");
  }
 };
 gripTest();
 const before=rig.driver.arms[0].hand.position.clone();
 rig.update({elapsed:4,distance:18,speed:8,acceleration:0,curvature:.07,turnRadians:.5});
 assert(rig.steering.wheel.rotation.z>.1);
 assert(rig.driver.arms[0].hand.position.distanceTo(before)>.05);
 gripTest();
 for(const a of rig.driver.arms)assert(a.upper.scale.y>0&&a.fore.scale.y>0);
}
assert.deepEqual(handCurlDelta(.01,0,.02),[0,0,0]);
assert(handCurlDelta(.01,-.33,.02)[0]>.05);
assert(handGesture(3,219,1,{carry:true}).curl>handGesture(3,219,1).curl);
for(const year of [1870,1890,1900,1931,1957]){
 const scene=new THREE.Group();
 const update=addRolling(scene,{tracks:[{id:"cbq-main",points:[[-600,0],[600,0]]}]},year);
 assert.equal(typeof update,"function");
 const rail=scene.getObjectByName("rolling-stock").userData.railRig;
 if(year<1950){
  assert.equal(rail.plumes.length,1);
  const p=rail.plumes[0];assert(p.root.position.y>9&&p.root.position.y<20);
  const before=p.particles[0].position.clone();update(1.3);
  assert(p.particles[0].position.distanceTo(before)>1);
  assert(p.particles.every(x=>x.material.opacity>=0&&x.material.opacity<=1));
  update(2,{position:new THREE.Vector3(10000,5,0)});assert.equal(p.root.visible,false);
 }else assert.equal(rail.plumes.length,0);
}
console.log("PASS actual steering and hand-to-wheel attachment across 15 classes, pedestrian hand gesture, five railway eras and animated vapor LOD");
