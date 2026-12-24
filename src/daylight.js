// Shared daylight and stable shadow frustum, in world feet (east +X, south +Z).
// Presets are illustrative lighting conditions, not astronomical date claims.
import * as THREE from "three";
export const DAYLIGHT_PRESETS=Object.freeze({
 morning:{label:"Morning",direction:[.76,.44,.47],sun:0xffdeb0,intensity:2.9,sky:0xd8e8ff,ground:0x9c896b,ambient:.74,env:.52,exposure:1.04,skyTop:0x6ea5d8,horizon:0xf0d6bc,cloud:0xf6e8db,cloudiness:.25},
 noon:{label:"Midday",direction:[.06,.91,.40],sun:0xfff2d9,intensity:3.05,sky:0xdcecff,ground:0xa19a7f,ambient:.82,env:.56,exposure:1.02,skyTop:0x508bc8,horizon:0xd7e6ed,cloud:0xf4f4ed,cloudiness:.18},
 afternoon:{label:"Late afternoon",direction:[-.79,.48,.38],sun:0xffe1b5,intensity:2.85,sky:0xdceaff,ground:0x95866e,ambient:.70,env:.50,exposure:1.05,skyTop:0x659bd0,horizon:0xf0d7b7,cloud:0xffebd6,cloudiness:.30},
 overcast:{label:"Overcast",direction:[-.35,.80,.48],sun:0xe5edf6,intensity:.45,sky:0xe2e8ed,ground:0xa9a59a,ambient:1.25,env:.78,exposure:1.07,skyTop:0xa8b7c4,horizon:0xd2d8dc,cloud:0xdce1e5,cloudiness:.92}
});
export function shadowProfile(quality="balanced",altitude=5.55,study=false,maxTextureSize=4096){
 const q=quality==="cinema"?{size:4096,half:100}:quality==="fast"?{size:1024,half:165}:{size:2048,half:132};
 const half=study?45:altitude>24?Math.max(q.half,Math.ceil(altitude*1.45/20)*20):q.half;
 return {half,size:Math.max(256,Math.min(q.size,maxTextureSize)),near:5,far:Math.max(900,half*3+400),bias:-.000025,normalBias:study?.014:quality==="cinema"?.020:.038};
}
// Snap the light-space x/y of the ground-focused target to a shadow texel
// while preserving distance along the light. Small camera motion no longer
// makes all the shadows crawl across brick and wood.
export function snapShadowTarget(center,direction,half,size,out=new THREE.Vector3()){
 const d=new THREE.Vector3(...(Array.isArray(direction)?direction:[direction.x,direction.y,direction.z])).normalize();
 const right=new THREE.Vector3().crossVectors(new THREE.Vector3(0,1,0),d);
 if(right.lengthSq()<1e-8)right.set(1,0,0);else right.normalize();
 const up=new THREE.Vector3().crossVectors(d,right).normalize(),s=2*half/size;
 const snap=v=>Math.round(v/s)*s;
 return out.copy(right).multiplyScalar(snap(center.dot(right))).addScaledVector(up,snap(center.dot(up))).addScaledVector(d,center.dot(d));
}
export function createDaylightRig(scene,renderer,{study=false,quality="balanced"}={}){
 const hemi=new THREE.HemisphereLight(0xffffff,0x8c806d,1);
 const sun=new THREE.DirectionalLight(0xffffff,3);sun.castShadow=true;
 scene.add(hemi,sun,sun.target);
 const direction=new THREE.Vector3(),center=new THREE.Vector3(),focus=new THREE.Vector3(),forward=new THREE.Vector3();
 let key="afternoon",q=quality,profile=null,legacy=false;
 function updateSettings(altitude){
  const next=shadowProfile(q,altitude,study,renderer.capabilities.maxTextureSize);
  if(legacy){next.half=study?45:170;next.size=Math.min(1024,renderer.capabilities.maxTextureSize);next.normalBias=.04;next.bias=-.00017;}
  if(!profile||next.size!==profile.size){if(sun.shadow.map){sun.shadow.map.dispose();sun.shadow.map=null;}sun.shadow.mapSize.set(next.size,next.size);}
  if(!profile||Object.keys(next).some(k=>next[k]!==profile[k])){
   Object.assign(sun.shadow.camera,{left:-next.half,right:next.half,top:next.half,bottom:-next.half,near:next.near,far:next.far});sun.shadow.camera.updateProjectionMatrix();
   sun.shadow.bias=next.bias;sun.shadow.normalBias=next.normalBias;sun.shadow.needsUpdate=true;profile=next;
  }
 }
 function setPreset(value,{baseline=false}={}){
  key=Object.hasOwn(DAYLIGHT_PRESETS,value)?value:"afternoon";legacy=baseline;
  const p=DAYLIGHT_PRESETS[key];direction.set(...p.direction).normalize();
  if(renderer.shadowMap)renderer.shadowMap.type=baseline?THREE.PCFSoftShadowMap:THREE.PCFShadowMap;
  sun.shadow.radius=baseline?1:key==="overcast"?4.0:key==="noon"?1.65:2.8;
  if(baseline){direction.set(-40,70,55).normalize();sun.color.set(0xffe7c9);sun.intensity=2.8;hemi.color.set(0xe6f1ff);hemi.groundColor.set(0xa39b88);hemi.intensity=1.55;scene.environmentIntensity=.65;renderer.toneMappingExposure=1;}
  else{sun.color.set(p.sun);sun.intensity=p.intensity;hemi.color.set(p.sky);hemi.groundColor.set(p.ground);hemi.intensity=p.ambient;scene.environmentIntensity=p.env;renderer.toneMappingExposure=p.exposure;}
  sun.shadow.needsUpdate=true;
 }
 function setQuality(value){q=value;profile=null;sun.shadow.needsUpdate=true;}
 function position(camera,altitude=5.55,studyTarget=null){
  updateSettings(altitude);
  if(studyTarget)center.copy(studyTarget);else{
   camera.getWorldDirection(forward);forward.y=0;if(forward.lengthSq()>.001)forward.normalize();
   center.set(camera.position.x,0,camera.position.z).addScaledVector(forward,altitude>24?0:profile.half*.24);
  }
  snapShadowTarget(center,direction,profile.half,profile.size,focus);
  sun.target.position.copy(focus);sun.position.copy(focus).addScaledVector(direction,Math.max(390,profile.half*1.4));sun.target.updateMatrixWorld();sun.updateMatrixWorld();
 }
 setPreset(key);return {sun,hemi,direction,setPreset,setQuality,position,get preset(){return key;},get profile(){return profile;}};
}
// Procedural sky, also used to build a low-resolution environment reflection map.
// It follows the same sun vector as the shadow light (except diffuse cloud cover).
export function createDaylightSky(){
 const uniforms={sunDirection:{value:new THREE.Vector3()},skyTop:{value:new THREE.Color()},horizon:{value:new THREE.Color()},cloud:{value:new THREE.Color()},coverage:{value:.3}};
 const material=new THREE.ShaderMaterial({side:THREE.BackSide,depthWrite:false,toneMapped:true,uniforms,vertexShader:`
 varying vec3 vDirection;void main(){vDirection=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}
 `,fragmentShader:`
 varying vec3 vDirection;uniform vec3 sunDirection,skyTop,horizon,cloud;uniform float coverage;
 float hash(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
 float noise(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+vec2(1,1)),f.x),f.y);}
 void main(){vec3 d=normalize(vDirection);float h=max(d.y,0.);vec3 col=mix(horizon,skyTop,pow(h,.62));vec2 p=d.xz/(.35+h)*3.2;float n=noise(p)*.55+noise(p*2.2)*.28+noise(p*4.8)*.17;
 float mask=smoothstep(.80-coverage*.78,.96-coverage*.66,n)*smoothstep(.015,.19,h);col=mix(col,cloud,mask*.87);
 float dt=max(dot(d,sunDirection),0.);col+=vec3(1.,.72,.37)*(pow(dt,18.)*.10+pow(dt,350.)*.95)*(1.-coverage)* (1.-mask);
 gl_FragColor=vec4(col,1.);
 #include <tonemapping_fragment>
 #include <colorspace_fragment>
 }`});
 const sky=new THREE.Mesh(new THREE.SphereGeometry(4000,32,20),material);
 sky.frustumCulled=false;sky.renderOrder=-1000;
 function setPreset(key){const p=DAYLIGHT_PRESETS[key]||DAYLIGHT_PRESETS.afternoon;uniforms.sunDirection.value.set(...p.direction).normalize();uniforms.skyTop.value.set(p.skyTop);uniforms.horizon.value.set(p.horizon);uniforms.cloud.value.set(p.cloud);uniforms.coverage.value=p.cloudiness;}
 setPreset("afternoon");
 return {sky,material,setPreset};
}
