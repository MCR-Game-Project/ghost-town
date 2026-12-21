import * as THREE from "three";
import {disposeObjects} from "./dispose-town.js";
import {constructionSite,structuralDebris} from "./change-worksite.js";

// Recorded losses only. The dates come from the existing town data and
// SOURCES.md, not a guess based on a disappearing building or an estimate.
// A map stop can be later than the actual event.
const FIRES = {
  "high-school":1896, "west-side-school-1897":1936,
  "methodist-church":1923, "st-bernards-church-1912":1951,
  "mickelberry-main":1965, "mickelberry-office":1965, "mickelberry-north":1965,
};
const DEMOLITIONS = {"cole-building-10":1954,"hendee-house-26":1979,"hendee-house-dining":1979};
const landmark = b => b.confidence === "sourced" && ["hotel","church","school","brick-store","factory"].includes(b.kind);
const physical = b => [b.x,b.z,b.width,b.depth,b.stories,b.kind,b.material,b.rotation||0,
  !!b.facade?.methodist1884,!!b.facade?.methodist1925].join("|");
const within = (year,a,b) => a<year && year<=b;

export function planTimeChange(previous, next, focus, limit=14) {
  const from=previous.meta.sliderYear, to=next.meta.sliderYear, forward=to>from;
  if(from===to)return {incoming:[],outgoing:[],from,to};
  const a=new Map(previous.buildings.map(b=>[b.id,b])), b=new Map(next.buildings.map(b=>[b.id,b]));
  const incoming=[],outgoing=[];
  // Only changed massing/structure or presence, not a new shop name, paint or label.
  for(const [id,old] of a){
    if(b.has(id)&&physical(old)===physical(b.get(id)))continue;
    const fire=forward&&within(FIRES[id],from,to);
    const demolition=forward&&within(DEMOLITIONS[id],from,to);
    outgoing.push({building:old,kind:fire?"fire":demolition?"demolition":"removal",eventYear:fire?FIRES[id]:demolition?DEMOLITIONS[id]:null});
  }
  for(const [id,current] of b){
    if(a.has(id)&&physical(current)===physical(a.get(id)))continue;
    incoming.push({building:current,kind:"construction"});
  }
  // Keep moving transitions affordable in a town containing hundreds of structures.
  // First favor documented events and the Bushnell House landmark when nearby,
  // then select the buildings around the user's current viewpoint.
  const rank = item => {
    const x=item.building.x-focus.x,z=item.building.z-focus.z;
    return Math.hypot(x,z) - (item.eventYear?300:0) - (landmark(item.building)?55:0)
      - (item.building.id==="bushnell-house-9"&&Math.hypot(x,z)<750?120:0);
  };
  incoming.sort((a,b)=>rank(a)-rank(b));outgoing.sort((a,b)=>rank(a)-rank(b));
  const selectedOut=outgoing.slice(0,Math.max(1,Math.floor(limit*.45)));
  const selectedIn=incoming.slice(0,Math.max(1,limit-selectedOut.length));
  return {incoming:selectedIn,outgoing:selectedOut,from,to,forward,totalIn:incoming.length,totalOut:outgoing.length};
}

const clamp=(v)=>Math.max(0,Math.min(1,v));
const smooth=(v)=>{v=clamp(v);return v*v*(3-2*v);};
function clipGroup(group) {
  const plane=new THREE.Plane(new THREE.Vector3(0,-1,0),0);
  const restore=[],clones=new Map();
  const clip=mat=>{
    if(!clones.has(mat)){
      const m=mat.clone();
      m.onBeforeCompile=mat.onBeforeCompile;
      m.customProgramCacheKey=mat.customProgramCacheKey.bind(mat);
      m.clippingPlanes=[plane];m.clipShadows=true;
      clones.set(mat,m);
    }
    return clones.get(mat);
  };
  group.traverse(obj=>{
    if(!obj.isMesh||!obj.material)return;
    const old=obj.material;restore.push([obj,old]);
    obj.material=Array.isArray(old)?old.map(clip):clip(old);
  });
  const bbox=new THREE.Box3().setFromObject(group),center=bbox.getCenter(new THREE.Vector3());
  const baseColors=new Map([...clones].filter(([old,m])=>m.color).map(([old,m])=>[m,m.color.clone()]));
  return {plane,height:Math.max(1,bbox.max.y),center,soot(amount){for(const [m,c] of baseColors)m.color.copy(c).multiplyScalar(1-amount*.58);},restore(){
    for(const [obj,mat] of restore)obj.material=mat;
    for(const m of clones.values())m.dispose();
  }};
}

