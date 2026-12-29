// Illustrated wagon and bicycle works. Geometry is full-scale in feet where
// openings permit; a narrow window shows parts instead of a miniature vehicle.
import * as THREE from "three";
import {factoryBayKind} from "./factory-profile.js";
// All shapes are local to a window with its exterior at z=0. The callback
// batches geometry with the building and preserves the original wall/glazing.
export function addFactoryDisplay(emit,s,{x=0,width,depth=6,year,bay=0,base=1.5}){
 if(width<1.7||depth<2)return;
 const kind=factoryBayKind(year,bay),z=-Math.min(2.1,depth*.42),rear=-depth+.30;
 const box=(m,cx,y,cz,w,h,d)=>{const g=new THREE.BoxGeometry(w,h,d);g.translate(x+cx,y,cz);emit(m,g);};
 const rod=(m,a,b,r=.045)=>{
  const p=new THREE.Vector3(x+a[0],a[1],a[2]),q=new THREE.Vector3(x+b[0],b[1],b[2]),v=q.clone().sub(p);
  const g=new THREE.CylinderGeometry(r,r,v.length(),7);g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0,1,0),v.normalize()));g.translate(...p.add(q).multiplyScalar(.5).toArray());emit(m,g);
 };
 const ring=(m,cx,y,cz,r,t)=>{const g=new THREE.TorusGeometry(r,t,6,36);g.translate(x+cx,y,cz);emit(m,g);};
 const wheel=(cx,y,cz,r,wood=false)=>{
  ring(wood?s.wood:s.iron,cx,y,cz,r,wood?.105:.035);
  ring(wood?s.iron:s.sole,cx,y,cz,r+(wood?.08:.055),wood?.035:.048);
  for(let i=0;i<(wood?12:20);i++){const a=i*2*Math.PI/(wood?12:20);rod(wood?s.edge:s.iron,[cx,y,cz],[cx+Math.cos(a)*r,y+Math.sin(a)*r,cz],wood?.043:.011);}
  rod(s.iron,[cx,y,cz-.16],[cx,y,cz+.16],wood?.15:.065);
 };
 const floor=base-.08;
 box(s.dark,0,floor,-depth/2-.05,width,.14,depth-.3);
 box(s.wood,0,base+2.5,rear,width,5.1,.13);
 // Back tool bench, shelf of unfinished stock and a cast-iron vise.
 const w=Math.min(width-.24,5),benchY=base+1.65;
 box(s.wood,0,benchY,rear+.67,w,.15,.92);
 for(const dx of [-1,1])box(s.wood,dx*(w/2-.18),base+.78,rear+.67,.15,1.56,.17);
 for(let i=0;i<3;i++)box(s.edge,0,benchY+.13+i*.13,rear+.64,w*.81,.10,.18);
 box(s.iron,-w*.34,benchY+.22,rear+.9,.36,.38,.31);
 rod(s.iron,[-w*.34-.24,benchY+.35,rear+1.09],[-w*.34+.24,benchY+.35,rear+1.09],.027);
 for(let i=0;i<3;i++){const yy=base+2.7+i*.55;box(s.wood,0,yy,rear+.24,w,.085,.35);for(let j=0;j<3;j++)box(s.iron,(j-1)*w*.29,yy+.16,rear+.25,.29,.23,.27);}
 if(kind==="wagon"){
  const r=Math.min(1.65,width*.29),cx=-width*.16;
  wheel(cx,base+r+.1,z,r,true);
  if(width>7){
   // A second unfinished wheel and a wagon chassis with parallel wood rails.
   wheel(width*.26,base+1.28,z-.55,1.12,true);
   for(const dz of [-.38,.38])box(s.wood,width*.16,base+1.96,z-.65+dz,Math.min(width*.66,5.2),.24,.24);
   box(s.iron,width*.18,base+1.47,z-.62,Math.min(width*.62,4.6),.12,.12);
   box(s.wood,width*.28,base+2.25,z-.7,Math.min(width*.30,2.2),.30,.75);
  }else{
   // Narrow openings show an upright wheel, spare rim and axle blanks.
   ring(s.wood,width*.19,base+r*.79,z-.64,r*.73,.082);
   box(s.edge,width*.26,base+.50,z-.4,.24,.92,.27);
  }
 }else if(width>=4.2){
  // Pre-1890 high-wheel bicycle, or later diamond-frame safety bicycle.
  const scale=Math.min(1,width/5.1),r=(kind==="high-wheel"?1.52:1.08)*scale,rr=kind==="high-wheel"?.55*scale:r;
  const a=-1.40*scale,b=1.23*scale,ya=base+rr+.06,yb=base+r+.06;
  wheel(a,ya,z,rr);wheel(b,yb,z,r);
  const seat=[a+.38*scale,base+2.59*scale,z],head=[b-.20*scale,base+2.66*scale,z],crank=[-.20*scale,base+1.17*scale,z];
  if(kind==="high-wheel"){
   rod(s.iron,[a,ya,z],seat,.063);rod(s.iron,seat,head,.067);rod(s.iron,head,[b,yb,z],.045);
  }else{
   for(const [p,q] of [[[a,ya,z],seat],[[a,ya,z],crank],[seat,crank],[seat,head],[crank,head],[head,[b,yb,z]]])rod(s.iron,p,q,.052);
   ring(s.iron,crank[0],crank[1],z+.08,.23*scale,.025);
   rod(s.iron,[a,ya+.05,z+.10],[crank[0],crank[1]+.17,z+.10],.018);
   rod(s.iron,[a,ya-.05,z+.10],[crank[0],crank[1]-.17,z+.10],.018);
  }
  box(s.leather,seat[0],seat[1]+.08,z,.49*scale,.14,.29);
  rod(s.iron,head,[head[0]+.14,head[1]+.47*scale,z],.040);
  rod(s.iron,[head[0]+.14,head[1]+.47*scale,z-.34],[head[0]+.14,head[1]+.47*scale,z+.34],.039);
  rod(s.iron,crank,[crank[0]+.28,crank[1]-.18,z+.13],.032);
  box(s.dark,crank[0]+.28,crank[1]-.18,z+.19,.24,.07,.15);
 }else{
  wheel(0,base+.95,z,Math.min(.91,width*.32));ring(s.iron,width*.15,base+1.05,z-.45,Math.min(.80,width*.30),.035);
  rod(s.iron,[-width*.31,base+2.1,z],[width*.30,base+2.7,z],.051);
 }
 // Bright but subdued daylight-lit work surfaces, no invented branding.
 box(s.light,0,base+4.43,-1.05,Math.min(width*.4,.8),.10,.26);
}
