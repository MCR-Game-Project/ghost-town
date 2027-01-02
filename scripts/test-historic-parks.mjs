import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {PARKS, correctHistoricParks, overlapsPark} from "../src/historic-parks.js";
import {correctLandmarks} from "../src/historic-landmarks.js";
import {mirrorPlat} from "../src/orient.js";

const read = y => JSON.parse(readFileSync(new URL("../public/data/bushnell-" + y + ".json", import.meta.url)));
const base = read(1880);
const stops = [1854,1860,1870,1880,1890,1900,1905,1910,1920,1940,1950,1960,1970,1980,2010];
const patches = new Map(stops.filter(y => y !== 1880).map(y => [y,read(y)]));
const rural = read("rural-1880");
function patch(data, p) {
  if (p.keep) data.buildings = data.buildings.filter(b => p.keep.includes(b.id));
  data.buildings = data.buildings.filter(b => !(p.remove || []).includes(b.id));
  for (const update of p.update || []) {
    const b = data.buildings.find(b => b.id === update.id);
    if (b) Object.assign(b, structuredClone(update));
  }
  data.buildings.push(...structuredClone(p.add || []));
  data.props.push(...structuredClone(p.props || []));
  if (p.removePropTypes) data.props = data.props.filter(p2 => !p.removePropTypes.includes(p2.type));
}
assert.equal(base.buildings.filter(b => PARKS.some(p => overlapsPark(b,p))).length, 16);
for (let year = 1854; year <= 2025; year++) {
  const data = structuredClone(base);
  const stop = stops.filter(s => s <= year).at(-1);
  if (stop < 1880) patch(data,patches.get(stop));
  if (stop >= 1880) patch(data,rural);
  for (const s of stops.filter(s => s >= 1890 && s <= stop)) patch(data,patches.get(s));
  correctLandmarks(data,year);
  const before = data.buildings.filter(b => !PARKS.some(p => overlapsPark(b,p))).map(b => b.id);
  const hotel = data.buildings.some(b => b.id === "st--charles-hotel-51");
  correctHistoricParks(data,year);
  assert.deepEqual(data.buildings.map(b => b.id),before, "unrelated buildings changed in " + year);
  assert.equal(data.blocks.filter(b => b.use === "park").length,2);
  for (const park of PARKS) {
    const b = data.blocks.find(b => b.id === park.block);
    assert.equal(b.confidence,"sourced");
    assert.equal(b.x1-b.x0,360);
    assert.equal(b.z1-b.z0,360);
    assert.equal(b.use,"park");
    assert.notEqual(data.blocks.find(b => b.id === park.oldBlock).use,"park");
    assert.ok(!data.buildings.some(b => overlapsPark(b,park)),year + " " + park.name);
    assert.ok(data.trees.filter(t => t.x > b.x0 && t.x < b.x1 && t.z > b.z0 && t.z < b.z1).length >= 20);
    assert.equal(data.places.filter(p => p.id === park.id).length,1);
    const dest = data.places.find(p => p.id === park.id);
    assert.ok(dest.x>b.x0 && dest.x<b.x1 && dest.z>b.z0 && dest.z<b.z1);
  }
  if (hotel) assert.ok(data.unplacedBuildings.some(b => b.id === "st--charles-hotel-51"));
  assert.equal(data.props.filter(p => p.type === "park-fountain").length, year>=1906 && year<=1908 ? 2 : 0);
  assert.equal(data.props.filter(p => p.type === "bandstand").length,year>=1880 && year<1926 ? 1 : 0);
  const eastBefore = data.places.find(p => p.id === "east-park");
  assert.equal(eastBefore.z,-791);
  mirrorPlat(data);
  assert.equal(eastBefore.z,791);
  assert.equal(data.places.find(p => p.id === "west-park").z,-791);
}
assert.ok(overlapsPark({x:-405,z:-791,width:40,depth:12,facing:"+z"},PARKS[0]));
assert.ok(overlapsPark({x:-405,z:-791,width:10,depth:40,facing:"+x"},PARKS[0]));
assert.equal(overlapsPark({x:-420,z:-791,width:20,depth:10,facing:"+z"},PARKS[0]),false);
const main = readFileSync(new URL("../src/main.js",import.meta.url),"utf8");
assert.ok(main.indexOf("correctHistoricParks(data, sliderYear)") > main.indexOf("correctLandmarks(data, sliderYear)"));
assert.ok(main.indexOf("correctHistoricParks(data, sliderYear)") < main.indexOf("mirrorPlat(data);"));
console.log("1854–2025: both verified park blocks clear of buildings, correct year-dependent features, landmarks preserved and destinations mirrored correctly.");
