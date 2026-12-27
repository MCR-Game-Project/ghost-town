import assert from "node:assert/strict";
import * as THREE from "three";
import {neutralizeAlbedo,architecturalRelief} from "../src/surface-relief.js";
import {facialPigment,makeHeadGeo,makeIrisesGeo} from "../src/people-geo.js";
import {paintResponse,automobilePaint} from "../src/vehicles.js";
import {automobileGlass} from "../src/automobile-cabin.js";
import {installSurfaceRealism} from "../src/material-realism.js";
import {townWeather,setWeather} from "../src/weather.js";
const w=96,h=96,pix=new Uint8ClampedArray(w*h*4);
for(let y=0;y<h;y++)for(let x=0;x<w;x++){
 const i=(y*w+x)*4,light=70+x*.86,grain=(x%6===0||y%12===0)?-22:9;
 pix.set([light+grain+35,light+grain+3,light+grain-9,255],i);
}
const out=neutralizeAlbedo(pix,w,h,"brick");
assert.equal(out.length,pix.length);assert.notDeepEqual(out,pix);
const contrast=(p)=>p[(40*w+91)*4]-p[(40*w+7)*4];assert(Math.abs(contrast(out))<Math.abs(contrast(pix)));
assert(out[(40*w+7)*4]>out[(40*w+6)*4],"small-scale grain retained");
assert.deepEqual(neutralizeAlbedo(pix,w,h,"display"),pix);
assert(out.every(Number.isFinite));assert(architecturalRelief(out,w,h,"brick").height.every(Number.isFinite));
const cheek=facialPigment(.46,-.075,.8),back=facialPigment(.46,-.075,-.8);
assert(cheek[0]>cheek[1]);assert.deepEqual(back,[1,1,1]);
for(const g of [makeHeadGeo("hi"),makeHeadGeo("lo"),makeIrisesGeo("hi")]){
 for(const k of ["position","normal","color"])assert(g.attributes[k].array.every(Number.isFinite),k);
 assert(g.attributes.color.array.every(v=>v>=0&&v<=1.1));g.dispose();
}
const enamel=paintResponse(.43,.15),lacquer=paintResponse(.24,.25);
assert(lacquer.clearcoat>enamel.clearcoat);assert(enamel.metalness<.10&&lacquer.metalness<.10);
assert.equal(lacquer.ior,1.47);assert(lacquer.clearcoatRoughness<enamel.clearcoatRoughness);
const car=automobilePaint("#345678",.24,.25);assert.equal(car.metalness,lacquer.metalness);assert.equal(automobileGlass().metalness,0);
for(const kind of ["masonry","stone","timber","paint","metal","skin","vehicle"]){
 const mat=installSurfaceRealism(new THREE.MeshStandardMaterial(),kind,{local:kind==="skin"||kind==="vehicle"});
 const shader={uniforms:{},vertexShader:THREE.ShaderLib.standard.vertexShader,fragmentShader:THREE.ShaderLib.standard.fragmentShader};
 mat.onBeforeCompile(shader,{});assert.equal(shader.uniforms.uMaterialWet,townWeather.wet);
 assert(shader.fragmentShader.includes("float tdPatina"));setWeather("rain");assert.equal(shader.uniforms.uMaterialWet.value,1);setWeather("dry");assert.equal(shader.uniforms.uMaterialWet.value,0);
}
console.log("PASS generated atlas de-lighting and retained grain; anatomical pigment, eyes and finite normal geometry; dielectric period automotive paint, chrome/skin/masonry response, and wetness uniform");
