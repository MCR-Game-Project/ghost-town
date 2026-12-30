// Portable procedural performance for a single pedestrian. No historical
// identities, emotion inference, or character-specific animation files.
import * as THREE from "three";
const TAU=Math.PI*2;
const clamp=(v,a=0,b=1)=>Math.max(a,Math.min(b,v));
const smooth=v=>{v=clamp(v);return v*v*(3-2*v);};
const unit=(seed,n)=>{let x=(Math.imul(seed+1,1664525)+Math.imul(n+1,1013904223))>>>0;x^=x>>>16;x=Math.imul(x,0x45d9f3b);x^=x>>>16;return (x>>>0)/4294967296;};
const pulse=(t,start,duration)=>Math.sin(Math.PI*clamp((t-start)/duration))**2;
const window=(t,start,end,fade)=>smooth((t-start)/fade)*smooth((end-t)/fade);

// Independent, deterministic timings: neither clocks nor the number of
// rendered frames change a person's behavior.
export function faceMotion(t,seed,{chat=false,walking=false,conversation=null}={}){
 t=Math.max(0,t);const interval=3.6+unit(seed,0)*2.7;
 const phase=t+unit(seed,1)*interval,n=Math.floor(phase/interval),local=phase-n*interval;
 const start=.35+unit(seed,n+17)*(interval-1.15),duration=.13+unit(seed,n+41)*.075;
 const blink=Math.max(pulse(local,start,duration),unit(seed,n+81)>.87?pulse(local,start+.31,.15):0);
 const glanceT=(t+unit(seed,3)*3.5)/3.5,g=Math.floor(glanceT),blend=smooth((glanceT-g)/.19);
 const gazeX=(unit(seed,g+90)*(blend)+unit(seed,g+89)*(1-blend)-.5)*2;
 const gazeY=(unit(seed,g+120)*blend+unit(seed,g+119)*(1-blend)-.5)*2;
 const conversationT=t+unit(seed,4)*8,cycle=Math.floor(conversationT/8),localTalk=conversationT-cycle*8;
 const speaking=conversation?conversation.speaking:chat?window(localTalk,.45,2.9+unit(seed,cycle+190)*1.1,.28):0;
 const listening=conversation?conversation.listening:chat?window(localTalk,4.1,7.7,.48):0;
 const syllable=.28+.72*(.5+.5*Math.sin(t*TAU*(3.1+unit(seed,12)*.8)+unit(seed,5)*TAU))**1.5;
 const smile=clamp(.07+unit(seed,6)*.21+listening*.25+speaking*.11+.06*Math.sin(t*.69+seed));
 return {blink,smile,jaw:speaking*syllable*.68,brow:clamp(.1+speaking*.24+listening*.18+.09*Math.sin(t*.87+seed)),gazeX:gazeX*(walking?.32:.8),gazeY:gazeY*.45,nod:listening*.026*Math.sin(t*2.3+seed)};
}

// Each cloth weight drives a separate deformation, not a rigid rotation.
// Steps excite the hem with a phase lag; gentle ambient air remains at rest.
export function clothMotion(t,seed,{swing=0,weight=0,speed=0,phase=0,walking=false}={}){
 const wind=.12*Math.sin(t*.81+seed*.037)+.09*Math.sin(t*1.71+seed*.113);
 const stride=walking?clamp(speed/2.8):0;
 const step=walking?phase*TAU:0;
 const sway=clamp((.52*swing-.20*weight)+wind,-1,1);
 const drag=clamp(-.36*stride+.25*Math.cos(step-.8)*stride+wind*.36,-1,1);
 const r1=clamp(.26*Math.sin(t*2.7+seed*.13)+.40*stride*Math.sin(step-.95),-1,1);
 const r2=clamp(.19*Math.cos(t*2.4+seed*.071)+.32*stride*Math.cos(step-.95),-1,1);
 return [sway,drag,r1,r2];
}

