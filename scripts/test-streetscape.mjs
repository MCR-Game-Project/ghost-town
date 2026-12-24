import assert from "node:assert/strict";
import {streetSurface,junctionRanges,streetEdgeRuns,roadGeometry,streetMaterial} from "../src/streetscape.js";
const main={name:"Any town avenue",axis:"x",at:0,from:-100,to:100,width:60};
const cross={name:"Side lane",axis:"z",at:10,from:-80,to:80,width:30};
assert.equal(streetSurface(main,"blacktop",1900),"asphalt");
assert.equal(streetSurface({...main,surface:"brick"},"asphalt",1950),"brick");
assert.equal(streetSurface({...main,surface:"earth",surfaceHistory:[{year:1940,surface:"asphalt"},{year:1910,surface:"concrete"}]},"brick",1920),"concrete");
assert.equal(streetSurface({...main,surface:"gravel"},"concrete",1880),"gravel");
assert.deepEqual(junctionRanges(main,[main,cross]),[[-5,25]]);
assert.deepEqual(streetEdgeRuns(-100,100,[[-5,25]]),[[-100,-5.7],[25.7,100]]);
assert.deepEqual(streetEdgeRuns(0,10,[[-10,20]]),[]);
for(const street of [main,cross])for(const material of ["dirt","gravel","brick","concrete","asphalt"]){
 const g=roadGeometry(street,street.from,street.to,street.width,.05,material,junctionRanges(street,[main,cross]));
 const p=g.attributes.position,n=g.attributes.normal;
 assert.equal(p.count,g.attributes.streetHalf.count);
 assert.equal(p.count,g.attributes.streetJunction.count);
 assert(n.getY(0)>.9);
 for(let i=0;i<p.count;i++){assert(p.getY(i)>=.049&&p.getY(i)<=.086);assert(Number.isFinite(p.getX(i)));assert(n.getY(i)>.9);}
 const m=streetMaterial(material,null);
 const shader={vertexShader:"#include <common>\n#include <begin_vertex>",fragmentShader:"#include <common>\n#include <color_fragment>\n#include <normal_fragment_maps>",uniforms:{}};
 m.onBeforeCompile(shader);assert(shader.fragmentShader.includes("vJunction"));assert(shader.fragmentShader.includes("relief"));assert(shader.vertexShader.includes("streetHalf"));
}
console.log("PASS reusable material selection, dated surface records, road geometry elevations/normals, intersection gaps, and shader wiring");
