import assert from "node:assert/strict";
import fs from "node:fs";
import {correctLandmarks} from "../src/historic-landmarks.js";
import {mirrorPlat,platToEnu} from "../src/orient.js";
const read=n=>JSON.parse(fs.readFileSync(new URL("../public/data/bushnell-"+n+".json",import.meta.url)));
const modelYears=[1854,1860,1870,1880,1890,1900,1905,1910,1920,1940,1950,1960,1970,1980,2010];
function raw(year){
 const d=read(1880),model=modelYears.filter(y=>y<=year).at(-1);
 const apply=p=>{
  if(p.keep)d.buildings=d.buildings.filter(b=>p.keep.includes(b.id));
  d.buildings=d.buildings.filter(b=>!(p.remove||[]).includes(b.id));
  for(const u of p.update||[]){const b=d.buildings.find(b=>b.id===u.id);if(b)Object.assign(b,u)}
  d.buildings.push(...p.add||[]);
 };
 if(model<1880)apply(read(model));else {apply(read("rural-1880"));for(const y of modelYears.filter(y=>y>=1890&&y<=model))apply(read(y));}
 return d;
}
const church=d=>d.buildings.find(b=>b.id==="presbyterian-church-1917"||b.id==="presbyterian-church");
const dwelling=d=>d.buildings.find(b=>b.id==="block71-dean-1893-2");
for(const y of [1854,1860,1870,1880,1890,1899,1900,1902]){
 const d=raw(y),c=structuredClone(church(d)),h=structuredClone(dwelling(d));
 correctLandmarks(d,y);
 assert.deepEqual(church(d),c,`pre-turn church ${y}`);
 assert.deepEqual(dwelling(d),h,`pre-turn dwelling ${y}`);
 assert(!d.places.some(p=>p.id==="presbyterian-corner"));
}
for(const y of [1903,1905,1910,1920,1940,1957,1970,2010]){
 const d=raw(y),old=structuredClone(church(d)),h=dwelling(d);
 assert(old,`raw church ${y}`);assert(h,`raw dwelling ${y}`);
 const neighbors=d.buildings.filter(b=>b.id!==old.id&&b.id!==h.id&&b.x<=-550&&b.x>=-700&&b.z>=440&&b.z<=540);
 assert(neighbors.length>0);
 correctLandmarks(d,y);const c=church(d);
 assert.equal(c.id,old.id);assert.equal(c.x,-490);assert.equal(c.z,506);assert.equal(c.facing,"+x");
 assert.equal(dwelling(d),undefined);
 assert(neighbors.every(n=>d.buildings.some(b=>b.id===n.id)));
 assert(d.trees.every(t=>Math.abs(t.x-c.x)>=c.depth/2||Math.abs(t.z-c.z)>=c.width/2));
 const hurst=d.streets.find(s=>s.name==="Hurst Street"),dean=d.streets.find(s=>s.name==="Dean Street");
 assert(c.x+c.depth/2<hurst.at-hurst.width/2);
 assert(c.z+c.width/2<dean.at-dean.width/2);
 const shift=platToEnu(c.x-old.x,-(c.z-old.z));
 assert(shift.north>0&&shift.east<0);
 assert(c.notes.includes("removal date is unknown"));
 const place=d.places.find(p=>p.id==="presbyterian-corner");assert.deepEqual(place.look,[c.x,c.z]);
 mirrorPlat(d);assert.deepEqual(place.look,[c.x,c.z]);assert.equal(place.z,-550);
}
console.log("PASS Presbyterian Church corner placement, historical dwelling, street setbacks, and review viewpoint across eras");

const main=fs.readFileSync(new URL("../src/main.js",import.meta.url),"utf8");
assert(/"landmarks-"\s*\+\s*\[[^\]]*\b1903\b/.test(main),"1903 must trigger a town rebuild while scrubbing");
