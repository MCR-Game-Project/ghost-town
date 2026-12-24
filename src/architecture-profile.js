// Portable building record -> architectural plan. No geographic or town selectors.
// The old specialized renderers remain authoritative for photo-matched or complex records.
import {commercialProfile} from "./commercial-profile.js";

const types={
 house:"residential",dwelling:"residential",residential:"residential",cottage:"residential",
 church:"worship",chapel:"worship",school:"institution",civic:"institution",library:"institution",government:"institution",
 factory:"industrial",mill:"industrial",warehouse:"industrial",workshop:"industrial",
 barn:"utility",shed:"utility",garage:"utility",depot:"transport",station:"transport",apartment:"apartment"
};
const permitted=new Set(["floorH","roof","roofPitch","roofMaterial","windowBays","sideBays","cupola","arches","door","photoMatch","photoSource","photoDate","photoUrl","photo","ornament"]);
const residentialPlans=new Set(["gable-front","side-gable","cottage","italianate","foursquare","bungalow","ranch","cape-cod"]);
const roofs=new Set(["front-gable","side-gable","hip","flat"]);
const canonicalRoof={gable:"front-gable","gable-front":"front-gable",front:"front-gable",side:"side-gable"};
const num=(v)=>typeof v==="number"&&Number.isFinite(v);
const clamp=(v,lo,hi)=>Math.max(lo,Math.min(hi,v));
const yearOf=b=>{const m=String(b.constructionYear??b.builtYear??b.year??"").match(/\b(18\d{2}|19\d{2}|20\d{2})(?:s)?\b/);return m?Number(m[1]):null;};
const stable=s=>{let h=2166136261;for(const c of String(s))h=Math.imul(h^c.charCodeAt(0),16777619);return h>>>0;};
export function architecturalProfile(b,sceneYear=1880){
 const commercial=commercialProfile(b,sceneYear);
 if(commercial)return {family:"commercial",renderer:"commercial",...commercial};
 const family=types[b.kind],f=b.facade||{};
 if(!family||b.facadeSpec||f.photoMatch||Object.keys(f).some(k=>!permitted.has(k)))return null;
 if(!num(b.width)||!num(b.depth)||!num(b.stories)||b.width<10||b.depth<10||b.stories<1||b.stories>5||b.width>250||b.depth>300)return null;
 if(b.stories>3&&family!=="apartment"&&family!=="institution"&&family!=="industrial")return null;
 if(b.plan&&family==="residential"&&!residentialPlans.has(b.plan))return null; // retain gable-ell/I-house/Queen Anne geometry
 if(b.plan&&family!=="residential"&&!(b.plan==="country"&&family==="institution"))return null;
 if(b.bayWindow||b.wingStories||b.roof&&typeof b.roof!=="string")return null;
 const recordedYear=yearOf(b);
 const era=Math.min(sceneYear,recordedYear??1880); // unknown dates use conservative historical default, not slider-driven rebuilding
 const modern=era>=1940||b.plan==="ranch",craftsman=(era>=1900&&era<1930)||b.plan==="bungalow"||b.plan==="foursquare";
 const frame=["frame","wood","timber"].includes(b.material);
 const floors=Math.max(1,Math.floor(b.stories)),half=b.stories-floors>=.4;
 const hash=stable(b.id||b.name||b.kind);
 let plan=b.plan||null;
 if(family==="residential"&&!plan){
  if(modern)plan=floors===1?(era>=1955?"ranch":"cape-cod"):"side-gable";
  else if(craftsman)plan=floors===1?"bungalow":"foursquare";
  else plan=b.width>b.depth*1.3?"side-gable":hash%4===0&&floors===2?"italianate":"gable-front";
 }
 let roof=family==="residential"?(["italianate","foursquare","bungalow"].includes(plan)?"hip": ["side-gable","ranch","cape-cod"].includes(plan)?"side-gable":"front-gable"):
 family==="worship"?"front-gable":family==="transport"?"side-gable":family==="institution"?(modern&&b.plan!=="country"?"flat":"hip"):family==="industrial"||family==="apartment"?(modern||!frame?"flat":"side-gable"):"front-gable";
 if(b.plan==="country")roof="front-gable";
 const explicitRoof=f.roof??b.roof;if(explicitRoof!=null){roof=canonicalRoof[explicitRoof]??explicitRoof;if(!roofs.has(roof))return null;}
 const floorH=f.floorH??(family==="residential"?9.4:family==="worship"?19:family==="utility"?11:family==="transport"?13:family==="industrial"?13:12);
 if(!num(floorH)||floorH<7||floorH>24)return null;
 const foundation=family==="residential"?(modern?.48:1.25):family==="institution"?1.5:family==="transport"?1.1:family==="worship"?1.25:.5;
 const wallH=foundation+floorH*floors;
 let pitch=f.roofPitch??(roof==="flat"?0:family==="worship"?.88:plan==="italianate"?.32:plan==="ranch"?.36:half?.84:family==="industrial"||family==="transport"?.34:.6);
 if(!num(pitch)||pitch<0||pitch>1.4||(roof!=="flat"&&pitch<.12))return null;
 const span=roof==="front-gable"?b.width:roof==="side-gable"?b.depth:Math.min(b.width,b.depth);
 const rise=roof==="flat"?0:clamp(span/2*pitch,3,family==="worship"?30:22);
 const frontBays=f.windowBays??clamp(Math.round(b.width/(family==="residential"?9:family==="utility"?15:10)),2,18);
 const sideBays=f.sideBays??clamp(Math.round(b.depth/(family==="residential"?12:family==="utility"?18:10)),1,20);
 if(!Number.isInteger(frontBays)||!Number.isInteger(sideBays)||frontBays<1||sideBays<0||frontBays>b.width/3||sideBays>b.depth/3)return null;
 if(f.roofMaterial!=null&&!["metal","slate","shingle"].includes(f.roofMaterial))return null;
 if(f.arches!=null&&!["flat","segmental","pointed"].includes(f.arches))return null;
 if(f.door!=null&&!["left","right","center"].includes(f.door))return null;
 const o=f.ornament;
 if(o!=null&&(!o||typeof o!=="object"||Array.isArray(o)||Object.keys(o).some(k=>!["porchStyle","bay","gableTrim","turret"].includes(k))||o.porchStyle!=null&&!["rounded","turned","simple"].includes(o.porchStyle)||["bay","gableTrim","turret"].some(k=>o[k]!=null&&typeof o[k]!=="boolean")))return null;
 const sash=b.sash??(modern?"one":craftsman?"three":era<1875?"six":"two");
 if(!["one","two","three","six"].includes(sash))return null;
 return {family,renderer:"envelope",plan,era,modern,craftsman,frame,floors,half,roof,rise,wallH,floorH,foundation,frontBays,sideBays,sash,
   door:f.door??null,roofMaterial:f.roofMaterial??(family==="industrial"||family==="utility"?"metal":family==="worship"?"slate":"shingle"),
   ornament:o||null,
   porch:family==="residential"&&b.porch===true,steeple:family==="worship"&&b.steeple===true,
   cupola:f.cupola===true,arches:f.arches??(family==="worship"&&!modern?"pointed":!frame&&!modern?"segmental":"flat"),
   estimated:true,recordedYear,sourcePriority:"recorded footprint and features; illustrative detailing"};
}
