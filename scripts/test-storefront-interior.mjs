import assert from "node:assert/strict";
import {displayPlan,displayPeriod,displayMaterials,reflectiveGlass,addDisplay} from "../src/storefront-interior.js";
import {commercialProfile} from "../src/commercial-profile.js";
const types=["bank","hotel","drug","grocery","bread","cloth","hats","hardware","furniture","barber","food","office","generic","closed"];
assert.equal(displayPeriod(1880),"victorian");assert.equal(displayPeriod(1955),"midcentury");
const mats={},s=displayMaterials(mats);assert.equal(displayMaterials(mats),s);
for(const year of [1880,1931,1955,1980])for(const trade of types){
 const p=displayPlan(trade,year,"shop",2,7);
 assert.deepEqual(p,displayPlan(trade,year,"shop",2,7));
 assert(p.items.length<=7);
 let count=0;
 function shape(m,side,x,y,z,...sizes){count++;assert([x,y,z,...sizes.flat()].every(Number.isFinite));assert(y>=0);assert(z<0);assert(m.isMaterial);}
 addDisplay({rect:shape,cylinder:shape,ball:shape},s,{x:0,width:7,depth:6,trade,year,seed:"shop",bay:2});
 if(trade==="closed")assert.equal(count,0);else assert(count>0&&count<400);
}
const glass=reflectiveGlass();assert(glass.transparent&&!glass.depthWrite);
const shader={fragmentShader:"#include <opaque_fragment>"};glass.onBeforeCompile(shader);assert(shader.fragmentShader.includes("fresnel"));
const b={id:"example",name:"shop (later bank)",use:"grocery",kind:"brick-store",width:24,depth:50,stories:2,material:"brick"};
assert.equal(commercialProfile(b,1900).trade,"grocery");
console.log("PASS display by recorded trade and period, deterministic bounded geometry, vacant stores, Fresnel glazing, recorded-use precedence");
