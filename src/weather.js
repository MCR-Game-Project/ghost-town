// Optional illustrative weather, entirely independent of historical town data.
// World units are feet. Shared uniforms avoid rebuilding geometry when weather changes.
import * as THREE from "three";
export const WEATHER_PRESETS=Object.freeze({
 dry:Object.freeze({wet:0,rain:0,wind:.36,fog:0}),
 damp:Object.freeze({wet:.82,rain:0,wind:.52,fog:.00012}),
 rain:Object.freeze({wet:1,rain:1,wind:.85,fog:.00096})
});
export const townWeather={wet:{value:0},rain:{value:0},wind:{value:.36},time:{value:0}};
export function setWeather(key){
 const p=WEATHER_PRESETS[key]||WEATHER_PRESETS.dry;
 townWeather.wet.value=p.wet;townWeather.rain.value=p.rain;townWeather.wind.value=p.wind;
 return p;
}
export function rainBudget(quality,altitude,reduced=false){
 if(reduced||altitude>12)return 0;
 return quality==="cinema"?1050:quality==="balanced"?620:250;
}
const wrap=(v,min,span)=>min+((v-min)%span+span)%span;
function rng(seed){return ()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296;};}
export function createRainField(scene){
 const max=1050,random=rng(50917),drops=Array.from({length:max},()=>({x:random()*92-46,y:random()*37,z:random()*92-46,speed:25+random()*15,length:.37+random()*.58}));
 const positions=new Float32Array(max*6),geometry=new THREE.BufferGeometry();
 geometry.setAttribute("position",new THREE.BufferAttribute(positions,3).setUsage(THREE.DynamicDrawUsage));
 const material=new THREE.LineBasicMaterial({color:0xc5d9e2,transparent:true,opacity:.26,depthWrite:false,depthTest:true,fog:true,blending:THREE.NormalBlending});
 const mesh=new THREE.LineSegments(geometry,material);mesh.name="World-space light rain";mesh.frustumCulled=false;mesh.visible=false;mesh.renderOrder=15;scene.add(mesh);
 let initialized=false;
 function update(camera,dt,quality,altitude,reduced=false){
  const count=townWeather.rain.value>.01?rainBudget(quality,altitude,reduced):0;
  mesh.visible=count>0;if(!count){initialized=false;return;}
  const cx=camera.position.x,cz=camera.position.z;
  const span=92,lower=.12,upper=37;
  if(!initialized){for(const d of drops){d.x=cx+random()*span-span/2;d.z=cz+random()*span-span/2;d.y=lower+random()*(upper-lower);}initialized=true;}
  const step=Math.min(.1,Math.max(0,dt)),wind=townWeather.wind.value;
  for(let i=0;i<count;i++){
   const d=drops[i];d.x=wrap(d.x+step*wind*3.5,cx-span/2,span);d.z=wrap(d.z+step*wind*1.2,cz-span/2,span);
   d.y-=step*d.speed;if(d.y<lower){d.y=upper-(lower-d.y);d.x=cx+random()*span-span/2;d.z=cz+random()*span-span/2;}
   const j=i*6;positions[j]=d.x;positions[j+1]=d.y;positions[j+2]=d.z;
   positions[j+3]=d.x-wind*.065;positions[j+4]=d.y+d.length;positions[j+5]=d.z-wind*.025;
  }
  geometry.setDrawRange(0,count*2);geometry.attributes.position.needsUpdate=true;
 }
 return {mesh,update,dispose(){scene.remove(mesh);geometry.dispose();material.dispose();}};
}
