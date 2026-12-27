import * as THREE from "three";
import {hoofMotion,solveLowerLeg,HORSE_DIMENSIONS} from "./equine-motion.js";
const TAU=Math.PI*2;
const clamp=(v,a,b)=>Math.min(b,Math.max(a,v));
// Sculpted smooth elliptical sections along center line. More rings at
// shoulder, knee, jaw and muzzle; capped end rings for realistic silhouettes.
export function equineLoft(k,mat,rings,segments=24,colorAt=null,sculptAt=null){
 const pts=[],inds=[],colors=[];
 for(let i=0;i<rings.length;i++){
  const [x,y,z,rx,ry]=rings[i],p=rings[Math.max(0,i-1)],n=rings[Math.min(rings.length-1,i+1)];
  const dy=n[1]-p[1],dz=n[2]-p[2],l=Math.hypot(dy,dz)||1;
  for(let j=0;j<segments;j++){
   const a=j*TAU/segments,c=Math.cos(a),s=Math.sin(a);
   const pt=[x+c*rx,y+s*ry*dz/l,z-s*ry*dy/l];
   pts.push(...(sculptAt?sculptAt(pt,i,a):pt));
   const shade=.89+.095*s+.015*Math.sin(j*3+i*2)+.009*Math.sin(j*11.2+i*17.4);
   colors.push(...(colorAt?colorAt(i,a,shade):[shade,shade,shade]));
  }
 }
 for(let i=0;i<rings.length-1;i++)for(let j=0;j<segments;j++){const a=i*segments+j,b=i*segments+(j+1)%segments,c=a+segments,d=b+segments;inds.push(a,b,c,b,d,c);}
 const g=new THREE.BufferGeometry();g.setAttribute("position",new THREE.Float32BufferAttribute(pts,3));g.setAttribute("color",new THREE.Float32BufferAttribute(colors,3));g.setIndex(inds);g.computeVertexNormals();k.put(mat,g);
}
function tube(k,mat,points,r=.035,steps=18){const curve=new THREE.CatmullRomCurve3(points.map(p=>new THREE.Vector3(...p)));k.put(mat,new THREE.TubeGeometry(curve,steps,r,6,false));}
function loop(k,mat,points,r=.035){tube(k,mat,[...points,points[0]],r,24);}
function makePart(Kit,parent,name,fn){const k=new Kit(),g=new THREE.Group();g.name=name;fn(k);k.addTo(g);parent.add(g);return g;}
function makeSegment(Kit,parent,name,mat,profile){return makePart(Kit,parent,name,k=>equineLoft(k,mat,profile.map(([y,x,z])=>[0,y,0,x,z]),16));}
const down=new THREE.Vector3(0,-1,0),dir=new THREE.Vector3();
function segmentPose(g,a,b,nominal){g.position.set(...a);dir.set(b[0]-a[0],b[1]-a[1],b[2]-a[2]);let l=dir.length();g.quaternion.setFromUnitVectors(down,dir.normalize());g.scale.set(1,l/nominal,1);}
function toRoot(obj,p,root){const a=new THREE.Vector3(...p);obj.updateWorldMatrix(true,false);root.updateWorldMatrix(true,false);return root.worldToLocal(obj.localToWorld(a));}

