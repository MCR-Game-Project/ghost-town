// Soft, procedurally shaded locomotive vapor. No billowing cartoon spheres,
// no image assets and no frame-rate-dependent simulation.
import * as THREE from "three";
import {keepTexture} from "./dispose-town.js";
let puffTexture;
function texture(){
 if(puffTexture)return puffTexture;
 const size=96,pixels=new Uint8Array(size*size*4);
 for(let y=0;y<size;y++)for(let x=0;x<size;x++){
  const u=(x+.5)/size*2-1,v=(y+.5)/size*2-1,r=Math.hypot(u,v);
  const n=.5+.16*Math.sin(u*11+v*7)+.12*Math.cos(v*14-u*5)+.07*Math.sin(u*29+v*19);
  const a=Math.max(0,1-r*r)**2 * (.40+.60*n);
  const i=4*(y*size+x);pixels[i]=pixels[i+1]=pixels[i+2]=255;pixels[i+3]=Math.round(255*a);
 }
 puffTexture=keepTexture(new THREE.DataTexture(pixels,size,size));puffTexture.needsUpdate=true;
 return puffTexture;
}
export function createRailPlume(parent,outlet,{smoke=true,seed=0}={}){
 const root=new THREE.Group();root.name=smoke?"Locomotive stack exhaust":"Cylinder steam";root.position.copy(outlet);parent.add(root);
 const count=smoke?18:9,lifetime=smoke?7.5:3.4,particles=[];
 for(let i=0;i<count;i++){
  const mat=new THREE.SpriteMaterial({map:texture(),transparent:true,depthWrite:false,opacity:0,color:smoke?"#b2aba0":"#e9e9e5",rotation:i*.6});
  const sprite=new THREE.Sprite(mat);sprite.name="expanding vapor";root.add(sprite);particles.push(sprite);
 }
 const update=(t,camera,motion)=>{
  const far=camera?.position&&root.getWorldPosition(new THREE.Vector3()).distanceTo(camera.position)>420;
  root.visible=!far;if(far)return;
  for(let i=0;i<count;i++){
   const p=particles[i],age=((t+(i/count)*lifetime)%lifetime+lifetime)%lifetime,u=age/lifetime,phase=i*3.19+seed;
   const travel=motion?.distanceAt?motion.distanceAt(t)-motion.distanceAt(t-age):age*(motion?.speed||0);
   const width=smoke?.85+age*1.30:.65+age*.95;
   p.scale.set(width,width*(smoke?1.18:.80),1);
   p.position.set(-travel*(motion?.direction[0]||0)+age*(smoke?.69:1.22)+Math.sin(age*1.6+phase)*age*.25,
    smoke?age*2.42+.9*Math.sin(age*.7+phase)*u:age*.44,
    -travel*(motion?.direction[1]||0)-age*.38+Math.cos(age*1.1+phase)*u*2.1);
   p.material.opacity=(smoke?.28:.38)*Math.min(1,u*15)*Math.pow(1-u,1.3);
   p.material.rotation=phase+age*.12;
  }
 };
 update(0);return {root,particles,update};
}
