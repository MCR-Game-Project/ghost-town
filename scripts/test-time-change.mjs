import fs from 'node:fs';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import {buildTown} from '../src/town.js';
import {mirrorPlat,ORIENT} from '../src/orient.js';
import {disposeObjects} from '../src/dispose-town.js';
import {planTimeChange,animateTimeChange} from '../src/time-change.js';

// Headless canvas stand-in: the geometry, clipping, particle positions and
// disposition are real Three.js; the renderer/shaders are checked separately.
const grad={addColorStop(){}};
globalThis.ImageData=class{constructor(w,h){this.width=w;this.height=h;this.data=new Uint8ClampedArray(w*h*4)}};
globalThis.document={createElement(){const canvas={width:1,height:1};const ctx=new Proxy({canvas,measureText(t){return {width:String(t).length*18}},createLinearGradient(){return grad},createRadialGradient(){return grad},createPattern(){return {}},createImageData(w,h){return new ImageData(w,h)},getImageData(x,y,w,h){return new ImageData(w,h)}},{get(t,p){return p in t?t[p]:()=>{}},set(t,p,v){t[p]=v;return true}});canvas.getContext=()=>ctx;return canvas;}};
const read=name=>JSON.parse(fs.readFileSync(new URL('../public/data/bushnell-'+name+'.json',import.meta.url)));
const main=fs.readFileSync(new URL('../src/main.js',import.meta.url),'utf8');
const patchCode=main.slice(main.indexOf('function applyTownPatch'),main.indexOf('function disposeTown'));
const dataCode=main.slice(main.indexOf('  const data = structuredClone(townSource);',main.indexOf('function mountTown')),main.indexOf('  town = data;',main.indexOf('function mountTown')));
const yearCode=main.slice(main.indexOf('function builtTownYear'),main.indexOf('function applyTownPatch'));
const townSource=read(1880),years=[1854,1860,1870,1890,1900,1905,1910,1920,1940,1950,1960,1970,1980,2010];
const townPatches=Object.fromEntries(years.map(y=>[y,read(y)]));
townPatches.rural1880=read('rural-1880');
for(const year of [1920,1950,1970]){const patch=townPatches[year],extra=read('rural-'+year);patch.add=[...(patch.add||[]),...(extra.add||[])];patch.streets=[...(patch.streets||[]),...(extra.streets||[])];if(extra.remove?.length)patch.remove=[...(patch.remove||[]),...extra.remove];}
const getData=new Function('townSource','townPatches','mirrorPlat',yearCode+patchCode+';return (sliderYear)=>{const builtYear=builtTownYear(sliderYear);'+dataCode+';data.meta={...data.meta,shownYear:builtYear,sliderYear};return mirrorPlat(data);}')(townSource,townPatches,mirrorPlat);
const cases=[[1870,1880,'bushnell-house-9','construction',-122,115],[1950,1960,'cole-building-10','demolition',-67,125],[1930,1940,'west-side-school-1897','fire',1280,-791]];
for(const [from,to,id,event,x,z] of cases){
  const previous=getData(from),next=getData(to),plan=planTimeChange(previous,next,{x,z},14);
  const found=[...plan.incoming,...plan.outgoing].find(v=>v.building.id===id);
  assert.equal(found?.kind,event,id);
  plan.incoming=plan.incoming.filter(v=>v.building.id===id);
  plan.outgoing=plan.outgoing.filter(v=>v.building.id===id);
  const parent=new THREE.Group();parent.rotation.y=ORIENT;parent.updateMatrixWorld(true);
  const result=buildTown({...next,buildings:plan.incoming.map(v=>v.building)},parent,{buildingsOnly:true});
  const old=buildTown({...previous,buildings:plan.outgoing.map(v=>v.building)},parent,{buildingsOnly:true});
  parent.updateMatrixWorld(true);
  const match=result.changeGroups.get(id)||old.changeGroups.get(id);
  assert(match?.group.children.length>0);
  const a=animateTimeChange({plan,incoming:result.changeGroups,outgoing:old.changeGroups,parent,now:0,detailed:true});
  assert(a.update(1000));assert(a.phase);assert(a.update(2400));assert(a.update(5000));assert(a.progress>.5);
  assert(a.update(8000));assert.equal(a.update(8600),false);assert.equal(a.phase,'Complete');
  assert.equal(match.group.parent===parent,event==='construction');
  assert.equal(parent.children.length,event==='construction'?1:0,'temporary effects disposed');
  disposeObjects([...parent.children]);
  const reverse=planTimeChange(next,previous,{x,z},14);
  assert(!reverse.outgoing.some(item=>item.kind==='fire'),'backward time must never invent a fire');
  console.log('PASS',from,to,id,event,match.group.children.length,'building batches');
}
const before=getData(1870),after=getData(1880);
const limited=planTimeChange(before,after,{x:-122,z:115},6);
assert(limited.incoming.length+limited.outgoing.length<=6);
assert(!limited.outgoing.some(v=>v.kind==='fire'));
console.log('PASS nearby animation limit and no unrecorded fires');
