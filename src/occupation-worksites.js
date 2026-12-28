// Illustrative tasks, selected from surviving workplace records, not claims
// about individual historical workers. Dimensions are in the town's feet.
import * as THREE from "three";
const directions={"+x":[1,0],"-x":[-1,0],"+z":[0,1],"-z":[0,-1]};
const labels={smith:"Farrier & metalwork",freight:"Freight handling",merchant:"Shopkeeper sorting stock"};
export const occupationIds={smith:"occupation-blacksmith",freight:"occupation-freight",merchant:"occupation-merchant"};
const use=b=>[b.name,b.use,b.kind].join(" ").toLowerCase();
// The renderer builds a 14-foot-wide ballast bed. Keep the entire animated
// freight worksite (worker, bench, stacked and lifted crates) outside that
// bed plus a two-foot margin, even at diagonal tracks and segment endpoints.
export const FREIGHT_WORKSITE_RADIUS=4.5;
export const FREIGHT_TRACK_CLEARANCE=7+2+FREIGHT_WORKSITE_RADIUS;
export function freightTrackClear(tracks,x,z){
 for(const track of tracks){
  const points=track.points||[];
  for(let i=1;i<points.length;i++){
   const [ax,az]=points[i-1],[bx,bz]=points[i];
   const dx=bx-ax,dz=bz-az,len2=dx*dx+dz*dz;
   const t=len2?Math.max(0,Math.min(1,((x-ax)*dx+(z-az)*dz)/len2)):0;
   if(Math.hypot(x-ax-t*dx,z-az-t*dz)<FREIGHT_TRACK_CLEARANCE)return false;
  }
 }
 return true;
}
export function planWorksites(buildings,year,isClear,groundY,tracks=[]){
 if(year<1854||year>1925)return [];
 const matches={
  smith:b=>/blacksmith|smithy|farrier|livery/.test(use(b)),
  freight:b=>/freight house|freight depot|railroad freight|passenger depot/.test(use(b))||b.kind==="depot",
  merchant:b=>["brick-store","frame-store"].includes(b.kind)&&/grocery|general store|dry goods|hardware/.test(use(b))
 };
 const result=[];
 for(const kind of Object.keys(matches)){
  let candidates=buildings.filter(matches[kind]);
  if(kind==="freight")candidates.sort((a,b)=>Number(/freight house/.test(use(b)))-Number(/freight house/.test(use(a))));
  if(kind==="smith")candidates.sort((a,b)=>Number(/blacksmith|farrier/.test(use(b)))-Number(/blacksmith|farrier/.test(use(a))));
  if(kind==="merchant"){const center=candidates.reduce((sum,b)=>sum+b.x,0)/Math.max(1,candidates.length);candidates.sort((a,b)=>Math.abs(a.x-center)-Math.abs(b.x-center));}
  search:for(const b of candidates){
   const f=directions[b.facing]||[0,1],s=[f[1],-f[0]];
   for(const [nx,nz] of [f,s,[-s[0],-s[1]],[-f[0],-f[1]]]){
    const parallel=nx*f[0]+nz*f[1]!==0;
    const depth=parallel?b.depth:b.width, width=parallel?b.width:b.depth;
    for(const gap of [5.5,8,11,15])for(const lateral of [-.24,.24,0,-.36,.36]){
     const x=b.x+nx*(depth/2+gap)+nz*width*lateral,z=b.z+nz*(depth/2+gap)-nx*width*lateral;
     // A platform may be near the rails, but stationary freight work never
     // receives the narrow pedestrian-platform exemption. Reject the complete
     // swept envelope before trying any orientation; fall back to a clear side
     // of the same freight building (or skip if no safe location exists).
     if(kind==="freight"&&!freightTrackClear(tracks,x,z))continue;
     // Work bench sits alongside the frontage rather than across the sidewalk.
     for(const yaw of [Math.atan2(nz,-nx),Math.atan2(-nz,nx),Math.atan2(nx,nz)]){
      const fx=Math.sin(yaw),fz=Math.cos(yaw),rx=fz,rz=-fx;
      const ground=groundY(x,z);
      const footprint=[[0,0],[-1.3,0],[1.3,0],[-1.7,1.6],[1.7,1.6],[-1.7,3.3],[1.7,3.3],[0,2.5]];
      if(!footprint.every(([r,d])=>{const px=x+rx*r+fx*d,pz=z+rz*r+fz*d;return isClear(px,pz)&&Math.abs(groundY(px,pz)-ground)<.28;}))continue;
      if(result.some(o=>Math.hypot(o.x-x,o.z-z)<12))continue;
      result.push({occupation:kind,buildingId:b.id,buildingName:b.name,kind:"idle",x,z,y:ground,yaw,label:labels[kind]});
      break search;
     }
    }
   }
  }
 }
 return result;
}
const smooth=x=>{x=Math.min(1,Math.max(0,x));return x*x*(3-2*x)};
const mix=(a,b,t)=>a+(b-a)*t;
// starts and ends at the physical contact pose, with a brief hold before lifting.
export function occupationPose(kind,time){
 const period=kind==="smith"?3.4:kind==="freight"?8:6.8;
 const t=((time%period)+period)%period;
 let lift=0;
 if(kind==="smith"){
  if(t>.22&&t<1.69)lift=smooth((t-.22)/1.47);
  else if(t>=1.69&&t<2.1)lift=1-smooth((t-1.69)/.41);
  return {r:mix(-.70,-1.85,lift),re:mix(-.45,-.72,lift),l:-.44,le:-.68,ry:0,ly:0,head:.26-.12*lift,lift};
 }
 const up=kind==="freight"?2.1:1.65,hold=kind==="freight"?2.3:1.8;
 if(t>.6&&t<.6+up)lift=smooth((t-.6)/up);
 else if(t>=.6+up&&t<.6+up+hold)lift=1;
 else if(t>=.6+up+hold&&t<.6+up*2+hold)lift=1-smooth((t-.6-up-hold)/up);
 return {r:mix(-.53,-.72,lift),re:mix(-.37,-1.58,lift),l:kind==="freight"?mix(-.53,-.72,lift):-.35,le:kind==="freight"?mix(-.37,-1.58,lift):-.55,ry:kind==="merchant"?.18*lift:0,ly:0,head:.30-.13*lift,lift};
}
function material(color,metalness=0){return new THREE.MeshStandardMaterial({color,roughness:.81,metalness});}
function box(g,m,w,h,d,x=0,y=0,z=0){
 const o=new THREE.Mesh(new THREE.BoxGeometry(w,h,d),m);o.position.set(x,y,z);o.castShadow=true;o.receiveShadow=true;g.add(o);return o;
}
function cylinder(g,m,r1,r2,h,x,y,z,n=10){
 const o=new THREE.Mesh(new THREE.CylinderGeometry(r1,r2,h,n),m);o.position.set(x,y,z);o.castShadow=true;o.receiveShadow=true;g.add(o);return o;
}
function crate(g,w,h,d,wood,trim){
 box(g,wood,w,h,d);
 for(const z of [-d/2-.016,d/2+.016]){
  for(const x of [-w*.39,w*.39])box(g,trim,.09,h+.03,.035,x,0,z);
  for(let i=1;i<4;i++)box(g,trim,w,.015,.025,0,h*(i/4-.5),z);
 }
 for(const x of [-w/2-.015,w/2+.015])for(const y of [-h*.37,h*.37])box(g,trim,.035,.08,d,x,y,0);
}
export function createWorksite(scene,a){
 const fixed=new THREE.Group(),tool=new THREE.Group();
 fixed.name="Occupational worksite: "+a.occupation;tool.name="Occupational tool: "+a.occupation;
 fixed.userData={occupation:a.occupation,buildingId:a.buildingId,illustrative:true,workerOrigin:[a.x,a.z]};
 tool.userData={occupationTool:a.occupation};
 scene.add(fixed,tool);
 const wood=material(0x78573c),trim=material(0x4d392b),iron=material(0x393a39,.65),steel=material(0x777b78,.7),paper=material(0xb99868),rope=material(0x614632);
 const kind=a.occupation;
 let height=kind==="freight"?.62:.35;
 if(kind==="smith"){
  cylinder(tool,wood,.045,.048,.84,0,-.39,0);
  box(tool,steel,.48,.22,.24,0,-.80,0);
  box(tool,iron,.08,.24,.25,.24,-.80,0);
  tool.matrixAutoUpdate=false;
 }else if(kind==="freight")crate(tool,1.20,height,.77,wood,trim);
 else{
  box(tool,paper,.66,height,.48);
  box(tool,rope,.03,height+.012,.49);
  box(tool,rope,.67,height+.012,.025);
 }
 const left=new THREE.Vector3(),right=new THREE.Vector3(),center=new THREE.Vector3(),corner=new THREE.Vector3();
 let built=false;
 const anchor=()=>{
  fixed.position.copy(center);fixed.rotation.y=a.yaw;
  const top=center.y-a.y;
  fixed.userData.contactY=center.y;
  if(kind==="smith"){
   // Anvil face meets the bottom of the striking head at the contact pose.
   const stand=Math.max(.5,top-.57);
   cylinder(fixed,wood,.49,.58,stand,0,-.57-stand/2,0,12);
   box(fixed,iron,.83,.17,.58,0,-.49,0);
   box(fixed,iron,.46,.35,.40,0,-.28,0);
   box(fixed,steel,.98,.19,.57,0,-.145,0);
   const horn=new THREE.Mesh(new THREE.ConeGeometry(.25,.68,5),iron);horn.rotation.z=-Math.PI/2;horn.position.set(.76,-.15,0);fixed.add(horn);
   box(fixed,iron,.50,.05,.14,0,-.025,0);
  }else{
   const w=kind==="freight"?2.8:2.6,d=1.48,leg=Math.max(.3,top-.12);
   for(const x of [-w/2+.16,w/2-.16])for(const z of [-d/2+.14,d/2-.14])box(fixed,trim,.16,leg,.16,x,-.12-leg/2,z);
   for(let i=0;i<4;i++)box(fixed,wood,w,.13,d/4-.015,0,-.065,-d/2+d*(i+.5)/4);
   box(fixed,trim,w-.1,.17,.10,0,-leg*.56,0);
   if(kind==="merchant"){
    box(fixed,paper,.42,.28,.42,-.88,.14,.17);
    box(fixed,rope,.03,.29,.43,-.88,.14,.17);
    cylinder(fixed,rope,.14,.14,.10,.85,.05,.30);
   } else{
    const pile=new THREE.Group();pile.position.set(1.02,-top+.37,-.92);crate(pile,.78,.74,.75,wood,trim);fixed.add(pile);
   }
  }
  built=true;
 };
 return {fixed,tool,updateHand(side,matrix){
  if(side<0){left.set(0,-.13,0).applyMatrix4(matrix);return;}
  right.set(0,-.13,0).applyMatrix4(matrix);
  if(kind==="smith"){
   tool.matrix.copy(matrix);tool.matrixWorldNeedsUpdate=true;
   // Minimum y among the hammer-head corners, in town coordinates.
   center.set(0,-.80,0).applyMatrix4(matrix);let bottom=Infinity;
   for(const x of [-.24,.28])for(const y of [-.91,-.69])for(const z of [-.12,.12])bottom=Math.min(bottom,corner.set(x,y,z).applyMatrix4(matrix).y);
   center.y=bottom;
  }else{
   center.copy(right);if(kind==="freight")center.lerp(left,.5);
   center.y-=height*.33;center.x+=Math.sin(a.yaw)*.15;center.z+=Math.cos(a.yaw)*.15;
   tool.position.copy(center);tool.rotation.y=a.yaw;
   center.y-=height/2;
  }
  if(!built)anchor();
 }};
}

