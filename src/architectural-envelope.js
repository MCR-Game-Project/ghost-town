// Low-rise architecture generator. Walls are constructed around real apertures;
// timber, stone and masonry surfaces use the engine's shared, foot-scaled materials.
import * as THREE from "three";
import {addOrnamentalPorch,addCantedBay,addGableTrim,addTurret} from "./ornamental-architecture.js";
const clamp=(v,a,b)=>Math.min(b,Math.max(a,v));
export function addArchitecturalEnvelope(b,p,api){
 const {mats,box,put,buildingMatrix,scaleBoxUVs,body,gableFrontAt,gableAt,trueHip,clapboardTriangle,localBox,boxGeometry}=api;
 const {family,wallH:H,foundation:F,floorH,roof,rise,frame,modern,frontBays,sideBays}=p;
 const W=b.width,D=b.depth,hw=W/2,hd=D/2;
 const trim=frame?mats.trim:mats.stone, dark=mats.trimDark, roofMat=p.roofMaterial==="metal"?mats.tin:p.roofMaterial==="slate"?mats.roofSlate:mats.roof;
 const base=modern?mats.concreteBase:mats.stone, glass=mats.glass;
 const shell=.55;
 function localRect(mat,angle,x,y,z,w,h,d){
  if(!(w>.001&&h>.001&&d>.001))return;
  const geo=boxGeometry(w,h,d);
  if(mat!==glass)scaleBoxUVs(geo,w,h,d,mat);
  geo.translate(x,y,z);geo.rotateY(angle);geo.applyMatrix4(buildingMatrix);put(mat,geo);
 }
 const face=(side,mat,x,y,z,w,h,d)=>localRect(mat,side*Math.PI/2,x,y,z,w,h,d);
 // Extruded appearance with a recessed arched light: cover the two upper
 // corners with actual masonry geometry and add a shaped stone/wood surround.
 function archHead(side,x,hi,z,w,h,kind){
  const rise=Math.min(w*.46,h*.24),spring=hi-rise,steps=12,angle=side*Math.PI/2;
  const make=(mat,verts)=>{
   const geo=new THREE.BufferGeometry();
   geo.setAttribute("position",new THREE.Float32BufferAttribute(verts,3));
   const feet=mat.userData?.uvFeet||{u:4,v:3.2},uv=[];
   for(let i=0;i<verts.length;i+=3)uv.push(verts[i]/feet.u,verts[i+1]/feet.v);
   geo.setAttribute("uv",new THREE.Float32BufferAttribute(uv,2));
   geo.setIndex(Array.from({length:verts.length/3},(_,i)=>i));
   geo.computeVertexNormals();geo.rotateY(angle);geo.applyMatrix4(buildingMatrix);put(mat,geo);
  };
  const curve=t=>spring+rise*(kind==="pointed"?1-Math.pow(Math.abs(t),1.55):Math.sqrt(Math.max(0,1-t*t)));
  const skin=[],band=[];
  for(let i=0;i<steps;i++){
   const a=-1+2*i/steps,c=-1+2*(i+1)/steps;
   const ax=x+w*a/2,cx=x+w*c/2,ay=curve(a),by=curve(c);
   skin.push(ax,ay,z+.015,cx,by,z+.015,cx,hi,z+.015,ax,ay,z+.015,cx,hi,z+.015,ax,hi,z+.015);
   const rz=z+.12,th=.14;
   band.push(ax,ay-th,rz,cx,by-th,rz,cx,by+th,rz,ax,ay-th,rz,cx,by+th,rz,ax,ay+th,rz);
  }
  make(body,skin);make(trim,band);
 }
 const wall=(side,mat,x,y,z,w,h,d)=>face(side,mat,x,y,z,w,h,d);
 const doorIndex=p.door==="left"?0:p.door==="right"?frontBays-1:p.family==="residential"&&p.plan==="gable-front"&&frontBays%2===0?Math.floor(frontBays/2):Math.floor((frontBays-1)/2);
 const doorW=family==="industrial"||family==="utility"?clamp(W*.32,5,13):family==="worship"||family==="institution"?4.6:2.95;
 // Raised foundations, sill course and drip edge.
 box(base,0,F/2,0,W+.16,F,D+.16);
 box(base,0,F-.06,0,W+.37,.22,D+.37);
 const party=b.party||[];
 for(let side=0;side<4;side++){
  const len=side%2?D:W,z=side%2?hw:hd,front=side===0;
  const sideWall=side%2===1,covered=side===1&&party.includes("right")||side===3&&party.includes("left");
  const n=covered?0:front?frontBays:sideWall?sideBays:Math.max(1,Math.min(frontBays,Math.round(len/12)));
  const gap=len/Math.max(n,1);
  const Ww=clamp(gap*(family==="industrial"?.60:family==="institution"?.52:.34),1.35,family==="industrial"?6:family==="institution"?5:3.5);
  let entrance=front&&!covered;
  const dc=doorIndex;
  for(let floor=0;floor<p.floors;floor++){
   const low=F+floor*floorH, high=low+floorH;
   const isDoor=entrance&&floor===0;
   const windowHeight=family==="worship"?floorH*.59:family==="institution"?floorH*.56:family==="industrial"?floorH*.54:family==="utility"?floorH*.35:floorH*.51;
   const wy=low+floorH*(family==="worship"?.54:.56), wh=Math.min(windowHeight,floorH-2.2);
   const openings=[];
   for(let i=0;i<n;i++){
    let x=-len/2+gap*(i+.5);
    if(isDoor&&i===dc){
     const dw=Math.min(doorW,gap-.6),dh=Math.min(floorH-.75,family==="industrial"||family==="utility"?8.5:family==="worship"||family==="institution"?8.1:6.75);
     openings.push({x,w:dw,lo:low,hi:low+dh,door:true});continue;
    }
    if(family==="utility"&&i%2===1)continue;
    openings.push({x,w:Ww,lo:wy-wh/2,hi:wy+wh/2});
   }
   // Horizontal bands, then piers between openings; masonry face is absent at the opening.
   const ys=[low,high,...openings.flatMap(o=>[o.lo,o.hi])].sort((a,b)=>a-b);
   const levels=ys.filter((v,i)=>i===0||v-ys[i-1]>.001);
   for(let j=0;j<levels.length-1;j++){
    const y0=levels[j],y1=levels[j+1],mid=(y0+y1)/2;
    const active=openings.filter(o=>o.lo<mid&&o.hi>mid).sort((a,b)=>a.x-b.x);
    let edge=-len/2;
    for(const o of active){const l=o.x-o.w/2;wall(side,body,(l+edge)/2,mid,z-shell/2,l-edge,y1-y0,shell);edge=o.x+o.w/2;}
    wall(side,body,(len/2+edge)/2,mid,z-shell/2,len/2-edge,y1-y0,shell);
   }
   for(const o of openings){
    const h=o.hi-o.lo,y=(o.lo+o.hi)/2,x=o.x,w=o.w;
    const inset=z-.38;
    // Real jambs, head, sill and sash inside the wall plane.
    const edge=.13;
    wall(side,dark,x,y,inset-.05,w,h,.12);
    for(const s of [-1,1])wall(side,trim,x+s*(w/2-edge/2),y,z-.13,edge,h,.26);
    wall(side,trim,x,o.hi-edge/2,z-.12,w,edge,.25);
    if(o.door){
     wall(side,dark,x,y,inset+.08,w-.25,h-.15,.12);
     const panelW=(w-.32)/2;
     for(const s of [-1,1]){
      wall(side,trim,x+s*panelW*.5,o.lo+h*.28,inset+.17,panelW*.70,h*.31,.075);
      if(family!=="utility"&&family!=="industrial")wall(side,glass,x+s*panelW*.5,o.lo+h*.72,inset+.17,panelW*.66,h*.28,.055);
     }
     wall(side,mats.doorBrass||trim,x+w*.31,o.lo+h*.47,inset+.26,.10,.10,.10);
     wall(side,base,x,F-.09,z+.20,w+.95,.22,.8);
     if(front&&!p.porch){
      const steps=Math.ceil(F/.45);
      for(let i=0;i<steps;i++){const sh=(i+1)*F/steps;wall(side,base,x,sh/2,z+.46+(steps-i)*.45,w+1.1,sh,.75);}
     }
    }else{
     wall(side,glass,x,y,inset+.08,w-.30,h-.27,.07);
     wall(side,trim,x,o.lo-.035,z+.10,w+.42,.18,.48);
     wall(side,trim,x,o.lo+edge/2,z-.13,w,edge,.2);
     const bars=p.sash==="six"?2:p.sash==="two"||p.sash==="three"||family==="industrial"||family==="worship"?1:0;
     for(let i=1;i<=bars;i++)wall(side,trim,x-w/2+w*i/(bars+1),y,inset+.15,.075,h-.22,.08);
     if(p.sash!=="one"||family==="industrial"||family==="worship")wall(side,trim,x,y,inset+.16,w-.20,.085,.09);
     if(p.sash==="six")for(const s of [-1,1])wall(side,trim,x,y+s*h*.25,inset+.16,w-.19,.065,.09);
     // Stone lintels and slightly projecting drip caps. Segmental masonry is an
     // approximation using small voussoirs, never painted across the glass.
     if(!frame&&!modern){
      wall(side,trim,x,o.hi+.105,z+.065,w+.40,.21,.27);
      if(p.arches!=="flat")archHead(side,x,o.hi,z,w-.22,h,p.arches);
     }else { wall(side,trim,x,o.hi+.09,z+.065,w+.28,.18,.23); if(p.arches==="pointed")archHead(side,x,o.hi,z,w-.22,h,p.arches); }
    }
   }
  }
  // Corner boards/piers and eave frieze are shadow-producing geometry, not decals.
  for(const sign of [-1,1])wall(side,trim,sign*(len/2-.12),(H+F)/2,z+.015,.24,H-F,.15);
  wall(side,trim,0,H-.17,z+.075,len+.05,.34,.29);
  if(!modern&&(!frame||p.plan==="italianate"))for(let i=0;i<Math.min(20,Math.max(3,Math.floor(len/3)));i++){
   const count=Math.min(20,Math.max(3,Math.floor(len/3)));wall(side,trim,-len/2+len*(i+.5)/count,H-.48,z+.09,.24,.42,.3);
  }
 }
 function gableEnd(side,span,z){
  if(!p.half||family!=="residential"||rise<5.2||span<13){
   const along=side%2?"x":"z",sign=side===2||side===3?-1:1;
   clapboardTriangle(body,span,rise*.96,H,along,sign*z,0,0);return;
  }
  const w=Math.min(2.5,span*.16),h=Math.min(3.4,rise*.40),y=rise*.41,shape=new THREE.Shape();
  shape.moveTo(-span/2,0);shape.lineTo(span/2,0);shape.lineTo(0,rise*.96);shape.closePath();
  const aperture=new THREE.Path();aperture.moveTo(-w/2,y-h/2);aperture.lineTo(-w/2,y+h/2);aperture.lineTo(w/2,y+h/2);aperture.lineTo(w/2,y-h/2);aperture.closePath();shape.holes.push(aperture);
  const geo=new THREE.ExtrudeGeometry(shape,{depth:.48,bevelEnabled:false});
  if(!geo.index)geo.setIndex(Array.from({length:geo.attributes.position.count},(_,i)=>i));
  const uv=geo.attributes.uv,feet=body.userData?.uvFeet||{u:4,v:3.2};for(let i=0;i<uv.count;i++)uv.setXY(i,uv.getX(i)/feet.u,uv.getY(i)/feet.v);
  geo.translate(0,H,z-.48);geo.rotateY(side*Math.PI/2);geo.applyMatrix4(buildingMatrix);put(body,geo);
  wall(side,dark,0,H+y,z-.39,w,h,.1);wall(side,glass,0,H+y,z-.27,w-.23,h-.23,.065);
  for(const sign of [-1,1])wall(side,trim,sign*(w/2-.07),H+y,z-.10,.14,h,.20);
  for(const sign of [-1,1])wall(side,trim,0,H+y+sign*(h/2-.07),z-.10,w,.14,.20);
  wall(side,trim,0,H+y,z-.18,w-.18,.085,.1);wall(side,trim,0,H+y-h/2-.03,z+.09,w+.35,.17,.42);
 }
 box(body,0,H-.09,0,W,.18,D);
 if(roof==="front-gable"){
  gableFrontAt(W,D,rise,H,roofMat,0,0);
  for(const side of [0,2])gableEnd(side,W,hd);
 }else if(roof==="side-gable"){
  gableAt(W,D,rise,H,roofMat,0,0);
  for(const side of [1,3])gableEnd(side,D,hw);
 }else if(roof==="hip")trueHip(W,D,rise,H,roofMat,0,0,.95);
 else {
  box(mats.roofDark,0,H-.10,0,W-.20,.20,D-.20);
  for(const side of [0,1,2,3]){
   const len=side%2?D:W,z=side%2?hw:hd;
   wall(side,body,0,H+.46,z-.20,len,.95,.40);
   wall(side,trim,0,H+.99,z-.18,len+.15,.18,.55);
  }
 }
 // Slim drainage paths and downpipes; keep party faces clear.
 if(roof!=="flat")for(const side of roof==="front-gable"?[1,3]:roof==="side-gable"?[0,2]:[0,1,2,3]){
  const len=side%2?D:W,z=side%2?hw:hd;
  wall(side,dark,0,H-.09,z+.92,len+1.8,.18,.26);
  wall(side,dark,len/2-.55,(H+F)/2,z+.16,.14,H-F,.14);
 }
 let top=H+rise+(roof==="flat"?1.10:0);
 if(p.porch){
  const w=clamp(W*.62,9,W-1),depth=5.5,y=F+floorH*.83;
  const doorX=-hw+(W/frontBays)*(doorIndex+.5);
  const center=clamp(doorX,-hw+w/2,hw-w/2);
  addOrnamentalPorch(api,{x:center,z:hd,w,depth,F,top:y,doorX,rounded:p.ornament?.porchStyle==="rounded",craftsman:p.craftsman||p.modern||p.ornament?.porchStyle==="simple",roofMat});

 }
 if(p.ornament?.gableTrim&&roof==="front-gable")addGableTrim(api,{x:0,z:hd+.18,w:W+.5,y:H,rise});
 if(p.ornament?.bay&&family==="residential"&&W>=18&&!p.porch){
  const bx=doorIndex<frontBays/2?W*.27:-W*.27;
  addCantedBay(api,{x:bx,z:hd,w:Math.min(7,W*.28),F,h:floorH*.87,body,roofMat});
 }
 if(p.ornament?.turret&&family==="residential"&&W>=22&&!p.porch){
  const r=Math.min(3.5,W*.13),doorX=-hw+W/frontBays*(doorIndex+.5);
  const baySide=doorIndex<frontBays/2?1:-1;
  // A bay and turret must not occupy the same corner or obstruct the entry.
  const tx=(p.ornament.bay?-baySide:baySide)*(hw-r);
  if(Math.abs(tx-doorX)>r+1.65)top=Math.max(top,addTurret(api,{x:tx,z:hd+.26,F,h:H-F+2,r,body,roofMat}));
 }
 if(p.family==="residential"&&!modern&&roof!=="flat"){
  const cx=hw*.27,cz=-hd*.1;
  box(mats.brick.dark,cx,H+rise*.6+1,cz,1.45,rise*.8+2.5,1.5);
  box(base,cx,H+rise+2.2,cz,1.75,.32,1.8);top+=2.4;
 }
 if(p.steeple||p.cupola){
  const towerW=clamp(Math.min(W,D)*.25,5,12),towerH=p.steeple?clamp(W*.43,9,21):5,cy=H+rise;
  box(body,0,(H+cy+towerH)/2,0,towerW,cy+towerH-H,towerW);
  for(const side of [0,1,2,3]){
   const z=towerW/2;
   wall(side,trim,0,cy+towerH*.67,z+.05,towerW*.45,towerH*.39,.22);
   wall(side,dark,0,cy+towerH*.67,z+.19,towerW*.33,towerH*.30,.12);
   for(let j=-2;j<=2;j++)wall(side,trim,0,cy+towerH*.67+j*towerH*.047,z+.27,towerW*.33,.09,.12);
  }
  const spire=p.steeple?towerW*1.4:towerW*.55;
  const geo=new THREE.ConeGeometry(towerW*.74,spire,4);geo.rotateY(Math.PI/4);geo.translate(0,cy+towerH+spire/2,0);geo.applyMatrix4(buildingMatrix);put(roofMat,geo);
  top=cy+towerH+spire;
 }
 return top;
}
