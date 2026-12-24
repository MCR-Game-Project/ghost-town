// Portable, foot-scale architectural components. Coordinates are local to a
// building (+Z faces the street). No town IDs or historic claims.
import * as THREE from "three";
const clamp=(x,a,b)=>Math.max(a,Math.min(b,x));
function tools(api){
 const {mats,put,buildingMatrix}=api;
 const emit=(mat,g,scaleU=1,scaleV=1)=>{
  if(!g.index)g.setIndex(Array.from({length:g.attributes.position.count},(_,i)=>i));
  const uv=g.attributes.uv,ft=mat.userData?.uvFeet||{u:4,v:3.2};
  if(mat!==mats.glass)for(let i=0;i<uv.count;i++)uv.setXY(i,uv.getX(i)*scaleU/ft.u,uv.getY(i)*scaleV/ft.v);
  g.applyMatrix4(buildingMatrix);put(mat,g);
 };
 const rect=(mat,x,y,z,w,h,d,angle=0)=>{
  if(Math.min(w,h,d)<=.001)return;
  const g=new THREE.BoxGeometry(w,h,d);
  if(api.scaleBoxUVs&&mat!==mats.glass)api.scaleBoxUVs(g,w,h,d,mat);
  g.rotateY(angle);g.translate(x,y,z);g.applyMatrix4(buildingMatrix);put(mat,g);
 };
 const beam=(mat,a,b,w,h=w)=>{
  const dx=b[0]-a[0],dz=b[2]-a[2],dy=b[1]-a[1],len=Math.hypot(dx,dy,dz);
  if(len<.01)return;
  const g=new THREE.BoxGeometry(len,h,w);
  if(api.scaleBoxUVs)api.scaleBoxUVs(g,len,h,w,mat);
  g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(1,0,0),new THREE.Vector3(dx,dy,dz).normalize()));
  g.translate((a[0]+b[0])/2,(a[1]+b[1])/2,(a[2]+b[2])/2);g.applyMatrix4(buildingMatrix);put(mat,g);
 };
 const prism=(mat,points,y,h)=>{
  const shape=new THREE.Shape();points.forEach(([x,z],i)=>i?shape.lineTo(x,-z):shape.moveTo(x,-z));shape.closePath();
  const g=new THREE.ExtrudeGeometry(shape,{depth:h,bevelEnabled:false});g.rotateX(-Math.PI/2);g.translate(0,y,0);
  emit(mat,g);
 };
 // Sloping roof surface with continuous foot-scaled coordinates.
 const roof=(mat,outer,inner,y,iy)=>{
  const pos=[],uv=[],idx=[];let run=0;
  for(let i=0;i<outer.length-1;i++){
   const a=outer[i],b=outer[i+1],c=inner[i+1],d=inner[i],len=Math.hypot(b[0]-a[0],b[1]-a[1]);
   const sl=Math.hypot(a[0]-d[0],a[1]-d[1],iy-y),j=pos.length/3;
   pos.push(a[0],y,a[1],b[0],y,b[1],c[0],iy,c[1],d[0],iy,d[1]);
   uv.push(run,0,run+len,0,run+len,sl,run,sl);
   idx.push(j,j+1,j+2,j,j+2,j+3);run+=len;
  }
  const g=new THREE.BufferGeometry();g.setAttribute("position",new THREE.Float32BufferAttribute(pos,3));g.setAttribute("uv",new THREE.Float32BufferAttribute(uv,2));g.setIndex(idx);g.computeVertexNormals();emit(mat,g);
 };
 const turned=(x,z,y,h,r,baluster=false)=>{
  const profile=baluster?[[.7,0],[.7,.12],[.4,.23],[.65,.45],[.4,.64],[.7,.85],[.7,1]]:[[1,0],[1,.04],[.83,.07],[.83,.17],[1,.20],[.66,.26],[.43,.36],[.48,.65],[.67,.73],[.9,.77],[.83,.90],[1,.94],[1,1]];
  const g=new THREE.LatheGeometry(profile.map(([a,b])=>new THREE.Vector2(a*r,b*h)),baluster?8:12);
  g.translate(x,y,z);emit(mats.trim,g,2*Math.PI*r,h);
 };
 return {rect,beam,prism,roof,turned,mats};
}
// Ground-level porch: roof is a roof, never an upper deck or balcony.
export function addOrnamentalPorch(api,{x,z,w,depth,F,top,doorX=x,rounded=false,craftsman=false,roofMat}){
 const {rect,beam,prism,roof,turned,mats}=tools(api);
 if(w<7||depth<3||top-F<5)return;
 const n=rounded?18:2,point=t=>rounded?[x-w/2*Math.cos(t*Math.PI),z+depth*Math.sin(t*Math.PI)]:[x-w/2+w*t,z+depth];
 const front=Array.from({length:n+1},(_,i)=>point(i/n));
 const polygon=rounded?front:[[x-w/2,z],...front,[x+w/2,z]];
 prism(mats.stone,polygon,0,Math.max(.1,F-.16));prism(mats.plank,polygon,F-.16,.16);
 const rim=rounded?front.map(([a,b])=>[x+(a-x)*1.045,z+(b-z)*1.065]):[[x-w/2-.3,z+depth+.3],[x+w/2+.3,z+depth+.3]];
 const inner=rim.map(([a,b])=>[x+(a-x)*.95,z]);
 roof(roofMat||mats.roof,rim,inner,top,top+1.25);
 for(let i=0;i<rim.length-1;i++)beam(mats.trim,[rim[i][0],top-.17,rim[i][1]],[rim[i+1][0],top-.17,rim[i+1][1]],.27,.35);
 const count=rounded?Math.max(5,Math.round(w/3.5)):Math.max(2,Math.round(w/6)+1),posts=[];
 for(let i=0;i<count;i++){
  const t=i/(count-1),p=point(rounded?.09+t*.82:t);let [px,pz]=p;
  if(!rounded)px=clamp(px,x-w/2+.35,x+w/2-.35);
  if(Math.abs(px-doorX)<1.7&&i>0&&i<count-1)continue;
  posts.push([px,pz]);
  rect(mats.trim,px,F+.12,pz,.68,.24,.68);
  if(craftsman)rect(mats.trim,px,(F+top)/2,pz,.46,top-F-.38,.46);else turned(px,pz,F+.24,top-F-.54,.27);
  rect(mats.trim,px,top-.23,pz,.61,.22,.61);
 }
 for(let i=0;i<posts.length-1;i++){
  const a=posts[i],b=posts[i+1],span=Math.hypot(b[0]-a[0],b[1]-a[1]);
  if(doorX>a[0]-1.65&&doorX<b[0]+1.65)continue;
  for(const level of [.22,2.56])beam(mats.trim,[a[0],F+level,a[1]],[b[0],F+level,b[1]],.17,.16);
  const div=Math.ceil(span/.60);for(let j=1;j<div;j++){const t=j/div;const bx=a[0]+(b[0]-a[0])*t,bz=a[1]+(b[1]-a[1])*t;if(craftsman)rect(mats.trim,bx,F+1.38,bz,.12,2.18,.12);else turned(bx,bz,F+.29,2.18,.085,true);}
 }
 const t=clamp((doorX-x)/(w/2),-.92,.92),edge=z+(rounded?depth*Math.sqrt(1-t*t):depth);
 const steps=Math.max(1,Math.ceil(F/.48));for(let i=0;i<steps;i++){const h=(steps-i)*F/steps;rect(mats.stone,doorX,h/2,edge+.32+i*.71,3.5,h,.78);}
}
// A three-sided bay, with actual recesses and sash rather than a glass sticker.
export function addCantedBay(api,{x,z,w=7,depth=2.5,F=.5,h=8,body,roofMat,stories=1}){
 const {rect,beam,prism,roof,mats}=tools(api);
 if(w<4||h<4)return;
 const poly=[[x-w/2,z],[x-w*.33,z+depth],[x+w*.33,z+depth],[x+w/2,z]];
 prism(mats.stone,poly,0,F);
 const floor=h/stories;
 for(let i=0;i<3;i++){
  const a=poly[i],b=poly[i+1],dx=b[0]-a[0],dz=b[1]-a[1],len=Math.hypot(dx,dz),angle=-Math.atan2(dz,dx);
  const nx=-dz/len,nz=dx/len,X=(a[0]+b[0])/2,Z=(a[1]+b[1])/2;
  const part=(mat,u,y,wid,hei,d,out=0)=>rect(mat,X+dx/len*u+nx*out,y,Z+dz/len*u+nz*out,wid,hei,d,angle);
  for(let f=0;f<stories;f++){
   const base=F+f*floor,lo=floor*.27,hi=floor*.82,ww=len*.70,wh=hi-lo;
   part(body,0,base+lo/2,len,lo,.32,-.11);part(body,0,base+(hi+floor)/2,len,floor-hi,.32,-.11);
   for(const side of [-1,1])part(body,side*(len+ww)/4,base+(hi+lo)/2,(len-ww)/2,wh,.32,-.11);
   part(mats.reveal,0,base+(hi+lo)/2,ww,wh,.1,-.27);
   part(mats.glass,0,base+(hi+lo)/2,ww-.19,wh-.19,.055,-.20);
   for(const side of [-1,1])part(mats.trim,side*(ww/2-.06),base+(hi+lo)/2,.13,wh,.16,.02);
   for(const y of [lo,hi,(lo+hi)/2])part(mats.trim,0,base+y,ww,.13,.16,.02);
   part(mats.trim,0,base+lo-.04,ww+.25,.18,.36,.10);
  }
  beam(mats.trim,[a[0],F+h+.09,a[1]],[b[0],F+h+.09,b[1]],.27,.25);
 }
 roof(roofMat||mats.roof,poly.map(([a,b])=>[x+(a-x)*1.08,z+(b-z)*1.09]),poly.map(([a])=>[a,z]),F+h+.18,F+h+1.7);
}
// Bargeboards, raised center finial and gable vent framing.
export function addGableTrim(api,{x,z,w,y,rise}){
 const {beam,rect,mats}=tools(api);
 if(w<6||rise<2)return;
 for(const s of [-1,1]){
  const a=[x+s*w/2,y,z],b=[x,y+rise,z];
  beam(mats.trim,a,b,.25,.42);
  beam(mats.trimDark,[a[0],a[1]-.34,z+.01],[b[0],b[1]-.34,z+.01],.10,.09);
  for(let i=1;i<=3;i++){const t=i/5,px=a[0]*(1-t)+b[0]*t,py=a[1]*(1-t)+b[1]*t;rect(mats.trim,px,py-.30,z,.16,.46,.23);}
 }
 rect(mats.trim,x,y+rise-.18,z,.22,1.25,.24);
}
// Explicitly recorded corner turret: octagonal masonry/wood faces, sash and
// polygonal conical roof. Can be used by photo-derived building records.
export function addTurret(api,{x,z,r=3,F=1,h=20,body,roofMat}){
 const {rect,beam,prism,roof,mats}=tools(api);
 const points=Array.from({length:9},(_,i)=>{const a=Math.PI+i*Math.PI/4;return [x+r*Math.cos(a),z-r*Math.sin(a)];});
 prism(mats.stone,points.slice(0,8),0,F);
 for(let i=0;i<8;i++){
  const a=points[i],b=points[i+1],dx=b[0]-a[0],dz=b[1]-a[1],len=Math.hypot(dx,dz),angle=-Math.atan2(dz,dx);
  const nx=-dz/len,nz=dx/len,X=(a[0]+b[0])/2,Z=(a[1]+b[1])/2;
  // Turn the exterior normal away from the turret center.
  const sign=(X-x)*nx+(Z-z)*nz<0?-1:1;
  const piece=(mat,u,y,w,ht,d,o=0)=>rect(mat,X+dx/len*u+nx*o*sign,y,Z+dz/len*u+nz*o*sign,w,ht,d,angle);
  const levels=Math.max(1,Math.round(h/10)),fh=h/levels;
  for(let f=0;f<levels;f++){
   const y=F+f*fh,lo=fh*.27,hi=fh*.83,win=len*.60;
   piece(body,0,y+lo/2,len,lo,.32,-.1);piece(body,0,y+(hi+fh)/2,len,fh-hi,.32,-.1);
   for(const s of [-1,1])piece(body,s*(len+win)/4,y+(lo+hi)/2,(len-win)/2,hi-lo,.32,-.1);
   piece(mats.reveal,0,y+(lo+hi)/2,win,hi-lo,.13,-.3);
   piece(mats.glass,0,y+(lo+hi)/2,win-.16,hi-lo-.17,.06,-.19);
   for(const s of [-1,1])piece(mats.trim,s*(win/2-.05),y+(lo+hi)/2,.12,hi-lo,.18,.02);
   for(const t of [lo,hi,(lo+hi)/2])piece(mats.trim,0,y+t,win,.13,.18,.02);
  }
  beam(mats.trim,[a[0],F+h,a[1]],[b[0],F+h,b[1]],.30,.30);
 }
 const eaves=points.map(([a,b])=>[x+(a-x)*1.12,z+(b-z)*1.12]);
 roof(roofMat||mats.roof,eaves,eaves.map(()=>[x,z]),F+h+.15,F+h+r*2.3);
 return F+h+r*2.3;
}
