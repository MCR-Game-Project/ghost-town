import assert from "node:assert/strict";
import * as THREE from "three";
import {DAYLIGHT_PRESETS,shadowProfile,snapShadowTarget,createDaylightRig,createDaylightSky} from "../src/daylight.js";
import {contactSettings,createContactLighting} from "../src/contact-lighting.js";
for(const [key,p] of Object.entries(DAYLIGHT_PRESETS)){assert(p.direction[1]>0,key);assert(p.direction[2]>0,key+" sun south of zenith");assert(Object.values(p).every(v=>v!=null));}
const high=shadowProfile("cinema",5.55,false,8192),balanced=shadowProfile("balanced"),fast=shadowProfile("fast");
assert(high.size>balanced.size&&balanced.size>fast.size);assert(high.half<balanced.half);assert(shadowProfile("balanced",210).half>balanced.half);assert.equal(shadowProfile("cinema",5,false,1024).size,1024);
const d=new THREE.Vector3(...DAYLIGHT_PRESETS.afternoon.direction).normalize(),right=new THREE.Vector3().crossVectors(new THREE.Vector3(0,1,0),d).normalize();
const a=new THREE.Vector3(0,0,0),b=right.clone().multiplyScalar(.2*2*high.half/high.size);
const s1=snapShadowTarget(a,d,high.half,high.size),s2=snapShadowTarget(b,d,high.half,high.size);
assert(s1.distanceTo(s2)<1e-6,"tiny transverse camera movement stays on the same texel");
const c=right.clone().multiplyScalar(1.1*2*high.half/high.size);
assert(snapShadowTarget(c,d,high.half,high.size).distanceTo(s1)>0);
const scene=new THREE.Scene(),renderer={capabilities:{maxTextureSize:4096},toneMappingExposure:1};
const rig=createDaylightRig(scene,renderer);const cam=new THREE.PerspectiveCamera(56,1,.25,10000);cam.position.set(100,5.55,-20);cam.lookAt(110,5.55,-100);
for(const key of Object.keys(DAYLIGHT_PRESETS)){rig.setPreset(key);rig.position(cam);const sun=rig.sun;assert(sun.position.y>sun.target.position.y);assert(sun.shadow.camera.left<0);assert(Number.isFinite(sun.shadow.camera.far));}
rig.setQuality("cinema");rig.position(cam);assert.equal(rig.sun.shadow.mapSize.x,4096);
assert.equal(contactSettings("fast").enabled,false);assert.equal(contactSettings("cinema",61).enabled,false);assert(contactSettings("cinema").samples>contactSettings("balanced").samples);
const atmosphere=createDaylightSky();atmosphere.setPreset("overcast");assert.equal(atmosphere.material.uniforms.coverage.value,DAYLIGHT_PRESETS.overcast.cloudiness);
let renders=0;const unsupported={capabilities:{isWebGL2:false},extensions:{has:()=>false},render(){renders++}};
const contact=createContactLighting(unsupported);assert(!contact.supported);contact.render(scene,cam);assert.equal(renders,1);contact.dispose();
console.log("PASS portable daylight, stable shadow texel bounds, quality/altitude adaptation, preset orientation, screen-space fallback");
