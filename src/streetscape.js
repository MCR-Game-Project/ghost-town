// Reusable foot-scale streetscape geometry and materials. Historical dates are
// supplied by the town record; this module does not infer when a town paved.
import * as THREE from "three";

const aliases = { dirt:"dirt", earth:"dirt", gravel:"gravel", brick:"brick", cobblestone:"brick", concrete:"concrete", asphalt:"asphalt", blacktop:"asphalt", tarmac:"asphalt" };
export function streetSurface(street, fallback = "dirt", year = Infinity) {
  const explicit = (street.surfaceHistory || []).filter(r => Number(r.year) <= year && aliases[String(r.surface).toLowerCase()]).sort((a,b)=>a.year-b.year).at(-1);
  return aliases[String(explicit?.surface ?? street.surface ?? "").toLowerCase()] || aliases[fallback] || "dirt";
}
export function junctionRanges(street, streets) {
  if (!street.axis) return [];
  return streets.filter(s=>s.axis && s.axis!==street.axis && s.at >= Math.min(street.from,street.to) && s.at <= Math.max(street.from,street.to)
    && street.at >= Math.min(s.from,s.to) && street.at <= Math.max(s.from,s.to))
    .map(s=>[s.at-s.width/2,s.at+s.width/2]).sort((a,b)=>a[0]-b[0]);
}
export function streetEdgeRuns(from,to,junctions,clearance=0.7) {
  const end=Math.max(from,to); let cursor=Math.min(from,to); const runs=[];
  for(const [a,b] of junctions){
    if(b+clearance<=cursor||a-clearance>=end)continue;
    if(a-clearance>cursor+.5)runs.push([cursor,a-clearance]);
    cursor=Math.max(cursor,b+clearance);
  }
  if(end>cursor+.5)runs.push([cursor,end]);
  return runs;
}
const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
export function roadGeometry(street,from,to,width,height,surface,junctions=[]) {
  const half=width/2, start=Math.min(from,to), end=Math.max(from,to);
  const breaks=[start,end];
  for(const [a,b] of junctions)for(const p of [a-8,a,b,b+8])if(p>start&&p<end)breaks.push(p);
  breaks.sort((a,b)=>a-b);
  const rows=[...new Set(breaks)];
  const xs=[-half,-half*.90,-half*.65,-half*.35,0,half*.35,half*.65,half*.90,half];
  const pos=[],uv=[],halves=[],junction=[],indices=[];
  for(const along of rows){
    const blend=junctions.reduce((v,[a,b])=>Math.min(v,clamp(Math.max(a-along,along-b,0)/8,0,1)),1);
    for(const offset of xs){
      const t=Math.abs(offset)/half;
      const crown=(surface==="dirt"||surface==="gravel" ? .035 : .025)*(1-t*t)*blend;
      const x=street.axis==="x"?along:street.at+offset,z=street.axis==="x"?street.at+offset:along;
      pos.push(x,height+crown,z);uv.push(offset,along);halves.push(half);junction.push(blend);
    }
  }
  const n=xs.length;
  for(let r=0;r<rows.length-1;r++)for(let c=0;c<n-1;c++){
    const a=r*n+c,b=a+1,d=a+n,e=d+1;
    if(street.axis==="x")indices.push(a,b,d,b,e,d); else indices.push(a,d,b,b,d,e);
  }
  const g=new THREE.BufferGeometry();
  g.setAttribute("position",new THREE.Float32BufferAttribute(pos,3));g.setAttribute("uv",new THREE.Float32BufferAttribute(uv,2));
  g.setAttribute("streetHalf",new THREE.Float32BufferAttribute(halves,1));g.setAttribute("streetJunction",new THREE.Float32BufferAttribute(junction,1));
  g.setIndex(indices);g.computeVertexNormals();return g;
}
export function streetMaterial(surface,photo) {
  const dirt=surface==="dirt"||surface==="gravel";
  const base={dirt:"#a58a66",gravel:"#9a9380",brick:"#9b7159",concrete:"#b8b3a7",asphalt:"#66686a"}[surface];
  const mat=new THREE.MeshStandardMaterial({color:base,roughness:dirt?.99:.94,metalness:0,side:THREE.DoubleSide,polygonOffset:true,polygonOffsetFactor:-1,polygonOffsetUnits:-1});
  mat.name="Street surface: "+surface;
  mat.onBeforeCompile=shader=>{
    if(photo)shader.uniforms.streetPhoto={value:photo.map};
    shader.vertexShader=shader.vertexShader.replace("#include <common>",`#include <common>
attribute float streetHalf; attribute float streetJunction;
varying vec2 vStreet; varying vec2 vStreetWorld; varying float vHalf; varying float vJunction;`)
      .replace("#include <begin_vertex>",`#include <begin_vertex>
vStreet=uv;vStreetWorld=position.xz;vHalf=streetHalf;vJunction=streetJunction;`);
    shader.fragmentShader=shader.fragmentShader.replace("#include <common>",`#include <common>
varying vec2 vStreet; varying vec2 vStreetWorld; varying float vHalf; varying float vJunction;
${photo?"uniform sampler2D streetPhoto;":""}
float stHash(vec2 q){return fract(sin(dot(q,vec2(127.1,311.7)))*43758.5453);}
float stNoise(vec2 q){vec2 i=floor(q), f=fract(q);f=f*f*(3.-2.*f);return mix(mix(stHash(i),stHash(i+vec2(1,0)),f.x),mix(stHash(i+vec2(0,1)),stHash(i+1.),f.x),f.y);}
float stLine(float d,float w){return 1.-smoothstep(w,w+.12,abs(d));}
`)
      .replace("#include <color_fragment>",`#include <color_fragment>
vec2 w=vStreetWorld;float broad=stNoise(w*.06),fine=stNoise(w*1.8),grain=stNoise(w*8.);
float across=abs(vStreet.x);float shoulder=smoothstep(.72,.99,across/max(vHalf,1.))*vJunction;
float wiggle=(stNoise(vec2(vStreet.y*.065,0.))-.5)*1.4;
float lane=min(max(vHalf*.32,3.5),10.);
float track= max(stLine(across-lane-2.2-wiggle,.40),stLine(across-max(1.,lane-2.2)-wiggle,.40))*vJunction;
float relief=grain*.024;
diffuseColor.rgb*=.84+broad*.26+fine*.09;
${photo?`float photoLum=dot(texture2D(streetPhoto,w/3.6).rgb,vec3(.2126,.7152,.0722));diffuseColor.rgb*=clamp(.68+photoLum*1.17,.68,1.32);relief+=photoLum*.027;`:""}
${dirt?`float worn=track*(.45+broad*.55);
diffuseColor.rgb*=1.-worn*.32;diffuseColor.rgb=mix(diffuseColor.rgb,diffuseColor.rgb*vec3(.83,.9,.75),shoulder*.7);
float loose=stNoise(w*3.9);diffuseColor.rgb*=1.+smoothstep(.65,.9,loose)*.19;
float damp=smoothstep(.68,.92,stNoise(vec2(vStreet.x*.23,vStreet.y*.09)))*track;
diffuseColor.rgb*=1.-damp*.28;relief-=worn*.035;`:
surface==="brick"?`vec2 p=w/vec2(.68,.33);p.x+=mod(floor(p.y),2.)*.5;vec2 joint=abs(fract(p)-.5);float seam=smoothstep(.43,.49,max(joint.x,joint.y));
diffuseColor.rgb*=.86+stHash(floor(p))*.25;diffuseColor.rgb*=1.-seam*.37;relief-=seam*.025;`:
surface==="concrete"?`vec2 slab=abs(fract(w/vec2(12.,16.))-.5);float seam=smoothstep(.494,.499,max(slab.x,slab.y));diffuseColor.rgb*=.96+stHash(floor(w/vec2(12.,16.)))*.09;diffuseColor.rgb*=1.-seam*.43;relief-=seam*.015;`:
`float repair=smoothstep(.62,.7,stNoise(w*.13));diffuseColor.rgb*=1.-repair*.12;float seam=stLine(fract(vStreet.y/38.)*38.-19.,.025)*smoothstep(.55,.7,broad);diffuseColor.rgb*=1.-seam*.19;`}
${!dirt?`diffuseColor.rgb*=1.-shoulder*.22-track*.08;relief-=shoulder*.012;`:""}
`)
      .replace("#include <normal_fragment_maps>",`#include <normal_fragment_maps>
vec3 sx=dFdx(-vViewPosition),sy=dFdy(-vViewPosition);vec3 r1=cross(sy,normal),r2=cross(normal,sx);float det=dot(sx,r1);
normal=normalize(max(abs(det),.000001)*normal-sign(det)*(dFdx(relief)*r1+dFdy(relief)*r2));`);
  };
  mat.customProgramCacheKey=()=>`streetscape-v1-${surface}-${Boolean(photo)}`;
  return mat;
}
