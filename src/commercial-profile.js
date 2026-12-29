import {ballFactoryActive} from "./factory-profile.js";
// Portable streetscape defaults. No town name, geographic coordinate, or building ID
// determines which buildings receive detailed geometry. A documented facade always
// takes priority over these inferred rendering defaults.
export const COMMERCIAL_KINDS = new Set(["brick-store","frame-store","hotel","commercial","shop","retail"]);
const finite=(v)=>typeof v==="number"&&Number.isFinite(v);
const datedYear=v=>{const m=String(v??"").match(/\b(18\d{2}|19\d{2}|20\d{2})s?\b/);return m?Number(m[1]):null;};
const cap=(n,min,max)=>Math.min(max,Math.max(min,Math.round(n)));
const hash=(s)=>{let h=2166136261;for(const c of String(s))h=Math.imul(h^c.charCodeAt(0),16777619);return h>>>0;};
const classifyTrade=t=>{
  t=String(t||"").toLowerCase();
  if(/vacant|empty|unknown|former/.test(t))return "closed";
  if(/bank|savings|credit union/.test(t))return "bank";
  if(/hotel|boarding|lodging|inn\b/.test(t))return "hotel";
  if(/drug|pharmac|apothec/.test(t))return "drug";
  if(/bakery|baker|bread|confection/.test(t))return "bread";
  if(/barber|hairdresser/.test(t))return "barber";
  if(/milliner|hat shop/.test(t))return "hats";
  if(/clothing|cloth|dry goods|shoe|boot|tailor/.test(t))return "cloth";
  if(/furniture|cabinet/.test(t))return "furniture";
  if(/wagon|carriage|bicycle/.test(t)&&/factory|works|repository|manufactur/.test(t))return "wagon-factory";
  if(/hardware|tin |stove|harness|farm implement/.test(t))return "hardware";
  if(/restaurant|cafe|saloon|tavern|lunch/.test(t))return "food";
  if(/grocery|groceries|general store|market/.test(t))return "grocery";
  if(/post office|newspaper|printing|office|insurance/.test(t))return "office";
  return "generic";
};
// Recorded use takes precedence over a building name that may mention a later tenant.
const tradeFor=b=>{const recorded=classifyTrade(b.use);return recorded!=="generic"?recorded:classifyTrade([b.name,b.sign].filter(Boolean).join(" "));};
const interiors={bank:"coleBank",hotel:"blockHotel",drug:"blockDrug",bread:"blockBakery",barber:"blockBarber",hats:"blockHats",cloth:"blockDry",furniture:"blockFurniture",hardware:"blockHardware"};
const palette=["#514c40","#465249","#736758","#53352c","#575141","#695b41","#647064","#3c443c","#614731","#594a3e"];
export function commercialProfile(b,sceneYear){
  const f=b.facade||{};
  if(!COMMERCIAL_KINDS.has(b.kind)||!finite(b.width)||!finite(b.depth)||!finite(b.stories)||b.width<12||b.depth<14||b.stories<1||b.stories>3)return null;
  // Preserve special geometry that this renderer does not yet represent.
  if(b.facadeSpec&&!f.bays||f.renderStyle==="custom"||f.groundArch||f.ground==="keep"||f.upperGroups>1||f.upperFill||f.cornerBay||f.peak||f.hurstBuff||f.hurstPressed||f.signBand||f.pentRoof||f.ballCream||f.mcpCorner||f.hendeeHome||f.americanHouse||f.funeralHome||f.hurst292||f.pioneer)return null;
  const floorH=finite(f.floorH)?f.floorH:12;
  if(floorH<10.8||floorH>17)return null;
  const first=datedYear(b.constructionYear??b.builtYear??b.year);
  const yr=Math.min(sceneYear||1880,first??1880);
  const style=f.storefront==="plate"||f.architectureStyle==="modern"||yr>=1940?"modern":yr<1870?"early":"historic";
  const frame=b.material==="frame"||b.kind==="frame-store";
  const maxBays=Math.max(1,Math.floor(b.width/3.4));
  // Explicit bay counts are authoritative; unsupported narrow openings retain the existing custom renderer.
  for(const count of [f.bays,f.upperBays,f.sideBays]){
    if(count!=null&&(!Number.isInteger(count)||count<0))return null;
  }
  if(f.bays===0||f.upperBays===0||(f.bays??0)>maxBays||(f.upperBays??0)>Math.floor(b.width/1.7)||(f.sideBays??0)>Math.floor(b.depth/2.5))return null;
  const bays=f.bays??cap(b.width/(style==="modern"?15:frame?13:11),1,7);
  const upperBays=f.upperBays??cap(b.width/(style==="modern"?9:6.8),1,12);
  const trade=ballFactoryActive(b,sceneYear)?"wagon-factory":tradeFor(b);
  const finish=f.trimColor|| (style==="modern"?"#777b79":palette[hash(b.id||b.name||b.use)%palette.length]);
  const suggested={bays,upperBays,arches:style==="historic"&&!frame?"segmental":"flat",door:"right",cornice:style==="historic"&&!frame?"corbel":"plain",floorH,storefront:style==="modern"?"plate":frame?"wood":"iron"};
  // Do not infer side windows on a recorded party wall or invent opening counts.
  return {style,trade,sceneYear:sceneYear||1880,backKey:style==="modern"?null:interiors[trade]||null,finish,frame,facade:{...suggested,...f},estimated:!f.photoMatch,sourcePriority:f.photoMatch?"photograph":"recorded dimensions + architectural defaults"};
}