// Leather/metal follows the same articulated head/neck/barrel as the animal.
export function makeEquine(Kit,paintMat,{coat="#65452f",heavy=false,mode="team",seed=0}={}){
 const root=new THREE.Group();root.name=heavy?"Draft horse":"Driving horse";
 const s=heavy?HORSE_DIMENSIONS.draft.scale:1,bw=heavy?1.15:1;
 const mix=(a,b,t)=>new THREE.Color(a).lerp(new THREE.Color(b),t).getHexString();
 const hide=paintMat(coat,.86,0).clone();hide.vertexColors=true;
 const shade=paintMat("#"+mix(coat,"#251b15",.38),.86,0),point=paintMat("#2b211b",.87,0),mane=paintMat("#"+mix(coat,"#1c1714",.65),.91,0);
 const leather=paintMat("#292019",.77,.04),edge=paintMat("#514031",.77,0),iron=paintMat("#58534a",.45,.58),brass=paintMat("#b29458",.47,.6),hoofMat=paintMat("#39352e",.8,0),eye=paintMat("#201913",.23,.05),nostril=paintMat("#312620",.95,0);
 root.scale.setScalar(s);
 const body=makePart(Kit,root,"horse-barrel",k=>{
  // A continuous sculpted torso: the croup, gaskin roots, shoulder blade,
  // withers and rib cage share a single skin instead of intersecting spheres.
  const rings=[[0,3.91,-2.43,.035,.05],[0,3.91,-2.30,.34*bw,.48],[0,3.88,-2.10,.61*bw,.82],[0,3.80,-1.79,.78*bw,.98],[0,3.71,-1.43,.84*bw,1.04],[0,3.70,-1.03,.88*bw,1.04],[0,3.68,-.36,.88*bw,1.03],[0,3.72,.45,.83*bw,1.00],[0,3.79,.90,.80*bw,1.05],[0,3.88,1.25,.74*bw,1.07],[0,3.94,1.58,.66*bw,.91],[0,3.94,1.84,.51*bw,.72],[0,3.83,2.16,.30*bw,.44],[0,3.70,2.30,.025,.04]];
  const g=(v,w)=>Math.exp(-((v/w)**2));
  equineLoft(k,hide,rings,48,(i,a,base)=>{
   const z=rings[i][2],side=Math.abs(Math.cos(a)),height=Math.sin(a);
   const shoulder=g(z-1.12,.58)*g(height+.26,.56)*side;
   const flank=g(z+.86,.40)*g(height+.22,.48)*side;
   const topline=Math.max(0,height)**2;
   const tone=base+.035*shoulder-.065*flank-.024*topline+.012*Math.sin(a*14+z*5);
   return [tone,tone*(1-.012*flank),tone*(1-.027*flank)];
  },(pt,i,a)=>{
   const z=rings[i][2],side=Math.abs(Math.cos(a)),h=Math.sin(a);
   const muscle=.080*g(z+1.54,.60)*g(h+.35,.55)+.075*g(z-1.24,.50)*g(h+.28,.60)-.050*g(z+.75,.37)*g(h+.13,.52);
   pt[0]+=Math.sign(pt[0])*bw*side*muscle;
   pt[1]+=.095*g(z-1.12,.59)*Math.max(0,h)**4;
   return pt;
  });
  if(mode==="saddle"){
   k.rbox(leather,0,4.70,-.02,1.42,.22,1.76,.10);k.rbox(edge,0,4.91,-.63,1.2,.32,.30,.10);k.rbox(leather,0,4.92,.65,.55,.32,.24,.07);
   for(const sd of [-1,1]){k.rbox(leather,sd*.73,4.04,.10,.09,1.1,.86,.04);tube(k,leather,[[sd*.74,4.63,.16],[sd*.83,3.85,.17],[sd*.83,3.27,.12]],.035);k.ring(iron,.16,.035,sd*.84,3.25,.13,"x",14);}
  } else if(mode!=="loose") {
   // Padded surcingle conforms to ribcage; backstrap and breeching.
   k.rbox(leather,0,4.76,0,1.08*bw,.18,.62,.07);
   const pts=[];for(let j=0;j<24;j++){let a=j*TAU/24;pts.push([Math.sin(a)*.94*bw,3.67+Math.cos(a)*1.06,.08]);}
   loop(k,leather,pts,.065);tube(k,leather,[[0,4.83,.37],[0,4.80,-1.1],[0,4.52,-2.04]],.055);
   tube(k,leather,[[-.83*bw,3.54,-1.51],[-.65*bw,3.33,-2.2],[0,3.24,-2.45],[.65*bw,3.33,-2.2],[.83*bw,3.54,-1.51]],.096);
   for(const sd of [-1,1]){tube(k,leather,[[sd*.43,4.73,-.16],[sd*.68*bw,4.08,-1.45],[sd*.83*bw,3.54,-1.51]],.034);k.ring(brass,.085,.018,sd*.94*bw,3.57,.08,"x",12);}
   for(const sd of [-1,1]){
    const x=sd*.945*bw;
    // Cast buckle/stud and a loop keeper on each side of the girth.
    k.rbox(iron,x,3.78,.08,.055,.27,.17,.03);
    k.rbox(leather,x+sd*.018,3.78,.08,.04,.19,.107,.015);
    k.rod(brass,[x+sd*.053,3.68,.08],[x+sd*.053,3.87,.08],.013,6);
    for(const yy of [3.38,3.49,3.60])k.sphere(edge,.022,x+sd*.011,yy,.08,.42,1,1,8);
   }
  }
 });
 const neck=makePart(Kit,body,"horse-neck",k=>{
  equineLoft(k,hide,[[0,-.39,-.24,.42*bw,.55],[0,.04,.06,.52*bw,.77],[0,.53,.44,.45*bw,.70],[0,1.10,.78,.35*bw,.50],[0,1.64,1.10,.26,.34],[0,1.94,1.30,.19,.24],[0,2.04,1.39,.025,.04]],26);
  // Mane travels down the curved neck with a ragged lower edge.
  equineLoft(k,mane,[[0,.74,-.42,.04,.04],[0,1.00,-.23,.16,.14],[0,1.42,.15,.18,.16],[0,1.76,.48,.16,.13],[0,2.03,.93,.12,.10],[0,2.09,1.22,.04,.05]],20);
  for(let j=0;j<19;j++){const t=j/18;const y=.88+1.15*t,z=-.24+1.12*t,taper=.10+.05*Math.sin(j*2.1);tube(k,mane,[[.045,y,z],[.15,y-.13,z+.04],[.21,y-.35-taper,z+.17]],.035,7);}
  if(mode==="team"){
   // Padded oval draft collar and curved hames, following shoulder.
   const pts=[];for(let j=0;j<24;j++){let a=j*TAU/24;pts.push([Math.sin(a)*.63*bw,.40+Math.cos(a)*.83,.40-Math.cos(a)*.31]);}
   loop(k,edge,pts,.125);loop(k,leather,pts,.075);
   for(const sd of [-1,1]){tube(k,iron,[[sd*.26,1.12,.13],[sd*.66*bw,.63,.28],[sd*.71*bw,.10,.51],[sd*.30,-.32,.75]],.039);k.sphere(brass,.082,sd*.26,1.13,.13,1,1,1,10);k.ring(iron,.10,.024,sd*.73*bw,.08,.51,"x",12);}
  }else if(mode==="shaft"){
   tube(k,leather,[[-.78, .04,.25],[-.42,-.38,.85],[0,-.47,1.02],[.42,-.38,.85],[.78,.04,.25]],.083);
  }
 });
 neck.position.set(0,3.93,1.40);
 const head=makePart(Kit,neck,"horse-head",k=>{
  const faceMat=hide.clone();faceMat.color.set(0xffffff);
  const base=new THREE.Color(coat),cream=new THREE.Color("#e6d7bf"),mark=seed%4;
  const faceColor=(i,a,shade)=>{
   const width=mark===1?[0,.32,.38,.28,.18,.20,.18,0][i]:mark===2?[0,.16,.25,.13,.12,.08,.15,0][i]:mark===3?[0,.18,.26,.04,0,0,0,0][i]:0;
   const delta=Math.abs(a-Math.PI/2),blend=width?clamp((width-delta)*6+.30,0,1):0;
   const c=base.clone().lerp(cream,blend).multiplyScalar(shade);return [c.r,c.g,c.b];
  };
  equineLoft(k,faceMat,[[0,.12,-.24,.03,.04],[0,.03,-.10,.26,.32],[0,-.18,.17,.31,.36],[0,-.38,.42,.28,.29],[0,-.58,.64,.21,.26],[0,-.85,.93,.19,.20],[0,-1.00,1.12,.22,.18],[0,-1.06,1.22,.06,.09]],48,faceColor);
  k.sphere(shade,.25,0,-.98,1.04,1.04,.78,1.03,20);
  // Forelock follows the poll and lies between the ears, not over the eyes.
  for(let j=0;j<7;j++){
   const x=(j-3)*.033;
   tube(k,mane,[[x,.19,-.13],[x*.83,.09,.09],[x*.62,-.025,.24],[x*.46,-.14,.30]],.025,9);
  }
  for(const sd of [-1,1]){
   // Sculpted lower lid and soft muzzle rim; movable eyes are attached below.
   tube(k,shade,[[sd*.289,-.268,.178],[sd*.307,-.292,.24],[sd*.286,-.265,.31]],.014,12);
   tube(k,shade,[[sd*.28,-.17,.16],[sd*.31,-.17,.25],[sd*.285,-.22,.32]],.025,10);
   tube(k,shade,[[sd*.19,-1.06,1.13],[sd*.18,-1.13,.91],[sd*.18,-1.08,.78]],.016,10);
   // Cheekpiece, noseband, browband, bit ring. Blinders only driving.
   if(mode!=="loose"){
    tube(k,leather,[[sd*.24,.07,-.08],[sd*.295,-.31,.31],[sd*.22,-.85,.91]],.028);
    k.ring(iron,.105,.021,sd*.25,-.87,.96,"x",14);
    if(mode!=="saddle")k.rbox(leather,sd*.33,-.20,.18,.065,.28,.26,.025,.1,0,0);
   }
  }
  if(mode!=="loose"){
   tube(k,leather,[[-.24,-.78,.89],[-.18,-.66,.99],[0,-.64,1.04],[.18,-.66,.99],[.24,-.78,.89]],.033);
   tube(k,leather,[[-.25,-.10,.10],[0,.07,.29],[.25,-.10,.10]],.033);
  }
 });
 head.position.set(0,1.92,1.30);
 const eyes=[],nostrils=[];
 for(const sd of [-1,1]){
  const ocular=makePart(Kit,head,"horse-eye",k=>{
   k.sphere(eye,.075,0,0,0,.45,.68,1.02,20);
   k.sphere(paintMat("#a39986",.22,0),.011,sd*.032,.016,.014,.45,.72,1,8);
  });ocular.position.set(sd*.278,-.24,.24);eyes.push(ocular);
  const nose=makePart(Kit,head,"horse-nostril",k=>{
   k.sphere(nostril,.073,0,0,0,.40,.80,1.15,16);
  });nose.position.set(sd*.195,-.96,1.15);nostrils.push(nose);
 }

 const ears=[];
 for(const sd of [-1,1]){
  const ear=makePart(Kit,head,"ear",k=>{
   equineLoft(k,hide,[[0,0,0,.095,.08],[0,.13,.015,.105,.085],[0,.32,.005,.074,.055],[0,.45,-.04,.015,.015]],18);
   k.sphere(shade,.072,0,.21,.066,.72,1.9,.32,12);
  });ear.position.set(sd*.17,.14,-.14);ear.rotation.z=sd*-.14;ears.push(ear);
 }
 const tail=makePart(Kit,body,"horse-tail",k=>{
  equineLoft(k,mane,[[0,0,0,.08,.08],[0,-.34,-.19,.16,.17],[0,-.79,-.27,.20,.17],[.04,-1.29,-.33,.16,.14],[.06,-1.88,-.39,.10,.10],[.10,-2.23,-.36,.017,.026]],20);
  for(let j=0;j<7;j++){let x=(j-3)*.031;tube(k,mane,[[x,-.28,-.19],[x*1.5,-1.0,-.32],[x*1.1+.07,-1.72,-.42],[x*.5+.1,-2.18,-.35]],.017,10);}
 });tail.position.set(0,4.44,-2.20);
 const legs=[];
 for(let i=0;i<4;i++){
  const front=i<2,side=i%2?1:-1,x=side*(front?.43:.46)*bw,z=front?1.34:-1.44;
  let upper=makeSegment(Kit,root,"horse-upper-leg",hide,front?[[.12,.23,.26],[-.12,.28,.30],[-.38,.25,.24],[-.70,.18,.18],[-1.025,.16,.17]]:[[.15,.29,.33],[-.15,.32,.36],[-.40,.28,.31],[-.70,.21,.23],[-1.025,.17,.18]]);
  let lower=makeSegment(Kit,root,"horse-forearm-or-gaskin",hide,[[.035,.17,.18],[-.30,.16,.16],[-.72,.12,.13],[-1.12,.12,.13]]);
  const sock=(seed%3===1&&i===2)||(seed%5===3&&i===1);
  const lowerCoat=sock?paintMat("#bdb4a1",.91,0):point;
  const cannon=makePart(Kit,root,"horse-cannon",k=>{
   const base=new THREE.Color(coat),tip=new THREE.Color(sock?"#d2c6b2":"#2b211b");
   const mat=hide.clone();mat.color.set(0xffffff);
   equineLoft(k,mat,[[0,.025,0,.13,.13],[0,-.24,0,.105,.11],[0,-.45,0,.106,.11],[0,-.70,0,.105,.11],[0,-1.19,0,.13,.14]],24,(r,a,shade)=>{
    const boundary=[0,.20,.53,.91,1][r]+.11*Math.sin(a*3+seed)*Math.sin(Math.PI*r/4);
    const c=base.clone().lerp(tip,clamp(boundary,0,1)).multiplyScalar(shade);return [c.r,c.g,c.b];
   });
  });
  const hoof=makePart(Kit,root,"horse-hoof",k=>{
   // Rounded fetlock covers the articulated end of the cannon bone.
   k.sphere(lowerCoat,.147,0,.32,-.025,1,1.13,1,16);
   equineLoft(k,lowerCoat,[[0,.39,-.04,.13,.13],[0,.27,0,.14,.13],[0,.20,.035,.15,.14]],14);
   // Broad sole, tapered hoof wall and forward toe.
   equineLoft(k,hoofMat,[[0,.25,.02,.14,.15],[0,.12,.07,.17,.19],[0,.015,.09,.19,.22],[0,0,.09,.16,.18]],18);
   // A narrow steel shoe wraps the toe and quarters; the sole stays at grade.
   const shoe=[];for(let j=0;j<=18;j++){const a=-Math.PI*.76+j*Math.PI*1.52/18;shoe.push([Math.sin(a)*.169,.018,.09+Math.cos(a)*.205]);}
   tube(k,iron,shoe,.015,20);
   if(heavy){for(let j=0;j<9;j++){const a=j*TAU/9;k.sphere(point,.10,Math.cos(a)*.13,.27,Math.sin(a)*.13,.57,1.45,.62,8);}}
  });
  legs.push({front,x,z,upper,lower,cannon,hoof});
 }
 const rig={root,body,neck,head,tail,ears,eyes,nostrils,legs,scale:s,mode,
  anchor(type,side=1,relative=root){
   if(type==="bit")return toRoot(head,[side*.25,-.87,.96],relative);
   if(type==="trace")return toRoot(neck,mode==="team"?[side*.73*bw,.08,.51]:[side*.78,.04,.25],relative);
   if(type==="breech")return toRoot(body,[side*.83*bw,3.54,-1.51],relative);
   if(type==="yoke")return toRoot(neck,[side*.20,.56,.39],relative);
  },
  update(t,distance=0,speed=0){
   const moving=clamp(speed/.9,0,1),step=distance/(5.1*s)*TAU;
   const bob=moving*.045*Math.cos(2*step+seed)+.009*Math.sin(t*1.5+seed);
   const idle=1-moving,weight=Math.sin(t*.39+seed*1.73);
   body.position.set(idle*.045*weight,bob,0);
   body.scale.x=1+.008*Math.sin(t*1.9+seed);
   body.rotation.set(moving*.013*Math.sin(step),0,idle*.010*weight);
   body.updateMatrix();
   const blinkPhase=((t+seed*.71)%5.8+5.8)%5.8;
   const blink=Math.exp(-(((blinkPhase-.18)/.081)**2));
   eyes.forEach(e=>{e.scale.y=1-.92*blink;});
   nostrils.forEach((n,i)=>{n.scale.y=1+.10*Math.sin(t*1.9+seed+i*.13)+moving*.055;});
   neck.rotation.x=.025*Math.sin(t*.68+seed)+moving*.048*Math.sin(step+.3);
   head.rotation.x=-neck.rotation.x*.65+.025*Math.sin(t*.9+seed);
   head.rotation.y=.025*Math.sin(t*.47+seed);
   tail.rotation.z=.06*Math.sin(t*1.18+seed)+moving*.08*Math.sin(step-.7)+.24*Math.max(0,Math.sin(t*.48+seed))**8*Math.sin(t*4.8+seed);tail.rotation.x=.055*Math.sin(t*.94+seed);
   ears.forEach((e,i)=>{e.rotation.y=.14*Math.sin(t*.9+seed+i*1.5)+.19*Math.pow(Math.max(0,Math.sin(t*.37+seed+i*2.1)),5);e.rotation.x=.07*Math.sin(t*1.8+seed+i);});
   legs.forEach((l,i)=>{
    const gait=hoofMotion(distance,speed,i,s,seed);
    const x=l.x,z=l.z,hoofZ=z+gait.z/s,hoofY=gait.lift/s;
    const top=new THREE.Vector3(x,3.62,z+(l.front?-.03:.06)).applyMatrix4(body.matrix).toArray();
    // Shoulder/elbow and thigh/stifle move with the planted foot while
    // the lower pair is solved to reach the fetlock. Front knee and rear
    // hock bend in opposite directions anatomically.
    const joint=[x+(top[0]-x)*.52,l.front?2.62+(top[1]-3.62)*.52:2.70+(top[1]-3.62)*.52,z+(l.front?-.19:.49)+gait.z*.30/s];
    const target=[x,hoofY+.38,hoofZ-.04];
    const bend=solveLowerLeg(joint[1],joint[2],target[1],target[2],1.23,1.34,l.front?1:-1);
    const knee=[x+(joint[0]-x)*.36,bend.y,bend.z];
    segmentPose(l.upper,top,joint,1);segmentPose(l.lower,joint,knee,1.12);segmentPose(l.cannon,knee,target,1.19);
    l.hoof.position.set(x,hoofY,hoofZ);l.hoof.rotation.x=gait.tilt;
   });
  }};
 rig.update(0);
 return rig;
}
// A connection defined by physical attachment points, with slight sag.
// Fixed geometry per link, updated in place (no per-frame allocations of buffers).
export function movingLeather(parent,mat,radius=.027,segments=12){
 const geo=new THREE.BufferGeometry(),vertices=new Float32Array((segments+1)*6*3),indices=[];
 for(let i=0;i<segments;i++)for(let j=0;j<6;j++){const a=i*6+j,b=i*6+(j+1)%6,c=a+6,d=b+6;indices.push(a,c,b,b,c,d);}
 geo.setAttribute("position",new THREE.BufferAttribute(vertices,3).setUsage(THREE.DynamicDrawUsage));geo.setIndex(indices);
 const mesh=new THREE.Mesh(geo,mat);mesh.castShadow=true;mesh.frustumCulled=false;parent.add(mesh);
 const p=new THREE.Vector3(),tangent=new THREE.Vector3(),right=new THREE.Vector3(),up=new THREE.Vector3(),ref=new THREE.Vector3(0,1,0);
 return {mesh,update(a,b,sag=.07){
  for(let i=0;i<=segments;i++){
   const u=i/segments;p.copy(a).lerp(b,u);p.y-=Math.sin(Math.PI*u)*sag;
   tangent.copy(b).sub(a);tangent.y-=Math.PI*Math.cos(Math.PI*u)*sag;tangent.normalize();
   right.crossVectors(tangent,ref);if(right.lengthSq()<.001)right.set(1,0,0);else right.normalize();up.crossVectors(right,tangent).normalize();
   for(let j=0;j<6;j++){let angle=j*TAU/6,off=(i*6+j)*3;vertices[off]=p.x+radius*(right.x*Math.cos(angle)+up.x*Math.sin(angle)*.38);vertices[off+1]=p.y+radius*(right.y*Math.cos(angle)+up.y*Math.sin(angle)*.38);vertices[off+2]=p.z+radius*(right.z*Math.cos(angle)+up.z*Math.sin(angle)*.38);}
  }
  geo.attributes.position.needsUpdate=true;geo.computeVertexNormals();
 }};
}
