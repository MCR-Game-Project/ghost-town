// East Main, Hurst to Hail: high-detail, photo-informed early-1900s streetscape.
// The existing dataset owns every building, dimension, facade and date.
// Shop contents, trim colors and undocumented construction details are interpretive.
import * as THREE from "three";
import {mergeGeometries} from "three/addons/utils/BufferGeometryUtils.js";
import {photoSurface} from "./textures.js";

const types={
  "grocery-0": ["coleBank","#514c40","bank"],
  "dry-goods-1": ["blockDry","#465249","cloth"],
  "millinery-2": ["blockHats","#736758","hats"],
  "hardware-3": ["blockDrug","#53352c","drug"],
  "boots---shoes-4": ["blockDry","#575141","cloth"],
  "bakery-5": ["blockBakery","#695b41","bread"],
  "barber-6": ["blockBarber","#647064","barber"],
  "zook---johnson-7": ["blockHardware","#3c443c","hardware"],
  "furniture-8": ["blockFurniture","#614731","furniture"],
  "bushnell-house-9": ["blockHotel","#594a3e","hotel"],
};
export const isEastMainLandmark=(b,year)=>year>=1900&&year<1920&&Object.hasOwn(types,b.id)&&["brick-store","frame-store","hotel"].includes(b.kind);
const cache=new WeakMap();
const rng=(s)=>{let h=2166136261;for(const c of String(s))h=Math.imul(h^c.charCodeAt(0),16777619);return (h>>>0)/4294967295;};
function shared(mats){
  if(cache.has(mats))return cache.get(mats);
  const make=(color,extra={})=>new THREE.MeshStandardMaterial({color,roughness:.82,...extra});
  const oakTex=photoSurface("coleOak"),paint=photoSurface("paint"),ash=photoSurface("ashlar");
  const m={oak:make("#cbb09a",{map:oakTex?.map||null,normalMap:oakTex?.normalMap||null,normalScale:new THREE.Vector2(.4,.4),roughness:.55}),
    stone:make("#bdb19c",{normalMap:ash?.normalMap||null,normalScale:new THREE.Vector2(.5,.5)}),
    white:make("#d9d0bb",{map:paint?.map||null}),dark:make("#352c24"),plaster:make("#554a38"),
    glass:make("#b8d0d9",{transparent:true,opacity:.16,metalness:.65,roughness:.19,depthWrite:false,side:THREE.DoubleSide,envMapIntensity:.9}),
    brass:mats.doorBrass,goods:["#aa8e68","#8c5740","#65745c","#c2b18d","#483c2f","#7c6754","#b5a5a1"].map(c=>make(c)),
    frames:new Map(),backs:new Map()};
  cache.set(mats,m);return m;
}

