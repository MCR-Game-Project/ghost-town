// Parametric small-scale vehicle detail. Geometry only; no licensed vehicle meshes.
// All dimensions are feet. Reusable by the town-independent vehicle builders.
import * as THREE from "three";
import {keepTexture} from "./dispose-town.js";
const TAU=2*Math.PI;
const woodenMaterials=new Map();
let grainMap;
function woodMaterial(paint,color){
 if(!grainMap){
   const n=128,data=new Uint8Array(n*n*4);
   for(let y=0;y<n;y++)for(let x=0;x<n;x++){
     const grain=.92+.042*Math.sin(x*.79+.12*Math.sin(y*.075))+.024*Math.sin(x*2.36+y*.016)+.012*Math.sin(x*9.34+y*8.37);
     const v=Math.round(255*Math.max(.78,Math.min(1,grain))),i=(y*n+x)*4;data[i]=data[i+1]=data[i+2]=v;data[i+3]=255;
   }
   grainMap=keepTexture(new THREE.DataTexture(data,n,n,THREE.RGBAFormat));grainMap.colorSpace=THREE.SRGBColorSpace;grainMap.wrapS=grainMap.wrapT=THREE.RepeatWrapping;grainMap.magFilter=THREE.LinearFilter;grainMap.minFilter=THREE.LinearMipmapLinearFilter;grainMap.generateMipmaps=true;grainMap.needsUpdate=true;
 }
 if(!woodenMaterials.has(color)){const m=paint(color,.86,0).clone();m.map=grainMap;woodenMaterials.set(color,m);}
 return woodenMaterials.get(color);
}
export function tireShell(k,mat,x,y,z,r,width){
 // Lathed cross-section with a rounded shoulder and a recessed bead. The
 // radius is exactly r at the tread, so the wheel sits on the road.
 const h=width*.5;
 const section=[[r*.58,-h*.52],[r*.70,-h*.91],[r*.84,-h],[r*.94,-h*.86],
 [r*.985,-h*.56],[r,-h*.24],[r,h*.24],[r*.985,h*.56],[r*.94,h*.86],
 [r*.84,h],[r*.70,h*.91],[r*.58,h*.52],[r*.58,-h*.52]];
 const geo=new THREE.LatheGeometry(section.map(([rad,ax])=>new THREE.Vector2(rad,ax)),36);
 geo.rotateZ(-Math.PI/2);geo.translate(x,y,z);k.put(mat,geo);
}
export function tireDetails(k,paint,x,y,z,r,width,side=1,radial=false){
 const rubber=paint("#242323",.93,0),sideRubber=paint("#353331",.85,0);
 // Circular molded sidewall ridge, tread grooves around circumference.
 k.ring(sideRubber,r*.86,.012,x+side*width*.455,y,z,"x",32);
 k.ring(sideRubber,r*.70,.009,x+side*width*.48,y,z,"x",32);
 for(let i=0;i<(radial?28:18);i++){
  const a=i*TAU/(radial?28:18);
  const yy=y+Math.sin(a)*r*.994,zz=z+Math.cos(a)*r*.994;
  k.box(rubber,x,yy,zz,width*.60,.018,.035,Math.PI/2-a);
 }
}
export function laminatedSpring(k,mat,x,y,z,halfLength,width,arch=.20,leaves=5){
 // Front/rear spring pack: separate leaves, curled ends, centre clamp.
 for(let i=0;i<leaves;i++){
  const length=halfLength*(1-i*.12),drop=i*.035,points=[];
  for(let j=0;j<=12;j++){const t=j/6-1;points.push(new THREE.Vector3(x,y-drop+arch*t*t,z+t*length));}
  for(let j=0;j<points.length-1;j++){
   const a=points[j],b=points[j+1],mid=a.clone().add(b).multiplyScalar(.5);
   k.box(mat,mid.x,mid.y,mid.z,width,.035,a.distanceTo(b)+.018,-Math.atan2(b.y-a.y,b.z-a.z));
  }
 }
 for(const sign of [-1,1])k.ring(mat,.085,.027,x,y+arch,z+sign*halfLength,"x",12);
 k.box(mat,x,y-.045,z,width+.04,.24,.13);
}
export function woodBoards(k,paint,{x=0,y,z,width,length,count,color,seed=0,vertical=false,side=1}){
 const base=new THREE.Color(color);
 for(let i=0;i<count;i++){
  const shade=base.clone().multiplyScalar(.82+.29*((Math.sin(i*12.31+seed*3.73)*.5)+.5));
  const mat=woodMaterial(paint,"#"+shade.getHexString());
  const w=width/count;
  if(vertical)k.box(mat,x,y+(i+.5)*w-width*.5,z,.095,w-.015,length);
  else k.box(mat,x+(i+.5)*w-width*.5,y,z,w-.016,.12,length);
 }
}
export function detailedCrate(k,paint,x,y,z,w,h,l,seed=0){
 const timber=woodMaterial(paint,"#a98b61"),edge=woodMaterial(paint,"#756044"),nail=paint("#4a4339",.77,.2);
 // individual slats, corner cleats, two diagonal brace boards, nail heads.
 k.box(timber,x,y,z,w-.025,h-.025,l-.025);
 for(const sd of [-1,1]){
  for(let i=0;i<4;i++){const yy=y-h*.5+h*(i+.5)/4;k.box(timber,x+sd*w*.5,yy,z,.048,h/4-.018,l);}
  for(const zz of [-l*.40,l*.40]){
   k.box(edge,x+sd*(w*.5+.025),y,z+zz,.052,h+.035,.12);
   for(const dy of [-h*.34,h*.34])k.sphere(nail,.027,x+sd*(w*.5+.058),y+dy,z+zz,.55,1,1,6);
  }
  k.box(edge,x,y,z+sd*l*.5,w+.03,.10,.055,0,0,.24*sd);
 }
 for(let i=0;i<4;i++)k.box(timber,x+w*((i+.5)/4-.5),y+h*.5,z,w/4-.017,.04,l);
}
export function detailedBarrel(k,paint,x,y,z,r=.72,h=1.9,seed=0){
 const dark=paint("#62503b",.91,0),hoop=paint("#34332e",.63,.45);
 const profile=[[r*.81,-h/2],[r*.92,-h*.37],[r,-h*.12],[r,h*.12],[r*.92,h*.37],[r*.81,h/2]];
 const geo=new THREE.LatheGeometry(profile.map(([rad,yy])=>new THREE.Vector2(rad,yy)),28);
 geo.translate(x,y,z);k.put(woodMaterial(paint,"#8d6b47"),geo);
 for(const sy of [-1,1])for(const t of [.20,.40]){
  const rr=t>.3?r*.87:r*.99;
  k.cyl(hoop,rr+.025,rr+.025,.095,x,y+sy*h*t,z,"y",28,true);
 }
 for(let i=0;i<16;i++){
  const a=i*TAU/16;
  for(let j=0;j<profile.length-1;j++){
   const [ra,ya]=profile[j],[rb,yb]=profile[j+1];
   k.rod(dark,[x+Math.cos(a)*ra,y+ya,z+Math.sin(a)*ra],[x+Math.cos(a)*rb,y+yb,z+Math.sin(a)*rb],.012,5);
  }
 }
 k.cyl(dark,r*.81,r*.81,.045,x,y+h*.5,z,"y",24);
 for(let i=-2;i<=2;i++)k.box(paint("#9e7b4c",.86,0),x+i*r*.28,y+h*.5+.025,z,.18,.02,2*Math.sqrt(Math.max(.02,(r*.77)**2-(i*r*.28)**2)));
}
export function wagonSack(k,paint,x,y,z,w,h,l,seed=0){
 const base=paint("#b9a17c",.98,0),crease=paint("#8e795c",.99,0);
 k.rbox(base,x,y,z,w,h,l,Math.min(.29,h*.42),.04,seed*.17,0);
 // Pinched fabric closure and seams, not a perfect rectangular box.
 const end=z+l*.42;
 k.sphere(base,w*.13,x,y+.04,end,1,.66,.81,12);
 k.ring(crease,w*.095,.018,x,y+.04,end,"z",10);
 for(const sd of [-1,1])k.rod(crease,[x+sd*w*.29,y+h*.37,z-l*.32],[x+sd*w*.30,y+h*.34,z+l*.32],.009,6);
}
export function cabButtonTuft(k,paint,y,z,width,height){
 const stitch=paint("#493831",.95,0);
 for(let row=0;row<2;row++)for(let i=0;i<7;i++){
  const x=(i-3)*width/8+(row?.07:0);
  k.sphere(stitch,.027,x,y+(row-.5)*height*.38,z,1,1,.55,8);
 }
}

