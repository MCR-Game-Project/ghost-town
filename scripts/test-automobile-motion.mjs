import assert from "node:assert/strict";
import * as THREE from "three";
import {automobileRoutes,createAutomobileMotion,automobileWheelState,carRouteClear} from "../src/automobile-motion.js";
import {isStyleAvailable,styleForSlot,makeMovingCar,buildCarInto,Kit,paletteFor} from "../src/vehicles.js";
import {cabinSpec} from "../src/automobile-cabin.js";
import {ovalRoute} from "../src/equine-motion.js";
const styles=["runabout","touring","teeBrass","tee","sedan20s","pickupA","sedan31","sedan34","rounded","pickup40s","fifties","finned","pickup60s","sixties","modern"];
for(let year=1854;year<=2020;year++)for(let i=0;i<24;i++){
 const style=styleForSlot(year,i);if(style)assert(isStyleAvailable(style,year),year+" "+style);else assert(year<1905);
}
assert(!isStyleAvailable("fifties",1931));assert(!isStyleAvailable("finned",1931));
for(const style of styles){
 const car=makeMovingCar(style,paletteFor(style,1),1),rig=car.userData.automobileRig;
 assert.equal(rig.wheels.length,4,style);
 assert.equal(rig.wheels.filter(w=>w.front).length,2);
 rig.update({distance:12,curvature:.04,turnRadians:.4,speed:8,acceleration:2});
 assert(rig.wheels.every(w=>Number.isFinite(w.spin.rotation.x)&&Math.abs(w.spin.rotation.x)>5));
 assert(rig.wheels.filter(w=>w.front).every(w=>w.pivot.rotation.y>0));
 assert(rig.wheels.filter(w=>!w.front).every(w=>w.pivot.rotation.y===0));
 if(rig.brakeMaterials.length){rig.update({distance:13,curvature:.04,turnRadians:.4,speed:7,acceleration:-4});assert(rig.brakeMaterials.every(m=>m.emissiveIntensity>1));rig.update({distance:14,curvature:.04,turnRadians:.4,speed:8,acceleration:2});assert(rig.brakeMaterials.every(m=>m.emissiveIntensity<1));}
 const box=new THREE.Box3().setFromObject(car,true);assert(box.min.y>-.25&&box.max.y<8,style+" bounds "+box.min.y+" "+box.max.y);
 let glass=false;car.traverse(o=>{if(o.isMesh){assert(Number.isFinite(o.geometry.attributes.position.array[0]));if(o.material.name==="Thin automotive glazing")glass=true;}});
 if(cabinSpec(style))assert(glass,style+" true glazing");
 const park=new Kit();buildCarInto(park,style,paletteFor(style,2));assert(park.parts.size>4);
}
const data={streets:[{name:"Market",axis:"x",from:-320,to:320,at:0,width:70},{name:"Cross",axis:"z",from:-200,to:200,at:0,width:60},{name:"Other",axis:"x",from:-320,to:320,at:150,width:70}],buildings:Array.from({length:9},(_,i)=>({x:55+i*21,z:48,kind:"commercial"}))};
assert.equal(automobileRoutes(data,1900).length,0);
const [r]=automobileRoutes(data,1931);assert(r&&r.street==="Market");
assert(r.from-r.radius>30&&r.to+r.radius<320);
assert(automobileRoutes(data,1931,[{street:"Market"}]).every(v=>v.street!=="Market"));
assert(!carRouteClear(r,r.from,r.at-r.radius));
assert(carRouteClear(r,r.from+40,r.at-25));
let motion=createAutomobileMotion({...ovalRoute({axis:"x",at:0,from:0,to:100,radius:14,speed:1,phase:0}),cruise:16});
let previous=motion.update(0),turn=false,slow=false;
for(let t=.05;t<50;t+=.05){const p=motion.update(t);assert(p.distance>=previous.distance);assert(Math.hypot(p.x-previous.x,p.z-previous.z)<=1.0);assert(Math.abs(p.acceleration)<=5.001);if(Math.abs(p.curvature)>.02){turn=true;if(p.speed<8)slow=true;}previous=p;}
assert(turn&&slow);
assert(automobileWheelState(10,1,-2,9,.06,.5,true).angle>automobileWheelState(10,1,2,9,.06,.5,true).angle);
console.log("PASS 15 period classes; strict year availability, actual wheel pivots, true glazing, geometry bounds, road selection, parking clearance and continuous turn/braking");