function buildingFootprint(b){
  const angle=({"+z":0,"-z":Math.PI,"+x":Math.PI/2,"-x":-Math.PI/2}[b.facing]||0)+(b.rotation||0)*Math.PI/180;
  return {x:b.x,z:b.z,w:b.width,d:b.depth,angle};
}

// Construction equipment is an illustrative, timber-framed scaffold.
// Complete bays are erected one at a time rather than stretching the entire rig.
function scaffold(b,height,detailed){
  const fp=buildingFootprint(b),root=new THREE.Group();
  root.position.set(fp.x,0,fp.z); root.rotation.y=fp.angle;
  const geo=new THREE.BoxGeometry(1,1,1),mat=new THREE.MeshStandardMaterial({color:"#a78962",roughness:.96});
  const members=[],dummy=new THREE.Object3D(),color=new THREE.Color();
  function beam(a,b,w,d,stage,shade=0){
    const v=new THREE.Vector3().fromArray(b).sub(new THREE.Vector3().fromArray(a));
    dummy.position.fromArray(a).addScaledVector(v,.5); dummy.quaternion.setFromUnitVectors(new THREE.Vector3(0,1,0),v.clone().normalize());
    dummy.scale.set(w,v.length(),d);dummy.updateMatrix();members.push({matrix:dummy.matrix.clone(),stage,shade});
  }
  const n=Math.max(2,Math.min(10,Math.ceil(fp.w/7))),bay=fp.w/n,levels=Math.max(1,Math.ceil(height/7)),front=fp.d/2+1.45,rear=front+2.2;
  for(let j=0;j<levels;j++){
    const low=j*7,high=Math.min(height+1,low+7),stage=j/levels;
    for(let i=0;i<=n;i++){
      const x=-fp.w/2+i*bay;
      for(const z of [front,rear])beam([x,low,z],[x,high,z],.24,.24,stage,.08*(i%3));
      beam([x,high-.25,front],[x,high-.25,rear],.20,.20,stage);
      if(i<n){
        for(const z of [front,rear])beam([x,high-.25,z],[x+bay,high-.25,z],.21,.22,stage);
        if(i%2===0)beam([x,low+.3,rear],[x+bay,high-.25,rear],.12,.16,stage,.12);
        for(let k=0;k<5;k++)beam([x,high-.13,front+k*.48],[x+bay,high-.13,front+k*.48],.45,.16,stage,.1*(k%3));
      }
    }
  }
  // Leaning access ladder, with individually modeled wooden rungs.
  const lx=-fp.w/2+1.2,ladTop=Math.min(7,height);
  for(const x of [lx,lx+1.3])beam([x,.1,rear+2.2],[x,ladTop,rear],.13,.18,0);
  for(let y=.6;y<ladTop;y+=.65){const z=rear+2.2*(1-y/ladTop);beam([lx,y,z],[lx+1.3,y,z],.12,.15,0,.10);}
  // Stockpiled planks on the sidewalk.
  for(let j=0;j<10;j++)beam([fp.w/2-6,.16+Math.floor(j/3)*.16,rear+1+j%3*.42],[fp.w/2-1,.16+Math.floor(j/3)*.16,rear+1+j%3*.42],.36,.14,0,.02*(j%5));
  members.sort((a,b)=>a.stage-b.stage);
  const mesh=new THREE.InstancedMesh(geo,mat,members.length);mesh.castShadow=true;mesh.receiveShadow=true;mesh.frustumCulled=false;
  for(let i=0;i<members.length;i++){mesh.setMatrixAt(i,members[i].matrix);color.setRGB(1-members[i].shade,1-members[i].shade,1-members[i].shade);mesh.setColorAt(i,color);}
  root.add(mesh);
  const site=detailed?constructionSite(fp,height,b.stories,true):null;
  if(site){root.add(site.root);site.root.position.set(0,0,0);site.root.rotation.y=0;}
  return {root,update(p,reveal){site?.update(p,reveal);const stage=Math.min(1,reveal+.22);let count=members.filter(m=>m.stage<=stage).length;
    if(p>.83)count=Math.round(count*(1-smooth((p-.83)/.17)));mesh.count=count;}};
}