export const GARMENTS={
 full:{top:3.44,bottom:.26,amplitude:.25,stiffness:.80},
 bustle:{top:3.44,bottom:.26,amplitude:.20,stiffness:.65},
 mid:{top:3.44,bottom:1.24,amplitude:.22,stiffness:.90},
 short:{top:3.44,bottom:1.66,amplitude:.16,stiffness:.92},
 coat:{top:3.44,bottom:2.18,amplitude:.18,stiffness:.75},
 shawl:{top:4.74,bottom:3.88,amplitude:.10,stiffness:.65}
};
export function garmentDelta(x,y,z,kind,mode){
 const g=GARMENTS[kind],u=clamp((g.top-y)/(g.top-g.bottom)),w=u*u;
 const angle=Math.atan2(x,z),r=Math.hypot(x,z);
 const a=g.amplitude*g.stiffness*w;
 if(mode===0)return [a,0,0];
 if(mode===1)return [0,.025*u*u,a];
 const ripple=(mode===2?Math.sin(angle*3+u*2):Math.cos(angle*3+u*2))*a*.43;
 return [r>1e-6?x/r*ripple:0,.028*w*(mode===2?Math.sin(angle*2):Math.cos(angle*2)),r>1e-6?z/r*ripple:0];
}
const gauss=(x,y,sx,sy)=>Math.exp(-((x/sx)**2+(y/sy)**2));
// Permanent differences in nose, cheeks and jaw: independent of expression
// and stable across time. No historical person's likeness is inferred.
export function faceIdentity(seed){return [unit(seed,301)*2-1,unit(seed,302)*2-1];}
export function identityDelta(x,y,z,mode){
 const front=smooth((z-.16)/.12),side=Math.sign(x);
 if(mode===0){
  const bridge=gauss(x,y-.365,.057,.095)*front,tip=gauss(x,y-.307,.072,.048)*front;
  return [x*.115*tip,0,.026*bridge+.027*tip];
 }
 const cheek=gauss(Math.abs(x)-.17,y-.32,.065,.083)*front;
 const jaw=gauss(Math.abs(x)-.17,y-.15,.095,.080)*front;
 const chin=gauss(x,y-.095,.125,.048)*front;
 return [side*(.017*cheek+.018*jaw),-.007*chin,.016*cheek+.018*chin];
}
// Mouth and neighboring skin share the smile/jaw controls to avoid a
// floating mouth. The cheek motion is localized to the forward face.
export function faceDelta(x,y,z,kind,mode){
 if(kind==="head"&&mode>=2)return identityDelta(x,y,z,mode-2);
 if(kind==="eye"||kind==="iris"||kind==="lid"){
  if(mode===0)return [0,(.399-y)*.96,0];
  if(kind==="iris"&&mode===1)return [.006,0,0];
  if(kind==="iris"&&mode===2)return [0,.0038,0];
  return [0,0,0];
 }
 if(kind==="brow")return [0,.023*(1-.28*clamp(Math.abs(x)/.15)),.002];
 if(kind==="mouth"){
  if(mode===0)return [x*.06,.018*clamp(Math.abs(x)/.062)**1.5,0];
  return [0,-.016*clamp((.238-y)/.022),0];
 }
 const front=smooth((z-.155)/.12);
 if(mode===0){
  const cheek=gauss(Math.abs(x)-.12,y-.30,.067,.079)*front;
  const corner=gauss(Math.abs(x)-.062,y-.233,.045,.031)*front;
  return [Math.sign(x)*.004*corner,.012*cheek+.015*corner,.007*cheek];
 }
 const lower=gauss(x,y-.145,.19,.11)*front;
 return [0,-.018*lower,.003*lower];
}

// Native instanced morphs: positions and smooth normals on every LOD, with
// actual depth/shadow geometry handled by Three's morph pipeline.
export function addMotionTargets(geometry,count,delta){
 const p=geometry.getAttribute("position"),n=geometry.getAttribute("normal");
 geometry.morphTargetsRelative=true;
 geometry.morphAttributes.position=[];geometry.morphAttributes.normal=[];
 const eps=.001;
 for(let mode=0;mode<count;mode++){
  const dp=new Float32Array(p.count*3),dn=new Float32Array(p.count*3);
  for(let i=0;i<p.count;i++){
   const x=p.getX(i),y=p.getY(i),z=p.getZ(i),d=delta(x,y,z,mode);
   dp.set(d,i*3);
   // For small smooth deformations J^-T n ≈ n - (∇d)^T n.
   // Keep the original smooth normals even on merged nonindexed geometry.
   const nx=n.getX(i),ny=n.getY(i),nz=n.getZ(i);
   const dx=delta(x+eps,y,z,mode),dy=delta(x,y+eps,z,mode),dz=delta(x,y,z+eps,mode);
   const dot=q=>((q[0]-d[0])*nx+(q[1]-d[1])*ny+(q[2]-d[2])*nz)/eps;
   let ax=nx-dot(dx),ay=ny-dot(dy),az=nz-dot(dz),len=Math.hypot(ax,ay,az)||1;
   dn.set([ax/len-nx,ay/len-ny,az/len-nz],i*3);
  }
  geometry.morphAttributes.position.push(new THREE.BufferAttribute(dp,3));
  geometry.morphAttributes.normal.push(new THREE.BufferAttribute(dn,3));
 }
 return geometry;
}

// Smooth finger curl, with the wrist/palm anchored. A relaxed pedestrian
// should not have the same rigid, fully extended fingers as a mannequin.
export function handCurlDelta(x,y,z,side=1){
 const u=clamp((-y-.13)/.23),w=u*u;
 return [side*.081*w,.065*w,0];
}
export function handGesture(t,seed,side,{walking=false,chat=false,carry=false}={}){
 const phase=t*1.17+seed*.031+side*.8;
 const ease=.5+.5*Math.sin(phase);
 const grip=carry?.84:chat?.20+.43*ease:walking?.42+.17*ease:.32+.23*ease;
 return {curl:grip,wristPitch:carry?-.06:chat?-.19+.22*Math.sin(phase*1.3):-.065+.06*Math.sin(phase),wristYaw:side*(chat?.14+.12*Math.cos(phase):.10+.03*Math.cos(phase))};
}

// Small, independent posture/breathing cycles. The head counterbalances
// the torso while feet remain grounded by the existing stride solver.
export function upperBodyMotion(t,seed,{walking=false,chat=false}={}){
 const shift=Math.sin(t*.52+seed*.73),breath=Math.sin(t*1.56+seed*.39);
 const pace=walking?.32:1;
 const roll=.024*pace*shift+(chat?.010*Math.sin(t*1.4+seed):0);
 return {roll,pitch:.009*pace*breath,yaw:.013*pace*Math.sin(t*.63+seed),headRoll:-roll*.72,breath:.010*breath};
}
