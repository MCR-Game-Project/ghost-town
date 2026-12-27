import * as THREE from "three";
import {townWeather} from "./weather.js";
// Shared, optional real-time detail layer. All distances are in town feet,
// not Bushnell coordinates. Never changes recorded materials, colors or dates.
export const enhancedDetail={value:1};
export function setEnhancedDetail(enabled){enhancedDetail.value=enabled?1:0;}
export const SURFACE_PROFILES=Object.freeze({
 masonry:{weather:.26,grain:.065,rough:.13,scale:7.5},
 paint:{weather:.16,grain:.038,rough:.11,scale:13.0},
 timber:{weather:.23,grain:.045,rough:.15,scale:10.0},
 bark:{weather:.38,grain:.12,rough:.16,scale:11.0},
 stone:{weather:.20,grain:.080,rough:.12,scale:8.5},
 roof:{weather:.19,grain:.055,rough:.10,scale:11.0},
 metal:{weather:.12,grain:.018,rough:.13,scale:17.0},
 pavement:{weather:.20,grain:.055,rough:.10,scale:9.0},
 leather:{weather:.11,grain:.012,rough:.09,scale:25.0},
 hide:{weather:.10,grain:.010,rough:.07,scale:22.0},
 skin:{weather:.055,grain:.0035,rough:.04,scale:54.0},
 vehicle:{weather:.13,grain:.009,rough:.12,scale:22.0},
 rubber:{weather:.17,grain:.019,rough:.10,scale:34.0},
 rail:{weather:.24,grain:.025,rough:.15,scale:14.0},
 fabric:{weather:.07,grain:.006,rough:.08,scale:42.0}
});
// Keep existing facade aging, decals, glazing, UV maps and material shaders.
// The new hook runs after the existing hook and has its own cache key.
const installed=new WeakSet();
const reliefMaps=new WeakMap();
export function registerReliefMap(colorMap,heightMap){if(colorMap&&heightMap)reliefMaps.set(colorMap,heightMap);}
export function installSurfaceRealism(mat,kind,{local=false}={}){
 const p=SURFACE_PROFILES[kind];if(!mat?.isMeshStandardMaterial||!p||installed.has(mat))return mat;
 installed.add(mat);
 const previous=mat.onBeforeCompile,cache=mat.customProgramCacheKey();
 const relief=kind==="masonry"||kind==="stone"?reliefMaps.get(mat.map):null;
 mat.userData.enhancedSurface=kind;
 mat.onBeforeCompile=function(shader,renderer){
  previous.call(this,shader,renderer);
  shader.uniforms.uTownDetail=enhancedDetail;shader.uniforms.uMaterialWet=townWeather.wet;
  if(relief)shader.uniforms.uTownRelief={value:relief};
  shader.vertexShader=shader.vertexShader.replace('#include <common>','#include <common>\nvarying vec3 vTownSurface;')
   .replace('#include <project_vertex>',`#include <project_vertex>
    ${local?'vTownSurface=position;':`vec4 tdPos=vec4(transformed,1.);
    #ifdef USE_INSTANCING
      tdPos=instanceMatrix*tdPos;
    #endif
    vTownSurface=(modelMatrix*tdPos).xyz;`}`);
  shader.fragmentShader=shader.fragmentShader.replace('#include <common>',`#include <common>
   uniform float uTownDetail,uMaterialWet;varying vec3 vTownSurface;
   float tdHash(vec3 p){p=fract(p*.1031);p+=dot(p,p.yzx+33.33);return fract((p.x+p.y)*p.z);}
   float tdNoise(vec3 p){
    vec3 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);
    return mix(mix(mix(tdHash(i),tdHash(i+vec3(1,0,0)),f.x),mix(tdHash(i+vec3(0,1,0)),tdHash(i+vec3(1,1,0)),f.x),f.y),
     mix(mix(tdHash(i+vec3(0,0,1)),tdHash(i+vec3(1,0,1)),f.x),mix(tdHash(i+vec3(0,1,1)),tdHash(i+vec3(1,1,1)),f.x),f.y),f.z);
   }
   // Filter high-frequency detail once pixels become larger than a pore or grain.
   float tdBand(vec3 p,float freq){float footprint=max(length(dFdx(p)),length(dFdy(p)))*freq;return 1.-smoothstep(.28,.85,footprint);}
   `)
   .replace('#include <color_fragment>',`#include <color_fragment>
   vec3 tdP=vTownSurface;
   ${kind==='bark'?'tdP*=vec3(2.8,.15,2.8);':''}
   float tdMask=uTownDetail;
   float tdDistance=length(vViewPosition);
   float tdBroad=0.,tdMid=0.,tdGrain=0.,tdRain=0.;
   float tdFilter=tdBand(tdP,${p.scale.toFixed(2)});
   if(tdMask>.01){
    tdBroad=tdNoise(tdP*.22+7.)-.5;
    if(tdDistance<160.)tdMid=(tdNoise(tdP*1.45+3.)-.5)*(1.-smoothstep(100.,160.,tdDistance));
    if(tdFilter>.01&&tdDistance<85.)tdGrain=(tdNoise(tdP*${p.scale.toFixed(2)})-.5)*tdFilter*(1.-smoothstep(50.,85.,tdDistance));
    if(tdDistance<210.)tdRain=smoothstep(.60,.90,tdNoise(tdP*vec3(2.1,.09,2.1)+17.))*(1.-smoothstep(130.,210.,tdDistance));
   }
   float tdGrime=tdMask>.01&&tdDistance<140.?(${kind==='vehicle'||kind==='rail'?'(1.-smoothstep(.5,3.3,tdP.y))*smoothstep(.15,.75,tdNoise(tdP*.8+8.))':local?'0.':'(1.-smoothstep(.05,2.8,tdP.y))*smoothstep(.15,.75,tdNoise(tdP*.8+8.))'}):0.;
   float tdStain=${local&&kind!=='vehicle'&&kind!=='rail'?'0.':'tdRain*.50+tdGrime*.63'};
   float tdTint=tdBroad*.72+tdMid*.48+tdGrain*.25-tdStain*.48;
   ${kind==="masonry"?"diffuseColor.rgb=mix(diffuseColor.rgb,vec3(dot(diffuseColor.rgb,vec3(.2126,.7152,.0722))),tdMask*.095);":""}
   diffuseColor.rgb*=clamp(1.+tdMask*${p.weather.toFixed(3)}*tdTint,.72,1.18);
   diffuseColor.rgb=mix(diffuseColor.rgb,diffuseColor.rgb*vec3(.86,.91,.96),tdMask*tdGrime*${p.weather.toFixed(3)}*.65);
   ${kind==='vehicle'||kind==='rail'?'diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.27,.22,.16),tdMask*tdGrime*.12);':''}
   // Large-scale directional weathering prevents a source tile repeating
   // identically across a whole facade. Mineral deposits are sparse, not a
   // uniform grime overlay, and never obscure a sign or recorded color.
   float tdPatina=0.;
   ${!local&&["masonry","stone","timber","paint"].includes(kind)?`if(tdMask>.01){
    float streak=tdRain*smoothstep(.12,.72,tdNoise(tdP*.12+23.));
    float mineral=smoothstep(.66,.88,tdNoise(tdP*vec3(.58,.18,.58)+4.))*streak;
    tdPatina=streak*.62+tdGrime*.38;
    diffuseColor.rgb*=1.-tdMask*tdPatina*.17;
    ${kind==="masonry"||kind==="stone"?"diffuseColor.rgb=mix(diffuseColor.rgb,diffuseColor.rgb*.65+vec3(.24,.22,.19),mineral*.27*tdMask);":""}
    diffuseColor.rgb*=1.-uMaterialWet*tdMask*(.07+tdPatina*.12);
   }`:""}
   float tdHeight=(tdGrain+tdMid*.22)*${p.grain.toFixed(4)}*tdMask;`)
   .replace('#include <roughnessmap_fragment>',`#include <roughnessmap_fragment>
   roughnessFactor=clamp(roughnessFactor+tdMask*${p.rough.toFixed(3)}*(tdMid+tdStain*.45),.07,1.);
   ${!local&&["masonry","stone","timber","paint"].includes(kind)?"roughnessFactor=mix(roughnessFactor,max(.32,roughnessFactor*.72),uMaterialWet*tdMask*.55);":""}
   ${kind==="vehicle"?"roughnessFactor=clamp(roughnessFactor+tdMask*tdGrime*.10-uMaterialWet*tdMask*.05,.08,1.);":""}`)
   .replace('#include <normal_fragment_maps>',`#include <normal_fragment_maps>
   vec3 tdx=dFdx(-vViewPosition),tdy=dFdy(-vViewPosition);
   vec3 tdr1=cross(tdy,normal),tdr2=cross(normal,tdx);float tdDet=dot(tdx,tdr1);
   if(abs(tdDet)>1e-7){normal=normalize(abs(tdDet)*normal-sign(tdDet)*(dFdx(tdHeight)*tdr1+dFdy(tdHeight)*tdr2));}`);
  if(kind==='skin')shader.fragmentShader=shader.fragmentShader.replace('#include <opaque_fragment>',`
   float tdSkinEdge=pow(1.-abs(dot(normalize(normal),normalize(vViewPosition))),2.);
   outgoingLight+=diffuseColor.rgb*vec3(.12,.049,.027)*tdSkinEdge*uTownDetail;
   #include <opaque_fragment>`);
  if(relief){
   shader.fragmentShader=shader.fragmentShader.replace('#include <common>',`#include <common>
    uniform sampler2D uTownRelief;
    vec2 tdReliefUV(vec2 uv,vec3 surface,vec3 n,vec3 viewDir,float strength){
     vec3 dp1=dFdx(surface),dp2=dFdy(surface);vec2 du1=dFdx(uv),du2=dFdy(uv);
     if(strength<.01||length(surface)>38.)return uv;
     float det=du1.x*du2.y-du1.y*du2.x;
     if(abs(det)<1e-8)return uv;
     vec3 tangent=normalize((dp1*du2.y-dp2*du1.y)*sign(det));
     vec3 bitangent=normalize((dp2*du1.x-dp1*du2.x)*sign(det));
     float incidence=max(.30,abs(dot(n,viewDir)));
     float fade=1.-smoothstep(9.,38.,length(surface));
     vec2 shift=clamp(vec2(dot(tangent,viewDir),dot(bitangent,viewDir))*.028/incidence,vec2(-.045),vec2(.045))*fade*strength;
     float a=texture2D(uTownRelief,uv).r;
     vec2 offset=shift*(.5-a);
     // Two refinements sample the original relief, always bounded to the
     // mortar/brick scale. At a distance there is no texture swimming.
     float b=texture2D(uTownRelief,uv+offset).r;
     offset=shift*(.5- mix(a,b,.7));
     return uv+offset;
    }`)
    .replace('#include <map_fragment>',`#ifdef USE_MAP
       vec2 tdShiftedUV=vMapUv;
       #ifndef FLAT_SHADED
       tdShiftedUV=tdReliefUV(vMapUv,-vViewPosition,normalize(vNormal),normalize(vViewPosition),uTownDetail);
       #endif
       ${THREE.ShaderChunk.map_fragment.replaceAll('vMapUv','tdShiftedUV')}
     #endif`)
    .replace('#include <roughnessmap_fragment>',`${THREE.ShaderChunk.roughnessmap_fragment.replaceAll('vRoughnessMapUv','(vRoughnessMapUv+tdShiftedUV-vMapUv)')}`)
    .replace('#include <normal_fragment_maps>',`#ifdef USE_MAP
      vec2 tdNormalOffset=tdShiftedUV-vMapUv;
     #else
      vec2 tdNormalOffset=vec2(0.);
     #endif
     ${THREE.ShaderChunk.normal_fragment_maps.replaceAll('vNormalMapUv','(vNormalMapUv+tdNormalOffset)')}`);
   // Color, roughness and normal maps share the original UV scale.
  }
 };
 mat.customProgramCacheKey=()=>cache+'|town-realism-51-'+kind+'-'+local+'-'+Boolean(relief);
 return mat;
}
