// Cole Block, c.1900 — separate landmark mesh construction.
// Plan, bay counts, cornice, stair and signage come from the existing
// centennial-photo-derived plat. Joinery, merchandise and colors are interpretive.
import * as THREE from "three";
import {mergeGeometries} from "three/addons/utils/BufferGeometryUtils.js";
import {photoSurface} from "./textures.js";

// The façade is a solid wall with real openings, not panes laid on a box.
// All dimensions are feet. Faces are in local building coordinates.
export function addColeLandmark(b, wallH, api) {
  const {mats,buildingMatrix,put,box,scene,body}=api;
  const hw=b.width/2,hd=b.depth/2,frontN=b.facade.upperBays||13,sideN=b.facade.sideBays||7;
  const brickPhoto=photoSurface("coleBrick");
  const oakPhoto=photoSurface("coleOak");
  const mason=new THREE.MeshStandardMaterial({color:brickPhoto?"#e6ddd2":"#ab8b68",map:brickPhoto?.map||body.map,normalMap:brickPhoto?.normalMap||body.normalMap,normalScale:new THREE.Vector2(.78,.78),roughness:.92,roughnessMap:brickPhoto?.roughnessMap||body.roughnessMap});
  mason.userData.uvFeet=brickPhoto?{u:4.6,v:4.5}:body.userData.uvFeet;
  const oak=new THREE.MeshStandardMaterial({color:oakPhoto?"#d1b9a0":"#65462e",map:oakPhoto?.map||null,normalMap:oakPhoto?.normalMap||null,normalScale:new THREE.Vector2(.42,.42),roughness:.58});
  const stone=new THREE.MeshStandardMaterial({color:"#c3b7a0",normalMap:photoSurface("ashlar")?.normalMap||null,roughness:.86,normalScale:new THREE.Vector2(.45,.45)});
  const iron=new THREE.MeshStandardMaterial({color:"#3c342a",roughness:.69,metalness:.32,normalMap:photoSurface("corniceMetal")?.normalMap||null});
  const cream=new THREE.MeshStandardMaterial({color:"#d5c9af",map:photoSurface("paint")?.map||null,roughness:.78});
  const wallRoom=new THREE.MeshStandardMaterial({color:"#3c3226",roughness:1});
  const cloths=["#857459","#a09277","#68544c","#514f3e","#b5a38d"].map(color=>new THREE.MeshStandardMaterial({color,roughness:1,side:THREE.DoubleSide}));
  const goods=["#746241","#9b8260","#b6ac85","#683d2b","#4d5a43","#88735f"].map(color=>new THREE.MeshStandardMaterial({color,roughness:.90}));
  const brass=mats.doorBrass;
  const glass=new THREE.MeshStandardMaterial({color:"#bac9ce",transparent:true,opacity:.13,depthWrite:false,roughness:.17,metalness:.67,envMapIntensity:1.0,side:THREE.DoubleSide});
  // True glass is a separate plane so the interior is visible through it
  // and does not produce an opaque shadow. Reflections change with viewpoint.
  glass.customProgramCacheKey=()=>"cole-glass-1";
  const panes=[];
  const interiorBack=(name)=>new THREE.MeshStandardMaterial({map:photoSurface(name)?.map||null,color:photoSurface(name)?"#bdb0a1":"#6c5b43",roughness:.95});
  const bankBack=interiorBack("coleBank"),shopBack=interiorBack("coleShop");
  const faceMat=(side)=>new THREE.Matrix4().makeRotationY(side?-Math.PI/2:0).setPosition(side?-hw:0,0,side?0:hd);
  const world=(side)=>buildingMatrix.clone().multiply(faceMat(side));
  const finish=(mat,g,side,repeat=false)=>{
    if(!g.index)g.setIndex(Array.from({length:g.getAttribute("position").count},(_,i)=>i));
    if(repeat){
      const p=g.getAttribute("position"),uv=g.getAttribute("uv"),n=g.getAttribute("normal"),feet=mat.userData.uvFeet||{u:3,v:3};
      for(let i=0;i<p.count;i++){
        const x=p.getX(i),y=p.getY(i),z=p.getZ(i);
        const horiz=Math.abs(n.getX(i))>.6?z:x;
        const vert=Math.abs(n.getY(i))>.6?z:y;
        uv.setXY(i,horiz/feet.u,vert/feet.v);
      }
    }
    g.applyMatrix4(world(side));put(mat,g);
  };
  const rect=(mat,side,x,y,z,w,h,d,repeat=false)=>{
    const g=new THREE.BoxGeometry(w,h,d);g.translate(x,y,z);finish(mat,g,side,repeat);
  };
  const rod=(mat,side,x,y,z,r,h)=>{
    const g=new THREE.CylinderGeometry(r,r,h,10);g.translate(x,y,z);finish(mat,g,side);
  };
  const ball=(mat,side,x,y,z,r)=>{
    const g=new THREE.SphereGeometry(r,9,6);g.translate(x,y,z);finish(mat,g,side);
  };
  const clearPane=(side,x,y,z,w,h)=>{
    const g=new THREE.PlaneGeometry(w,h);g.translate(x,y,z);g.applyMatrix4(world(side));panes.push(g);
  };
  function opening(x,y,w,h,rise=0) {return {x,y,w,h,rise};}
  function drawLoop(path,o){
    const l=o.x-o.w/2,r=o.x+o.w/2,b=o.y-o.h/2,t=o.y+o.h/2;
    path.moveTo(l,b);path.lineTo(l,t);path.quadraticCurveTo(o.x,t+o.rise*2,r,t);path.lineTo(r,b);path.closePath();
  }
  const shell=(side,span,openings)=>{
    const sh=new THREE.Shape();
    sh.moveTo(-span/2,.1);sh.lineTo(span/2,.1);sh.lineTo(span/2,wallH);sh.lineTo(-span/2,wallH);sh.closePath();
    for(const o of openings){const hole=new THREE.Path();drawLoop(hole,o);sh.holes.push(hole);}
    const g=new THREE.ExtrudeGeometry(sh,{depth:1.0,bevelEnabled:false,curveSegments:10,steps:1});
    g.translate(0,0,-1.0);finish(mason,g,side,true);
  };
  const arched=(side,o,seed)=>{
    const {x,y,w,h,rise}=o,top=y+h/2,bottom=y-h/2;
    // Deep sash behind outer opening, with real brick reveals and sloping sill.
    const z=-.38;const ww=w-.23,hh=h-.19;
    rect(wallRoom,side,x,y+.1,-1.48,w+.25,h+rise+.40,.13);
    rect(cream,side,x-w/2+.10,y,z,.15,h,.20);
    rect(cream,side,x+w/2-.10,y,z,.15,h,.20);
    rect(cream,side,x,bottom+.12,z,w-.07,.19,.23);
    rect(cream,side,x,y,z,ww,.13,.19);
    rect(cream,side,x,top-.05,z,ww,.12,.19);
    const arch=new THREE.Shape();
    arch.moveTo(x-w/2-.12,top-.04);arch.quadraticCurveTo(x,top+2*rise-.04,x+w/2+.12,top-.04);
    arch.lineTo(x+w/2+.20,top+.15);
    arch.quadraticCurveTo(x,top+2*rise+.35,x-w/2-.20,top+.15);arch.closePath();
    const g=new THREE.ExtrudeGeometry(arch,{depth:.29,bevelEnabled:true,bevelSize:.035,bevelThickness:.035,bevelSegments:1,steps:1,curveSegments:10});
    g.translate(0,0,-.03);finish(stone,g,side);
    // Voussoir joints carved into the head; dressed keystone gives emphasis.
    rect(stone,side,x,top+rise+.16,.16,.22,.43,.31);
    const sillW=w+.57;
    const sill=new THREE.BoxGeometry(sillW,.16,.66);sill.rotateX(.11);sill.translate(x,bottom-.09,.20);finish(stone,sill,side);
    rect(stone,side,x,bottom-.22,.11,sillW-.08,.14,.56);
    // Cloth folds and shades behind sash, varied without fictitious business details.
    const c=cloths[seed%cloths.length];
    if(seed%5!==1){
      for(const d of [-1,1])for(let i=0;i<4;i++){
        const xx=x+d*(w*.42-i*.08),zz=-.85-(i%2)*.08;
        rect(c,side,xx,y,zz,.10,h*.92,.10);
      }
    }
    if(seed%7===3)rect(c,side,x,y+h*.27,-.80,ww*.94,h*.35,.08);
    // Separate lower and upper transparent lights.
    clearPane(side,x,y+hh*.25,z-.04,ww-.05,hh*.48);
    clearPane(side,x,y-hh*.25,z-.04,ww-.05,hh*.48);
    const head=new THREE.Shape();head.moveTo(x-ww/2,top-.11);head.quadraticCurveTo(x,top+rise*2-.14,x+ww/2,top-.11);head.lineTo(x-ww/2,top-.11);
    const gg=new THREE.ShapeGeometry(head,10);gg.translate(0,0,z-.04);gg.applyMatrix4(world(side));panes.push(gg);
  };
  const frontOpen=[],sideOpen=[];
  const gap=b.width/frontN;
  for(let i=0;i<frontN;i++){
    const x=-hw+gap*(i+.5);
    // Keep photo-derived upper-window placement and count.
    frontOpen.push(opening(x,wallH*.72,b.facade.winW||2.5,b.facade.upperH||6.6,.49));
    frontOpen.push(opening(x,wallH*.45,(b.facade.winW||2.5)*.94,5.58,.46));
    frontOpen.push(opening(x,5.00,gap-.60,8.65,0));
  }
  for(let i=0;i<sideN;i++){
    const x=-hd+(i+.60)*b.depth/(sideN+.5),w=b.facade.sideWinW||2.4,h=b.facade.sideWinH||6.4;
    sideOpen.push(opening(x,wallH*(b.facade.sideY||.8),w,h,.48),opening(x,wallH*.45,w,h*.95,.45));
    if(!(b.facade.sideSkip||[]).includes(i))sideOpen.push(opening(x,b.facade.sideLowY||5.4,w,b.facade.sideLowH||6,.46));
  }
  shell(false,b.width,frontOpen);shell(true,b.depth,sideOpen);
  // Full rear/party walls and roof. No inaccessible fake open rear.
  box(body,0,wallH/2,-hd+.5,b.width,wallH,1);
  box(body,hw-.5,wallH/2,0,1,wallH,b.depth);
  box(mats.roofDark,0,wallH-.26,0,b.width-1.4,.5,b.depth-1.4);
  box(mats.stone,0,.39,0,b.width+.16,.78,b.depth+.16);
  for(let i=0;i<frontOpen.length;i++)if(frontOpen[i].rise>0)arched(false,frontOpen[i],i+3);
  for(let i=0;i<sideOpen.length;i++)arched(true,sideOpen[i],i+9);
  // Actual shop-depth geometry: setback glazing, floor, ceilings and return
  // partitions, individualized shelving/counter objects; interiors illustrative.
  const fz=-.34;
  for(let i=0;i<frontN;i++){
    const o=frontOpen[i*3+2],x=o.x,w=o.w,l=x-w/2,r=x+w/2,bank=i<3;
    const frame=bank?oak:iron,back=bank?bankBack:shopBack;
    rect(wallRoom,false,x,5.1,-5.7,w,9.1,.20);
    rect(back,false,x,5.0,-5.57,w-.10,8.55,.04);
    rect(wallRoom,false,x,9.05,-2.88,w,.19,5.4);
    rect(oak,false,x,.58,-2.90,w,.16,5.4);
    rect(wallRoom,false,l-.04,4.8,-2.9,.19,8.7,5.4);
    rect(wallRoom,false,r+.04,4.8,-2.9,.19,8.7,5.4);
    // Cast iron columns and moldings, including base, capital and central neck.
    for(const xx of [l,r]){
      rect(iron,false,xx,4.86,.08,.19,8.8,.32);
      rect(iron,false,xx,.89,.13,.40,.43,.42);
      rect(iron,false,xx,8.63,.13,.38,.42,.42);
      rod(iron,false,xx,4.85,.20,.095,7.65);
    }
    rect(frame,false,x,8.82,.05,w,.28,.35);
    rect(frame,false,x,7.45,fz,w,.19,.22);
    rect(frame,false,x,9.1,.12,w+.12,.13,.32);
    clearPane(false,x,8.1,fz-.03,w-.48,1.05);
    for(let q=1;q<4;q++)rect(frame,false,l+w*q/4,8.09,fz,.09,1.12,.11);
    const door=i===0;
    if(door){
      // Recessed oak door with glass upper light, panels, brass plate and knob.
      rect(oak,false,x,1.7,-.83,w-.50,2.44,.17);
      rect(oak,false,x,6.98,-.83,w-.50,.27,.17);
      for(const d of [-1,1]){
        rect(oak,false,x+d*(w/2-.36),4.28,-.83,.24,5.22,.17);
        rect(cream,false,x+d*w*.22,1.7,-.72,.50,1.55,.035);
      }
      rect(oak,false,x,3.23,-.83,w-.52,.20,.16);
      clearPane(false,x,5.1,-.80,w-.83,3.50);
      rect(brass,false,x+w*.30,3.23,-.67,.13,.42,.05);ball(brass,false,x+w*.30,3.20,-.55,.10);
      rect(stone,false,x,.44,.02,w,.18,.85);
    }else{
      // Kick plate and paneled apron. Plate glass above is transparent.
      rect(frame,false,x,1.56,.04,w-.19,1.86,.27);
      for(const d of [-1,1])rect(oak,false,x+d*w*.24,1.55,.20,w*.38,1.31,.06);
      rect(stone,false,x,.58,.07,w-.15,.22,.36);
      rect(frame,false,x,2.57,.05,w-.10,.22,.31);
      rect(frame,false,x,5.1,fz,.10,5.05,.17);
      clearPane(false,x-w*.235,5.02,fz-.03,w*.44,4.83);
      clearPane(false,x+w*.235,5.02,fz-.03,w*.44,4.83);
      // Window ledge / actual display counter; different geometry per bay.
      rect(oak,false,x,2.76,-1.20,w-.50,.15,1.45);
      if(bank){
        rect(oak,false,x,3.15,-3.9,w-.55,.90,.76);
        rect(brass,false,x,3.75,-3.9,w-.55,.07,.85);
        for(let q=0;q<6;q++)rod(brass,false,l+.45+q*(w-.9)/5,4.42,-3.65,.025,1.35);
      }else{
        for(let k=0;k<4;k++){
          const xx=l+.66+k*(w-1.32)/3,base=2.85;
          const variant=(i*5+k*3)%6,m=goods[variant],h=.33+((i+k)%4)*.13;
          if(variant%3===0){rod(m,false,xx,base+h/2,-1.18,.19,h);rod(brass,false,xx,base+h+.025,-1.18,.20,.04);}
          else rect(m,false,xx,base+h/2,-1.16,.43,h,.38);
        }
        for(let k=0;k<2;k++){
          const yy=3.4+k*1.2;rect(oak,false,x,yy,-3.2,w-.65,.08,.75);
          for(let j=0;j<4;j++)rect(goods[(i+j+k)%6],false,l+.55+j*(w-1.1)/3,yy+.30,-3.15,.44,.48,.42);
        }
      }
    }
  }
  // Batch all coplanar lights into one draw call (they do not overlap).
  const joined=mergeGeometries(panes,false);
  if(joined){const mesh=new THREE.Mesh(joined,glass);mesh.renderOrder=3;mesh.name="Cole clear plate glass";scene.add(mesh);}
  for(const g of panes)g.dispose();
  // Corner quoin detail and frieze retained from the established model;
  // downspouts and cornice are added by the town builder.
}
