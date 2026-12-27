import * as THREE from "three";
import {townWeather} from "./weather.js";
const enhancedDetail={value:1};
import {keepTexture} from "./dispose-town.js";

let foliageTexture;
function random(seed) {return ()=>{seed=(Math.imul(1664525,seed)+1013904223)>>>0;return seed/4294967296;};}
function leafMap() {
  if(foliageTexture)return foliageTexture;
  const c=document.createElement("canvas");c.width=c.height=512;
  const g=c.getContext("2d"),r=random(8823);
  // Photographic-style cutout: overlapping individual leaves on several branching stems.
  for(let i=0;i<13;i++){
    const a=i*2.39996, length=82+r()*135, x=256+Math.cos(a)*length, y=256+Math.sin(a)*length;
    g.strokeStyle="#574a30";g.lineWidth=1.3+r()*1.5;
    g.beginPath();g.moveTo(256,280);g.quadraticCurveTo(256+Math.cos(a)*70,256+Math.sin(a)*70,x,y);g.stroke();
  }
  for(let i=0;i<560;i++){
    const a=r()*Math.PI*2,rad=Math.pow(r(),.6), px=256+Math.cos(a)*222*rad,py=250+Math.sin(a)*218*rad;
    if(r()<Math.max(0,(rad-.75)*.8))continue;
    const len=7+r()*15,width=len*(.44+r()*.28),angle=a+(r()-.5)*2.8;
    g.save();g.translate(px,py);g.rotate(angle);
    const lum=33+r()*23,hue=84+r()*29;
    const grad=g.createLinearGradient(-width,0,width,0);
    grad.addColorStop(0,`hsl(${hue},35%,${lum*.7}%)`);grad.addColorStop(.46,`hsl(${hue},42%,${lum}%)`);grad.addColorStop(1,`hsl(${hue+5},34%,${lum*.83}%)`);
    g.fillStyle=grad;g.beginPath();g.moveTo(0,-len);g.bezierCurveTo(width,-len*.5,width,len*.55,0,len);g.bezierCurveTo(-width,len*.55,-width,-len*.5,0,-len);g.fill();
    g.strokeStyle="rgba(205,213,136,.19)";g.lineWidth=.65;g.beginPath();g.moveTo(0,-len*.72);g.lineTo(0,len*.80);g.stroke();g.restore();
  }
  foliageTexture=new THREE.CanvasTexture(c);foliageTexture.colorSpace=THREE.SRGBColorSpace;foliageTexture.anisotropy=8;keepTexture(foliageTexture);return foliageTexture;
}
export function addNaturalTrees(trees,scene,trunkMaterial,pioneer,colliders){
  if(!trees.length)return;
  const mat=new THREE.MeshStandardMaterial({map:leafMap(),color:0xffffff,roughness:.88,metalness:0,alphaTest:.43,side:THREE.DoubleSide});
  // Move only leaf sprays, not heavy trunk or branches. Apply identical
  // displacement to the depth/shadow pass to avoid floating shadows.
  const leafWind=shader=>{
   shader.uniforms.uLeafTime=townWeather.time;shader.uniforms.uLeafWind=townWeather.wind;shader.uniforms.uLeafDetail=enhancedDetail;
   shader.vertexShader=shader.vertexShader.replace("#include <common>",`#include <common>
uniform float uLeafTime,uLeafWind,uLeafDetail;
`).replace("#include <begin_vertex>",`#include <begin_vertex>
#ifdef USE_INSTANCING
 vec3 leafOrigin=instanceMatrix[3].xyz;
 float gust=sin(uLeafTime*1.3+leafOrigin.x*.061+leafOrigin.z*.039);
 float flutter=sin(uLeafTime*3.7+leafOrigin.x*.23+leafOrigin.z*.17);
 transformed.x+=(gust*.020+flutter*.009)*uLeafWind*uLeafDetail;
 transformed.y+=sin(uLeafTime*1.8+leafOrigin.z*.19)*.016*uLeafWind*uLeafDetail;
 transformed.z+=sin(uLeafTime*2.5+leafOrigin.x*.11)*position.y*.035*uLeafWind*uLeafDetail;
#endif
`);
  };
  mat.onBeforeCompile=shader=>{
   leafWind(shader);
   shader.fragmentShader=shader.fragmentShader.replace("#include <opaque_fragment>",`float leafBack=clamp(1.-abs(dot(normalize(normal),normalize(vViewPosition))),0.,1.);outgoingLight+=diffuseColor.rgb*vec3(.15,.21,.075)*(.30+leafBack*.7); #include <opaque_fragment>`.replace(" #include","\n#include"));
  };
  mat.customProgramCacheKey=()=>"town-leaf-thin-surface-wind-50";
  const close=trees.filter(t=>Math.abs(t.x)<1300&&Math.abs(t.z)<1200);
  const distant=trees.filter(t=>!close.includes(t));
  const cardMesh=new THREE.InstancedMesh(new THREE.PlaneGeometry(1,1),mat,close.length*(pioneer?24:65)+distant.length*19);
  const leafDepth=new THREE.MeshDepthMaterial({depthPacking:THREE.RGBADepthPacking,map:mat.map,alphaTest:mat.alphaTest,side:THREE.DoubleSide});
  leafDepth.onBeforeCompile=leafWind;leafDepth.customProgramCacheKey=()=>"town-leaf-depth-wind-50";
  cardMesh.customDepthMaterial=leafDepth;
  const trunkMesh=new THREE.InstancedMesh(new THREE.CylinderGeometry(.32,.62,1,11),trunkMaterial,trees.length);
  const branchMesh=new THREE.InstancedMesh(new THREE.CylinderGeometry(.09,.30,1,7),trunkMaterial,trees.length*(pioneer?3:5));
  const dummy=new THREE.Object3D(), up=new THREE.Vector3(0,1,0), color=new THREE.Color(), dir=new THREE.Vector3();
  const r=random(94611);
  let ci=0,bi=0;
  trees.forEach((t,i)=>{
    const s=t.scale||1,far=!close.includes(t);
    let radius=(pioneer?3.5:8.2)*s, h=(pioneer?8.4:17)*s;
    for(const b of colliders){
      const dx=Math.max(b.minX-t.x,0,t.x-b.maxX),dz=Math.max(b.minZ-t.z,0,t.z-b.maxZ);
      const gap=Math.hypot(dx,dz);
      if(gap<radius+1.2)radius=Math.max(2.3,gap*.76);
    }
    const trunkH=h*.79;
    dummy.position.set(t.x,trunkH/2-.11,t.z);
    dummy.rotation.set(0,r()*6.28,0);dummy.scale.set(s*(pioneer?.65:1.05),trunkH,s*(pioneer?.65:1.05));dummy.updateMatrix();
    trunkMesh.setMatrixAt(i,dummy.matrix);
    const branches=pioneer?3:5;
    const spin=r()*Math.PI*2;
    for(let j=0;j<branches;j++){
      const a=spin+j*2.39996, start=new THREE.Vector3(t.x,h*(.37+j*.045),t.z),end=new THREE.Vector3(t.x+Math.cos(a)*radius*.73,h*(.76+r()*.25),t.z+Math.sin(a)*radius*.73);
      dir.copy(end).sub(start);const len=dir.length();dummy.position.copy(start).add(end).multiplyScalar(.5);dummy.quaternion.setFromUnitVectors(up,dir.normalize());dummy.scale.set(s*.85,len,s*.85);dummy.updateMatrix();branchMesh.setMatrixAt(bi++,dummy.matrix);
    }
    const count=far?19:pioneer?24:65;
    // The distribution follows a crown ellipse, not solid balls. Crossed cards are in true 3D.
    for(let j=0;j<count;j++){
      const a=r()*6.283, elev=r()*2-1, radial=Math.pow(r(),.42), ring=Math.sqrt(1-elev*elev)*radial;
      dummy.position.set(t.x+Math.cos(a)*ring*radius,h*.79+elev*h*.27*radial,t.z+Math.sin(a)*ring*radius*.88);
      const size=radius*(far?.94:.65+r()*.24);
      dummy.rotation.set((r()-.5)*2.15,r()*6.283,(r()-.5)*1.2);dummy.scale.set(size,size*(.86+r()*.26),1);dummy.updateMatrix();
      cardMesh.setMatrixAt(ci,dummy.matrix);
      color.setHSL(.22+r()*.035,.20+r()*.15,.59+r()*.18);color.lerp(new THREE.Color(1,1,1),.65);cardMesh.setColorAt(ci++,color);
    }
  });
  cardMesh.count=ci;branchMesh.count=bi;
  for(const mesh of [trunkMesh,branchMesh,cardMesh]){mesh.castShadow=true;mesh.receiveShadow=true;scene.add(mesh);}
}
// Low-cost grounding under building facades. Alpha fades away from the footprint;
// because every quad is below boardwalks and occupied interiors it cannot cover windows or props.
export function addFoundationShadows(colliders,scene){
 const geo=new THREE.PlaneGeometry(1,1);
 const mat=new THREE.ShaderMaterial({transparent:true,depthWrite:false,polygonOffset:true,polygonOffsetFactor:-1,uniforms:{},vertexShader:`
 varying vec2 vUv;varying vec2 vSize;void main(){vUv=uv;vSize=vec2(length(instanceMatrix[0].xyz),length(instanceMatrix[1].xyz));gl_Position=projectionMatrix*modelViewMatrix*instanceMatrix*vec4(position,1.);}
 `,fragmentShader:`
 varying vec2 vUv;varying vec2 vSize;void main(){vec2 q=abs(vUv-.5)*vSize-(vSize*.5-2.5);float outside=length(max(q,0.));float a=(1.-smoothstep(0.,2.5,outside))*.21;gl_FragColor=vec4(.09,.065,.043,a);}
 `});
 const mesh=new THREE.InstancedMesh(geo,mat,colliders.length),d=new THREE.Object3D();
 colliders.forEach((b,i)=>{d.position.set((b.minX+b.maxX)/2,.035,(b.minZ+b.maxZ)/2);d.rotation.set(-Math.PI/2,0,0);d.scale.set(b.maxX-b.minX+5,b.maxZ-b.minZ+5,1);d.updateMatrix();mesh.setMatrixAt(i,d.matrix);});
 mesh.renderOrder=1;scene.add(mesh);
}