// GPU billboard particles with irregular, soft smoke edges and individually
// sized flames, rather than bright round sprites. All positions are world units.
function plume(count,mode){
  const geom=new THREE.BufferGeometry(),arr=new Float32Array(count*3),sizes=new Float32Array(count),alpha=new Float32Array(count),age=new Float32Array(count),seed=new Float32Array(count);
  for(let i=0;i<count;i++)seed[i]=(i*.6180339887)%1;
  for(const [name,value,n] of [["position",arr,3],["aSize",sizes,1],["aAlpha",alpha,1],["aAge",age,1],["aSeed",seed,1]])geom.setAttribute(name,new THREE.BufferAttribute(value,n));
  const mat=new THREE.ShaderMaterial({transparent:true,depthWrite:false,uniforms:{mode:{value:mode},viewport:{value:620}},vertexShader:`
    attribute float aSize,aAlpha,aAge,aSeed; uniform float viewport;
    varying float vAlpha,vAge,vSeed; void main(){vec4 mv=modelViewMatrix*vec4(position,1.);gl_Position=projectionMatrix*mv;
      gl_PointSize=clamp(aSize*viewport*projectionMatrix[1][1]/max(1.,-mv.z)/2.,1.,180.);
      vAlpha=aAlpha;vAge=aAge;vSeed=aSeed;}`,fragmentShader:`
    uniform float mode; varying float vAlpha,vAge,vSeed;
    float hash(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
    float noise(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+vec2(1,1)),f.x),f.y);}
    void main(){vec2 uv=gl_PointCoord*2.-1.;float r=length(uv);float n=noise(uv*3.6+vSeed*17.)*.65+noise(uv*8.+vSeed*12.)*.35;
      float a=(1.-smoothstep(.24,.99,r+(n-.55)*.38))*vAlpha;
      vec3 col=mix(vec3(.025,.022,.020),vec3(.15,.135,.12),clamp(n+vAge*.14,0.,1.));
      if(mode==1.){col=mix(vec3(.66,.53,.39),vec3(.89,.81,.67),n);}
      if(mode==2.){float taper=max(.16,.78-(1.-uv.y)*.31);float xx=abs(uv.x+(n-.5)*.39*(1.-uv.y));float tongue=1.-smoothstep(taper*.22,taper,xx);float core=1.-smoothstep(.02,.48,xx+abs(uv.y-.22)*.15);a=tongue*smoothstep(-1.,-.56,uv.y)*(1.-smoothstep(.62,1.,uv.y))*vAlpha;col=mix(vec3(.98,.075,.009),vec3(1.4,.62,.10),core);a*=.65+.35*n;}
      if(mode==3.){col=vec3(1.,.70,.17);a=(1.-smoothstep(.20,.95,r))*vAlpha;}
      if(a<.015)discard;gl_FragColor=vec4(col,a);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
    }`});
  const points=new THREE.Points(geom,mat);points.frustumCulled=false;points.onBeforeRender=(renderer)=>{mat.uniforms.viewport.value=renderer.domElement.height;};
  return {points,arr,sizes,alpha,age,update(){for(const key of ["position","aSize","aAlpha","aAge"])geom.attributes[key].needsUpdate=true;}};
}
function debris(b,kind,height,fp){
  const count=kind==="fire"?26:kind==="demolition"?64:18,root=new THREE.Group(),geo=new THREE.BoxGeometry(1,1,1);
  const mat=new THREE.MeshStandardMaterial({color: b.material==="wood"?"#74634f":"#97654b",roughness:1});
  const mesh=new THREE.InstancedMesh(geo,mat,count);mesh.castShadow=true;mesh.receiveShadow=true;mesh.frustumCulled=false;root.add(mesh);
  const dummy=new THREE.Object3D(),c=new THREE.Color();
  for(let i=0;i<count;i++){c.setRGB(.58+(i%7)*.06,.54+(i%5)*.06,.49+(i%3)*.1);mesh.setColorAt(i,c);}
  return {root,update(p,cut){
    for(let i=0;i<count;i++){
      const q=(i*.618)%1,begin=kind==="fire"?.45+q*.37:.12+q*.61,elapsed=Math.max(0,(p-begin)*5.0),a=i*2.39996;
      const y=Math.max(.15,height*(1-begin*.83)-elapsed*elapsed*15);
      const fall=Math.min(elapsed,1.4),size=.25+q*.90;
      dummy.position.set(fp.x+Math.cos(a)*(fp.w*.38+fall*4),y,fp.z+Math.sin(a)*(fp.d*.36+fall*4));
      dummy.rotation.set(fall*3.6+a,fall*2.3,fall*4.2);
      const scale=p>begin?size*(1-smooth((p-.90)/.10)):0;
      dummy.scale.set(scale,scale*.58,scale*.72);dummy.updateMatrix();mesh.setMatrixAt(i,dummy.matrix);
    }
    mesh.instanceMatrix.needsUpdate=true;
  }};
}
function particleCloud(b,kind,height,detailed){
  const fire=kind==="fire",root=new THREE.Group(),fp=buildingFootprint(b),smoke=plume(fire?(detailed?160:90):70,fire?0:1),flames=fire?plume(detailed?86:54,2):null,embers=fire?plume(detailed?84:45,3):null;
  const fragments=kind==="removal"?debris(b,kind,height,fp):structuralDebris(fp,height,fire,detailed);root.add(smoke.points,fragments.root);
  if(fire)root.add(flames.points,embers.points);
  const glow=fire&&detailed?new THREE.PointLight(0xff7328,0,Math.max(40,height*2.2),2):null;
  if(glow){root.add(glow);glow.position.set(fp.x,Math.max(3,height*.55),fp.z);}
  const co=Math.cos(fp.angle),si=Math.sin(fp.angle);
  const place=(cloud,i,x,y,z,size,alpha,age)=>{
    cloud.arr[3*i]=fp.x+x*co+z*si;cloud.arr[3*i+1]=y;cloud.arr[3*i+2]=fp.z-x*si+z*co;
    cloud.sizes[i]=size;cloud.alpha[i]=alpha;cloud.age[i]=age;
  };
  return {root,update(p,cutHeight){
    const strength=smooth(p/(fire?.23:.18))*(1-smooth((p-.82)/.18));
    for(let i=0;i<smoke.sizes.length;i++){
      const q=(i*.618+p*(fire?1.65:1.35))%1,a=i*2.39996;
      const front=i%3!==0;const x=front?((i*.381966)%1-.5)*fp.w+q*q*height*.20:Math.cos(a)*fp.w*(.17+q*.35)+q*q*height*.42;
      const z=front?fp.d*.51+q*height*.28:Math.sin(a)*fp.d*(.18+q*.32);
      const y=fire?Math.max(2,cutHeight*(front?.60:.79))+q*height*1.95:Math.max(.5,cutHeight*.16)+q*height*.38;
      place(smoke,i,x,y,z,Math.min(fire?31:19,Math.max(3,height*(.18+q*.46))),strength*(fire?.74:.61)*Math.sin(Math.PI*q),q);
    }
    smoke.update();fragments.update(p,cutHeight);
    if(fire){const f=smooth((p-.07)/.18)*(1-smooth((p-.74)/.23));
      if(glow){glow.intensity=f*height*height*.4*(.80+.20*Math.sin(p*147)*Math.sin(p*66));glow.position.y=Math.max(2,cutHeight*.60);}
      for(let i=0;i<flames.sizes.length;i++){const q=(i*.618+p*4.2)%1,a=i*2.39996;
        const front=i%3!==0;const y=front?Math.max(2,cutHeight*(.25+(i%3)*.22))+q*height*.15:Math.max(1,cutHeight*.79)+q*height*.24;
        const x=front?((i*.381966)%1-.5)*fp.w*.89:Math.cos(a)*fp.w*.39;const z=front?fp.d*.5+.8:Math.sin(a)*fp.d*.42;place(flames,i,x,y,z,Math.max(2,height*(.13+q*.14)),f*(1-q)*(.68+.30*Math.sin(i+p*85)**2),q);}
      for(let i=0;i<embers.sizes.length;i++){const q=(i*.618+p*2.6)%1,a=i*2.39996;place(embers,i,Math.cos(a)*fp.w*.35+q*height,Math.max(2,cutHeight*.55)+q*height*1.5,Math.sin(a)*fp.d*.37, .22+q*.25,f*(1-q),q);}
      flames.update();embers.update();
    }
  }};
}

