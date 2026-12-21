import * as THREE from "three";
import {makeTorsoShirtGeo,makeNeckGeo,makeHeadGeo,makeHairBaseGeo,makePelvisGeo,makeThighGeo,makeCalfGeo,makeShoeGeo,makeUpperArmGeo,makeForearmGeo,makeHandGeo,makeHatBrimFlatGeo,makeHatCrownCylGeo} from "./people-geo.js";

const sat=v=>Math.max(0,Math.min(1,v));
const ease=v=>{v=sat(v);return v*v*(3-2*v);};
const material=(color)=>new THREE.MeshStandardMaterial({color,roughness:.93});
const block=(parent,mat,w,h,d,x,y,z)=>{const m=new THREE.Mesh(new THREE.BoxGeometry(w,h,d),mat);m.position.set(x,y,z);m.castShadow=true;m.receiveShadow=true;parent.add(m);return m;};
function pole(parent,mat,a,b,w,d=w){
  const av=new THREE.Vector3(...a),bv=new THREE.Vector3(...b),v=bv.clone().sub(av);
  const m=block(parent,mat,w,v.length(),d,0,0,0);
  m.position.copy(av.addScaledVector(v,.5));m.quaternion.setFromUnitVectors(new THREE.Vector3(0,1,0),v.normalize());return m;
}
function worker(parent, x,z,variant){
  const root=new THREE.Group();root.position.set(x,0,z);root.rotation.y=Math.PI;root.scale.setScalar(.96+variant*.035);parent.add(root);
  const fabric=material(variant?"#9b9784":"#8e9c9e"),pants=material(variant?"#555045":"#675b49"),skin=material("#b98b6b"),leather=material("#392e27"),hat=material("#78644b");
  const mk=(p,g,m,x=0,y=0,z=0)=>{const mesh=new THREE.Mesh(g("lo"),m);mesh.position.set(x,y,z);mesh.castShadow=true;p.add(mesh);return mesh;};
  mk(root,makeTorsoShirtGeo,fabric);mk(root,makeNeckGeo,skin);mk(root,makePelvisGeo,pants);
  const head=new THREE.Group();head.position.set(0,4.95,.035);root.add(head);
  mk(head,makeHeadGeo,skin);mk(head,makeHairBaseGeo,leather);
  const brim=mk(head,makeHatBrimFlatGeo,hat,0,.62);brim.scale.set(.56,1,.50);
  const crown=mk(head,makeHatCrownCylGeo,hat,0,.77);crown.scale.set(1,.34,1);
  for(const side of [-1,1]){mk(root,makeThighGeo,pants,side*.23,2.96);mk(root,makeCalfGeo,pants,side*.23,1.60);mk(root,makeShoeGeo,leather,side*.23,.26);}
  const arms=[];
  for(const side of [-1,1]){
    const shoulder=new THREE.Group();shoulder.position.set(side*.54,4.48,0);root.add(shoulder);
    mk(shoulder,makeUpperArmGeo,fabric);const elbow=new THREE.Group();elbow.position.y=-.98;shoulder.add(elbow);
    mk(elbow,makeForearmGeo,fabric);mk(elbow,makeHandGeo,skin,0,-.86);arms.push({shoulder,elbow});
  }
  const hand=arms[1].elbow;const handle=block(hand,leather,.07,.52,.07,0,-1.07,.14);handle.rotation.x=Math.PI/2;
  const trowel=block(hand,material("#8a8a7f"),.23,.05,.46,0,-1.25,.41);
  return {update(p){root.visible=p>.07&&p<.91;head.rotation.x=.13+.07*Math.sin(p*35+variant);const swing=Math.sin(p*47+variant*2);
    arms[0].shoulder.rotation.set(-.24-.20*swing,0,-.22);arms[0].elbow.rotation.x=-.55;
    arms[1].shoulder.rotation.set(-.58-.40*swing,0,.16);arms[1].elbow.rotation.x=-.75+.22*swing;
    trowel.visible=variant===0;handle.visible=variant===0;
    root.position.z=z-.12*Math.sin(p*17+variant);
  }};
}

