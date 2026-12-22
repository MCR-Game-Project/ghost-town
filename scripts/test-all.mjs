// Execute the repository's standalone test suites with clean process state.
import {readdirSync} from "node:fs";
import {spawnSync} from "node:child_process";
const scripts=readdirSync(new URL(".",import.meta.url)).filter(n=>/^test-.*\.mjs$/.test(n)&&n!=="test-all.mjs").sort();
let failed=[];
for(const name of ["check-town.mjs",...scripts]){
  console.log("\n=== "+name+" ===");
  const r=spawnSync(process.execPath,[new URL(name,import.meta.url).pathname],{stdio:"inherit"});
  if(r.status!==0)failed.push(name);
}
console.log("\n"+(scripts.length+1-failed.length)+"/"+(scripts.length+1)+" suites passed");
if(failed.length){console.error("Failed:",failed.join(", "));process.exitCode=1;}