export function addEastMainLandmark(b,wallH,api){
  const {mats,buildingMatrix,put,box,scene,body,frame}=api;
  const s=shared(mats),f=b.facade||{},[backKey,paint,trade]=types[b.id];
  const hw=b.width/2,hd=b.depth/2,frontN=Math.max(2,Math.min(8,f.bays||Math.round(b.width/(frame?14:12)))),upperN=f.upperBays||frontN;
  const panels=[];
  const brick=body; // retains the building's recorded palette and historical brick material
  const frameMat=s.frames.get(paint)||new THREE.MeshStandardMaterial({color:paint,roughness:.67,metalness:frame?0:.18,normalMap:photoSurface(frame?"paint":"corniceMetal")?.normalMap||null,normalScale:new THREE.Vector2(.32,.32)});
  s.frames.set(paint,frameMat);
  const back=s.backs.get(backKey)||new THREE.MeshStandardMaterial({map:photoSurface(backKey)?.map||photoSurface("coleShop")?.map||null,color:"#c7bfb1",emissive:"#30291d",emissiveIntensity:.18,roughness:.95});
  s.backs.set(backKey,back);
  const fac=(side)=>buildingMatrix.clone().multiply(new THREE.Matrix4().makeRotationY(side*Math.PI/2).setPosition(side*hw,0,side?0:hd));
  const finish=(mat,g,side,repeat=false)=>{
    if(!g.index)g.setIndex(Array.from({length:g.getAttribute("position").count},(_,i)=>i));
    if(repeat){
      const p=g.getAttribute("position"),uv=g.getAttribute("uv"),n=g.getAttribute("normal"),feet=mat.userData?.uvFeet||{u:4,v:3.2};
      for(let i=0;i<p.count;i++){
        const x=p.getX(i),y=p.getY(i),z=p.getZ(i),a=Math.abs(n.getX(i))>.6?z:x,c=Math.abs(n.getY(i))>.6?z:y;
        uv.setXY(i,a/feet.u,c/feet.v);
      }
    }
    g.applyMatrix4(fac(side));put(mat,g);
  };
  const rect=(mat,side,x,y,z,w,h,d,repeat=false)=>{
    if(Math.min(w,h,d)<=0)return;
    const g=new THREE.BoxGeometry(w,h,d);g.translate(x,y,z);finish(mat,g,side,repeat);
  };
  const cylinder=(mat,side,x,y,z,r,h,top=r)=>{
    const g=new THREE.CylinderGeometry(top,r,h,10);g.translate(x,y,z);finish(mat,g,side);
  };
  const ball=(mat,side,x,y,z,r,scale=[1,1,1])=>{
    const g=new THREE.SphereGeometry(r,10,7);g.scale(...scale);g.translate(x,y,z);finish(mat,g,side);
  };
  const pane=(side,x,y,z,w,h)=>{
    if(w<=0||h<=0)return;
    const g=new THREE.PlaneGeometry(w,h);g.translate(x,y,z);g.applyMatrix4(fac(side));panels.push(g);
  };
  const opening=(x,y,w,h,rise=0)=>({x,y,w,h,rise});
  const outline=(p,o)=>{
    const l=o.x-o.w/2,r=o.x+o.w/2,lo=o.y-o.h/2,hi=o.y+o.h/2;
    p.moveTo(l,lo);p.lineTo(l,hi);if(o.rise>.001)p.quadraticCurveTo(o.x,hi+2*o.rise,r,hi);else p.lineTo(r,hi);p.lineTo(r,lo);p.closePath();
  };
  const shell=(side,width,openings)=>{
    const shape=new THREE.Shape();shape.moveTo(-width/2,.16);shape.lineTo(width/2,.16);shape.lineTo(width/2,wallH);shape.lineTo(-width/2,wallH);shape.closePath();
    for(const o of openings){const hole=new THREE.Path();outline(hole,o);shape.holes.push(hole);}
    const depth=frame?.48:.85,g=new THREE.ExtrudeGeometry(shape,{depth,bevelEnabled:false,curveSegments:10,steps:1});g.translate(0,0,-depth);finish(brick,g,side,true);
  };
  const window=(side,o,seed)=>{
    const {x,y,w,h,rise}=o,top=y+h/2,bottom=y-h/2,z=frame?-.17:-.33;
    const casing=f.hood==="white"?s.white:(f.hood==="cream"?mats.trim:s.stone),c=frame?s.white:mats.trim;
    const ww=w-.18,hh=h-.21;
    rect(s.dark,side,x,y+rise*.25,-(frame?.78:1.3),w+.24,h+rise+.2,.13);
    // Real sash, glazing beads, sill and arch dressed as separate geometry.
    for(const d of [-1,1])rect(c,side,x+d*(w/2-.065),y,z,.15,h,.22);
    rect(c,side,x,bottom+.09,z,ww,.16,.2);
    rect(c,side,x,top-.06,z,ww,.15,.2);
    rect(c,side,x,y,z,ww,.13,.2);
    if(frame||seed%3===0)for(const dy of [-hh*.25,hh*.25])rect(c,side,x,y+dy,z,.065,hh*.48,.12);
    if(rise>.08){
      const a=new THREE.Shape();a.moveTo(x-w/2-.12,top-.03);a.quadraticCurveTo(x,top+2*rise-.03,x+w/2+.12,top-.03);a.lineTo(x+w/2+.22,top+.16);a.quadraticCurveTo(x,top+2*rise+.37,x-w/2-.22,top+.16);a.closePath();
      const g=new THREE.ExtrudeGeometry(a,{depth:.25,bevelEnabled:true,bevelSegments:1,bevelSize:.03,bevelThickness:.03,steps:1,curveSegments:12});g.translate(0,0,-.015);finish(casing,g,side);
      rect(casing,side,x,top+rise+.14,.12,.19,.35,.30);
      const sh=new THREE.Shape();sh.moveTo(x-ww/2,top-.08);sh.quadraticCurveTo(x,top+rise*2-.09,x+ww/2,top-.08);sh.closePath();
      const gg=new THREE.ShapeGeometry(sh,10);gg.translate(0,0,z-.05);gg.applyMatrix4(fac(side));panels.push(gg);
    }else{
      rect(casing,side,x,top+.17,.14,w+.46,.29,.48);
      if(f.heavyCaps){
        rect(s.stone,side,x,top+.4,.27,w+.89,.42,.67);
        rect(s.stone,side,x,top+.7,.32,w+1.1,.16,.76);
      }
    }
    const sill=new THREE.BoxGeometry(w+.52,.14,.53);sill.rotateX(.10);sill.translate(x,bottom-.07,.14);finish(casing,sill,side);
    rect(casing,side,x,bottom-.20,.09,w+.41,.13,.41);
    // Vary curtains and roller shades. The genuine geometry changes parallax.
    const curtain=s.goods[(seed+2)%s.goods.length],dep=frame?-.51:-.82;
    if(seed%4!==1)for(const d of [-1,1])for(let j=0;j<4;j++)rect(curtain,side,x+d*(w*.41-j*.065),y,dep-(j%2)*.05,.07,h*.92,.075);
    if(seed%5===1)rect(s.goods[3],side,x,y+h*.26,dep,ww*.9,h*.37,.058);
    pane(side,x,y+hh*.25,z-.045,ww-.04,hh*.48);pane(side,x,y-hh*.25,z-.045,ww-.04,hh*.48);
  };
  const archRise=(kind,w)=>kind==="round"?Math.min(w*.45,.82):kind==="segmental"?Math.min(w*.21,.48):0;
  const upper=[],ground=[],ug=b.width/upperN,gap=b.width/frontN;
  const arch=f.arches||(frame?"flat":"segmental"),doorAt=f.door==="left"?0:f.door==="center"?Math.floor((frontN-1)/2):f.door==="none"?-1:frontN-1;
  for(let i=0;i<upperN&&b.stories>1;i++){
    const x=-hw+ug*(i+.5),w=Math.min(f.winW||Math.max(2.1,ug*.49),ug-.65);
    const desiredH=f.upperH||(b.stories>2?6.1:f.tall?8.3:6.7);
    const center=wallH*(f.upperY||.72),h=Math.min(desiredH,(wallH-center-2.15)*2);
    upper.push(opening(x,center,w,h,archRise(arch,w)));
    if(b.stories>2)upper.push(opening(x,wallH*.45,w*.94,Math.min(5.8,wallH*.22),archRise(arch,w*.94)));
  }
  for(let i=0;i<frontN;i++){
    const x=-hw+gap*(i+.5);
    // A wide storefront recess with the doorway on the documented side.
    ground.push(opening(x,4.95,Math.max(2.6,gap-.72),8.35,0));
  }
  shell(0,b.width,[...upper,...ground]);
  box(body,0,wallH/2,-hd+.42,b.width,wallH,.84);
  for(const side of [-1,1]){
    if((b.party||[]).includes(side<0?"left":"right")||!f.sideBays){box(body,side*(hw-.42),wallH/2,0,.84,wallH,b.depth);continue;}
    const list=[],n=f.sideBays,spacing=b.depth/(n+.5);
    for(let i=0;i<n;i++){
      const x=(side>0?-1:1)*(-hd+(i+.6)*spacing),w=Math.min(f.sideWinW||2.4,spacing-.7),h=f.sideWinH||5.5;
      if(b.stories>1)list.push(opening(x,wallH*(f.sideY||.68),w,h,archRise(f.sideArch||arch,w)));
      if(b.stories>2&&f.sideY)list.push(opening(x,wallH*.45,w,h*.95,archRise(f.sideArch||arch,w)));
      if(f.sideRows===2&&!(f.sideSkip||[]).includes(i))list.push(opening(x,f.sideLowY||5.6,w,f.sideLowH||h,archRise(f.sideArch||arch,w)));
    }
    shell(side,b.depth,list);list.forEach((o,i)=>window(side,o,i+6));
  }
  box(mats.roofDark,0,wallH-.24,0,b.width-1.3,.42,b.depth-1.3);
  box(mats.stone,0,.34,0,b.width+.10,.65,b.depth+.10);
  upper.forEach((o,i)=>window(0,o,Math.floor(rng(b.id)*100)+i));
  // A sheet of real glass fronts a small room, with fixtures/merchandise in 3D.
  for(let i=0;i<ground.length;i++){
    const {x,w}=ground[i],l=x-w/2,r=x+w/2,z=-.30,door=i===doorAt;
    const depth=Math.min(7.4,b.depth*.30),bk=-depth;
    rect(s.plaster,0,x,4.95,bk,w,8.45,.18);
    rect(back,0,x,4.99,bk+.12,w-.16,8.27,.035);
    rect(s.dark,0,x,9.05,bk/2,w,.18,depth);
    rect(s.oak,0,x,.70,bk/2,w,.13,depth);
    for(const xx of [l,r])rect(s.plaster,0,xx,4.9,bk/2,.15,8.4,depth);
    // Plinths, slim columns, capitals, full-width cornice and divided transoms.
    for(const xx of [l,r]){
      rect(frameMat,0,xx,4.85,.08,.23,8.5,.38);
      rect(s.stone,0,xx,.87,.12,.43,.42,.48);
      rect(frameMat,0,xx,8.65,.12,.42,.50,.48);
      if(!frame)cylinder(frameMat,0,xx,4.83,.25,.10,7.42,.085);
    }
    rect(frameMat,0,x,9.03,.12,w+.12,.24,.40);
    rect(frameMat,0,x,8.80,.18,w+.20,.12,.45);
    rect(frameMat,0,x,7.36,z,w,.18,.23);
    pane(0,x,8.02,z-.04,w-.25,1.12);
    for(let j=1;j<Math.ceil(w/1.75);j++)rect(frameMat,0,l+w*j/Math.ceil(w/1.75),8.0,z,.08,1.18,.12);
    // A narrow recessed glazed timber door gives access visually; interiors are
    // exhibition-depth reconstructions and not navigable.
    if(door){
      const dw=Math.min(3.5,w*.72),dx=w>5?x+(i===0?-1:1)*(w-dw)/2:x;
      const dz=-.85,dh=6.54;
      rect(s.oak,0,dx,1.91,dz,dw-.13,2.32,.18);
      rect(s.oak,0,dx,6.99,dz,dw-.13,.22,.20);
      rect(s.oak,0,dx,3.11,dz,dw-.12,.19,.20);
      for(const d of [-1,1]){
        rect(s.oak,0,dx+d*(dw/2-.08),4.36,dz,.17,dh,.18);
        rect(s.white,0,dx+d*dw*.21,1.90,dz+.095,dw*.31,1.58,.04);
      }
      pane(0,dx,5.06,dz+.035,dw-.38,3.56);
      rect(s.brass,0,dx+(i===0?1:-1)*(dw/2-.22),3.22,dz+.13,.12,.32,.045);
      ball(s.brass,0,dx+(i===0?1:-1)*(dw/2-.22),3.22,dz+.24,.085);
      rect(s.stone,0,dx,.68,z,dw+.18,.21,1.1);
      // Side display adjacent to narrower door.
      if(w-dw>.85){
        const sw=w-dw-.14,sx=x-(dx-x)*dw/(w-dw);
        rect(frameMat,0,sx,1.54,.05,sw,1.72,.25);
        rect(frameMat,0,sx,2.49,.04,sw,.16,.28);
        pane(0,sx,4.91,z-.04,sw-.10,4.62);
      }
    }else{
      rect(frameMat,0,x,1.60,.04,w-.14,1.77,.29);
      for(const d of [-1,1])rect(s.oak,0,x+d*w*.25,1.58,.21,w*.42,1.30,.045);
      rect(s.stone,0,x,.79,.06,w-.14,.20,.36);
      rect(frameMat,0,x,2.57,.05,w-.07,.17,.32);
      const n=Math.max(2,Math.ceil(w/3.2)),cw=w/n;
      for(let q=0;q<n;q++){
        const xx=l+cw*(q+.5);pane(0,xx,4.96,z-.035,cw-.09,4.71);
        if(q<n-1)rect(frameMat,0,l+cw*(q+1),4.96,z,.09,4.79,.16);
      }
    }
    // Front counter and era-appropriate display silhouettes, distinct by trade.
    const usable=w-.46;
    if(!door){
      rect(s.oak,0,x,2.78,-1.25,usable,.13,1.50);
      if(trade==="bank"||trade==="hotel"){
        rect(s.oak,0,x,3.1,-3.2,usable,.93,.79);
        rect(s.oak,0,x,3.64,-3.2,usable+.07,.10,.94);
        if(trade==="bank")for(let j=0;j<Math.ceil(w/.55);j++)cylinder(s.brass,0,l+.27+j*(w-.54)/Math.ceil(w/.55),4.3,-3.0,.024,1.24);
      }else if(trade==="furniture"){
        for(const dx of [-w*.23,w*.23]){
          rect(s.oak,0,x+dx,2.90,-1.8,.95,.16,.95);
          rect(s.oak,0,x+dx,3.42,-2.18,.95,1.03,.10);
          for(const ox of [-.39,.39])for(const oz of [-.39,.39])rect(s.oak,0,x+dx+ox,2.49,-1.8+oz,.10,.73,.10);
        }
      }else if(trade==="barber"){
        const chrome=s.brass;rect(s.oak,0,x,3.0,-2.2,usable,.24,.63);
        for(let j=0;j<3;j++){cylinder(s.goods[2+j],0,x+(j-1)*.55,3.30,-2.0,.17,.37,.13);cylinder(chrome,0,x+(j-1)*.55,3.51,-2.0,.10,.08);}
      }else{
        const count=Math.max(3,Math.floor(usable/.80));
        for(let j=0;j<count;j++){
          const xx=l+.40+j*(w-.80)/Math.max(1,count-1),m=s.goods[(i+j)%s.goods.length],r=.18+rng(b.id+j)*.10;
          if(trade==="hats"){
            cylinder(m,0,xx,2.92,-1.35,r*1.5,.075);cylinder(m,0,xx,3.08,-1.35,r,.31,r*.83);
          }else if(trade==="drug"){
            cylinder(m,0,xx,3.09,-1.26,r*.68,.43,r*.51);cylinder(s.goods[3],0,xx,3.33,-1.26,r*.45,.08);rect(s.white,0,xx,3.07,-1.26+r*.68,.17,.18,.018);
          }else if(trade==="bread"){
            ball(s.goods[0],0,xx,2.99,-1.24,r,[1.35,.69,.86]);
          }else if(trade==="cloth"){
            for(let k=0;k<3;k++)rect(s.goods[(i+j+k)%s.goods.length],0,xx,2.90+k*.13,-1.29,.53,.13,.39);
          }else{
            rect(m,0,xx,3.02,-1.25,.39,.38,.38);rect(s.white,0,xx,3.04,-1.05,.24,.16,.012);
          }
        }
      }
    }
    // Ceiling pendant behind glass for soft period atmosphere (no real-time
    // local lights, so the full block remains economical to render).
    cylinder(s.brass,0,x,7.84,-2.1,.035,1.20);
    ball(s.white,0,x,7.13,-2.1,.23,[1,.73,1]);
  }
  const glassGeo=mergeGeometries(panels,false);
  if(glassGeo){const mesh=new THREE.Mesh(glassGeo,s.glass);mesh.renderOrder=3;mesh.name="East Main plate glass: "+b.id;scene.add(mesh);}
  for(const p of panels)p.dispose();
}