// Sculpted bonnet/deck skins. Station data: [z, halfWidth, sideHeight, crown].
export function crownedPanel(k,mat,stations,segments=12){
 const positions=[],indices=[];
 for(const [z,w,edge,crown] of stations)for(let i=0;i<=segments;i++){
  const f=i/segments*2-1;positions.push(w*f,edge+crown*(1-f*f),z);
 }
 for(let j=0;j<stations.length-1;j++)for(let i=0;i<segments;i++){
  const a=j*(segments+1)+i,b=a+1,c=a+segments+1,d=c+1;
  indices.push(a,c,b,b,c,d);
 }
 const geo=new THREE.BufferGeometry();geo.setAttribute("position",new THREE.Float32BufferAttribute(positions,3));geo.setIndex(indices);geo.computeVertexNormals();k.put(mat,geo);
}
// Gently wrap the ends of a thick, plated bumper around the body.
export function formedBumper(k,chrome,rubber,z,y,w,sign=1){
 const p=[[-w/2,y,z-sign*.42],[-w*.43,y,z-sign*.10],[-w*.20,y,z],[0,y,z],[w*.20,y,z],[w*.43,y,z-sign*.10],[w/2,y,z-sign*.42]];
 for(let i=0;i<p.length-1;i++){
   const a=new THREE.Vector3(...p[i]),b=new THREE.Vector3(...p[i+1]),mid=a.clone().add(b).multiplyScalar(.5);
   const yaw=Math.atan2(b.z-a.z,b.x-a.x);
   k.rbox(chrome,mid.x,mid.y,mid.z,a.distanceTo(b)+.065,.35,.23,.095,0,-yaw);
 }
 for(const sd of [-1,1])k.rbox(rubber,sd*w*.29,y+.03,z+sign*.12,.20,.22,.085,.035);
}