export function animateTimeChange({plan,incoming,outgoing,parent,now=performance.now(),detailed=false}){
  const anim=[];
  let finished=false;
  // Outgoing group lives only during the change. Incoming group is actual
  // final building geometry; original material is restored at completion.
  for(const [items,groups,isNew] of [[plan.outgoing,outgoing,false],[plan.incoming,incoming,true]]){
    for(const item of items){
      const record=groups.get(item.building.id);if(!record)continue;
      const {group}=record,clip=clipGroup(group);
      const extra=isNew?scaffold(item.building,clip.height,detailed):particleCloud(item.building,item.kind,clip.height,detailed);
      const effects=extra.root;parent.add(effects);
      const delay=isNew?(plan.outgoing.length?2.8:0):0;
      const d={group,clip,extra,effects,isNew,kind:item.kind,delay};
      clip.plane.constant=isNew?0:clip.height+2;
      effects.visible=false;group.visible=!isNew;anim.push(d);
    }
  }
  const duration=detailed?8.5:plan.outgoing.length&&plan.incoming.length?8.0:5.2;
  const timing=detailed?8.2:5.0;
  let phase="",progress=0;
  function staged(p,n){const a=smooth((p-.13)/.71)*n,j=Math.floor(a),f=a-j;return Math.min(1,(j+smooth(f))/n);}
  const finish=()=>{
    if(finished)return;finished=true;
    for(const a of anim){
      a.clip.restore();
      parent.remove(a.effects);disposeObjects([a.effects]);
      if(a.isNew)a.group.visible=true;
      else {a.group.parent?.remove(a.group);disposeObjects([a.group]);}
    }
  };
  return {finish,get progress(){return progress;},get phase(){return phase;},update(time){
    if(finished)return false;
    const t=(time-now)/1000;progress=clamp(t/duration);
    if(t>=duration){phase="Complete";finish();return false;}
    for(const a of anim){
      const p=clamp((t-a.delay)/timing);
      const reveal=a.isNew?staged(p,detailed?3:2):1-smooth(a.kind==="fire"?(p-.37)/.43:(p-.11)/.70);
      const tilt=(!a.isNew&&a.kind!=="removal")?Math.sin(Math.PI*p)*.09:0;
      a.clip.plane.normal.set(tilt,-1,tilt*.35).normalize();
      const center=a.clip.center;
      a.clip.plane.constant=reveal*(a.clip.height+(tilt?7:1))*(-a.clip.plane.normal.y)-a.clip.plane.normal.x*center.x-a.clip.plane.normal.z*center.z;
      if(a.kind==="fire")a.clip.soot(smooth((p-.19)/.34));
      phase=a.isNew?(p<.16?"Prepare the foundations":p<.40?"Raise the first floor":p<.67?"Build upper floors":p<.84?"Finish roof and cornice":"Remove the scaffolding"):a.kind==="fire"?(p<.22?"Smoke begins to rise":p<.46?"Fire spreads to the roof":p<.80?"Structure gives way":"Smoke clears"):p<.18?"Remove the roof":p<.70?"Walls come down":p<.90?"Rubble settles":"Site cleared";
      a.group.visible=a.isNew?p>0:reveal>.01;
      a.effects.visible=p>0&&p<1;
      if(a.isNew)a.extra.update(p,reveal);
      else a.extra.update(p,reveal*a.clip.height);
    }
    return true;
  }};
}