// Period worksite: stone footings, brick stacks, wooden floor joists and a
// rope-and-pulley material hoist. Only the explicit landmark example uses crew.
export function constructionSite(fp,height,stories,detailed){
  const root=new THREE.Group();root.position.set(fp.x,0,fp.z);root.rotation.y=fp.angle;
  const timber=material("#9b7952"),stone=material("#9a9483"),brick=material("#95583f"),rope=material("#574b36");
  const foundation=new THREE.Group();root.add(foundation);
  for(const z of [-fp.d/2+.6,fp.d/2-.6])block(foundation,stone,fp.w,1.05,1.2,0,.53,z);
  for(const x of [-fp.w/2+.6,fp.w/2-.6])block(foundation,stone,1.2,1.05,Math.max(1,fp.d-2.4),x,.53,0);
  const deck=new THREE.Group();root.add(deck);
  const spans=Math.max(2,Math.min(22,Math.ceil(fp.w/2.9)));
  for(let i=0;i<=spans;i++)block(deck,timber,.27,.4,Math.max(1,fp.d-1),-fp.w/2+.55+i*(fp.w-1.1)/spans,0,0);
  for(const z of [-fp.d/2+.65,fp.d/2-.65])block(deck,timber,fp.w-.8,.42,.36,0,0,z);
  const front=fp.d/2+2.3,base=new THREE.Group();root.add(base);
  // Individual bricks and stacked planks, not a uniform solid cube.
  for(let r=0;r<5;r++)for(let j=0;j<4;j++)for(let k=0;k<2;k++)
    block(base,brick,.71,.20,.34,-fp.w*.29+j*.75+(r%2)*.18,.13+r*.21,front+1+k*.39);
  for(let i=0;i<6;i++)block(base,timber,4.1,.15,.32,fp.w*.25,.15+Math.floor(i/2)*.17,front+(i%2)*.39+1);
  const hx=fp.w*.39,hz=fp.d/2+1.5,hoist=new THREE.Group();root.add(hoist);
  const mastH=Math.max(5,height*.76);
  pole(hoist,timber,[hx,0,hz],[hx,mastH,hz],.38);
  pole(hoist,timber,[hx,mastH,hz],[hx-3,mastH,hz+1],.26);
  pole(hoist,timber,[hx,mastH-3.7,hz],[hx-2.8,mastH,hz+.95],.18);
  pole(hoist,timber,[hx-2,0,hz+.9],[hx,5,hz],.25);
  const lift=new THREE.Group();lift.position.set(hx-3,0,hz+1);hoist.add(lift);
  block(lift,timber,1.45,.18,1.15,0,.10,0);
  for(let i=0;i<6;i++)block(lift,brick,.44,.23,.32,((i%3)-1)*.46,.35,Math.floor(i/3)*.4-.2);
  const cable=block(hoist,rope,.045,1,.045,hx-3,mastH/2,hz+1);
  // The figures only appear in the focused construction demonstration to keep
  // the normal timeline light. Working at ground level avoids floating people.
  const workers=detailed?[worker(root,-fp.w*.28,front+.8,0),worker(root,hx-4.3,front+1.1,1)]:[];
  return {root,update(p,reveal){
    foundation.visible=p>.02&&p<.29;foundation.scale.y=Math.max(.02,ease(p/.12));
    const levelH=height/Math.max(1,stories||1);
    deck.visible=p>.20&&p<.84&&reveal*height>levelH;deck.position.y=Math.max(.45,Math.min(height-1.1,Math.floor(reveal*height/levelH)*levelH-.45));
    base.visible=p>.04&&p<.94;
    hoist.visible=p>.19&&p<.87;const liftY=.3+Math.min(mastH-1,Math.max(.4,reveal*height))*(.30+.70*ease((p-.20)/.32));
    lift.position.y=liftY;cable.position.y=(liftY+.6+mastH)/2;cable.scale.y=Math.max(.05,mastH-liftY-.6);
    for(const w of workers)w.update(p);
  }};
}

// Angular fragments and debris remain at ground level during the cleanup stage.
// Separate mesh types make the silhouette read as broken roof/brick pieces.
export function structuralDebris(fp,height,fire,detailed){
  const root=new THREE.Group(),count=detailed?100:38,shade=fire?0x51473e:0x987357;
  const geo=new THREE.BoxGeometry(1,1,1),mat=material(shade);
  const mesh=new THREE.InstancedMesh(geo,mat,count);mesh.castShadow=true;mesh.receiveShadow=true;mesh.frustumCulled=false;root.add(mesh);
  const d=new THREE.Object3D(),c=new THREE.Color(),co=Math.cos(fp.angle),si=Math.sin(fp.angle);
  for(let i=0;i<count;i++){const q=(i*.618034)%1;c.setRGB(.55+q*.38,.55+q*.35,.53+q*.32);mesh.setColorAt(i,c);}
  return {root,update(p,cut){
    for(let i=0;i<count;i++){
      const hash=v=>{const a=Math.sin(v*127.1+31.7)*43758.5453;return a-Math.floor(a);};const q=hash(i+1),r=hash(i+77),a=hash(i+32)*Math.PI*2;
      const roof=i<Math.floor(count*.13),start=fire?(roof?.41:.47+q*.26):(roof?.14:.23+q*.52);
      const elapsed=Math.max(0,(p-start)*7.4),vy=height*(roof?.94:Math.max(.12,1-(start-.12)*1.04));
      const size=roof?1.1+q*2.1:.24+q*.8,land=Math.sqrt(vy/16),fall=Math.min(land,elapsed),y=Math.max(.15,vy-16*fall*fall);
      const front=i%3!==0;const x=front?(r-.5)*fp.w*.94+Math.cos(a)*fall*3:Math.cos(a)*(fp.w*.35+fall*4);
      const z=front?fp.d*.51+fall*(roof?4:3.3):Math.sin(a)*(fp.d*.42+fall*3);
      const settled=elapsed>=land;
      d.position.set(fp.x+x*co+z*si,settled?.15+size*.13:y,fp.z-x*si+z*co);
      d.rotation.set(a+fall*2.5,r*6.28+fall*2.0,a*.4+fall*3.1);
      let visible=p>start?1:0; if(p>.92)visible*=1-ease((p-.92)/.08);
      d.scale.set(size*visible,(roof?.22:.62)*size*visible,(roof?1.75:.8)*size*visible);d.updateMatrix();mesh.setMatrixAt(i,d.matrix);
    }
    mesh.instanceMatrix.needsUpdate=true;
  }};
}
