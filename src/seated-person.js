// Shared seated adult, in feet. Anatomy uses the same sculpted meshes as pedestrians.
import * as THREE from "three";
import * as P from "./people-geo.js";
import {faceMotion,faceDelta,addMotionTargets} from "./person-motion.js";
const down=new THREE.Vector3(0,-1,0);
const v=(x,y,z)=>new THREE.Vector3(x,y,z);
const geoCache=new Map(),matCache=new Map();
function geometry(name){if(!geoCache.has(name))geoCache.set(name,P[name]("hi"));return geoCache.get(name);}
function shaded(base){if(!matCache.has(base)){const m=base.clone();m.vertexColors=true;matCache.set(base,m);}return matCache.get(base);}
export function makeSeatedPerson(parent,paint,{x=0,y=0,z=0,scale=.9,seed=0,hat=true,grips,foot=.90,coatColor,relaxed=false,standing=false,workCap=false}={}){
 const root=new THREE.Group();root.name=standing?"standing-crew":"seated-person";root.position.set(x,y,z);root.scale.setScalar(scale);parent.add(root);
 const skin=shaded(paint(["#b78d73","#c2a184","#936d55"][seed%3],.84,0)),coat=shaded(paint(coatColor||["#454036","#41423e","#4b4140"][seed%3],.88,0)),pants=shaded(paint("#393631",.93,0)),hair=shaded(paint("#352c23",.9,0)),white=shaded(paint("#d9cdb4",.85,0)),shoe=shaded(paint("#302922",.78,0)),hatMat=shaded(paint("#39312a",.88,0));
 function mesh(name,mat,host=root,px=0,py=0,pz=0){
  const m=new THREE.Mesh(geometry(name),mat);if(!m.geometry.getAttribute("color"))m.geometry.setAttribute("color",new THREE.Float32BufferAttribute(new Float32Array(m.geometry.attributes.position.count*3).fill(1),3));m.name=name;m.position.set(px,py,pz);m.castShadow=true;m.receiveShadow=true;host.add(m);return m;
 }
 const torso=mesh("makeTorsoMenGeo",coat,root,0,-3.4,0);torso.name="person-torso";
 mesh("makeShirtFrontGeo",white,root,0,-3.4,0);
 mesh("makeLapelsGeo",coat,root,0,-3.4,0);
 const neck=mesh("makeNeckGeo",skin,root,0,-3.4,0);neck.name="person-neck";
 const pivot=new THREE.Group();pivot.name="person-head";pivot.position.set(0,1.55,.035);root.add(pivot);
 const head=mesh("makeHeadGeo",skin,pivot);mesh("makeHairBaseGeo",hair,pivot);
 function morph(m,type,n){const key="face:"+type;if(!geoCache.has(key))geoCache.set(key,addMotionTargets(m.geometry.clone(),n,(x,y,z,i)=>faceDelta(x,y,z,type,i)));m.geometry=geoCache.get(key);m.updateMorphTargets();}
 morph(head,"head",2);
 const eyes=mesh("makeEyeWhitesGeo",white,pivot),iris=mesh("makeIrisesGeo",shaded(paint("#635845",.5,0)),pivot);
 const brows=mesh("makeBrowsGeo",hair,pivot),lids=mesh("makeEyelidsGeo",skin,pivot),mouth=mesh("makeMouthGeo",shaded(paint("#93665a",.89,0)),pivot);
 morph(eyes,"eye",1);morph(iris,"iris",3);morph(brows,"brow",1);morph(lids,"lid",1);morph(mouth,"mouth",2);
 if(seed%4===2&&hat)mesh("makeBeardGeo",hair,pivot);
 if(workCap){
  const crown=mesh("makeHatCrownCylGeo",hatMat,pivot,0,.67,.015);crown.scale.set(.68,.16,.78);
  const peak=new THREE.Mesh(new THREE.SphereGeometry(1,16,8),hatMat);peak.scale.set(.24,.025,.21);peak.position.set(0,.62,.19);pivot.add(peak);
 }else if(hat){
  const brim=mesh("makeHatBrimCurvedGeo",hatMat,pivot,0,.64,0);brim.scale.set(.42,1,.47);
  const crown=mesh("makeFedoraCrownGeo",hatMat,pivot,0,.78,0);crown.scale.set(.85,.68,.85);
  const band=mesh("makeHatBandGeo",hair,pivot,0,.69,0);band.scale.set(.85,.65,.85);
 }
 function limb(name,mat,a,b,len){const m=mesh(name,mat);const d=b.clone().sub(a);m.position.copy(a);m.quaternion.setFromUnitVectors(down,d.clone().normalize());m.scale.y=d.length()/len;return m;}
 const arms=[];
 for(const sd of [-1,1]){
  const hip=v(sd*.22,0,0),knee=standing?v(sd*.24,-1.42,.08):v(sd*.23,-.10,.98),ankle=standing?v(sd*.27,-3.14,.02):v(sd*.23,-foot,1.11);
  limb("makeThighGeo",pants,hip,knee,1.36);limb("makeCalfGeo",pants,knee,ankle,1.34);
  const boot=mesh("makeShoeGeo",shoe);boot.name="crew-boot";boot.position.copy(ankle);
  const shoulder=v(sd*.44,1.14,.02),elbow=v(sd*.44,.58,.43);
  const target=grips?.[sd<0?0:1]||[sd*.27,.88,1.02];
  const grip=v(...target);
  const upper=limb("makeUpperArmGeo",coat,shoulder,elbow,.98);
  const fore=limb("makeForearmGeo",coat,elbow,grip.clone().add(v(0,0,-.10)),.86);
  // Small curved palm and four knuckles wrap around the actual rein/wheel.
  const hand=new THREE.Group();hand.name=relaxed?"resting-hand":"gripping-hand";root.add(hand);hand.position.copy(grip);
  const palm=new THREE.Mesh(new THREE.SphereGeometry(1,16,12),paint(["#b78d73","#c2a184","#936d55"][seed%3],.84,0));palm.scale.set(.080,.098,.100);hand.add(palm);
  for(let i=0;i<4;i++){const len=[.065,.083,.077,.056][i],f=new THREE.Mesh(new THREE.CapsuleGeometry(.021,len,4,8),palm.material);f.rotation.z=relaxed?-.10:Math.PI/2;f.position.set(0,-.065,.058-i*.038);hand.add(f);}
  const thumb=new THREE.Mesh(new THREE.CapsuleGeometry(.029,.067,3,8),palm.material);thumb.rotation.z=-.55*sd;thumb.position.set(sd*.075,.014,.04);hand.add(thumb);
  arms.push({side:sd,shoulder,elbow,grip,upper,fore,hand});
 }
 function reorient(mesh,a,b,len){const d=b.clone().sub(a);mesh.position.copy(a);mesh.quaternion.setFromUnitVectors(down,d.clone().normalize());mesh.scale.y=d.length()/len;}
 const rig={root,head,neck,torso,pivot,arms,grip(side,relative){const h=arms[side<0?0:1].hand;h.updateWorldMatrix(true,false);relative.updateWorldMatrix(true,false);return relative.worldToLocal(h.getWorldPosition(new THREE.Vector3()));},
 setGrips(points,angle=0){
  arms.forEach((a,i)=>{
   const target=points[i],dir=target.clone().sub(a.shoulder),dist=dir.length();dir.normalize();
   // Two-bone IK: keep upper and lower arms proportional, bending outward and downward.
   const L=.98,R=.86,d=Math.min(L+R-.005,Math.max(.22,dist));
   const reach=(L*L-R*R+d*d)/(2*d),bend=Math.sqrt(Math.max(0,L*L-reach*reach));
   const pole=v(a.side*.34,-1,-.18);pole.addScaledVector(dir,-pole.dot(dir)).normalize();
   a.elbow.copy(a.shoulder).addScaledVector(dir,reach).addScaledVector(pole,bend);
   a.grip.copy(target);a.hand.position.copy(target);a.hand.rotation.set(0,0,angle*.70);
   reorient(a.upper,a.shoulder,a.elbow,L);reorient(a.fore,a.elbow,target,R);
  });
 },
 update(t=0,motion=0,steer=0){
  const e=faceMotion(t,seed+541,{walking:motion>0});pivot.rotation.y=.07*Math.sin(t*.47+seed)+.13*steer+e.gazeX*.075+(relaxed?.19*Math.sin(t*.31+seed):0);pivot.rotation.x=.028*Math.sin(t*.81+seed)+.009*Math.min(1,Math.abs(motion));
  head.morphTargetInfluences=[e.smile,0];eyes.morphTargetInfluences=[e.blink];iris.morphTargetInfluences=[e.blink,e.gazeX*(1-e.blink),e.gazeY*(1-e.blink)];brows.morphTargetInfluences=[e.brow];lids.morphTargetInfluences=[e.blink];mouth.morphTargetInfluences=[e.smile,0];
 }};

 rig.setGrips(arms.map(a=>a.grip.clone()));rig.update();return rig;
}
