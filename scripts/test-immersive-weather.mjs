import assert from "node:assert/strict";
import * as THREE from "three";
import {WEATHER_PRESETS,townWeather,setWeather,rainBudget,createRainField} from "../src/weather.js";
import {streetMaterial,streetSurface} from "../src/streetscape.js";
import {disposeObjects} from "../src/dispose-town.js";
for(const weather of Object.keys(WEATHER_PRESETS)){
 const p=setWeather(weather);assert.equal(townWeather.wet.value,p.wet);assert.equal(townWeather.rain.value,p.rain);
}
assert.equal(setWeather("bad"),WEATHER_PRESETS.dry);
const scene=new THREE.Scene(),camera=new THREE.PerspectiveCamera();
camera.position.set(770,5.55,-220);const rain=createRainField(scene);
rain.update(camera,.05,"cinema",5.55);assert(!rain.mesh.visible);
setWeather("rain");rain.update(camera,.05,"cinema",5.55);assert(rain.mesh.visible);
assert.equal(rain.mesh.geometry.drawRange.count,2*rainBudget("cinema",5.55));
const a=rain.mesh.geometry.attributes.position.array, initial=a.slice(0,6);assert(a.every(Number.isFinite));assert(a[1]>=.12&&a[4]>a[1]);assert(Math.abs(a[0]-camera.position.x)<=46);
rain.update(camera,.025,"balanced",5.55);assert.notDeepEqual(a.slice(0,6),initial);
assert.equal(rain.mesh.geometry.drawRange.count,1240);
camera.position.set(-1000,5.55,1500);rain.update(camera,.05,"fast",5.55);assert(Math.abs(a[0]-camera.position.x)<=46);assert(Math.abs(a[2]-camera.position.z)<=46);
rain.update(camera,.05,"cinema",50);assert(!rain.mesh.visible);
rain.update(camera,.05,"cinema",5.55,true);assert(!rain.mesh.visible);
rain.dispose();assert.equal(scene.children.length,0);
for(const surface of ["dirt","gravel","brick","concrete","asphalt"]){
 const mat=streetMaterial(surface,null);const shader={uniforms:{},vertexShader:THREE.ShaderLib.standard.vertexShader,fragmentShader:THREE.ShaderLib.standard.fragmentShader};
 mat.onBeforeCompile(shader);assert.equal(shader.uniforms.uRoadWet,townWeather.wet);
 assert(shader.fragmentShader.includes("roughnessFactor=mix(roughnessFactor,.105"));
 assert(shader.fragmentShader.includes("relief+=ripple"));assert(shader.fragmentShader.includes("float pool="));
 setWeather("dry");assert.equal(shader.uniforms.uRoadWet.value,0);setWeather("rain");assert.equal(shader.uniforms.uRoadWet.value,1);
 assert.equal(streetSurface({surface}, "asphalt", 1900),surface);
 mat.dispose();
}
const obj=new THREE.Mesh(new THREE.BoxGeometry(1,1,1),new THREE.MeshStandardMaterial());obj.customDepthMaterial=new THREE.MeshDepthMaterial();
let disposed=false;obj.customDepthMaterial.addEventListener("dispose",()=>disposed=true);disposeObjects([obj]);assert(disposed);
setWeather("dry");
console.log("PASS shared weather presets, moving world-space drops, altitude/reduced-motion guards, surface-specific wet shaders, historic surface preservation, and shadow material disposal");
