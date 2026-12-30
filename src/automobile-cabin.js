import * as THREE from "three";
import {makeSeatedPerson} from "./seated-person.js";
import {crownedPanel,cabButtonTuft} from "./vehicle-detail.js";
// Measured in feet, facing +z. Illustrative era body classes, not exact manufacturer CAD.
// belt, roof, front/rear at belt, front/rear at roof, lower/upper half-width, seating.
const CABINS={
 sedan20s:[4.0,6.05,1.7,-4.7,1.45,-3.75,2.23,2.00,3.3],
 sedan31:[4.12,6.16,1.7,-4.85,1.42,-3.85,2.14,1.99,3.50],
 sedan34:[4.48,6.15,2.45,-5.15,1.52,-2.95,2.34,2.10,3.70],
 pickupA:[4.05,6.05,1.85,-1.35,1.62,-1.1,2.23,2.04,3.40],
 rounded:[3.95,5.56,1.50,-5.1,-.55,-3.25,2.31,1.84,3.16],
 fifties:[3.57,5.02,1.65,-5.2,-.21,-3.55,2.58,2.16,2.73],
 finned:[3.19,4.48,2.12,-4.9,.30,-3.3,2.64,2.38,2.22],
 sixties:[3.14,4.50,2.23,-4.3,.56,-3.35,2.77,2.49,2.22],
 pickup40s:[4.1,6.32,2.00,-1.30,1.42,-1.03,2.32,2.10,3.55],
 pickup60s:[3.84,6.00,1.80,-1.60,.78,-1.44,2.78,2.55,3.22],
 modern:[3.05,4.55,2.30,-4.6,.52,-3.0,2.56,2.25,2.27]
};
export const cabinSpec=style=>CABINS[style]||null;
const glass=new THREE.MeshPhysicalMaterial({name:"Thin automotive glazing",color:0x94b2bf,roughness:.11,metalness:0,ior:1.50,specularIntensity:.93,transparent:true,opacity:.23,depthWrite:false,side:THREE.DoubleSide,clearcoat:1,clearcoatRoughness:.10});
// Stronger reflections at glancing angles, clearer looking straight through the pane.
glass.onBeforeCompile=shader=>{
 shader.fragmentShader=shader.fragmentShader.replace("#include <normal_fragment_maps>","#include <normal_fragment_maps>\n diffuseColor.a=mix(0.12,0.54,pow(1.0-abs(dot(normal,normalize(vViewPosition))),3.0));");
};
glass.customProgramCacheKey=()=>"period-glass-fresnel-51";
export const automobileGlass=()=>glass;
// Flat panes with separate edge seals; no solid extrusion through the passenger compartment.
function quad(k,mat,p){
 const geo=new THREE.BufferGeometry();
 const points=[...p[0],...p[1],...p[2],...p[0],...p[2],...p[3]];if(mat!==glass)points.push(...p[2],...p[1],...p[0],...p[3],...p[2],...p[0]);geo.setAttribute("position",new THREE.Float32BufferAttribute(points,3));
 geo.computeVertexNormals();k.put(mat,geo);
}
const interp=(a,b,t)=>a.map((v,i)=>v+(b[i]-v)*t);
function pane(k,p,trim,glassMat=glass){
 quad(k,glassMat,p);
 for(let i=0;i<4;i++)k.rod(trim,p[i],p[(i+1)%4],.026,6);
}

// Steering column is fixed; the rim, hub and spokes rotate as one physical assembly.
export function steeringAssembly(k,{x,y,z,r,tilt=0,material,metal,shaft}){
 const draw=(a)=>{a.ring(material,r,.036,0,0,0,"z",36);
  a.cyl(metal,r*.16,r*.16,.12,0,0,0,"z",16);
  for(let i=0;i<3;i++){const q=i*Math.PI*2/3+Math.PI/2;a.rod(metal,[0,0,0],[Math.cos(q)*r*.94,Math.sin(q)*r*.94,0],.032,8);}
 };
 const mount=new THREE.Group(),wheel=new THREE.Group();mount.name="steering-column";wheel.name="steering-wheel";
 mount.position.set(x,y,z);mount.rotation.x=tilt;mount.add(wheel);
 if(k.carRig){
  const wk=new k.constructor();draw(wk);wk.addTo(wheel);k.carRig.body.add(mount);
  k.carRig.steering={mount,wheel,r,tilt,x,y,z};
 }else k.within(new THREE.Matrix4().makeRotationX(tilt).setPosition(x,y,z),()=>draw(k));
 k.rod(shaft,[x,y,z],[x,y-.70,z+.72],.055,10);
}

