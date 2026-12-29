// Portable storefront display kit, dimensions in feet. Inventory is illustrative,
// based on recorded business use and scene year, never an assertion of stock.
import * as THREE from "three";
import {addFactoryDisplay} from "./factory-display.js";
const matCache=new WeakMap();
const hash=s=>{let h=2166136261;for(const c of String(s))h=Math.imul(h^c.charCodeAt(0),16777619);return h>>>0;};
export function displayPeriod(year){return year<1900?"victorian":year<1945?"early-modern":year<1970?"midcentury":"modern";}
export function displayPlan(trade,year,seed,bay,width){
 const period=displayPeriod(year),types={
  bank:["ledger","counter"],hotel:["desk","luggage"],drug:["bottle","box","jar"],grocery:["crate","tin","bag"],bread:["loaf","basket"],cloth:["fabric","dress","hat"],hats:["hat","hatbox"],hardware:["tool","tin","box"],furniture:["chair","lamp"],barber:["bottle","chair"],food:["table","cup"],office:["ledger","desk"],generic:["box","fabric"],closed:[]
 };
 const list=types[trade]||types.generic;
 // Packaged goods and merchandising patterns evolve with the selected date,
 // even when the building itself is much older.
 const later=period==="midcentury"||period==="modern";
 if(later&&trade==="grocery")list.splice(0,list.length,"tin","box","jar","crate");
 if(later&&trade==="cloth")list.splice(0,list.length,"dress","fabric","box");
 if(later&&trade==="drug")list.splice(0,list.length,"box","bottle","jar");
 const n=Math.max(1,Math.min(7,Math.floor(width/.92)));
 return {period,trade,seed:hash(seed+":"+bay),items:list.length?Array.from({length:n},(_,i)=>list[(hash(seed+":"+bay+i)+i)%list.length]):[]};
}
export function reflectiveGlass(){
 const m=new THREE.MeshStandardMaterial({color:"#c9dae0",roughness:.105,metalness:.58,transparent:true,opacity:.19,depthWrite:false,side:THREE.DoubleSide,envMapIntensity:1.42});
 m.name="Angle-dependent plate glass";
 m.onBeforeCompile=shader=>{
  shader.fragmentShader=shader.fragmentShader.replace("#include <opaque_fragment>",`
   float incidence=clamp(abs(dot(normalize(normal),normalize(vViewPosition))),0.,1.);
   float fresnel=pow(1.-incidence,3.);
   diffuseColor.a=mix(.105,.84,fresnel);
   #include <opaque_fragment>`);
 };
 m.customProgramCacheKey=()=>"historic-plate-glass-fresnel-v2";
 return m;
}
export function displayMaterials(mats){
 if(matCache.has(mats))return matCache.get(mats);
 const mk=(color,roughness=.82,metalness=0,emissive=0)=>new THREE.MeshStandardMaterial({color,roughness,metalness,emissive:color,emissiveIntensity:emissive});
 const s={wood:mk("#765039",.58,0,.10),edge:mk("#b89865",.53,0,.08),cream:mk("#e3d2ad",.73,0,.10),
  dark:mk("#413027",.83,0,.12),leather:mk("#433126",.58,0,.08),sole:mk("#27201b",.85),iron:mk("#59635d",.36,.63),brass:mk("#b49a5e",.35,.55),
  glass:mk("#768259",.22,.18,.12),amber:mk("#986d40",.28,.12,.12),paper:mk("#dbc6a0",.86,0,.12),
  bread:mk("#b67a42",.9,0,.1),crust:mk("#653b20",.9,0,.1),light:mk("#fff0cb",.65,0,.62),
  cloth:["#b4684b","#68847b","#b49668","#c8b5af","#3d5260","#71634f","#c3aa7b","#46584b"].map(c=>mk(c,.94,0,.12)),
  labels:["#994e39","#416855","#33516e","#ddc79a"].map(c=>mk(c,.82,0,.14))};
 matCache.set(mats,s);return s;
}
// Adapter batches all shapes alongside the facade, so no individual inventory
// item needs a draw call. Every object fits the bounded exhibition bay.
export function addDisplay({rect,cylinder,ball,sculpt},s,{x,width,depth,trade,year,seed,bay,side=0,front=-1.45}){
 if(width<1.3||depth<2.2)return;
 if(trade==="wagon-factory"&&sculpt){addFactoryDisplay((m,g)=>sculpt(m,side,0,0,0,g),s,{x,width,depth,year,bay,base:2.6});return;}
 const plan=displayPlan(trade,year,seed,bay,width),{items,period}=plan;
 if(trade==="closed")return;
 const W=width-.20,L=x-W/2,back=-Math.min(depth-.55,5.3);
 const color=i=>s.cloth[(plan.seed+i)%s.cloth.length];
 const box=(m,x,y,z,w,h,d)=>rect(m,side,x,y,z,w,h,d);
 const cyl=(m,x,y,z,r,h,top=r)=>cylinder(m,side,x,y,z,r,h,top);
 const sph=(m,x,y,z,r,scale)=>ball(m,side,x,y,z,r,scale);
 const label=(xx,y,z,w,h,i)=>{box(s.paper,xx,y,z,w,h,.015);box(s.labels[i%4],xx,y+.025,z+.011,w*.73,h*.26,.009);};
 const goods=(kind,xx,base,z,i,scale=1)=>{
   const m=color(i),t=scale;
   if(kind==="bottle"||kind==="jar"){
     const r=(kind==="jar"?.18:.11)*t,h=(.36+(i%3)*.09)*t;
     cyl(i%2?s.amber:s.glass,xx,base+h/2,z,r,h,r*.82);cyl(s.amber,xx,base+h+.05*t,z,r*.47,.13*t);cyl(s.cream,xx,base+h+.13*t,z,r*.52,.06*t);
     label(xx,base+h*.48,z+r,.16*t,.19*t,i);
   }else if(kind==="tin"){
     cyl(s.labels[i%4],xx,base+.20*t,z,.16*t,.40*t);cyl(s.iron,xx,base+.405*t,z,.163*t,.032*t);label(xx,base+.20*t,z+.162*t,.23*t,.20*t,i);
   }else if(kind==="bag"){
     sph(s.paper,xx,base+.22*t,z,.24*t,[.8,1.2,.76]);cyl(s.cream,xx,base+.46*t,z,.055*t,.11*t);label(xx,base+.23*t,z+.19*t,.20*t,.15*t,i);
   }else if(kind==="crate"||kind==="basket"){
     box(s.wood,xx,base+.12*t,z,.48*t,.24*t,.37*t);
     for(let k=0;k<3;k++)sph(kind==="basket"?s.bread:s.cloth[(i+k+1)%s.cloth.length],xx+(k-1)*.13*t,base+.26*t,z,.10*t,[1,.9,1]);
     box(s.edge,xx,base+.16*t,z+.194*t,.49*t,.04*t,.025*t);
   }else if(kind==="loaf"){
     sph(s.bread,xx,base+.16*t,z,.22*t,[1.35,.72,.84]);
     for(let k=-1;k<=1;k++)box(s.crust,xx+k*.12*t,base+.29*t,z,.027*t,.026*t,.19*t);
   }else if(kind==="hat"){
     cyl(m,xx,base+.045*t,z,.27*t,.075*t);cyl(m,xx,base+.18*t,z,.16*t,.23*t,.135*t);cyl(s.dark,xx,base+.10*t,z,.166*t,.045*t);
   }else if(kind==="hatbox"){
     cyl(s.paper,xx,base+.15*t,z,.25*t,.30*t);cyl(m,xx,base+.30*t,z,.265*t,.055*t);
   }else if(kind==="fabric"){
     for(let j=0;j<3;j++)box(color(i+j),xx,base+(.07+j*.13)*t,z,.48*t,.125*t,.39*t);
   }else if(kind==="dress"){
     cyl(s.iron,xx,base+.38*t,z,.025*t,.76*t);cyl(s.dark,xx,base+.045*t,z,.16*t,.07*t);cyl(m,xx,base+1.10*t,z,.29*t,.62*t,.10*t);sph(m,xx,base+1.49*t,z,.16*t,[.86,1.15,.65]);cyl(s.cream,xx,base+1.68*t,z,.06*t,.12*t);
   }else if(kind==="tool"){
     cyl(s.wood,xx,base+.32*t,z,.05*t,.59*t);box(s.iron,xx,base+.57*t,z,.34*t,.12*t,.10*t);
   }else if(kind==="chair"){
     box(s.wood,xx,base+.39*t,z,.48*t,.08*t,.46*t);box(s.wood,xx,base+.71*t,z-.20*t,.47*t,.58*t,.08*t);
     box(m,xx,base+.45*t,z,.46*t,.055*t,.43*t);
     for(const a of [-1,1])for(const b of [-1,1])box(s.wood,xx+a*.19*t,base+.18*t,z+b*.18*t,.055*t,.36*t,.055*t);
   }else if(kind==="lamp"){
     cyl(s.brass,xx,base+.06*t,z,.18*t,.08*t);cyl(s.brass,xx,base+.35*t,z,.035*t,.62*t);cyl(s.cream,xx,base+.69*t,z,.22*t,.27*t,.12*t);
   }else if(kind==="ledger"){
     box(m,xx,base+.04*t,z,.46*t,.08*t,.35*t);box(s.paper,xx,base+.08*t,z,.42*t,.035*t,.31*t);
   }else{
     const h=(.24+(i%4)*.11)*t;box(m,xx,base+h/2,z,.35*t,h,.30*t);label(xx,base+h*.48,z+.152*t,.26*t,.14*t,i);
   }
 };
 const institutional=["bank","hotel","office"].includes(trade);
 const broad=["furniture","food","barber"].includes(trade);
 const furniture=period==="midcentury"||period==="modern"?s.cream:s.wood;
 // Depth layers, small plinths, shelving and foreground merchandise.
 if(institutional){
   box(furniture,x,3.15,back+.7,W,.96,.78);box(s.edge,x,3.67,back+.7,W+.07,.105,.93);
   for(let i=0;i<3;i++)goods("ledger",x+(i-1)*W*.27,3.74,back+.76,i,.9);
   if(trade==="bank"&&year<1945)for(let i=0;i<Math.ceil(W/.35);i++)cyl(s.brass,L+.18+i*W/Math.ceil(W/.35),4.47,back+.91,.024,1.45);
   if(trade==="hotel")box(s.dark,x,5.18,back,W*.40,.68,.10);
   return;
 }
 if(broad){
   for(let i=0;i<Math.min(3,items.length);i++)goods(items[i]==="table"?"chair":items[i],L+W*(i+.5)/Math.min(3,items.length),.79,front-.55,i,1.72);
   if(trade==="food"){cyl(s.wood,x,1.68,front-1.45,.085,1.78);cyl(s.wood,x,2.58,front-1.45,.73,.11);goods("tin",x,2.64,front-1.45,1,.7);}
 }else{
   box(furniture,x,2.60,front,W,.17,1.22);box(s.edge,x,2.69,front+.63,W,.055,.08);
   for(let i=0;i<items.length;i++){
     let kind=items[i];const xx=L+W*(i+.5)/items.length;
     const base=kind==="dress"?2.75:2.70+(i%3===1?.20:0);
     if(base>2.71&&kind!=="dress")box(s.dark,xx,2.78,front,.42,.20,.42);
     goods(kind,xx,base,front,i,Math.min(1.24,W/items.length*1.15));
   }
 }
 if(depth>3.8&&!broad){
   const shelfW=W-.14;
   for(const dx of [-1,1])box(furniture,x+dx*(shelfW/2),4.54,back,.13,4.1,.68);
   for(let k=0;k<3;k++){
     const y=3.0+k*.95;box(furniture,x,y,back,shelfW,.10,.63);
     const count=Math.max(2,Math.min(8,Math.floor(W/.55)));
     for(let j=0;j<count;j++){
       const item=items[(j+k)%items.length];goods(["dress","chair","lamp","tool"].includes(item)?"box":item,L+W*(j+.5)/count,y+.06,back+.04,j+k*4,.69);
     }
   }
 }
 // Fixture glow is emissive rather than expensive point lights.
 if(year<1945){cyl(s.brass,x,7.85,-2.3,.035,1.03);sph(s.light,x,7.24,-2.3,.24,[1,.7,1]);}
 else {box(s.iron,x,8.56,-2.2,Math.min(W,3.3),.11,.54);box(s.light,x,8.49,-2.2,Math.min(W,3.2),.06,.40);}
}

