// Generic photo-derived, editable facade mesh with real recessed openings.
// The photo texture projects onto the elevation and reveals. Unknown side/rear
// surfaces are neutral and do not invent historical windows or signs.
import * as THREE from 'three';
const std=(color,roughness=.91)=>new THREE.MeshStandardMaterial({color,roughness});
function texFrom(img){const c=document.createElement('canvas');c.width=img.width;c.height=img.height;c.getContext('2d').putImageData(new ImageData(img.data,img.width,img.height),0,0);const t=new THREE.CanvasTexture(c);t.colorSpace=THREE.SRGBColorSpace;t.anisotropy=8;return t;}
function rectGeo(x0,y0,x1,y1,z,w,h){const pos=[x0,y0,z,x1,y0,z,x1,y1,z,x0,y1,z],uv=[x0/w+.5,y0/h,x1/w+.5,y0/h,x1/w+.5,y1/h,x0/w+.5,y1/h];const g=new THREE.BufferGeometry();g.setAttribute('position',new THREE.Float32BufferAttribute(pos,3));g.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));g.setIndex([0,1,2,0,2,3]);g.computeVertexNormals();return g;}
export function makeReconstructedFacade(record,rectified,{mode='photo'}={}){
 const group=new THREE.Group();group.name='photo reconstruction draft';const {width:w,height:h,depth:d}=record,z=d/2,t=Math.max(.65,Math.min(1.6,w*.022));const body=std(record.finish?.color||'#ada79a'),roof=std('#6a6e69'),base=std('#8d8b80'),frame=std('#504b43'),glass=std('#536569',.36),photo=mode==='photo'?new THREE.MeshStandardMaterial({map:texFrom(rectified),roughness:.98}):body;
 const mesh=(g,m,x=0,y=0,zz=0)=>{const o=new THREE.Mesh(g,m);o.position.set(x,y,zz);o.castShadow=true;o.receiveShadow=true;group.add(o);return o;};
 const box=(m,x,y,zz,a,b,c)=>{if(Math.min(a,b,c)>1e-5)return mesh(new THREE.BoxGeometry(a,b,c),m,x,y,zz);};
 const face=(x0,y0,x1,y1,zz,m=photo)=>{if(x1-x0>1e-5&&y1-y0>1e-5)mesh(rectGeo(x0,y0,x1,y1,zz,w,h),m);};
 box(base,0,.18,0,w+.1,.36,d+.1);box(body,-w/2+t/2,h/2,0,t,h,d);box(body,w/2-t/2,h/2,0,t,h,d);box(body,0,h/2,-z+t/2,w,h,t);box(roof,0,h-.16,0,w,t*.32,d);
 const enabled=(record.openings||[]).filter(o=>o.enabled!==false).map(o=>({x0:(o.left-.5)*w,x1:(o.left+o.width-.5)*w,y0:(1-o.top-o.height)*h,y1:(1-o.top)*h,type:o.type}));
 const uniq=a=>[...new Set(a)].sort((a,b)=>a-b);
 const xx=uniq([-w/2,w/2,...enabled.flatMap(o=>[o.x0,o.x1])]),yy=uniq([0,h,...enabled.flatMap(o=>[o.y0,o.y1])]);
 for(let i=0;i<xx.length-1;i++)for(let j=0;j<yy.length-1;j++){const x0=xx[i],x1=xx[i+1],y0=yy[j],y1=yy[j+1],x=(x0+x1)/2,y=(y0+y1)/2;if(enabled.some(o=>x>o.x0&&x<o.x1&&y>o.y0&&y<o.y1))continue;face(x0,y0,x1,y1,z);}
 for(const o of enabled){const {x0,x1,y0,y1,type}=o,ow=x1-x0,oh=y1-y0,zz=z-t,x=(x0+x1)/2,y=(y0+y1)/2;
  box(body,x0+.065,y,z-t/2,.13,oh,t);box(body,x1-.065,y,z-t/2,.13,oh,t);box(body,x,y0+.065,z-t/2,ow,.13,t);box(body,x,y1-.065,z-t/2,ow,.13,t);
  if(mode==='photo')face(x0,y0,x1,y1,zz,photo);
  else{box(type==='door'?frame:glass,x,y,zz,ow,oh,.12);if(type==='window'){box(frame,x,y,zz+.13,.10,oh,.13);box(frame,x,y,zz+.13,ow,.12,.13);}box(base,x,y0-.10,z+.11,ow+.24,.20,.4);box(base,x,y1+.10,z+.11,ow+.24,.20,.4);}
 }
 if(record.roof==='gable'){
 const shape=new THREE.Shape();shape.moveTo(-w/2,h);shape.lineTo(0,h+w*.22);shape.lineTo(w/2,h);shape.closePath();const g=new THREE.ExtrudeGeometry(shape,{depth:d,bevelEnabled:false});g.translate(0,0,-z);mesh(g,body);
 for(const s of [-1,1]){const o=box(roof,s*w/4,h+w*.11,0,Math.hypot(w/2,w*.22)+1,.28,d+1.4);o.rotation.z=-s*Math.atan2(w*.22,w/2);}
 }else{box(roof,0,h+.12,0,w+.28,.24,d+.28);}
 return group;
}
export function disposeReconstruction(g){if(!g)return;const mats=new Set();g.traverse(o=>{if(o.isMesh){o.geometry.dispose();if(o.material)mats.add(o.material);}});for(const m of mats){m.map?.dispose();m.dispose();}}
