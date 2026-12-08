// Year slider crash (1900 -> 1910): changing the year rebuilds the town. The old
// town's GPU buffers must be freed each time, including the ones an InstancedMesh
// owns, or they pile up until the browser tab runs out of memory.
import { readFileSync } from "node:fs";
import * as THREE from "three";
import { disposeObjects } from "../src/dispose-town.js";

let pass = 0, fail = 0;
const ok = (cond, msg) => { cond ? pass++ : fail++; console.log(cond ? "PASS" : "FAIL", msg); };

// Count 'dispose' events, which is what the renderer listens to in order to free GPU buffers.
const watch = (target, counts, key) => target.addEventListener("dispose", () => { counts[key] = (counts[key] || 0) + 1; });

function makeTown(counts) {
  const group = new THREE.Group();
  const geo = new THREE.BoxGeometry(1, 1, 1);
  const map = new THREE.Texture();
  const mat = new THREE.MeshStandardMaterial({ map });
  watch(geo, counts, "geometry"); watch(mat, counts, "material"); watch(map, counts, "texture");
  const plain = new THREE.Mesh(geo, mat);
  const trees = new THREE.InstancedMesh(geo.clone(), mat.clone(), 50);
  watch(trees, counts, "instanced");
  const nested = new THREE.Group();
  const cars = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), [new THREE.MeshBasicMaterial(), new THREE.MeshBasicMaterial()], 8);
  watch(cars, counts, "instanced");
  nested.add(cars);
  group.add(plain, trees, nested);
  return group;
}

const counts = {};
disposeObjects([makeTown(counts)]);
ok(counts.instanced === 2, "every InstancedMesh (also one inside a group) is disposed, so its matrix buffers are freed");
ok(counts.geometry >= 1 && counts.material >= 1, "geometries and materials are still disposed");
ok(counts.texture >= 1, "material textures are still disposed");

// Many year changes in a row: every rebuild frees as many instanced meshes as it made.
const total = {};
for (let i = 0; i < 40; i++) disposeObjects([makeTown(total)]);
ok(total.instanced === 80, "40 rebuilds free all 80 instanced meshes (none are left behind)");

// An empty list and objects with no mesh data do not crash.
disposeObjects([]);
disposeObjects([new THREE.Group(), new THREE.Object3D()]);
ok(true, "empty towns and bare groups are fine");

// The walk really uses it when the year changes, and nothing else rebuilds the town without it.
const main = readFileSync(new URL("../src/main.js", import.meta.url), "utf8");
ok(/import \{ disposeObjects \} from "\.\/dispose-town\.js"/.test(main), "main.js imports the shared disposer");
const dispose = main.match(/function disposeTown\(\) \{[\s\S]*?\n\}/)?.[0] || "";
ok(/disposeObjects\(doomed\)/.test(dispose), "disposeTown frees the old town through it");
ok(/function mountTown[\s\S]{0,200}disposeTown\(\)/.test(main), "mountTown always starts by disposing the previous town");

console.log(`\n${pass} pass, ${fail} fail`);
process.exit(fail ? 1 : 0);