export function addCabin(k,style,pal,paintMat,automobilePaint=paintMat){
 const s=CABINS[style];if(!s)return;
 const [belt,roof,front,rear,tf,tr,x,tx,seat]=s;
 const body=automobilePaint(pal.body,.35,.24),roofMat=automobilePaint(pal.accent||pal.body,.35,.24);
 const trim=paintMat("#292a28",.66,.13),rubber=paintMat("#242422",.8,0);
 const chrome=paintMat(style==="sedan31"||style==="sedan20s"?"#b7b5a8":"#d0d4d6",.24,.74);
 const truck=style.startsWith("pickup"),modern=roof<5.2;
 // Lower body is already in the vehicle geometry; the roof, pillars, seals, and
 // four glass surfaces make a hollow cabin rather than a painted window block.
 const low=(side,z)=>[side*x,belt,z],top=(side,z)=>[side*tx,roof-.12,z];
 for(const side of [-1,1]){
   const a=low(side,front),d=low(side,rear),u=top(side,tf),v=top(side,tr);
   const lb=interp(a,d,.06),le=interp(a,d,.94),ub=interp(u,v,.06),ue=interp(u,v,.94);
   const bottomInset=p=>[p[0]-side*.022,p[1]+.11,p[2]];
   const topInset=p=>[p[0],p[1]-.045,p[2]];
   // Side panel lower and top bands, front and rear pillars.
   quad(k,body,[a,d,bottomInset(le),bottomInset(lb)]);
   quad(k,roofMat,[u,topInset(ub),topInset(ue),v]);
   quad(k,body,[a,bottomInset(lb),topInset(ub),u]);
   quad(k,body,[bottomInset(le),d,v,topInset(ue)]);
   if(truck){pane(k,[bottomInset(lb),bottomInset(le),topInset(ue),topInset(ub)],rubber);}
   else {
    const cut=modern?.49:.46;
    const p1=interp(lb,le,cut-.025),p2=interp(lb,le,cut+.025),q1=interp(ub,ue,cut-.025),q2=interp(ub,ue,cut+.025);
    pane(k,[bottomInset(lb),bottomInset(p1),topInset(q1),topInset(ub)],chrome);
    quad(k,body,[bottomInset(p1),bottomInset(p2),topInset(q2),topInset(q1)]);
    pane(k,[bottomInset(p2),bottomInset(le),topInset(ue),topInset(q2)],chrome);
   }
   // Door shut lines and a small authentic metal handle.
   k.box(trim,side*(x+.015),belt-.65,front-.22,.025,1.1,.027);
   k.rbox(chrome,side*(x+.04),belt-.24,truck?rear+.35:-.87,.10,.085,.30,.035);
 }
 // Windshield and rear glass between actual structural pillars.
 for(const rearEnd of [false,true]){
  const z=rearEnd?rear:front,zt=rearEnd?tr:tf;
  const p=[[-x+.15,belt+.08,z],[x-.15,belt+.08,z],[tx-.15,roof-.17,zt],[-tx+.15,roof-.17,zt]];
  if(["rounded","fifties","finned","sixties","modern"].includes(style)){
    // Curved windshield and backlight; strips share vertices so there are no gaps.
    const wrap=style==="finned"?.30:style==="fifties"?.24:.13;
    const bow=(a,b,t,amp)=>{const q=interp(a,b,t);q[2]+=(rearEnd?-1:1)*amp*Math.sin(t*Math.PI);return q;};
    for(let j=0;j<12;j++){
      const a=j/12,b=(j+1)/12,lo1=bow(p[0],p[1],a,wrap),lo2=bow(p[0],p[1],b,wrap),hi1=bow(p[3],p[2],a,wrap*.49),hi2=bow(p[3],p[2],b,wrap*.49);
      quad(k,glass,[lo1,lo2,hi2,hi1]);k.rod(chrome,lo1,lo2,.023,6);k.rod(chrome,hi1,hi2,.022,6);
    }
    k.rod(rubber,p[0],p[3],.025,7);k.rod(rubber,p[1],p[2],.025,7);
  } else pane(k,p,rubber);
  if(!modern&&!rearEnd)k.rod(chrome,interp(p[0],p[1],.5),interp(p[3],p[2],.5),.034,7);
  if(!rearEnd){const y=belt+.12;for(const sx of [-1,1])k.rod(trim,[sx*.55,y,z+.04],[sx*.31,y+.37,z-.12],.023,6);}
 }
 // slightly crowned roof with softened edges, not a flat slab.
 k.rbox(roofMat,0,roof-.095,(tf+tr)/2,tx*2+.07,.14,tf-tr+.19,.066);
 crownedPanel(k,roofMat,[[tr-.09,tx*.94,roof-.058,.028],[tr+.27,tx,roof-.025,.085],[(tf+tr)/2,tx,roof-.025,.11],[tf-.20,tx,roof-.025,.08],[tf+.09,tx*.94,roof-.058,.028]]);
 // Small vent windows, door seams and mirrors appropriate to the mid-century cabin.
 if(["rounded","fifties","finned","sixties","pickup40s","pickup60s","modern"].includes(style)){
  const mx=x+.30,my=belt+.27,mz=front-.42;
  k.rod(chrome,[x,belt+.10,mz],[mx,my,mz],.04,8);
  k.rbox(chrome,mx,my,mz,.20,.24,.38,.075);
  k.rbox(paintMat("#77929b",.22,.48),mx,my,mz-.19,.16,.18,.035,.04);
 }

 k.rbox(rubber,0,seat-.08,truck?-.28:-.48,x*1.77,.31,1.36,.12);
 const upholstery=paintMat(modern?"#7d7367":"#51453a",.86,0);
 k.rbox(upholstery,0,seat+.12,-.30,x*1.65,.28,1.48,.11);
 k.rbox(upholstery,0,seat+.61,-.96,x*1.65,1.15,.29,.14,-.12);
 if(!modern)cabButtonTuft(k,paintMat,seat+.61,-.79,x*1.6,.70);
 else for(let i=-3;i<=3;i++)k.box(paintMat("#61574f",.9,0),i*x*.22,seat+.16,-.30,.025,.025,1.05);
 if(!truck){k.rbox(upholstery,0,seat+.10,-2.95,x*1.65,.29,1.38,.12);k.rbox(upholstery,0,seat+.60,-3.58,x*1.65,1.08,.28,.12,-.10);}
 k.rbox(trim,0,belt-.09,front-.37,x*1.8,.34,.51,.1);
 for(const dx of [-.27,.03,.33]){
  k.cyl(chrome,.108,.108,.032,1.0+dx,belt-.065,front-.646,"z",16);
  k.cyl(paintMat("#e6ddbd",.78,0),.078,.078,.036,1.0+dx,belt-.065,front-.666,"z",16);
  k.rod(trim,[1.0+dx,belt-.065,front-.69],[1.035+dx,belt-.015,front-.69],.012,6);
 }
 // Steering wheel + shaft inside driver's half of cabin.
 const wheelY=Math.min(belt+.24,seat+1.0),wheelZ=Math.min(front-.50,1.04);
 steeringAssembly(k,{x:1.01,y:wheelY,z:wheelZ,r:.42,tilt:modern?-.28:-.49,material:trim,metal:chrome,shaft:trim});
 // Interior door cards with leather rolls, window cranks, armrests, dashboard controls.
 const leather=paintMat(modern?"#665e55":"#594c3c",.82,0);
 for(const side of [-1,1]){
  const ix=side*(x-.15),len=truck?1.7:2.45;
  k.rbox(leather,ix,belt-.26,-.35,.13,.42,len,.055);
  k.rbox(trim,ix-side*.09,belt-.40,-.49,.20,.13,.67,.045);
  k.cyl(chrome,.061,.061,.10,ix-side*.09,belt-.18,.25,"x",12);
  k.rod(chrome,[ix-side*.14,belt-.18,.25],[ix-side*.14,belt-.31,.40],.026,6);
  k.sphere(trim,.049,ix-side*.14,belt-.31,.40,1,1,1,10);
  if(!truck){
   k.box(trim,side*(x+.022),belt-.68,-.61,.027,1.06,.024);
   k.rbox(chrome,side*(x+.05),belt-.24,rear+.80,.065,.08,.25,.027);
  }
 }
 k.rod(chrome,[0,roof-.18,tf-.12],[0,roof-.43,tf-.20],.025,8);
 k.rbox(trim,0,roof-.43,tf-.22,.69,.20,.09,.055);
 k.rbox(paintMat("#94a4aa",.19,.64),0,roof-.43,tf-.276,.60,.14,.012,.012);
 // Period dash knobs and a floor-mounted shift lever (no modern display).
 for(let i=0;i<4;i++)k.sphere(chrome,.035,-.42+i*.14,belt-.18,front-.64,1,1,.75,9);
 if(!modern){k.rod(trim,[.18,seat-.43,.57],[.18,seat+.26,.46],.045,8);k.sphere(trim,.078,.18,seat+.27,.46,1,.85,1,12);}
 for(const side of [-1,1]){
  const seam=paintMat(modern?"#665e55":"#716153",.90,0);
  k.rod(seam,[side*x*.75,seat+.265,-.94],[side*x*.75,seat+.265,.29],.018,6);
 }
}
export function addCarDriver(parent,style,paintMat,seed=0,steering=null){
 const s=CABINS[style],early=style==="runabout"||style==="touring",tee=style.startsWith("tee");
 const x=early?-.9:1.01,seat=s?s[8]:style==="runabout"?3.75:4.0,z=early?-.65:tee?-.3:-.37;
 const roof=s?s[1]:tee?6.75:7.4,hat=early||tee||style==="sedan20s"||style==="sedan31";
 const hs=Math.min(.91,(roof-seat-.16)/(hat?2.53:2.36));
 const wheelY=s?Math.min(s[0]+.24,seat+1.0):early?(style==="touring"?4.85:4.60):4.65;
 const wheelZ=s?Math.min(s[2]-.50,1.04):early?-.10:-.25;
 const driver=makeSeatedPerson(parent,paintMat,{x,y:seat,z,scale:hs,seed,hat,foot:.88,grips:
 [-1,1].map(sd=>[sd*(s?.39:.31)/hs,(wheelY-seat-.05)/hs,(wheelZ-z)/hs])});
 if(steering){
  const q=new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1,0,0),steering.tilt);
  driver.steer=(angle)=>{
   steering.wheel.rotation.z=angle;
   const points=[-1,1].map(side=>{
    const a=side<0?Math.PI-.30:.30;
    return new THREE.Vector3(steering.r*Math.cos(a+angle),steering.r*Math.sin(a+angle),0)
     .applyQuaternion(q).add(steering.mount.position).sub(driver.root.position).divideScalar(hs);
   });
   driver.setGrips(points,angle);
  };driver.steer(0);
 }
 return driver;
}

// Riders are placed using the same measured seat and roof dimensions as the driver.
export function addCarPassenger(parent,style,paintMat,seed=0){
 const s=CABINS[style],early=style==="runabout"||style==="touring",tee=style.startsWith("tee");
 const seat=s?s[8]:style==="runabout"?3.75:4.0,z=early?-.65:tee?-.3:-.37;
 const roof=s?s[1]:tee?6.75:7.4,hat=early||tee||style==="sedan20s"||style==="sedan31";
 const scale=Math.min(.85,(roof-seat-.20)/(hat?2.53:2.36));
 return makeSeatedPerson(parent,paintMat,{x:early?.9:-1.01,y:seat,z,scale,seed:seed+71,hat,foot:.88,relaxed:true,
  coatColor:["#6c5c49","#47545b","#726e58"][seed%3],grips:[[-.25,.14,.76],[.25,.14,.76]]});
}
