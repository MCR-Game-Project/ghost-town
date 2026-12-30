// Year slider crash (1900 -> 1910): changing the year rebuilds the town. The old
// town's GPU buffers must be freed each time, including the ones an InstancedMesh
// owns, or they pile up until the browser tab runs out of memory.
import { readFileSync } from "node:fs";
import * as THREE from "three";
import { disposeObjects, keepTexture, isKeptTexture } from "../src/dispose-town.js";
import { boxGeometry } from "../src/town.js";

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

// ---- Round 2 (Safari crash near 1905): less memory per year change ----

// A stand-in canvas: only width, height and getContext matter here.
const fakeCanvas = () => ({ width: 512, height: 512, getContext() { return null; } });
const meshWith = (tex) => new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshStandardMaterial({ map: tex }));

{
  const own = new THREE.Texture(fakeCanvas());
  let disposed = 0;
  own.addEventListener("dispose", () => disposed++);
  disposeObjects([meshWith(own)]);
  ok(disposed === 1 && own.image.width === 0 && own.image.height === 0, "a one-year canvas texture is freed and its canvas shrunk to 0 x 0");
}
{
  const kept = keepTexture(new THREE.Texture(fakeCanvas()));
  let disposed = 0;
  kept.addEventListener("dispose", () => disposed++);
  for (let i = 0; i < 5; i++) disposeObjects([meshWith(kept)]);
  ok(isKeptTexture(kept) && disposed === 0 && kept.image.width === 512, "a shared texture (brick, siding, street names) survives every rebuild untouched");
  const copy = kept.clone();
  let copyDisposed = 0;
  copy.addEventListener("dispose", () => copyDisposed++);
  disposeObjects([meshWith(copy)]);
  ok(copyDisposed === 1 && kept.image.width === 512 && kept.image.height === 512, "a tiled copy of a shared texture is freed but the shared canvas is kept");
}
{
  // The cheap box must be exactly the same box three.js makes, number for number.
  let same = true;
  const sizes = [[1, 1, 1], [0.22, 3.4, 0.22], [60, 0.1, 30], [2.6, 5.2, 0.35], [0.0001, 80, 12.5]];
  for (let i = 0; i < 2000; i++) sizes.push([Math.random() * 60 + 1e-4, Math.random() * 40 + 1e-4, Math.random() * 30 + 1e-4]);
  const sameArray = (a, b) => a.constructor === b.constructor && a.length === b.length && a.every((v, i) => v === b[i]);
  for (const [w, h, d] of sizes) {
    const a = new THREE.BoxGeometry(w, h, d);
    const b = boxGeometry(w, h, d);
    for (const key of ["position", "normal", "uv"]) {
      if (!sameArray(a.getAttribute(key).array, b.getAttribute(key).array)) same = false;
      if (a.getAttribute(key).constructor !== b.getAttribute(key).constructor) same = false;
    }
    if (!sameArray(a.index.array, b.index.array) || JSON.stringify(a.groups) !== JSON.stringify(b.groups)) same = false;
  }
  ok(same, `boxGeometry matches THREE.BoxGeometry exactly for ${sizes.length} sizes`);
  const zero = boxGeometry(0, 2, 2);
  ok(zero.type === "BoxGeometry", "a zero or negative size still uses THREE.BoxGeometry itself");
  const g1 = boxGeometry(2, 3, 4);
  g1.getAttribute("uv").array[0] = 99;
  g1.getAttribute("position").array[0] = 99;
  const g2 = boxGeometry(2, 3, 4);
  ok(g2.getAttribute("uv").array[0] !== 99 && g2.getAttribute("position").array[0] !== 99, "each box gets its own arrays (changing one box does not change the next)");
}

const textures = readFileSync(new URL("../src/textures.js", import.meta.url), "utf8");
ok(/export function makeMaterials\(year=1900\) \{\s*const \{[\s\S]*?\} = sharedProceduralMaps\(\);/.test(textures), "makeMaterials reuses the procedural maps instead of painting them again");
ok(/if \(proceduralMaps\) return proceduralMaps;/.test(textures) && /keepTexture\(/.test(textures), "the procedural maps are painted once and marked as shared");
ok(!/Math\.random/.test(textures), "the procedural maps use no random numbers, so reusing them looks the same");
const town = readFileSync(new URL("../src/town.js", import.meta.url), "utf8");
ok(/const box = \(mat, cx, cy, cz, w, h, d\) => \{\s*const geo = boxGeometry\(w, h, d\);/.test(town), "box() uses the cheap box");
ok(/keepTexture\(tex\);\s*const record = \{ tex, aspect/.test(town), "street-name labels, cached across years, are marked as shared");
const census = main.match(/onCensusYear = \(year(?:, source = "user")?\) => \{[\s\S]*?\n\};/)?.[0] || "";
ok(/yearBuildLock\.busy/.test(census) && /yearBuildLock\.begin\(year\)/.test(census), "additional year requests are rejected while the selected town rebuilds");
ok(/yearBuildLock\.mounted\(\)/.test(census) && /yearBuildLock\.rendered\(Boolean\(timeChange\)\)/.test(main), "the year lock lasts until the new scene renders and its transition completes");

console.log(`\n${pass} pass, ${fail} fail`);
process.exit(fail ? 1 : 0);
