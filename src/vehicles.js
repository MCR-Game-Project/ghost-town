import {installSurfaceRealism} from "./material-realism.js";
// Period vehicles, street lamps, and rolling stock (preview/vehicles).
// Everything is parametric geometry in real feet; no photo textures. Each kind is merged
// per material (cars, trains, wagons) or instanced (street lamps) to keep draw calls low.
// Dates, sizes, and colours are documented in SOURCES.md; most are estimates.
import * as THREE from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";

import {makeEquine,movingLeather} from "./horse-rig.js";
import {wheelAngle} from "./equine-motion.js";
import {addCabin,addCarDriver,addCarPassenger,cabinSpec,automobileGlass,steeringAssembly} from "./automobile-cabin.js";
import {automobileWheelState} from "./automobile-motion.js";
import {tireShell,tireDetails,laminatedSpring,woodBoards,detailedCrate,detailedBarrel,wagonSack,cabButtonTuft,crownedPanel,formedBumper} from "./vehicle-detail.js";
import {createDeparture} from "./rail-motion.js";
import {createRailPlume} from "./rail-atmosphere.js";
import {makeSeatedPerson} from "./seated-person.js";
import {makeHeadGeo,makeNeckGeo,makeTorsoMenGeo,makeHairBaseGeo,makeShirtFrontGeo} from "./people-geo.js";

const TAU = Math.PI * 2;
const KEEP = new Set(["position", "normal", "uv", "color"]);

const paintCache = new Map();
const autoPaintCache=new Map();
export function paintResponse(rough=.36,metal=.2){
 // The period colors represent opaque enamel/lacquer on steel; paint itself
 // is mostly dielectric, not exposed metal. Metallic pigments are subdued.
 return {roughness:Math.max(.16,Math.min(.62,rough)),metalness:Math.max(0,Math.min(.10,metal*.22)),
  clearcoat:Math.max(.12,Math.min(.78,(.57-rough)*2.5)),
  clearcoatRoughness:Math.max(.11,Math.min(.42,rough*.62)),ior:1.47,specularIntensity:.85};
}
export function automobilePaint(color,rough=.36,metal=.2){
 const key=color+":"+rough+":"+metal;if(!autoPaintCache.has(key)){
  // Early enamel reads softer than high-gloss later automotive finishes.
  const m=new THREE.MeshPhysicalMaterial({color,...paintResponse(rough,metal)});
  installSurfaceRealism(m,"vehicle",{local:true});autoPaintCache.set(key,m);
 }return autoPaintCache.get(key);
}
export function paintMat(color, rough = 0.42, metal = 0.25, opts = {}) {
  const key = `${color}:${rough}:${metal}:${opts.emissive || ""}`;
  if (!paintCache.has(key)) {
    const m = new THREE.MeshStandardMaterial({ color, roughness: rough, metalness: metal });
    if (opts.emissive) {
      m.emissive = new THREE.Color(opts.emissive);
      m.emissiveIntensity = opts.emissiveIntensity ?? 0.5;
    }
    paintCache.set(key, m);
  }
  return paintCache.get(key);
}

// Shared finishes.
const F = {
  tire: () => installSurfaceRealism(paintMat("#1c1b1a", 0.92, 0),"rubber",{local:true}),
  chrome: () => installSurfaceRealism(paintMat("#dfe3e6", 0.16, 0.92),"metal",{local:true}),
  nickel: () => installSurfaceRealism(paintMat("#c9c6bb", 0.28, 0.8),"metal",{local:true}),
  brass: () => installSurfaceRealism(paintMat("#b58e3e", 0.3, 0.85),"metal",{local:true}),
  glass: () => paintMat("#253039", 0.14, 0.3),
  lens: () => paintMat("#f3eedb", 0.2, 0.1, { emissive: "#fff4d2", emissiveIntensity: 0.25 }),
  tail: () => paintMat("#9e1c16", 0.35, 0.1, { emissive: "#5a0905", emissiveIntensity: 0.3 }),
  black: () => paintMat("#151515", 0.55, 0.2),
  leather: () => installSurfaceRealism(paintMat("#2b211c", 0.75, 0),"leather",{local:true}),
  canvas: () => installSurfaceRealism(paintMat("#1f1d1b", 0.85, 0),"fabric",{local:true}),
  iron: () => paintMat("#2b2b2a", 0.6, 0.55),
  white: () => paintMat("#f1efe8", 0.4, 0.05),
};

// A collector of geometry per material. Each piece is placed by a base matrix and merged.
export class Kit {
  constructor(base = new THREE.Matrix4()) {
    this.parts = new Map();
    this.base = base;
  }
  put(mat, geo) {
    const g = geo.index ? geo.toNonIndexed() : geo;
    for (const name of Object.keys(g.attributes)) if (!KEEP.has(name)) g.deleteAttribute(name);
    if (!g.getAttribute("normal")) g.computeVertexNormals();
    if (!g.getAttribute("uv")) {
      g.setAttribute("uv", new THREE.Float32BufferAttribute(new Float32Array(g.getAttribute("position").count * 2), 2));
    }
    if (mat.vertexColors) {
      if (!g.getAttribute("color")) {
        g.setAttribute("color", new THREE.Float32BufferAttribute(new Float32Array(g.getAttribute("position").count * 3).fill(1), 3));
      }
    } else if (g.getAttribute("color")) g.deleteAttribute("color");
    g.clearGroups();
    g.applyMatrix4(this.base);
    if (!this.parts.has(mat)) this.parts.set(mat, []);
    this.parts.get(mat).push(g);
    return g;
  }
  place(mat, geo, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0) {
    if (rx || ry || rz) geo.applyMatrix4(new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(rx, ry, rz, "YXZ")));
    geo.translate(x, y, z);
    return this.put(mat, geo);
  }
  box(mat, x, y, z, w, h, d, rx = 0, ry = 0, rz = 0) {
    return this.place(mat, new THREE.BoxGeometry(w, h, d), x, y, z, rx, ry, rz);
  }
  rbox(mat, x, y, z, w, h, d, r = 0.2, rx = 0, ry = 0, rz = 0) {
    const rr = Math.min(r, w / 2 - 0.001, h / 2 - 0.001, d / 2 - 0.001);
    return this.place(mat, new RoundedBoxGeometry(w, h, d, 2, Math.max(0.001, rr)), x, y, z, rx, ry, rz);
  }
  // Cylinder along an axis ("x", "y", or "z").
  cyl(mat, rt, rb, len, x, y, z, axis = "y", seg = 12, open = false, thetaStart = 0, thetaLen = TAU) {
    const g = new THREE.CylinderGeometry(rt, rb, len, seg, 1, open, thetaStart, thetaLen);
    if (axis === "x") g.rotateZ(-Math.PI / 2);
    else if (axis === "z") g.rotateX(Math.PI / 2);
    g.translate(x, y, z);
    return this.put(mat, g);
  }
  sphere(mat, r, x, y, z, sx = 1, sy = 1, sz = 1, seg = 10) {
    const g = new THREE.SphereGeometry(r, seg, Math.max(6, Math.round(seg * 0.7)));
    g.scale(sx, sy, sz);
    g.translate(x, y, z);
    return this.put(mat, g);
  }
  // Torus whose ring lies in the plane normal to `axis`.
  ring(mat, R, tube, x, y, z, axis = "x", seg = 22, arc = TAU, rot = 0) {
    const g = new THREE.TorusGeometry(R, tube, 5, seg, arc);
    if (rot) g.rotateZ(rot);
    if (axis === "x") g.rotateY(Math.PI / 2);
    else if (axis === "y") g.rotateX(Math.PI / 2);
    g.translate(x, y, z);
    return this.put(mat, g);
  }
  // A bar between two points in the y–z plane at a fixed x.
  strut(mat, x, z0, y0, z1, y1, w, t) {
    const dz = z1 - z0;
    const dy = y1 - y0;
    const len = Math.hypot(dz, dy);
    return this.box(mat, x, (y0 + y1) / 2, (z0 + z1) / 2, w, t, len, -Math.atan2(dy, dz));
  }
  // A round bar between two 3D points.
  rod(mat, a, b, r, seg = 6) {
    const va = new THREE.Vector3(...a);
    const vb = new THREE.Vector3(...b);
    const dir = vb.clone().sub(va);
    const len = dir.length();
    const g = new THREE.CylinderGeometry(r, r, len, seg);
    g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize()));
    g.translate((va.x + vb.x) / 2, (va.y + vb.y) / 2, (va.z + vb.z) / 2);
    return this.put(mat, g);
  }
  // Extrude a side profile drawn in (z, y) across x, centred on x0.
  profile(mat, shape, width, x0 = 0, bevel = 0.1, curveSegments = 10) {
    const b = Math.min(bevel, width / 2 - 0.01);
    const depth = Math.max(0.01, width - 2 * b);
    const g = new THREE.ExtrudeGeometry(shape, {
      depth,
      bevelEnabled: b > 0,
      bevelThickness: b,
      bevelSize: b,
      bevelSegments: 2,
      curveSegments,
    });
    g.rotateY(-Math.PI / 2);
    g.translate(x0 + depth / 2, 0, 0);
    return this.put(mat, g);
  }
  // Build with an extra transform (applied before the kit's base).
  within(m, fn) {
    const prev = this.base;
    this.base = prev.clone().multiply(m);
    try {
      fn();
    } finally {
      this.base = prev;
    }
  }
  // Merge another kit's pieces into this one under a transform.
  absorb(other, m) {
    for (const [mat, geos] of other.parts) {
      if (!this.parts.has(mat)) this.parts.set(mat, []);
      for (const g of geos) this.parts.get(mat).push(g.applyMatrix4(m));
    }
  }
  merged() {
    const out = [];
    for (const [mat, geos] of this.parts) {
      if (!geos.length) continue;
      const geo = mergeGeometries(geos, false);
      if (geo) out.push([mat, geo]);
    }
    return out;
  }
  addTo(parent, shadow = true) {
    for (const [mat, geo] of this.merged()) {
      const mesh = new THREE.Mesh(geo, mat);
      mesh.castShadow = shadow&&!mat.transparent;
      mesh.receiveShadow = true;
      parent.add(mesh);
    }
    return parent;
  }
}

// Build a Shape from a short command list in (z, y): ["M", z, y], ["L", z, y],
// ["Q", cz, cy, z, y], ["C", c1z, c1y, c2z, c2y, z, y], ["A", cz, cy, r, a0, a1, clockwise].
export function shp(cmds) {
  const s = new THREE.Shape();
  for (const c of cmds) {
    const [op, ...a] = c;
    if (op === "M") s.moveTo(a[0], a[1]);
    else if (op === "L") s.lineTo(a[0], a[1]);
    else if (op === "Q") s.quadraticCurveTo(a[0], a[1], a[2], a[3]);
    else if (op === "C") s.bezierCurveTo(a[0], a[1], a[2], a[3], a[4], a[5]);
    else if (op === "A") s.absarc(a[0], a[1], a[2], a[3], a[4], Boolean(a[5]));
    else if (op === "W") {
      // Wheel arch cut into a bottom edge drawn rear-to-front: ["W", wheelZ, wheelCY, R, edgeY].
      const [wz, cy, R, yb] = a;
      const t = Math.asin(Math.max(-1, Math.min(1, (cy - yb) / R)));
      s.lineTo(wz - Math.cos(t) * R, yb);
      s.absarc(wz, cy, R, Math.PI + t, -t, true);
    }
  }
  return s;
}

// A crescent fender over a wheel in (z, y), extruded across x; optional tails.
function fenderShape(cz, cy, rIn, rOut, a0, a1, tailFront = null, tailRear = null) {
  const s = new THREE.Shape();
  const p = (r, a) => [cz + Math.cos(a) * r, cy + Math.sin(a) * r];
  const [sz, sy] = p(rIn, a0);
  s.moveTo(sz, sy);
  if (tailFront) s.lineTo(tailFront[0], tailFront[1]);
  const [oz, oy] = p(rOut, a0);
  s.lineTo(oz, oy);
  s.absarc(cz, cy, rOut, a0, a1, false);
  if (tailRear) s.lineTo(tailRear[0], tailRear[1]);
  const [ez, ey] = p(rIn, a1);
  s.lineTo(ez, ey);
  s.absarc(cz, cy, rIn, a1, a0, true);
  return s;
}

// ---------------------------------------------------------------- wheels
// Wooden artillery wheel (cars to the later 1920s) or carriage wheel (wagons, buggies).
function spokedWheel(k, x, cy, z, r, o) {
  if(k.captureRoadWheel){captureAutomobileWheel(k,x,cy,z,r,wheelKit=>spokedWheel(wheelKit,x,cy,z,r,o));return;}
  const tw = o.tread ?? 0.28;
  const side = Math.sign(x) || 1;
  const tire = o.tire || F.tire();
  const rim = o.rim || o.spoke;
  if (o.pneumatic) {
    tireShell(k,tire,x,cy,z,r,tw);
    tireDetails(k,paintMat,x,cy,z,r,tw,side,false);
    k.ring(rim, r - tw * 0.95, 0.07, x, cy, z, "x", 22);
  } else {
    // Iron tyre over a wooden felloe.
    k.cyl(tire,r,r,tw+.04,x,cy,z,"x",36,true);
    k.ring(tire,r-.018,.025,x,cy,z,"x",36);
    k.cyl(rim, r - 0.08, r - 0.08, tw, x, cy, z, "x", 24, true);
    k.ring(rim, r - 0.16, 0.07, x, cy, z, "x", 22);
  }
  const n = o.spokes ?? 12;
  const inner = o.hubR ?? r * 0.2;
  const outer = r - (o.pneumatic ? tw * 0.9 : 0.15);
  const len = outer - inner;
  const mid = (outer + inner) / 2;
  for (let i = 0; i < n; i++) {
    const a = (i / n) * TAU + (o.phase || 0);
    if(n>=20&&o.pneumatic){ // staggered wire spokes radiate between opposite sides of hub/rim
      const off=i%2?1:-1,ha=a+off*.16;
      k.rod(o.spoke,[x+off*.13,cy+Math.sin(ha)*inner,z+Math.cos(ha)*inner],[x-off*.045,cy+Math.sin(a)*outer,z+Math.cos(a)*outer],.019,6);
    }else{ // shaped wooden spoke, slightly tapered toward the felloe
      const va=[x,cy+Math.sin(a)*inner,z+Math.cos(a)*inner],vb=[x,cy+Math.sin(a)*outer,z+Math.cos(a)*outer];
      const g=new THREE.CylinderGeometry((o.spokeW??.09)*.46,(o.spokeW??.09)*.68,len,7);
      const d=new THREE.Vector3(0,Math.sin(a),Math.cos(a));
      g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0,1,0),d));g.translate(x,cy+Math.sin(a)*mid,z+Math.cos(a)*mid);k.put(o.spoke,g);
    }
  }
  const hl = o.hubLen ?? 0.6;
  k.cyl(o.hub || o.spoke, inner, inner, hl, x + side * hl * 0.15, cy, z, "x", 10);
  k.cyl(o.cap || F.iron(), inner * 0.55, inner * 0.7, 0.25, x + side * (hl * 0.65), cy, z, "x", 8);
}

// Steel disc wheel with hubcap and optional whitewall (1930s on).
function discWheel(k, x, cy, z, r, w, o = {}) {
  if(k.captureRoadWheel){captureAutomobileWheel(k,x,cy,z,r,wheelKit=>discWheel(wheelKit,x,cy,z,r,w,o));return;}
  const side = Math.sign(x) || 1;
  tireShell(k,F.tire(),x,cy,z,r,w);
  tireDetails(k,paintMat,x,cy,z,r,w,side,true);
  if (o.whitewall) k.ring(F.white(), r*(o.whitewall+.025),r*.065,x+side*w*.488,cy,z,"x",36);
  k.cyl(o.rim || paintMat("#1d1d1d", 0.45, 0.4), r * 0.62, r * 0.62, w + 0.05, x, cy, z, "x", 18);
  k.cyl(F.chrome(), r * (o.cap ?? 0.42), r * (o.cap ?? 0.42) * 0.86, w + 0.12, x, cy, z, "x", 16);
  if (o.trim) k.ring(F.chrome(), r * 0.6, 0.027, x + side * (w / 2 + 0.03), cy, z, "x", 28);
  const capR=r*(o.cap??.42);
  k.sphere(F.chrome(),capR,x+side*(w/2+.045),cy,z,.18,.95,.95,18);
  if(capR<r*.46)for(let i=0;i<5;i++){const a=i*TAU/5;k.cyl(F.nickel(),.045,.045,.05,x+side*(w/2+.047),cy+Math.sin(a)*r*.46,z+Math.cos(a)*r*.46,"x",6);}
  k.rod(F.iron(),[x+side*w*.5,cy+r*.64,z],[x+side*(w*.5+.025),cy+r*.70,z+.02],.022,6);
}

// ---------------------------------------------------------------- horses
export function ensureColor(root) {
  root.traverse((mesh) => {
    if (!mesh.isMesh || !mesh.material?.vertexColors) return;
    const geo = mesh.geometry;
    if (!geo?.getAttribute("position") || geo.getAttribute("color")) return;
    const colors = new Float32Array(geo.getAttribute("position").count * 3);
    colors.fill(1);
    geo.setAttribute("color", new THREE.BufferAttribute(colors, 3));
  });
}

const HORSE_COATS = ["#5b3a24", "#3b2a1f", "#7a4f2e", "#6b5a4a", "#2a221d"];
// Smooth lofted organic anatomy instead of a stack of primitive cylinders.
function horseLoft(k,mat,rings,segments=18){
 const vertices=[],inds=[];
 for(let i=0;i<rings.length;i++){
  const [x,y,z,rx,ry]=rings[i],prev=rings[Math.max(0,i-1)],next=rings[Math.min(rings.length-1,i+1)];
  const dy=next[1]-prev[1],dz=next[2]-prev[2],len=Math.hypot(dy,dz)||1;
  for(let j=0;j<segments;j++){
   const a=j*Math.PI*2/segments;
   vertices.push(x+Math.cos(a)*rx,y+Math.sin(a)*ry*dz/len,z-Math.sin(a)*ry*dy/len);
  }
 }
 for(let i=0;i<rings.length-1;i++)for(let j=0;j<segments;j++){
  const a=i*segments+j,b=i*segments+(j+1)%segments,c=a+segments,d=b+segments;
  inds.push(a,b,c,b,d,c);
 }
 const g=new THREE.BufferGeometry();g.setAttribute("position",new THREE.Float32BufferAttribute(vertices,3));g.setIndex(inds);g.computeVertexNormals();k.put(mat,g);
}

// Horse facing +z built into a Kit: a driving horse of about 15 hands (withers ~5 ft),
// or with `heavy` a farm draft horse of about 16 hands with feathered fetlocks.
function horseInto(k, x, z, coat, heavy = false) {
  const hide = paintMat(coat || "#5b3a24", 0.78, 0);
  const dark = paintMat("#211a15", 0.8, 0);
  const strap = paintMat("#1b1612", 0.7, 0.05);
  const s = heavy ? 1.08 : 1;
  const bx = heavy ? 1.12 : 1;
  const cyB = 3.75 * s;
  // Barrel follows the backline, belly, shoulder, and rounded hindquarters.
  horseLoft(k,hide,[
   [x,cyB+.16,z-2.40*s,.04,.06],[x,cyB+.13,z-2.15*s,.55*bx,.70*s],
   [x,cyB+.09,z-1.70*s,.85*bx,1.0*s],[x,cyB-.04,z-.95*s,.94*bx,1.03*s],
   [x,cyB-.09,z,.90*bx,1.01*s],[x,cyB+.01,z+.86*s,.82*bx,.96*s],
   [x,cyB+.12,z+1.56*s,.72*bx,.96*s],[x,cyB+.15,z+2.16*s,.50*bx,.70*s],
   [x,cyB+.20,z+2.44*s,.045,.07]],24);
  const poll = [x, cyB + 2.2 * s, z + 2.8 * s];
  const muzzle = [x, cyB + 0.95 * s, z + 3.75 * s];
  horseLoft(k,hide,[
   [x,cyB-.20,z+1.15*s,.45*bx,.42*s],[x,cyB+.47*s,z+1.74*s,.54*bx,.72*s],
   [x,cyB+1.03*s,z+2.05*s,.43*bx,.63*s],[x,cyB+1.62*s,z+2.44*s,.34*bx,.43*s],
   [x,poll[1]-.12,poll[2],.25*bx,.29*s],[x,poll[1]+.09,poll[2]+.10,.04,.04]],20);
  horseLoft(k,hide,[
   [x,poll[1]+.13,poll[2]-.13,.03,.04],[x,poll[1]-.09,poll[2]+.12,.30*bx,.39*s],
   [x,poll[1]-.42*s,poll[2]+.39*s,.30*bx,.30*s],[x,muzzle[1]+.25*s,muzzle[2]-.22*s,.22*bx,.22*s],
   [x,muzzle[1]+.02,muzzle[2],.21*bx,.18*s],[x,muzzle[1]-.06,muzzle[2]+.14*s,.04,.07]],18);
  k.sphere(dark,.245,muzzle[0],muzzle[1]-.04,muzzle[2]+.055,bx,.76,1.02,14);
  for (const sd of [-1, 1]) {
    k.place(hide, new THREE.ConeGeometry(0.09, 0.4, 10), x + sd * 0.16, poll[1] + 0.28, poll[2] - 0.08, -0.25, 0, sd * 0.2);
    k.sphere(dark, 0.06, x + sd * 0.27, poll[1] - 0.45, poll[2] + 0.45, 1, 1, 1, 6);
    // Bridle cheek piece and blinker.
    k.rod(strap, [x + sd * 0.3, poll[1] - 0.05, poll[2] + 0.05], [x + sd * 0.27, muzzle[1] + 0.05, muzzle[2] - 0.1], 0.035, 4);
    k.box(strap, x + sd * 0.34, poll[1] - 0.4, poll[2] + 0.35, 0.04, 0.32, 0.32, 0.6);
  }
  // Mane along the crest.
  k.rod(dark, [x, cyB + 0.95, z + 1.6 * s], [x, poll[1] + 0.1, poll[2] - 0.15], 0.13, 5);
  // Articulated silhouette: upper muscle, tapered forearm, hock, cannon and angled hoof.
  const leg=(lx,lz,front)=>{
    const X=x+lx, top=cyB-.22, upperZ=lz+(front?-.12:.20);
    const jointZ=lz+(front?.05:-.24),knee=front?1.73:1.63;
    const fetlockZ=lz+(front?.04:.06),R=heavy?.20:.16;
    k.sphere(hide,.48,X,top-.22,upperZ,front?.57:.70,1.45,front?.57:1.05,16);
    horseLoft(k,hide,[[X,top,upperZ,.24*bx,.27],[X,top-.65,upperZ+(front?.1:.12),.25*bx,.27],[X,knee+.40,jointZ,.15,.19],[X,knee,jointZ,.15,.17]],14);
    k.sphere(hide,.16,X,knee,jointZ,.95,1.05,1.1,12);
    horseLoft(k,dark,[[X,knee+.05,jointZ,.13,.15],[X,1.05,jointZ+.03,.115,.11],[X,.42,fetlockZ,.12,.13]],12);
    k.sphere(dark,.14,X,.39,fetlockZ,1,.9,1.18,12);
    k.place(dark,new THREE.CylinderGeometry(R*.93,R*1.11,.28,12),X,.14,fetlockZ+.075,-.10,0,0);
  };
  leg(-.42*bx,z+1.35*s,true);leg(.42*bx,z+1.20*s,true);
  leg(-.46*bx,z-1.45*s,false);leg(.46*bx,z-1.30*s,false);
  horseLoft(k,dark,[[x,cyB+.63,z-2.19*s,.06,.06],[x,cyB+.25,z-2.50*s,.18,.20],[x,cyB-.44,z-2.60*s,.18,.18],[x+.07,cyB-1.27,z-2.72*s,.13,.12],[x+.12,cyB-1.65,z-2.69*s,.025,.025]],16);
  // Harness: collar and brass hames, back pad and bellyband, breeching, traces.
  k.ring(strap, 0.55 * bx, 0.14, x, cyB + 0.85, z + 1.95 * s, "z", 14);
  k.ring(F.brass(), 0.64 * bx, 0.04, x, cyB + 0.92, z + 2.02 * s, "z", 12, Math.PI * 1.1, -0.05);
  k.box(strap, x, cyB + 0.93, z + 0.1, 0.7, 0.12, 0.8);
  k.ring(strap, 0.98 * bx, 0.05, x, cyB, z + 0.15, "z", 14);
  k.ring(strap, 1.0 * bx, 0.05, x, cyB + 0.05, z - 1.75 * s, "z", 14, Math.PI * 1.2, -0.1);
  for (const sd of [-1, 1]) k.box(strap, x + sd * 0.9 * bx, cyB - 0.1, z - 0.45, 0.06, 0.1, 4.6);
}

// ---------------------------------------------------------------- wagons
function wagonWheelSet(k, xs, cy, z, r, spokes, paint, tread = 0.22) {
  for (const x of xs) {
    spokedWheel(k, x, cy, z, r, { spokes, spoke: paint, rim: paint, hub: paint, tire: F.iron(), tread, hubR: 0.3, hubLen: 0.85, spokeW: 0.1, spokeD: 0.15 });
  }
}

// Farm or freight wagon (Studebaker/Bain pattern) with a pair of draft horses on the pole.
// Green box and red running gear were the common factory finish (estimate).
function farmWagon(k, variant, h, rig) {
  const box = paintMat(variant === "freight" ? "#5d4a36" : "#3f5a3a", 0.75, 0);
  const gear = paintMat("#8a3426", 0.7, 0);
  const stripe = paintMat("#c9a24a", 0.6, 0.1);
  const iron = F.iron();
  const wood = paintMat("#8a6a45", 0.85, 0);
  const longBox = variant === "freight" ? 12 : 10.5;
  const zr = -3.9;
  const zf = 3.0;
  const rr = 2.2;
  const rf = 1.85;
  // Running gear: axles, bolsters, reach, hounds.
  k.cyl(iron, 0.12, 0.12, 5.2, 0, rr, zr, "x", 8);
  rig.frontAxle(zf,rf,5.0,.12);
  k.box(gear, 0, rr + 0.25, zr, 4.4, 0.32, 0.42);
  k.box(gear, 0, rr + 0.62, zr, 3.7, 0.38, 0.4);
  k.box(gear, 0, rf + 0.25, zf, 4.2, 0.3, 0.4);
  k.box(gear, 0, rf + 0.62, zf, 3.6, 0.32, 0.38);
  k.box(gear, 0, rf + 0.98, zf, 3.6, 0.34, 0.42);
  k.box(gear, 0, rr - 0.1, (zr + zf) / 2 - 0.6, 0.24, 0.22, zf - zr + 2.8);
  for (const sd of [-1, 1]) {
    k.strut(gear, sd * 0.85, zf + 0.1, rf + 0.15, zf - 3.2, rr - 0.05, 0.16, 0.16);
    k.strut(gear, sd * 0.75, zr - 0.1, rr + 0.1, zr + 2.4, rr - 0.08, 0.14, 0.14);
  }
  for(const [xs,cy,z,r,spokes] of [[[-2.45,2.45],rr,zr,rr,14],[[-2.35,2.35],rf,zf,rf,12]])for(const x of xs){
    rig.wheel(x,cy,z,r,{spokes,spoke:gear,rim:gear,hub:gear,tire:F.iron(),tread:.22,hubR:.3,hubLen:.85,spokeW:.1,spokeD:.15});
  }
  const under=k;k=rig.bodyKit;
  // Box: floor, lower box, flare boards (top box), cleats and irons.
  const yb = rr + 0.85;
  const zc = -0.35;
  const hw = variant === "freight" ? 1.85 : 1.68;
  const lowH = variant === "freight" ? 1.5 : 1.15;
  woodBoards(k,paintMat,{y:yb,z:zc,width:hw*2,length:longBox,count:8,color:"#766248",seed:h});
  for (const sd of [-1, 1]) {
    woodBoards(k,paintMat,{x:sd*hw,y:yb+lowH/2,z:zc,width:lowH,length:longBox,count:3,color:variant==="freight"?"#5d4a36":"#3f5a3a",seed:h,vertical:true});
    k.box(stripe, sd * (hw + 0.07), yb + lowH - 0.15, zc, 0.02, 0.06, longBox - 0.3);
    k.box(box, sd * (hw + 0.14), yb + lowH + 0.42, zc, 0.1, 0.85, longBox - 0.05, 0, 0, -sd * 0.18);
    for (let i = 0; i < 6; i++) {
      const cz = zc - longBox / 2 + 0.4 + (i * (longBox - 0.8)) / 5;
      k.box(iron, sd * (hw + 0.08), yb + lowH / 2, cz, 0.05, lowH + 0.1, 0.14);
      for(const dy of [.18,lowH-.18])k.sphere(F.iron(),.052,sd*(hw+.113),yb+dy,cz,.55,1,1,8);
      k.box(iron, sd * (hw + 0.23), yb + lowH + 0.4, cz, 0.05, 0.85, 0.12, 0, 0, -sd * 0.18);
    }
  }
  for (const ez of [zc - longBox / 2, zc + longBox / 2]) {
    k.box(box, 0, yb + lowH / 2, ez, hw * 2 + 0.12, lowH, 0.12);
    k.box(iron, 0, yb + lowH * 0.35, ez + Math.sign(ez) * 0.08, hw * 2 + 0.3, 0.06, 0.05);
    for(const sd of [-1,1]){
      k.rbox(iron,sd*(hw-.2),yb+lowH*.65,ez+Math.sign(ez)*.09,.17,.34,.11,.035);
      k.ring(iron,.09,.025,sd*(hw-.2),yb+lowH*.72,ez+Math.sign(ez)*.15,"z",12);
    }
  }
  // Spring seat across the box.
  const sz = zc + longBox / 2 - 1.4;
  const sy = yb + lowH + 1.05;
  for (const sd of [-1, 1]) laminatedSpring(k,iron,sd*1.2,sy-.28,sz,.55,.12,.15,4);
  k.box(wood, 0, sy, sz, 3.5, 0.14, 1.05);
  k.box(wood, 0, sy + 0.45, sz - 0.55, 3.5, 0.6, 0.1, 0.12);
  // Load.
  const sack = paintMat("#c8b48a", 0.95, 0);
  if (variant === "freight") {
    const crate = paintMat("#a58456", 0.9, 0);
    const barrel = paintMat("#7b5a36", 0.85, 0);
    detailedCrate(k,paintMat,-.73,yb+.85,zc-2.5,1.9,1.6,2.2,h);
    detailedCrate(k,paintMat,.85,yb+.7,zc-2.3,1.5,1.3,1.8,h+1);
    detailedBarrel(k,paintMat,-.65,yb+1.08,zc+.6,.70,2.0,h);
    detailedBarrel(k,paintMat,.9,yb+1.08,zc+.9,.70,2.0,h+1);
    detailedCrate(k,paintMat,0,yb+.6,zc+2.6,2.8,1.1,1.6,h+2);
    // Tie-downs are laid over the cargo and secured to side cleats.
    for(const zz of [zc-2.5,zc+.75])k.rod(paintMat("#917956",.9,0),[-hw,yb+lowH+.34,zz],[hw,yb+lowH+.34,zz],.031,8);
  } else if (h % 2 === 0) {
    for (let i = 0; i < 5; i++) wagonSack(k,paintMat,-.8+(i%2)*1.5,yb+.45+Math.floor(i/2)*.45,zc-3+i*.9,1.3,.75,1.85,i);
  }
  for(const sd of [-1,1]){
    k.strut(iron,sd*(hw+.12),sz+.45,yb+.04,sz+.75,yb-.68,.10,.08);
    k.rbox(iron,sd*(hw+.30),yb-.72,sz+.75,.55,.11,.52,.045);
    k.rod(iron,[sd*(hw+.08),yb+.1,sz+.45],[sd*(hw+.08),sy+.42,sz+.45],.035,8);
  }
  rig.driver(sy+.10,sz);
  // Pole (tongue), doubletree, singletrees, neck yoke.
  k=rig.tongueKit;
  const tipZ = zf + 9.2;
  k.strut(gear, 0, zf + 0.5, rf + 0.35, tipZ, 3.9, 0.24, 0.26);
  k.box(gear, 0, rf + 0.55, zf + 1.6, 3.4, 0.16, 0.2);
  for (const sd of [-1, 1]) k.box(gear, sd * 1.55, rf + 0.55, zf + 1.85, 2.0, 0.12, 0.16);
  k.box(gear, 0, 4.05, tipZ - 1.0, 3.4, 0.16, 0.18);
  // Team either side of the pole.
  rig.horse(-1.6,zf+6.4,HORSE_COATS[h%HORSE_COATS.length],true,"team",h*2,{singletreeZ:zf+1.85,singletreeY:rf+.55,yokeZ:tipZ-1,yokeY:4.05});
  rig.horse(1.6,zf+6.4,HORSE_COATS[(h+2)%HORSE_COATS.length],true,"team",h*2+1,{singletreeZ:zf+1.85,singletreeY:rf+.55,yokeZ:tipZ-1,yokeY:4.05});
}

// Top buggy or two-seat surrey on light wheels, one driving horse in shafts.
function townRig(k, variant, h, rig) {
  const surrey = variant === "surrey";
  const body = paintMat("#141312", 0.35, 0.15);
  const gear = paintMat(h % 2 ? "#7e2a22" : "#1a1918", 0.45, 0.1);
  const leather = F.leather();
  const top = F.canvas();
  const zr = surrey ? -3.0 : -2.3;
  const zf = surrey ? 3.1 : 2.4;
  const rr = 1.85;
  const rf = 1.68;
  k.cyl(F.iron(), 0.08, 0.08, 4.8, 0, rr, zr, "x", 8);
  rig.frontAxle(zf,rf,4.6,.08);
  for (const x of [-2.35, 2.35]) {
    rig.wheel(x, rr, zr, rr, { spokes: 16, spoke: gear, rim: gear, hub: gear, tire: F.iron(), tread: 0.12, hubR: 0.22, hubLen: 0.6, spokeW: 0.06, spokeD: 0.08 });
    rig.wheel(x, rf, zf, rf, { spokes: 14, spoke: gear, rim: gear, hub: gear, tire: F.iron(), tread: 0.12, hubR: 0.2, hubLen: 0.55, spokeW: 0.06, spokeD: 0.08 });
  }
  // Elliptic springs over each axle and a perch between them.
  for (const [zz, ry] of [[zr, rr], [zf, rf]]) {
    for(const sd of [-1,1])laminatedSpring(k,F.iron(),sd*1.05,ry+.47,zz,.80,.13,.21,5);
  }
  k.box(gear, 0, rr + 0.2, (zr + zf) / 2, 0.16, 0.14, zf - zr);
  const under=k;k=rig.bodyKit;
  // Body: piano box, dash, seat(s).
  const len = surrey ? 7.6 : 5.6;
  const zc = (zr + zf) / 2 + 0.1;
  const yb = rr + 0.95;
  k.rbox(body,0,yb+.40,zc,3.25,.85,len,.19);
  k.box(F.brass(), 0, yb + 0.86, zc, 3.29, 0.05, len + 0.04);
  k.box(body, 0, yb + 1.0, zc + len / 2 - 0.05, 3.15, 1.1, 0.06, -0.28);
  const seats = surrey ? [zc + 0.9, zc - 2.0] : [zc - 0.9];
  for (const s of seats) {
    k.rbox(leather, 0, yb + 1.15, s, 3.25, 0.42, 1.35, 0.12);
    k.rbox(body, 0, yb + 0.95, s, 3.28, 0.3, 1.4, 0.08);
    k.rbox(leather, 0, yb + 1.75, s - 0.7, 3.25, 0.95, 0.18, 0.08, -0.12);
    cabButtonTuft(k,paintMat,yb+1.75,s-.60,2.9,.72);
    for (const sd of [-1, 1]){
      k.rbox(body, sd * 1.61, yb + 1.5, s - 0.2, 0.095, 0.5, 1.0,.04);
      k.rbox(F.iron(),sd*1.82,yb-.46,s+.40,.52,.11,.67,.045);
      k.rod(F.iron(),[sd*1.53,yb+.14,s+.10],[sd*1.82,yb-.43,s+.40],.05,7);
      // Hand rails and fine carriage lamps.
      k.rod(F.brass(),[sd*1.65,yb+1.12,s+.36],[sd*1.65,yb+1.71,s+.36],.038,7);
    }
  }
  if (surrey) {
    // Flat fringed canopy on four posts.
    const ty = yb + 4.0;
    for (const sd of [-1, 1]) for (const pz of [zc + 1.8, zc - 2.7]) k.cyl(F.iron(), 0.04, 0.04, ty - yb - 1.0, sd * 1.60, (ty + yb + 1.0) / 2, pz, "y", 5);
    k.rbox(top, 0, ty, zc - 0.45, 3.65, 0.18, 5.1, 0.05);
    const fringe = paintMat("#d8cdb0", 0.9, 0);
    for (const sd of [-1, 1]){
      k.box(fringe,sd*1.82,ty-.11,zc-.45,.035,.095,5.1);
      for(let i=0;i<32;i++){const zz=zc-2.92+i*.16;k.rod(fringe,[sd*1.82,ty-.15,zz],[sd*1.82,ty-.36-.025*Math.sin(i*2.1),zz+.022],.018,5);}
    }
    for (const ez of [zc + 2.1, zc - 3.0]) k.box(fringe, 0, ty - 0.2, ez, 3.67, 0.3, 0.04);
  } else {
    // Folding leather top on bows, raised.
    const s = seats[0];
    const cy = yb + 2.15;
    const hood=new THREE.CylinderGeometry(1.22,1.22,1.5,24,1,true,-Math.PI/2,Math.PI);
    hood.rotateX(Math.PI/2);hood.scale(1.38,1,1);hood.translate(0,cy,s-.35);k.put(top,hood);
    k.box(top, 0, cy - 0.4, s - 1.1, 3.34, 0.8, 0.05);
    const back = new THREE.CircleGeometry(1.22,24,0,Math.PI);back.scale(1.38,1,1);
    k.place(top, back, 0, cy, s - 1.1);
    for (const bz of [s-1.05,s-.55,s+.35]){
      const bow=new THREE.TorusGeometry(1.23,.028,5,24,Math.PI);bow.scale(1.38,1,1);bow.translate(0,cy,bz);k.put(F.iron(),bow);
    }
    for (const sd of [-1, 1]) k.strut(F.iron(), sd * 1.68, s + 0.4, cy, s - 0.2, yb + 1.2, 0.05, 0.05);
  }
  for(const sd of [-1,1]){
    // Brass oil lamps mounted to the dash, glass and a tapered bonnet.
    const xx=sd*1.66,yy=yb+1.52,zz=zc+len*.5-.18;
    k.box(F.black(),xx,yy-.28,zz,.12,.60,.12);
    k.rbox(F.brass(),xx,yy,zz,.29,.47,.27,.045);
    k.box(F.lens(),xx,yy,zz+.145,.20,.29,.025);
    k.cyl(F.brass(),.08,.17,.17,xx,yy+.30,zz,"y",10);
  }
  rig.driver(yb+1.37,seats[0],!surrey);
  k=rig.tongueKit;
  // Shafts to the horse, crossbar, whiffletree.
  const ys = yb + 0.15;
  for (const sd of [-1, 1]) k.strut(gear, sd * 1.05, zf + 0.2, ys, zf + 8.6, 3.95, 0.12, 0.14);
  k.box(gear, 0, ys + 0.05, zf + 0.6, 2.2, 0.12, 0.14);
  k.box(gear, 0, ys + 0.1, zf + 1.0, 1.6, 0.1, 0.12);
  rig.horse(0,zf+5.4,HORSE_COATS[(h+1)%HORSE_COATS.length],false,"shaft",h,{singletreeZ:zf+1,singletreeY:ys+.1,yokeZ:zf+8.6,yokeY:3.95});
}

// Wagon kind by year and slot (estimates; SOURCES.md).
export function wagonKindFor(year, slot) {
  if (year >= 1925) return slot % 3 === 1 ? "freight" : "farm";
  const kinds = year < 1890 ? ["farm", "freight", "buggy"] : ["farm", "surrey", "buggy"];
  return kinds[slot % 3];
}

// Wheels rotate independently; painted bodies, axles and the harness
// remain distinct assemblies. Return a Group for compatibility with town props.
export function makeWagon(kind = "farm", seed = 0) {
  const g=new THREE.Group(),k=new Kit(),bodyKit=new Kit(),body=new THREE.Group();
  g.name=kind+" horse-drawn rig";body.name="wagon-body";g.add(body);
  const wheels=[],horses=[],links=[],frontAxle=new THREE.Group(),tongueKit=new Kit();g.add(frontAxle);frontAxle.name="pivoting-front-axle";
  let driver=null;
  const leather=F.leather(),harness=paintMat("#282019",.86,.04);
  const hitchPoint=(a)=>{frontAxle.updateMatrix();return a.clone().sub(frontAxle.position).applyMatrix4(frontAxle.matrix);};
  const rig={bodyKit,tongueKit,
    frontAxle(z,y,len,r){
      frontAxle.position.set(0,y,z);tongueKit.base.makeTranslation(0,-y,-z);const a=new Kit();a.cyl(F.iron(),r,r,len,0,0,0,"x",10);a.addTo(frontAxle);
    },
    wheel(x,y,z,r,opts){
      const wk=new Kit(new THREE.Matrix4().makeTranslation(-x,-y,-z)),wheel=new THREE.Group();
      spokedWheel(wk,x,y,z,r,opts);wk.addTo(wheel);wheel.name="rolling-wheel";
      if(z>0){wheel.position.set(x,y-frontAxle.position.y,z-frontAxle.position.z);frontAxle.add(wheel);}
      else {wheel.position.set(x,y,z);g.add(wheel);}
      wheels.push({wheel,r,x});
    },
    driver(y,z,lowTop=false){
      const scale=lowTop?.80:.90,x=-.29;
      driver=makeSeatedPerson(body,paintMat,{x,y,z:z-.08,scale,seed,hat:true,foot:.91,
        grips:[[-.24/scale,.80/scale,1.04/scale],[.24/scale,.80/scale,1.04/scale]]});
      // Braced wooden footrest supports the driver's boots rather than leaving them suspended.
      bodyKit.rbox(paintMat("#55422d",.9,0),x,y-scale*1.14,z+1.00,1.13,.095,.58,.025);
      for(const side of [-1,1])bodyKit.rod(F.iron(),[x+side*.48,y-scale*1.14,z+.85],[x+side*.48,y-.12,z+.19],.043,8);
    },
    horse(x,z,coat,heavy,mode,s,attach){
      const h=makeEquine(Kit,paintMat,{coat,heavy,mode,seed:s});h.root.position.set(x,-frontAxle.position.y,z-frontAxle.position.z);frontAxle.add(h.root);h.teamX=x;horses.push(h);
      for(const side of [-1,1]){
        const singletree=new THREE.Vector3(x+side*(mode==="team"?.92:.75),attach.singletreeY,attach.singletreeZ);
        const trace=movingLeather(g,harness,.037),rein=movingLeather(g,leather,.021),holdback=movingLeather(g,harness,.036);
        links.push(()=>{trace.update(h.anchor("trace",side,g),hitchPoint(singletree),.045);
          const hand=driver?.grip(side,g)||new THREE.Vector3(0,5,0);
          rein.update(h.anchor("bit",side,g),hand,.24);
          const back=new THREE.Vector3(mode==="team"?x+side*.78:side*1.05,attach.singletreeY+.28,attach.singletreeZ+.40);
          holdback.update(h.anchor("breech",side,g),hitchPoint(back),.09);
        });
      }
      if(mode==="team"){
        const link=movingLeather(g,harness,.043);
        links.push(()=>link.update(h.anchor("yoke",x<0?1:-1,g),hitchPoint(new THREE.Vector3(x,attach.yokeY,attach.yokeZ)),.045));
      } else for(const side of [-1,1]){
        const tug=movingLeather(g,harness,.040);
        links.push(()=>tug.update(h.anchor("breech",side,g),hitchPoint(new THREE.Vector3(side*1.05,3.65,z+.30)),.075));
      }
    }
  };
  if(kind==="buggy"||kind==="surrey")townRig(k,kind,seed,rig);else farmWagon(k,kind,seed,rig);
  k.addTo(g);bodyKit.addTo(body);tongueKit.addTo(frontAxle);
  g.userData.equineRig={kind,wheels,horses,links,driver,update(t,distance=0,speed=0,curvature=0,turnRadians=0){
    frontAxle.rotation.y=Math.max(-.47,Math.min(.47,Math.atan(curvature*6.2)));
    for(const {wheel,r,x} of wheels)wheel.rotation.x=wheelAngle(distance-turnRadians*x,r);
    const spring=kind==="buggy"||kind==="surrey"?1:.32;
    body.position.y=spring*Math.min(speed/4,1)*.034*Math.sin(distance*3.8);
    body.rotation.z=spring*Math.min(speed/4,1)*.007*Math.sin(distance*2.1);body.updateMatrix();
    for(const h of horses)h.update(t,distance-turnRadians*h.teamX,speed*Math.max(.65,1-h.teamX*curvature));
    if(driver){
     const scale=driver.root.scale.x,shift=.021*Math.sin(t*1.35+seed),lift=.025*Math.sin(t*1.76+seed);
     driver.setGrips([-1,1].map(side=>new THREE.Vector3(side*.24/scale+shift,.80/scale+lift,1.04/scale-.025*Math.sin(t*1.1+seed))));
     driver.update(t,speed);
    }
    for(const link of links)link();
  }};
  g.userData.equineRig.update(0);return g;
}

// Saddled street horse: no draft collar or disconnected wagon traces.
export function makeHorse(seed = 0) {
  const h=makeEquine(Kit,paintMat,{coat:HORSE_COATS[seed%HORSE_COATS.length],mode:"saddle",seed});
  h.root.userData.equineRig={kind:"saddle",horses:[h],update:(t,distance=0,speed=0)=>h.update(t,distance,speed)};
  return h.root;
}

// ---------------------------------------------------------------- motor cars
// Each model is built facing +z, centred on the origin, ground at y = 0, in feet.
// Left-hand drive puts the driver at +x (car faces +z); brass-era cars were often right-hand
// drive. Every builder returns the car's overall length for curb spacing.

// Clip combined prewar body/cabin silhouette at its beltline before installing a hollow cabin.
function lowerAutomobileProfile(k,style,mat,shape,width,x0=0,bevel=.1,segments=10){
 const belt=cabinSpec(style)[0]-.04,points=shape.getPoints(segments),out=[];
 for(let i=0;i<points.length;i++){
  const a=points[i],b=points[(i+1)%points.length],aIn=a.y<=belt,bIn=b.y<=belt;
  if(aIn)out.push(a);
  if(aIn!==bIn){const t=(belt-a.y)/(b.y-a.y);out.push(new THREE.Vector2(a.x+(b.x-a.x)*t,belt));}
 }
 if(out.length>2)k.profile(mat,new THREE.Shape(out),width,x0,bevel,segments);
}
function captureAutomobileWheel(k,x,y,z,r,draw){
 const pivot=new THREE.Group(),spin=new THREE.Group(),local=new Kit(new THREE.Matrix4().makeTranslation(-x,-y,-z));
 draw(local);local.addTo(spin);pivot.position.set(x,y,z);pivot.add(spin);k.carRig.root.add(pivot);
 k.carRig.wheels.push({pivot,spin,r,x,...k.captureRoadWheel});
}
export function makeMovingCar(style,pal,seed=0){
 const root=new THREE.Group(),body=new THREE.Group(),kit=new Kit(),wheels=[];
 root.add(body);kit.carRig={root,body,wheels};
 const length=buildCarInto(kit,style,pal);kit.addTo(body);const driver=addCarDriver(body,style,paintMat,seed,kit.carRig.steering);
 const passenger=seed%3===0?addCarPassenger(body,style,paintMat,seed):null;
 const brakeMaterials=[];body.traverse(o=>{if(o.isMesh&&o.material===F.tail()){o.material=o.material.clone();brakeMaterials.push(o.material);}});
 root.userData.automobileRig={style,length,wheels,brakeMaterials,driver,passenger,steering:kit.carRig.steering,update(pose){
  for(const w of wheels){const {angle,steer}=automobileWheelState(pose.distance,w.r,w.x,w.wheelbase,pose.curvature,pose.turnRadians,w.front);w.spin.rotation.x=angle;w.pivot.rotation.y=steer;}
  body.position.y=.022*Math.min(pose.speed/10,1)*Math.sin(pose.distance*3.7);
  body.rotation.x=.003*(pose.acceleration||0)+.003*Math.sin(pose.distance*1.9)*Math.min(pose.speed/12,1);
  body.rotation.z=-Math.max(-.026,Math.min(.026,pose.curvature*pose.speed*.021));
  const steeringAngle=Math.max(-1.1,Math.min(1.1,(pose.curvature||0)*(wheels[0]?.wheelbase||8)*2.9));
  driver.steer?.(steeringAngle);driver.update((pose.elapsed??(pose.distance||0)/5),pose.speed,steeringAngle);
  passenger?.update(pose.elapsed??(pose.distance||0)/5,pose.speed);
  for(const m of brakeMaterials)m.emissiveIntensity=(pose.acceleration||0)<-.8?1.55:.24;
 }};
 return root;
}

function fourWheels(k, track, zf, zr, fn) {
  for (const x of [-track, track]) for (const z of [zf, zr]) {
    if(k.carRig){k.captureRoadWheel={front:z===zf,wheelbase:zf-zr};}
    try{fn(x,z);}finally{k.captureRoadWheel=null;}
  }
}

function steering(k, x, y, z, r, rimMat) {
  steeringAssembly(k,{x,y,z,r,tilt:-2.25,material:rimMat,metal:F.brass(),shaft:F.black()});
}

function headlamp(k, x, y, z, r, shell, len = 0.5) {
  k.cyl(shell, r, r * 0.85, len, x, y, z, "z", 24);
  const faceZ=z+len/2+.02;
  k.ring(shell,r*.94,.027,x,y,faceZ,"z",36);
  k.cyl(F.nickel(),r*.88,r*.88,.028,x,y,faceZ-.026,"z",28);
  k.sphere(F.lens(),r*.86,x,y,faceZ,1,1,.11,28);
  k.ring(F.nickel(),r*.82,.012,x,y,faceZ+.028,"z",36);
  const lensR=r*.80,flute=paintMat("#d1cbb9",.27,.25);
  for(let i=-3;i<=3;i++){const dx=i*lensR/4.4,dy=Math.sqrt(lensR*lensR-dx*dx);k.rod(flute,[x+dx,y-dy*.83,faceZ+.06],[x+dx,y+dy*.83,faceZ+.06],.009,5);}
}

function plate(k, z, y, faceSign) {
  const front=z+faceSign*.027,plateMat=paintMat("#bfb57a",.57,.19),trim=paintMat("#504e37",.65,.35);
  k.rbox(plateMat,0,y,front,1.0,.5,.044,.036);
  for(const sd of [-1,1]){
    k.box(trim,0,y+sd*.208,front+faceSign*.027,.86,.017,.012);
    k.box(trim,sd*.453,y,front+faceSign*.027,.015,.37,.012);
    for(const sy of [-1,1])k.cyl(F.nickel(),.025,.025,.026,sd*.375,y+sy*.157,front+faceSign*.035,"z",9);
  }
}

// Brass-era runabout (about 1905-1910, Olds/Ford N type) or five-seat touring car
// (about 1909-1913): 32-34 inch wood artillery wheels, brass radiator and lamps.
function brassCar(k, kind, pal) {
  const tour = kind === "touring";
  const body = automobilePaint(pal.body, 0.38, 0.2);
  const trim = paintMat(pal.accent || "#141414", 0.5, 0.2);
  const wood = paintMat("#b0834a", 0.55, 0.05);
  const r = tour ? 1.42 : 1.32;
  const track = tour ? 2.3 : 2.15;
  const zf = tour ? 4.3 : 3.3;
  const zr = tour ? -4.3 : -3.3;
  fourWheels(k, track, zf, zr, (x, z) =>
    spokedWheel(k, x, r, z, r, { pneumatic: true, tread: 0.3, spokes: 12, spoke: wood, rim: wood, hub: wood, cap: F.brass(), hubR: 0.26, hubLen: 0.5 }),
  );
  k.cyl(F.iron(), 0.07, 0.07, track * 2, 0, r, zf, "x", 6);
  k.cyl(F.iron(), 0.09, 0.09, track * 2, 0, r, zr, "x", 6);
  for (const sd of [-1, 1]) k.box(F.black(), sd * 1.4, 1.85, (zf + zr) / 2 + 0.3, 0.18, 0.35, zf - zr + 2.6);
  // Brass radiator, hood, wooden dash with oil side lamps.
  const zRad = zf + 1.05;
  const hoodLen = tour ? 2.6 : 1.8;
  k.rbox(F.brass(), 0, 3.0, zRad, 2.35, 1.85, 0.3, 0.1);
  k.box(paintMat("#2a2725",0.8,0.2),0,3.0,zRad+.12,2,1.5,.10);
  for(let i=-8;i<=8;i++)k.box(F.brass(),i*.105,3.0,zRad+.179,.019,1.43,.025);
  k.cyl(F.brass(),.12,.15,.18,0,4.01,zRad,"y",12);
  k.rbox(body, 0, 2.95, zRad - 0.15 - hoodLen / 2, 2.2, 1.35, hoodLen, 0.22);
  const zDash = zRad - 0.15 - hoodLen;
  k.box(wood, 0, 3.0, zDash, 3.4, 1.5, 0.12);
  for (const sd of [-1, 1]) {
    k.cyl(F.brass(), 0.16, 0.2, 0.5, sd * 1.85, 3.5, zDash + 0.12, "y", 8);
    k.sphere(F.brass(), 0.14, sd * 1.85, 3.85, zDash + 0.12, 1, 1, 1, 8);
  }
  // Acetylene headlamps on fork brackets ahead of the radiator.
  for (const sd of [-1, 1]) {
    headlamp(k, sd * 0.95, 3.15, zRad + 0.6, 0.42, F.brass(), 0.6);
    k.box(F.brass(), sd * 0.95, 2.6, zRad + 0.4, 0.07, 0.8, 0.07);
  }
  if (tour) {
    // Tonneau with a rear door step and the rounded "tulip" back.
    k.profile(body, shp([["M", -5.45, 1.95], ["L", zDash, 1.95], ["L", zDash, 3.6], ["L", -0.9, 3.75], ["L", -1.2, 4.05], ["L", -5.0, 4.05], ["Q", -5.95, 3.95, -5.6, 2.6], ["L", -5.45, 1.95]]), 4.3, 0, 0.14);
    k.box(trim, 0, 3.75, -1.05, 4.4, 0.05, 0.04);
    k.rbox(F.leather(), 0, 3.95, 0.4, 3.7, 0.45, 1.6, 0.12);
    k.rbox(F.leather(), 0, 4.55, -0.45, 3.9, 1.3, 0.4, 0.15, -0.12);
    k.rbox(F.leather(), 0, 4.15, -3.6, 3.9, 0.45, 1.9, 0.12);
    k.rbox(F.leather(), 0, 4.75, -4.75, 4.1, 1.5, 0.45, 0.18, -0.15);
    // Upright windshield in a brass frame and the folded top at the back.
    k.box(automobileGlass(), 0, 4.55, zDash - 0.05, 3.3, 1.5, 0.05);
    k.box(F.brass(), 0, 5.32, zDash - 0.05, 3.4, 0.07, 0.08);
    k.box(F.brass(), 0, 3.8, zDash - 0.05, 3.4, 0.07, 0.08);
    for (const sd of [-1, 1]) k.box(F.brass(), sd * 1.68, 4.55, zDash - 0.05, 0.07, 1.6, 0.08);
    k.rbox(F.canvas(), 0, 4.7, -5.75, 4.2, 0.65, 1.0, 0.28);
    for (const sd of [-1, 1]) k.strut(F.black(), sd * 2.05, -5.7, 4.6, -3.2, 3.9, 0.05, 0.06);
    steering(k, -1.0, 4.85, -0.05, 0.62, wood);
  } else {
    // Runabout: one seat and a rear deck.
    k.profile(body, shp([["M", -4.6, 2.0], ["L", zDash, 2.0], ["L", zDash, 3.4], ["L", -0.6, 3.5], ["L", -2.6, 3.4], ["Q", -4.7, 3.4, -4.6, 2.0]]), 3.6, 0, 0.14);
    k.rbox(F.leather(), 0, 3.75, -0.7, 3.3, 0.45, 1.5, 0.12);
    k.rbox(F.leather(), 0, 4.35, -1.55, 3.5, 1.2, 0.4, 0.15, -0.12);
    steering(k, -0.85, 4.6, -0.1, 0.55, wood);
  }
  // Fenders and running boards (the boards carry a tool box and the horn).
  const fm = paintMat(pal.fender || "#161616", 0.45, 0.15);
  for (const sd of [-1, 1]) {
    k.profile(fm, fenderShape(zf, r, r + 0.12, r + 0.22, 0.45, Math.PI), 0.85, sd * track, 0.04);
    k.profile(fm, fenderShape(zr, r, r + 0.12, r + 0.22, 0, Math.PI - 0.5), 0.85, sd * track, 0.04);
    k.box(paintMat("#2a2a2a", 0.9, 0), sd * track, 1.35, (zf + zr) / 2 - 0.1, 0.85, 0.08, zf - zr - 2 * r - 0.35);
    for (const zz of [zf - r - 0.2, zr + r + 0.2]) k.box(F.iron(), sd * (track - 0.3), 1.6, zz, 0.08, 0.5, 0.08);
  }
  k.box(paintMat("#1a1a1a", 0.7, 0.1), -track, 1.75, -0.2, 0.6, 0.5, 1.2);
  k.cyl(F.brass(), 0.05, 0.2, 0.8, track - 0.25, 3.3, zDash + 0.5, "z", 8);
  return tour ? 12.6 : 10.4;
}

// Black Model T-type touring car with the top up (about 1915-1927).
// brass: the 1909-1916 car with the brass radiator shell, brass lamp rims, and a flat dash
// (no curved cowl); without it, the 1917-1927 black-shell car.
function modelT(k, pal, brass = false) {
  const body = automobilePaint(pal.body, 0.4, 0.15);
  const black = F.black();
  const wood = paintMat("#5a4027", 0.6, 0.05);
  const r = 1.25;
  const track = 2.33;
  const zf = 4.17;
  const zr = -4.17;
  fourWheels(k, track, zf, zr, (x, z) =>
    spokedWheel(k, x, r, z, r, { pneumatic: true, tread: 0.27, spokes: 12, spoke: wood, rim: wood, hub: wood, cap: F.nickel(), hubR: 0.22, hubLen: 0.45 }),
  );
  k.cyl(F.iron(), 0.07, 0.07, track * 2, 0, r, zf, "x", 6);
  k.cyl(F.iron(), 0.09, 0.09, track * 2, 0, r, zr, "x", 6);
  k.cyl(F.iron(), 0.05, 0.05, track * 1.6, 0, r + 0.65, zf + 0.2, "x", 6);
  for (const sd of [-1, 1]) k.box(black, sd * 1.25, 1.6, 0, 0.14, 0.3, 10.6);
  // Black radiator shell, tall narrow hood, curved cowl (1917 on).
  k.rbox(brass ? F.brass() : body, 0, 2.95, 5.25, 2.25, 1.95, 0.32, 0.12);
  k.box(paintMat("#2b2926",0.85,0.2),0,2.85,5.4,1.85,1.5,.05);
  for(let i=-7;i<=7;i++)k.box(brass?F.brass():F.iron(),i*.112,2.85,5.434,.018,1.43,.018);
  k.cyl(brass?F.brass():F.nickel(),.095,.13,.15,0,4.04,5.25,"y",12);
  k.rbox(body, 0, 2.9, 3.75, 2.1, 1.25, 2.8, 0.2);
  if (brass) k.box(paintMat("#3a2a1c", 0.6, 0.05), 0, 3.0, 2.3, 3.4, 1.85, 0.12);
  else k.profile(body, shp([["M", 1.15, 2.1], ["L", 2.4, 2.1], ["L", 2.4, 3.55], ["Q", 1.9, 3.95, 1.15, 4.0], ["L", 1.15, 2.1]]), 3.4, 0, 0.18);
  // Touring body.
  k.profile(body, shp([["M", -5.25, 1.85], ["L", 1.2, 1.85], ["L", 1.2, 3.95], ["L", -1.05, 3.85], ["L", -5.0, 3.85], ["Q", -5.75, 3.7, -5.45, 2.5], ["L", -5.25, 1.85]]), 4.4, 0, 0.12);
  k.rbox(F.leather(), 0, 4.2, -0.3, 3.9, 1.0, 0.4, 0.12, -0.1);
  k.rbox(F.leather(), 0, 4.45, -4.6, 4.0, 1.3, 0.4, 0.12, -0.12);
  // Two-piece windshield and the folding top raised on its bows.
  k.box(automobileGlass(), 0, 4.95, 1.1, 3.6, 1.8, 0.05);
  k.box(black, 0, 4.95, 1.1, 3.7, 0.06, 0.08);
  for (const sd of [-1, 1]) k.box(black, sd * 1.82, 5.0, 1.12, 0.07, 2.0, 0.09);
  const topY = 6.75;
  k.rbox(F.canvas(), 0, topY, -1.85, 4.6, 0.16, 6.2, 0.06);
  k.profile(F.canvas(), shp([["M", -4.7, 3.9], ["L", -4.95, topY - 0.1], ["L", -4.65, topY], ["L", -4.4, 3.9], ["L", -4.7, 3.9]]), 4.5, 0, 0.03);
  for (const sd of [-1, 1]) {
    k.box(black, sd * 2.22, (topY + 3.9) / 2, 1.0, 0.07, topY - 3.9, 0.07);
    k.strut(black, sd * 2.22, -1.8, 3.9, -2.4, topY - 0.05, 0.06, 0.06);
  }
  // Fenders sweep down to the running boards; nickel-rimmed headlamps on the fender brace.
  for (const sd of [-1, 1]) {
    k.profile(black, fenderShape(zf, r, r + 0.1, r + 0.2, 0.5, Math.PI + 0.1), 0.8, sd * track, 0.03);
    k.profile(black, fenderShape(zr, r, r + 0.1, r + 0.2, -0.1, Math.PI - 0.55), 0.8, sd * track, 0.03);
    k.box(paintMat("#262626", 0.9, 0), sd * track, 1.15, 0, 0.8, 0.07, zf - zr - 2 * r - 0.3);
    headlamp(k, sd * 1.05, 3.3, 5.6, 0.36, brass ? F.brass() : black, 0.45);
    k.cyl(brass ? F.brass() : F.nickel(), 0.37, 0.37, 0.05, sd * 1.05, 3.3, 5.83, "z", 12);
  }
  k.cyl(black, 0.04, 0.04, 2.2, 0, 2.85, 5.6, "x", 5);
  steering(k, 1.0, 4.65, -0.25, 0.6, wood);
  return 11.1;
}

// Closed two-door sedan of the later 1920s (Model A / Chevrolet type): upright cabin,
// nickel radiator shell, bowl headlamps on a tie bar, wire wheels, spare at the back.
function sedan20s(k, pal) {
  const body = automobilePaint(pal.body, 0.36, 0.2);
  const fm = paintMat("#141414", 0.4, 0.2);
  const r = 1.2;
  const track = 2.35;
  const zf = 4.3;
  const zr = -4.3;
  const wheelPaint = paintMat(pal.wheel || "#1b1b1b", 0.45, 0.3);
  fourWheels(k, track, zf, zr, (x, z) =>
    spokedWheel(k, x, r, z, r, { pneumatic: true, tread: 0.4, spokes: 24, spoke: wheelPaint, rim: wheelPaint, hub: wheelPaint, cap: F.chrome(), hubR: 0.3, hubLen: 0.35, spokeW: 0.035, spokeD: 0.04, phase: 0.1 }),
  );
  for (const sd of [-1, 1]) k.box(F.black(), sd * 1.3, 1.6, 0, 0.14, 0.3, 11);
  k.rbox(F.nickel(), 0, 2.95, 5.6, 2.4, 2.05, 0.3, 0.14);
  k.box(paintMat("#24221f", 0.85, 0.2), 0, 2.9, 5.76, 1.95, 1.65, 0.04);
  k.rbox(body, 0, 2.95, 3.75, 2.35, 1.45, 3.4, 0.2);
  for (let i = 0; i < 8; i++) for (const sd of [-1, 1]) k.box(fm, sd * 1.19, 2.95, 4.6 - i * 0.18, 0.02, 0.6, 0.06);
  k.box(F.chrome(), 0, 3.0, 5.95, 2.6, 0.06, 0.06);
  for (const sd of [-1, 1]) {
    k.sphere(F.chrome(), 0.42, sd * 1.15, 3.2, 5.95, 1, 1, 0.75, 12);
    k.cyl(F.lens(), 0.36, 0.36, 0.03, sd * 1.15, 3.2, 6.27, "z", 12);
  }
  // One-piece body and cabin in side profile; window glass let into it.
  lowerAutomobileProfile(k,"sedan20s",body, shp([["M", -5.55, 1.85], ["L", 2.05, 1.85], ["L", 2.05, 3.65], ["L", 1.75, 4.0], ["L", 1.55, 6.0], ["L", -3.5, 6.05], ["Q", -4.3, 6.02, -4.45, 5.3], ["L", -4.7, 3.75], ["Q", -5.6, 3.6, -5.55, 1.85]]), 4.55, 0, 0.14);
  k.box(F.chrome(), 0, 3.75, -1.2, 4.6, 0.05, 6.6);
  // Fenders, running boards, bumpers, spare tyre.
  for (const sd of [-1, 1]) {
    k.profile(fm, fenderShape(zf, r, r + 0.12, r + 0.28, 0.35, Math.PI + 0.15), 1.0, sd * (track + 0.05), 0.05);
    k.profile(fm, fenderShape(zr, r, r + 0.12, r + 0.28, -0.1, Math.PI - 0.3), 1.0, sd * (track + 0.05), 0.05);
    k.box(paintMat("#222", 0.9, 0), sd * (track + 0.05), 1.3, 0, 1.0, 0.07, zf - zr - 2 * r - 0.5);
  }
  for (const zz of [6.4, -6.2]) for (const dy of [0, 0.32]) k.box(F.chrome(), 0, 1.45 + dy, zz, 5.0, 0.13, 0.07);
  k.within(new THREE.Matrix4().makeRotationY(Math.PI / 2).setPosition(0, 3.1, -5.95), () =>
    spokedWheel(k, -0.01, 0, 0, r, { pneumatic: true, tread: 0.4, spokes: 24, spoke: wheelPaint, rim: wheelPaint, hub: wheelPaint, cap: F.chrome(), hubR: 0.3, hubLen: 0.3, spokeW: 0.035, spokeD: 0.04 }),
  );
  plate(k, -6.35, 2.2, -1);
  return 13.1;
}

// 1930–31 Tudor-inspired sedan. Upright roof and radiator, relatively narrow body,
// distinct external fenders and wire wheels; no integrated postwar body or bright side trim.
// Reference: The Henry Ford, Ford Model A Tudor Sedan, March 1930 (artifact 177168),
// and 1931 Ford Model A Deluxe Tudor Sedan (artifact 285165). Approximate geometry.
function sedan31(k, pal) {
  const body=automobilePaint(pal.body,.41,.18);
  const black=paintMat("#171716",.43,.16);
  const rubber=paintMat("#242323",.85,0);
  const rim=paintMat(pal.wheel||"#222321",.48,.2);
  const nickel=F.nickel(), r=1.22, track=2.34, zf=4.25, zr=-4.35;
  const wire={pneumatic:true,tread:.37,spokes:28,spoke:rim,rim,hub:rim,cap:nickel,hubR:.24,hubLen:.36,spokeW:.035,spokeD:.045};
  fourWheels(k,track,zf,zr,(x,z)=>spokedWheel(k,x,r,z,r,wire));
  for(const sd of [-1,1]) {
    k.box(black,sd*1.14,1.55,0,.14,.32,11.2);
    k.cyl(F.iron(),.07,.07,track*2,0,r,sd===1?zf:zr,"x",8);
  }
  // Tall upright grille with the 1930's deeper shell, narrow hood and ventilation louvers.
  k.rbox(nickel,0,3.14,5.77,2.25,2.52,.29,.13);
  k.rbox(black,0,3.13,5.94,1.93,2.14,.045,.016);
  for(let j=-8;j<=8;j++)k.box(paintMat("#3b3b36",.65,.2),j*.1,3.14,5.97,.026,1.94,.035);
  k.rbox(body,0,3.14,3.76,2.34,1.84,3.82,.16);
  k.box(black,0,4.07,3.78,.04,.025,3.45);
  for(let i=0;i<12;i++)for(const sd of [-1,1]){
    const z=4.83-i*.15;
    k.box(black,sd*1.18,3.09,z,.034,.75,.055);
    k.rbox(body,sd*1.206,3.09,z-.044,.07,.69,.060,.021);
  }
  for(const sd of [-1,1]){
    // Hood hinge and paired spring-loaded fasteners, visibly separate metal pieces.
    k.rod(nickel,[sd*1.16,3.59,1.99],[sd*1.16,3.59,5.50],.021,8);
    for(const z of [2.24,5.23]){
     k.rbox(black,sd*1.20,2.55,z,.08,.33,.16,.027);
     k.rod(nickel,[sd*1.25,2.41,z],[sd*1.25,2.71,z],.026,8);
    }
  }
  k.cyl(nickel,.11,.12,.16,0,4.47,5.75,"y",12);
  k.rod(black,[-1.57,3.67,5.72],[1.57,3.67,5.72],.062);
  for(const sd of [-1,1]){
    headlamp(k,sd*1.51,3.7,5.72,.37,nickel,.55);
    k.profile(black,fenderShape(zf,r,r+.1,r+.32,.25,Math.PI+.2),1.05,sd*2.4,.045);
    k.profile(black,fenderShape(zr,r,r+.11,r+.30,-.04,Math.PI-.18),1.0,sd*2.4,.045);
    k.box(rubber,sd*2.42,1.27,-.04,1.02,.11,5.25);
  }
  // Squared passenger compartment. Curved roof edges and a canvas roof insert.
  lowerAutomobileProfile(k,"sedan31",body,shp([["M",-5.48,1.75],["L",2.0,1.75],["L",2.0,3.65],["L",1.7,4.13],["L",1.46,5.87],["Q",1.38,6.13,.99,6.16],["L",-3.52,6.16],["Q",-4.55,6.12,-4.67,5.32],["L",-4.94,3.72],["Q",-5.5,3.55,-5.48,1.75]]),4.35,0,.13);
  const trim=paintMat("#292823",.5,.1);
  k.box(trim,0,5.02,1.59,.065,1.52,.07,-.12);
  for(const sd of [-1,1]){
    const x=sd*2.20;
    k.box(trim,x,3.91,-1.38,.045,.065,6.40);
    k.box(trim,x,2.80,-1.15,.035,1.90,.035);
    k.box(trim,x,2.81,1.55,.035,1.88,.035);
    k.rbox(nickel,x+sd*.065,3.98,-.92,.12,.12,.36,.045);
    k.rbox(nickel,x+sd*.04,4.53,1.52,.1,.21,.08,.025);
    k.rbox(nickel,x+sd*.04,2.23,1.52,.1,.21,.08,.025);
  }
  // Plain twin-bar bumpers and rear spare tyre, no broad chrome or tail fins.
  for(const zz of [6.36,-6.10])for(const dy of [0,.27])k.rbox(nickel,0,1.43+dy,zz,4.75,.11,.085,.035);
  k.within(new THREE.Matrix4().makeRotationY(Math.PI/2).setPosition(0,3.15,-5.65),()=>spokedWheel(k,-.015,0,0,r,{...wire,hubLen:.27}));
  k.cyl(F.tail(),.14,.14,.10,-2.1,2.65,-5.34,"z",12);
  plate(k,-5.60,2.30,-1);
  return 13.1;
}

// Two-door sedan of about 1933-1936 (Ford V8 / Chevrolet Master type): raked V-front grille,
// louvred hood, sloped windshield, deep valanced fenders with running boards, bullet
// headlamps on the grille bar, wire wheels with big hubcaps, and the spare on the back.
function sedan34(k, pal) {
  const body = automobilePaint(pal.body, 0.32, 0.28);
  const fm = automobilePaint(pal.fender || pal.body, 0.32, 0.28);
  const r = 1.18;
  const track = 2.3;
  const zf = 4.65;
  const zr = -4.65;
  const wheelPaint = paintMat(pal.wheel || pal.body, 0.4, 0.3);
  const wire = { pneumatic: true, tread: 0.5, spokes: 28, spoke: wheelPaint, rim: wheelPaint, hub: F.chrome(), cap: F.chrome(), hubR: 0.42, hubLen: 0.3, spokeW: 0.03, spokeD: 0.035, phase: 0.05 };
  fourWheels(k, track, zf, zr, (x, z) => spokedWheel(k, x, r, z, r, wire));
  for (const sd of [-1, 1]) k.box(F.black(), sd * 1.25, 1.55, 0, 0.14, 0.3, 11.4);
  // Raked grille and shell; the hood runs back to the cowl.
  k.rbox(body, 0, 3.2, 6.55, 2.5, 2.55, 0.35, 0.16, -0.16);
  k.box(paintMat("#1b1b1b", 0.6, 0.3), 0, 3.15, 6.73, 2.05, 2.15, 0.05, -0.16);
  for (let i = -4; i <= 4; i++) k.box(F.chrome(), i * 0.22, 3.15, 6.76, 0.05, 2.1, 0.06, -0.16);
  k.rbox(body, 0, 3.55, 4.6, 2.55, 1.75, 3.9, 0.3);
  for (let i = 0; i < 4; i++) for (const sd of [-1, 1]) k.box(paintMat("#1c1c1c", 0.6, 0.2), sd * 1.29, 3.75 - i * 0.32, 4.35, 0.02, 0.08, 1.6);
  // Body and cabin in one side profile: sloped windshield, rounded back with a small bustle.
  lowerAutomobileProfile(k,"sedan34",body, shp([["M", -6.3, 1.85], ["L", 2.75, 1.85], ["L", 2.75, 4.35], ["L", 2.45, 4.5], ["L", 1.6, 6.05], ["L", -2.6, 6.15], ["Q", -4.4, 6.1, -5.15, 4.6], ["Q", -6.1, 4.25, -6.45, 3.1], ["L", -6.3, 1.85]]), 4.75, 0, 0.2, 10);
  k.box(F.chrome(), 0, 4.4, -1.6, 4.85, 0.05, 8.6);
  // Valanced fenders (no pontoon yet), running boards, bullet lamps on the grille bar.
  for (const sd of [-1, 1]) {
    const x = sd * 2.45;
    k.profile(fm, shp([["M", zf + 2.05, 1.95], ["Q", zf + 1.9, 3.05, zf + 0.3, 3.15], ["Q", zf - 1.6, 3.1, zf - 2.6, 1.65], ["L", zf - 2.6, 1.4], ["W", zf, r, 1.36, 1.4], ["L", zf + 1.75, 1.6], ["L", zf + 2.05, 1.95]]), 1.0, x, 0.12, 10);
    k.profile(fm, shp([["M", zr + 1.7, 1.45], ["Q", zr + 1.5, 2.95, zr - 0.1, 3.0], ["Q", zr - 1.6, 2.9, zr - 2.0, 1.75], ["L", zr - 2.0, 1.4], ["W", zr, r, 1.36, 1.4], ["L", zr + 1.7, 1.45]]), 0.95, x * 0.99, 0.12, 10);
    k.box(paintMat("#1e1e1e", 0.9, 0), sd * 2.45, 1.4, (zf + zr) / 2 - 0.2, 0.85, 0.08, zf - zr - 4.3);
    k.sphere(F.chrome(), 0.34, sd * 1.5, 4.0, 6.3, 1, 1, 1.45, 10);
    k.cyl(F.lens(), 0.3, 0.3, 0.03, sd * 1.5, 4.0, 6.78, "z", 12);
    k.sphere(F.tail(), 0.12, sd * 2.45, 3.0, zr - 1.7, 1, 1.2, 1, 8);
  }
  k.box(F.chrome(), 0, 4.0, 6.3, 3.0, 0.07, 0.07);
  for (const zz of [7.2, -6.95]) k.rbox(F.chrome(), 0, 1.65, zz, 5.1, 0.35, 0.18, 0.08);
  k.within(new THREE.Matrix4().makeRotationY(Math.PI / 2).setPosition(0, 3.0, -6.6), () => spokedWheel(k, -0.01, 0, 0, r, { ...wire, hubLen: 0.25 }));
  plate(k, -7.05, 2.25, -1);
  return 14.6;
}

// Closed-cab pickup of about 1928-1931 (Ford Model A type): nickel radiator shell, bowl
// headlamps on a tie bar, upright cab, crescent fenders, wire wheels, wooden-floored bed.
function pickupA(k, pal) {
  const body = automobilePaint(pal.body, 0.38, 0.2);
  const fm = paintMat("#141414", 0.4, 0.2);
  const r = 1.18;
  const track = 2.3;
  const zf = 4.3;
  const zr = -4.3;
  const wheelPaint = paintMat("#1b1b1b", 0.45, 0.3);
  const wire = { pneumatic: true, tread: 0.4, spokes: 24, spoke: wheelPaint, rim: wheelPaint, hub: wheelPaint, cap: F.chrome(), hubR: 0.3, hubLen: 0.35, spokeW: 0.035, spokeD: 0.04, phase: 0.1 };
  fourWheels(k, track, zf, zr, (x, z) => spokedWheel(k, x, r, z, r, wire));
  for (const sd of [-1, 1]) k.box(F.black(), sd * 1.3, 1.6, -0.4, 0.14, 0.3, 11.6);
  k.rbox(F.nickel(), 0, 2.95, 5.6, 2.4, 2.05, 0.3, 0.14);
  k.box(paintMat("#24221f", 0.85, 0.2), 0, 2.9, 5.76, 1.95, 1.65, 0.04);
  k.rbox(body, 0, 2.95, 3.75, 2.35, 1.45, 3.4, 0.2);
  for (let i = 0; i < 8; i++) for (const sd of [-1, 1]) k.box(fm, sd * 1.19, 2.95, 4.6 - i * 0.18, 0.02, 0.6, 0.06);
  k.box(F.chrome(), 0, 3.0, 5.95, 2.6, 0.06, 0.06);
  for (const sd of [-1, 1]) {
    k.sphere(F.chrome(), 0.42, sd * 1.15, 3.2, 5.95, 1, 1, 0.75, 12);
    k.cyl(F.lens(), 0.36, 0.36, 0.03, sd * 1.15, 3.2, 6.27, "z", 12);
  }
  // Upright cab with a flat windshield and a short visor.
  const zc0 = 2.05;
  const zc1 = -1.35;
  lowerAutomobileProfile(k,"pickupA",body, shp([["M", zc1, 1.85], ["L", zc0, 1.85], ["L", zc0, 3.65], ["L", zc0 - 0.2, 4.0], ["L", zc0 - 0.35, 6.0], ["L", zc1 + 0.3, 6.05], ["Q", zc1, 6.0, zc1, 5.6], ["L", zc1, 1.85]]), 4.5, 0, 0.12);
  k.box(paintMat("#191919", 0.7, 0.05), 0, 6.08, zc0 - 0.25, 4.4, 0.06, 0.6);
  // Bed: wooden floor, steel sides, tailgate.
  const zb0 = zc1 - 0.25;
  const zb1 = zr - 1.9;
  const bl = zb0 - zb1;
  const zc = (zb0 + zb1) / 2;
  k.box(paintMat("#6a5236", 0.85, 0), 0, 2.55, zc, 3.9, 0.12, bl);
  for (const sd of [-1, 1]) k.box(body, sd * 1.95, 3.15, zc, 0.12, 1.2, bl);
  k.box(body, 0, 3.15, zb0, 4.0, 1.2, 0.12);
  k.box(body, 0, 3.1, zb1, 4.0, 1.1, 0.12);
  for (const sd of [-1, 1]) {
    k.profile(fm, fenderShape(zf, r, r + 0.12, r + 0.28, 0.35, Math.PI + 0.15), 1.0, sd * (track + 0.05), 0.05);
    k.profile(fm, fenderShape(zr, r, r + 0.12, r + 0.28, 0.05, Math.PI - 0.05), 0.95, sd * (track + 0.05), 0.05);
    k.box(paintMat("#222", 0.9, 0), sd * (track + 0.05), 1.3, 0, 1.0, 0.07, zf - zr - 2 * r - 0.5);
    k.rbox(F.tail(), sd * 1.8, 2.6, zb1 - 0.12, 0.2, 0.25, 0.12, 0.04);
  }
  for (const dy of [0, 0.32]) k.box(F.chrome(), 0, 1.45 + dy, 6.4, 5.0, 0.13, 0.07);
  plate(k, zb1 - 0.1, 2.2, -1);
  return 12.9;
}

// Streamlined sedan of about 1936-1948: rounded body, pontoon fenders with lamps, running
// boards, waterfall grille, pressed-steel wheels with hubcaps.
function rounded40s(k, pal) {
  const body = automobilePaint(pal.body, 0.3, 0.3);
  const r = 1.18;
  const track = 2.42;
  const zf = 4.8;
  const zr = -4.9;
  fourWheels(k, track, zf, zr, (x, z) => discWheel(k, x, r, z, r, 0.55, { cap: 0.4, whitewall: pal.whitewall ? 0.82 : 0, rim: automobilePaint(pal.body, 0.35, 0.3) }));
  k.profile(body, shp([["M", -7.55, 1.6], ["W", zr, r, 1.42, 1.6], ["W", zf, r, 1.42, 1.6], ["L", 7.45, 1.6], ["Q", 7.85, 2.6, 7.35, 3.35], ["Q", 6.9, 3.6, 5.0, 3.75], ["L", 2.0, 3.95], ["L", 1.4, 4.0], ["L", -4.6, 4.0], ["Q", -6.6, 3.85, -7.45, 2.9], ["Q", -7.75, 2.3, -7.55, 1.6]]), 4.6, 0, 0.3, 12);
  crownedPanel(k,body,[[1.55,1.93,3.99,.02],[3.55,1.94,3.86,.20],[5.45,1.68,3.74,.22],[6.80,1.24,3.51,.15],[7.34,.70,3.32,.06]]);
  // Pontoon fenders, with headlamps faired into the front pair.
  const fm = automobilePaint(pal.fender || pal.body, 0.3, 0.3);
  for (const sd of [-1, 1]) {
    const x = sd * 2.5;
    k.profile(fm, shp([["M", zf + 2.05, 1.5], ["Q", zf + 2.25, 2.85, zf + 0.5, 3.05], ["Q", zf - 1.3, 3.05, zf - 2.5, 1.75], ["L", zf - 2.5, 1.35], ["W", zf, r, 1.38, 1.35], ["L", zf + 2.05, 1.5]]), 1.15, x, 0.18, 12);
    k.profile(fm, shp([["M", zr + 1.6, 1.4], ["Q", zr + 1.6, 2.8, zr + 0.1, 2.9], ["Q", zr - 1.7, 2.85, zr - 2.25, 1.6], ["L", zr - 2.25, 1.35], ["W", zr, r, 1.38, 1.35], ["L", zr + 1.6, 1.4]]), 1.1, x, 0.18, 12);
    k.sphere(fm, 0.42, sd * 2.25, 2.75, zf + 1.35, 1, 1, 1.5, 10);
    k.cyl(F.chrome(), 0.37, 0.37, 0.05, sd * 2.25, 2.78, zf + 1.95, "z", 12);
    k.cyl(F.lens(), 0.33, 0.33, 0.04, sd * 2.25, 2.78, zf + 1.98, "z", 12);
    k.box(paintMat("#1e1e1e", 0.9, 0), sd * 2.55, 1.3, (zf + zr) / 2 - 0.1, 0.8, 0.08, zf - zr - 4.6);
    k.sphere(F.tail(), 0.14, sd * 2.4, 2.75, zr - 1.4, 1, 1.3, 1, 8);
  }
  // Waterfall grille, bumpers, trim.
  k.rbox(paintMat("#1b1b1b", 0.6, 0.3), 0, 2.4, 7.86, 1.7, 1.5, 0.12, 0.05, -0.3);
  for (let i = -4; i <= 4; i++) k.box(F.chrome(), i * 0.18, 2.4, 7.93, 0.07, 1.5, 0.08, -0.3);
  k.box(F.chrome(), 0, 3.42, 7.0, 0.1, 0.06, 1.0);
  k.rbox(F.chrome(), 0, 1.45, 7.95, 5.6, 0.45, 0.3, 0.14);
  k.rbox(F.chrome(), 0, 1.5, -7.85, 5.6, 0.45, 0.3, 0.14);
  k.box(F.chrome(), 0, 3.05, -6.2, 0.6, 0.08, 0.1);
  plate(k, -7.7, 2.15, -1);
  return 16.2;
}

// Envelope-body sedan of about 1949-1956: slab sides, two-tone roof, skirts, whitewalls.
function fifties(k, pal) {
  const body = automobilePaint(pal.body, 0.28, 0.3);
  const roof = automobilePaint(pal.accent || pal.body, 0.28, 0.3);
  const r = 1.15;
  const track = 2.5;
  const zf = 4.85;
  const zr = -4.75;
  const skirt = pal.skirt;
  fourWheels(k, track, zf, zr, (x, z) => discWheel(k, x, r, z, r, 0.6, { cap: 0.45, whitewall: 0.78, trim: true }));
  const rear = skirt ? [["L", zr - 1.4, 1.45], ["L", zr - 1.3, 1.95], ["L", zr + 1.3, 1.95], ["L", zr + 1.4, 1.45]] : [["W", zr, r, 1.38, 1.45]];
  k.profile(body, shp([["M", -8.45, 1.45], ...rear, ["W", zf, r, 1.38, 1.45], ["L", 8.3, 1.45], ["Q", 8.6, 2.0, 8.45, 2.85], ["Q", 8.2, 3.35, 7.2, 3.4], ["L", 1.8, 3.6], ["L", -5.1, 3.6], ["L", -8.1, 3.45], ["Q", -8.6, 3.3, -8.55, 2.4], ["L", -8.45, 1.45]]), 5.5, 0, 0.3, 12);
  crownedPanel(k,body,[[1.78,2.44,3.60,.03],[3.80,2.49,3.56,.15],[6.20,2.36,3.48,.18],[7.55,1.98,3.37,.12],[8.22,1.26,3.21,.05]]);
  crownedPanel(k,body,[[-8.08,2.18,3.45,.03],[-6.70,2.43,3.55,.10],[-5.07,2.46,3.60,.05]]);
  // Heavy chrome: toothy grille, bumpers with guards, side spear, hood ornament.
  k.rbox(F.chrome(), 0, 2.35, 8.8, 4.6, 0.75, 0.22, 0.1);
  for (let i = -3; i <= 3; i++) k.sphere(F.chrome(), 0.13, i * 0.55, 2.1, 8.95, 1, 1.4, 1, 6);
  k.rbox(F.chrome(), 0, 1.4, 9.0, 6.0, 0.5, 0.35, 0.16);
  k.rbox(F.chrome(), 0, 1.5, -8.95, 6.0, 0.5, 0.35, 0.16);
  for (const sd of [-1, 1]) {
    k.cyl(F.chrome(), 0.4, 0.4, 0.3, sd * 2.25, 2.95, 8.7, "z", 14);
    k.cyl(F.lens(), 0.34, 0.34, 0.05, sd * 2.25, 2.95, 8.86, "z", 14);
    k.rbox(F.tail(), sd * 2.35, 2.7, -8.88, 0.4, 0.7, 0.12, 0.05);
    k.box(F.chrome(), sd * 2.79, 2.6, 0.5, 0.04, 0.08, 10.5);
    k.box(F.chrome(), sd * 0.75, 1.6, 9.2, 0.22, 0.85, 0.2);
  }
  k.box(F.chrome(), 0, 3.5, 7.4, 0.12, 0.12, 1.0);
  plate(k, -8.92, 2.2, -1);
  return 17.2;
}

// Late-1950s finned sedan (about 1957-1962): long, low, wraparound windshield, quad lamps.
function finned(k, pal) {
 const body=automobilePaint(pal.body,.26,.27),accent=automobilePaint(pal.accent||pal.body,.32,.23);
 const chrome=F.chrome(),dark=paintMat("#242522",.64,.18),r=1.1,track=2.55,zf=5,zr=-5.05;
 fourWheels(k,track,zf,zr,(x,z)=>discWheel(k,x,r,z,r,.59,{cap:.58,whitewall:.81,trim:true}));
 // Low full-width passenger body, independently sculpted bonnet and deck.
 // Fins are separate outer-quarter panels, not a raised slab across the trunk.
 k.profile(body,shp([["M",-8.80,1.37],["W",zr,r,1.35,1.37],["W",zf,r,1.35,1.37],
  ["L",8.66,1.37],["Q",8.99,1.82,8.91,2.65],["Q",8.73,2.96,7.70,3.05],
  ["L",2.02,3.20],["L",-5.06,3.20],["Q",-7.6,3.13,-8.78,2.94],["Q",-9.01,2.53,-8.80,1.37]]),5.96,0,.24,16);
 crownedPanel(k,body,[[2.03,2.58,3.19,.03],[3.40,2.70,3.19,.15],[5.25,2.66,3.17,.19],[7.04,2.45,3.12,.20],[8.02,2.0,3.04,.12],[8.65,1.2,2.97,.06]]);
 crownedPanel(k,body,[[-8.67,2.27,2.95,.03],[-7.58,2.53,3.11,.08],[-6.10,2.62,3.18,.10],[-4.90,2.55,3.21,.06]]);
 // Rear fins and wire-edged two-tone insert on each side.
 for(const sd of [-1,1]){
   const x=sd*2.62;
   k.profile(body,shp([["M",-8.80,2.86],["L",-5.52,3.08],["Q",-6.74,3.27,-7.92,3.63],
     ["Q",-8.38,3.75,-8.77,3.88],["L",-8.84,3.16],["L",-8.80,2.86]]),.68,x,.10,12);
   // Long swept rear-quarter brightwork and optional contrasting inset.
   k.profile(accent,shp([["M",-8.54,2.70],["L",-4.4,2.54],["L",-.59,2.45],["L",-4.4,2.91],["L",-8.54,3.04],["L",-8.54,2.70]]),.034,sd*2.997,.011,5);
   for(const [a,b] of [[[-8.54,3.04],[-4.4,2.91]],[[-4.4,2.91],[-.59,2.45]],[[-8.54,2.70],[-.59,2.45]], [[-.59,2.45],[7.87,2.54]]]){
     k.rod(chrome,[sd*3.012,a[1],a[0]],[sd*3.012,b[1],b[0]],.027,8);
   }
   // Single round lamps appropriate for a generic 1957 sedan. The jet-age
   // rear lamps sit in cast housings, below the separate fin crest.
   k.rbox(body,sd*2.26,2.80,8.47,1.03,.70,.89,.27);
   headlamp(k,sd*2.28,2.82,8.78,.41,chrome,.30);
   k.rbox(chrome,sd*2.54,3.14,-8.85,.57,.78,.20,.11);
   k.rbox(F.tail(),sd*2.54,3.20,-8.99,.36,.56,.11,.08);
   k.rbox(F.tail(),sd*2.54,2.62,-8.99,.28,.22,.08,.06);
   for(const dy of [-.12,.03,.18])k.box(paintMat("#7d1d18",.38,.10),sd*2.54,3.20+dy,-9.052,.26,.018,.014);
   // Chrome wheel-opening lip follows geometry rather than drawing an
   // entire bright circle around a wheel.
   for(const [zz,cy] of [[zf,r],[zr,r]])k.ring(chrome,1.38,.025,sd*2.98,cy,zz,"x",28,Math.PI,0);
 }
 // Fine pressed-steel panel shut lines follow the crowned hood and deck;
 // subtle shadow at each seam is geometry, not a floating black stripe.
 const gap=paintMat("#35332f",.76,.25);
 const seam=(z,w,edge,crown)=>{
  const points=[];for(let i=0;i<=24;i++){const f=i/24*2-1;points.push(new THREE.Vector3(w*f,edge+crown*(1-f*f)+.012,z));}
  k.put(gap,new THREE.TubeGeometry(new THREE.CatmullRomCurve3(points),24,.011,5,false));
 };
 seam(3.40,2.70,3.19,.15);seam(-7.58,2.53,3.11,.08);
 for(const sd of [-1,1]){
  const pts=[[2.60,3.20,3.40],[2.56,3.20,5.25],[2.35,3.15,7.04],[1.94,3.07,8.02]].map(([x,y,z])=>new THREE.Vector3(sd*x,y,z));
  k.put(gap,new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts),18,.010,5,false));
  k.rbox(chrome,sd*2.98,2.87,-.36,.075,.09,.27,.035);
  // Real front indicators below the lamp bezels.
  k.rbox(chrome,sd*2.46,2.09,8.89,.46,.16,.10,.045);
  k.rbox(F.lens(),sd*2.46,2.09,8.95,.35,.105,.055,.034);
 }
 // Deep grille opening, horizontal ribs, emblem and hood ornaments.
 k.rbox(chrome,0,2.27,8.96,4.15,.93,.20,.13);
 k.rbox(dark,0,2.27,9.09,3.91,.72,.085,.10);
 for(let j=0;j<7;j++)k.rbox(chrome,0,1.98+j*.083,9.15,3.74,.036,.045,.012);
 for(let j=-7;j<=7;j++)k.box(chrome,j*.24,2.28,9.13,.035,.56,.045);
 k.rbox(chrome,0,3.15,7.66,.09,.08,.92,.04);
 k.rbox(chrome,0,2.77,-8.90,.66,.10,.12,.035);
 formedBumper(k,chrome,dark,9.29,1.46,6.12,1);
 formedBumper(k,chrome,dark,-9.13,1.48,6.12,-1);
 plate(k,-9.24,2.09,-1);
 return 18.3;
}

// Flat-sided 1960s-1970s sedan: crisp slab body, formal roof, full-width grille.
function sixties(k, pal) {
  const body = automobilePaint(pal.body, 0.26, 0.32);
  const roof = automobilePaint(pal.accent || pal.body, pal.accent ? 0.7 : 0.26, pal.accent ? 0.05 : 0.32);
  const r = 1.12;
  const track = 2.6;
  const zf = 5.15;
  const zr = -4.95;
  fourWheels(k, track, zf, zr, (x, z) => discWheel(k, x, r, z, r, 0.65, { cap: 0.55, whitewall: pal.whitewall ? 0.84 : 0, trim: true }));
  k.profile(body, shp([["M", -8.9, 1.3], ["W", zr, r, 1.3, 1.3], ["W", zf, r, 1.3, 1.3], ["L", 8.9, 1.3], ["L", 9.0, 3.0], ["L", 2.1, 3.15], ["L", -8.85, 3.15], ["L", -8.95, 2.9], ["L", -8.9, 1.3]]), 6.3, 0, 0.12, 8);
  crownedPanel(k,body,[[2.12,2.73,3.15,.02],[4.15,2.81,3.13,.09],[6.70,2.70,3.06,.10],[8.95,2.65,3.0,.035]]);
  crownedPanel(k,body,[[-8.85,2.82,3.15,.025],[-6.50,2.86,3.16,.10],[-4.30,2.74,3.16,.03]]);
  for (const sd of [-1, 1]) {
    k.box(F.chrome(), sd * 3.17, 2.2, 0, 0.04, 0.12, 17.3);
    k.box(F.tail(), sd * 2.0, 2.45, -9.17, 1.9, 0.45, 0.1);
    for (const dx of [0.65, 1.35]) {
      k.cyl(F.chrome(), 0.28, 0.28, 0.12, sd * (1.4 + dx * 0.75), 2.45, 9.2, "z", 12);
      k.cyl(F.lens(), 0.24, 0.24, 0.04, sd * (1.4 + dx * 0.75), 2.45, 9.27, "z", 12);
    }
  }
  k.box(F.chrome(), 0, 2.45, 9.17, 6.2, 0.9, 0.08);
  for (let i = -7; i <= 7; i++) k.box(paintMat("#1a1a1a", 0.6, 0.4), i * 0.3, 2.45, 9.22, 0.06, 0.7, 0.04);
  k.rbox(F.chrome(), 0, 1.45, 9.3, 6.4, 0.42, 0.25, 0.08);
  k.rbox(F.chrome(), 0, 1.5, -9.3, 6.4, 0.45, 0.25, 0.08);
  plate(k, -9.4, 2.0, -1);
  return 18.2;
}

// Pickup trucks. "early": a 1930s-1950s stepside with separate fenders and a narrow bed;
// "late": a 1957-1979 fleetside with the bed sides flush with the cab.
function pickup(k, pal, late) {
  const body = automobilePaint(pal.body, 0.35, 0.25);
  const r = late ? 1.2 : 1.25;
  const track = late ? 2.6 : 2.4;
  const zf = late ? 5.4 : 5.0;
  const zr = late ? -5.0 : -4.6;
  const wheelPaint = paintMat(late ? "#cfd2d4" : pal.body, 0.4, 0.4);
  fourWheels(k, track, zf, zr, (x, z) => discWheel(k, x, r, z, r, 0.62, { cap: late ? 0.35 : 0.3, rim: wheelPaint }));
  const zCabF = late ? 1.8 : 2.0;
  const zCabR = late ? -1.6 : -1.3;
  if (!late) {
    // Hood and grille, separate cab, pontoon front fenders, running boards.
    k.rbox(body, 0, 3.15, (zCabF + 7.3) / 2, 2.9, 1.7, 7.3 - zCabF, 0.35);
    for (let i = -3; i <= 3; i++) k.box(F.chrome(), i * 0.3, 3.0, 7.32, 0.1, 1.3, 0.06);
    lowerAutomobileProfile(k,"pickup40s",body, shp([["M", zCabR, 1.75], ["L", zCabF, 1.75], ["L", zCabF, 4.1], ["L", zCabF - 0.55, 6.1], ["Q", zCabF - 1.2, 6.35, zCabR + 0.4, 6.3], ["Q", zCabR, 6.2, zCabR, 5.5], ["L", zCabR, 1.75]]), 4.7, 0, 0.22, 10);
    const fm = paintMat(pal.fender || "#161616", 0.35, 0.25);
    for (const sd of [-1, 1]) {
      k.profile(fm, shp([["M", zf + 1.9, 1.6], ["Q", zf + 2.0, 3.0, zf + 0.4, 3.2], ["Q", zf - 1.2, 3.2, zf - 2.4, 1.6], ["L", zf - 2.4, 1.4], ["W", zf, r, 1.42, 1.4], ["L", zf + 1.9, 1.6]]), 1.0, sd * 2.5, 0.16, 10);
      k.sphere(F.chrome(), 0.38, sd * 1.75, 3.65, 6.8, 1, 1, 1.2, 10);
      k.cyl(F.lens(), 0.32, 0.32, 0.04, sd * 1.75, 3.65, 7.24, "z", 12);
      k.box(paintMat("#1d1d1d", 0.9, 0), sd * 2.55, 1.45, zCabR + 0.55, 0.8, 0.08, 2 * (zf - 2.4 - zCabR - 0.55) > 0 ? zf - 2.4 - zCabR + 0.6 : 1);
      // Rear fenders stand outside the narrow bed.
      k.profile(fm, shp([["M", zr + 1.7, 1.55], ["Q", zr + 1.6, 3.1, zr, 3.15], ["Q", zr - 1.6, 3.1, zr - 1.7, 1.55], ["L", zr - 1.7, 1.4], ["W", zr, r, 1.42, 1.4], ["L", zr + 1.7, 1.55]]), 0.95, sd * 2.45, 0.14, 10);
      k.rbox(F.tail(), sd * 2.3, 3.0, zr - 1.6, 0.2, 0.3, 0.15, 0.05);
    }
    // Bed: floor, flareboard sides, headboard and tailgate.
    const zb0 = zCabR - 0.3;
    const zb1 = zr - 2.3;
    const bl = zb0 - zb1;
    const zc = (zb0 + zb1) / 2;
    k.box(paintMat("#5c4732", 0.85, 0), 0, 2.6, zc, 3.9, 0.12, bl);
    for (const sd of [-1, 1]) k.box(body, sd * 1.95, 3.25, zc, 0.12, 1.35, bl);
    k.box(body, 0, 3.25, zb0, 4.0, 1.35, 0.12);
    k.box(body, 0, 3.2, zb1, 4.0, 1.25, 0.12);
    for (const sd of [-1, 1]) k.box(F.iron(), sd * 1.5, 2.2, zc, 0.15, 0.25, bl);
    k.rbox(F.chrome(), 0, 1.6, 7.55, 5.6, 0.4, 0.25, 0.1);
    plate(k, zb1 - 0.08, 2.6, -1);
    return 15.6;
  }
  // Fleetside: one slab from bumper to tailgate, with a cutaway for the open bed.
  const zEnd = zr - 3.0;
  k.profile(body, shp([["M", zEnd, 1.6], ["W", zr, r, 1.42, 1.6], ["W", zf, r, 1.42, 1.6], ["L", 8.45, 1.6], ["L", 8.55, 3.6], ["L", zCabF, 3.85], ["L", zCabF, 3.85], ["L", zCabR, 3.85], ["L", zEnd, 3.85], ["L", zEnd, 1.6]]), 6.0, 0, 0.1, 8);
  k.box(paintMat("#3e3a35", 0.9, 0), 0, 3.82, (zCabR - 0.2 + zEnd + 0.2) / 2, 5.5, 0.08, zCabR - zEnd - 0.6);
  k.box(paintMat("#d7d7d2", 0.4, 0.2), 0, 2.75, 8.7, 5.8, 0.95, 0.06);
  for (const sd of [-1, 1]) {
    k.cyl(F.lens(), 0.32, 0.32, 0.05, sd * 2.25, 2.75, 8.74, "z", 12);
    k.box(F.tail(), sd * 2.9, 3.2, zEnd - 0.13, 0.2, 0.55, 0.06);
    k.box(F.chrome(), sd * 3.02, 3.0, 1.0, 0.04, 0.09, 14.5);
  }
  k.rbox(F.chrome(), 0, 1.6, 8.85, 6.1, 0.45, 0.25, 0.08);
  k.rbox(F.chrome(), 0, 1.6, zEnd - 0.25, 6.1, 0.4, 0.22, 0.08);
  plate(k, zEnd - 0.14, 2.5, -1);
  return 17.0;
}

// A generic late-1970s/1980s sedan for slider years past 1980.
function modernCar(k, pal) {
  const body = automobilePaint(pal.body, 0.3, 0.35);
  const r = 1.05;
  const track = 2.5;
  const zf = 4.6;
  const zr = -4.6;
  fourWheels(k, track, zf, zr, (x, z) => discWheel(k, x, r, z, r, 0.62, { cap: 0.62, rim: paintMat("#b8bcc0", 0.35, 0.6) }));
  k.profile(body, shp([["M", -7.8, 1.3], ["W", zr, r, 1.25, 1.3], ["W", zf, r, 1.25, 1.3], ["L", 7.7, 1.3], ["L", 7.8, 2.85], ["L", 2.2, 3.05], ["L", -7.7, 3.1], ["L", -7.85, 2.85], ["L", -7.8, 1.3]]), 5.6, 0, 0.18, 8);
  k.box(paintMat("#2a2b2c", 0.7, 0.1), 0, 1.5, 8.0, 5.8, 0.5, 0.3);
  k.box(paintMat("#2a2b2c", 0.7, 0.1), 0, 1.5, -8.0, 5.8, 0.5, 0.3);
  k.box(paintMat("#1b1b1b", 0.6, 0.3), 0, 2.35, 8.0, 3.6, 0.5, 0.06);
  for (const sd of [-1, 1]) {
    k.box(F.lens(), sd * 2.25, 2.35, 8.0, 1.0, 0.4, 0.06);
    k.box(F.tail(), sd * 2.1, 2.45, -8.03, 1.3, 0.45, 0.06);
  }
  plate(k, -8.08, 2.0, -1);
  return 15.6;
}

// Which models stand at the curb in a given year (estimates; see SOURCES.md). A fleet lists
// models with weights; slots walk the list so each street gets a plausible mix of old and new.
// Cars stayed in use for years after they were built, so each band keeps some older models.
const FLEETS = [
  [1905, [["runabout", 3], ["touring", 2]]],
  // Model T on sale from October 1908 (brass radiator through the 1916 model year).
  [1909, [["touring", 3], ["runabout", 1], ["teeBrass", 2]]],
  [1915, [["teeBrass", 5], ["touring", 2]]],
  // Black radiator shell and curved cowl from the 1917 model year.
  [1917, [["tee", 5], ["teeBrass", 2], ["touring", 1]]],
  [1925, [["sedan20s", 3], ["tee", 2]]],
  // Model A on sale from December 1927; Model T production ended in May 1927.
  [1928, [["sedan20s", 4], ["tee", 3], ["pickupA", 2]]],
  [1930, [["sedan31", 5], ["sedan20s", 2], ["tee", 1], ["pickupA", 2]]],
  [1933, [["sedan34", 4], ["sedan31", 3], ["pickupA", 2], ["tee", 1]]],
  [1937, [["rounded", 4], ["sedan34", 4], ["sedan20s", 2], ["pickup40s", 2], ["pickupA", 1]]],
  // No new civilian cars were built from February 1942 to 1945; older cars stayed in use.
  [1942, [["rounded", 6], ["sedan34", 2], ["pickup40s", 2], ["sedan20s", 1]]],
  [1949, [["fifties", 5], ["rounded", 3], ["pickup40s", 2]]],
  [1957, [["finned", 4], ["fifties", 3], ["pickup60s", 2], ["rounded", 1]]],
  [1963, [["sixties", 5], ["pickup60s", 3], ["finned", 2]]],
  [1980, [["modern", 3], ["pickup60s", 1]]],
];

function fleetFor(year) {
  let pick = null;
  for (const f of FLEETS) if (year >= f[0]) pick = f;
  return pick;
}

// How many cars stand at the downtown curbs (estimate; the town had about 25 autos in 1908
// and 35 assessed in 1912; national registrations rose from about 0.5 million in 1910 to
// 8 million in 1920 and 23 million in 1930).
export function carCount(year) {
  if (year < 1905) return 0;
  if (year < 1909) return 2;
  if (year < 1915) return 3;
  if (year < 1920) return 5;
  if (year < 1928) return 8;
  if (year < 1935) return 14;
  if (year < 1950) return 20;
  if (year < 1980) return 16;
  return 12;
}

// The fleet band (for remounting the town when the slider crosses a change).
export function carBand(year) {
  const f = fleetFor(year);
  return `${f ? `c${f[0]}` : "c0"}n${carCount(year)}`;
}

// Horse-drawn rigs and saddle horses on Main by year (estimates; SOURCES.md). The data has
// three wagon spots and two saddle-horse spots; this lists which of them stay. Horses outnumber
// cars into the 1910s, cars outnumber them in the 1920s, and by about 1937 only an occasional
// farm wagon still comes to town (tractors and trucks took over farm hauling through the 1930s).
// From 1940 there are no horses or wagons of any kind (Mark, Nov 2026: horses gone by 1940).
export function horseMixFor(year) {
  if (year < 1915) return { wagons: [0, 1, 2], horses: [0, 1] };
  if (year < 1925) return { wagons: [0, 2], horses: [1] };
  if (year < 1937) return { wagons: [0], horses: [1] };
  // 1937–1939: one farm wagon only (estimate). Farm horses were still in use in the late
  // 1930s, but Mark asked that none appear from the 1940 stop on.
  if (year < 1940) return { wagons: [2], horses: [] };
  return { wagons: [], horses: [] };
}

const STYLE_INTRODUCED = Object.freeze({
  runabout:1905,touring:1905,teeBrass:1909,tee:1917,sedan20s:1925,
  pickupA:1928,sedan31:1930,sedan34:1933,rounded:1937,pickup40s:1937,
  fifties:1949,finned:1957,pickup60s:1957,sixties:1963,modern:1980
});
export function isStyleAvailable(style,year) {
  return Object.hasOwn(STYLE_INTRODUCED,style)&& Number.isFinite(year)&&year>=STYLE_INTRODUCED[style];
}
export function styleForSlot(year, slot) {
  const f = fleetFor(year);
  if (!f) return null;
  const list = [];
  for (const [name, w] of f[1]) if(isStyleAvailable(name,year)) for (let i = 0; i < w; i++) list.push(name);
  if(!list.length)return null;
  // A golden-ratio walk spreads each model along the street instead of bunching them.
  const t = (slot * 0.6180339887 + 0.13) % 1;
  return list[Math.floor(t * list.length)];
}

const PALETTES = {
  runabout: [{ body: "#2f2018" }, { body: "#1e2b22", accent: "#b39a4f" }, { body: "#5e1f1a" }],
  touring: [{ body: "#2a3a2c" }, { body: "#5a1d1a" }, { body: "#1b2333" }, { body: "#3b2a22" }],
  tee: [{ body: "#141414" }],
  teeBrass: [{ body: "#141414" }, { body: "#1f2a22" }, { body: "#22293a" }],
  sedan34: [
    { body: "#161616" },
    { body: "#26324a", wheel: "#1b1b1b" },
    { body: "#4a2522", wheel: "#1b1b1b" },
    { body: "#2c3b2f", wheel: "#1b1b1b" },
    { body: "#5d6166", fender: "#1b1b1b", wheel: "#1b1b1b" },
  ],
  pickupA: [{ body: "#1a1a1a" }, { body: "#2d3a2c" }, { body: "#3a3f47" }],
  sedan31: [{body:"#252923",wheel:"#222321"},{body:"#353b49",wheel:"#292b29"},{body:"#47332c",wheel:"#302726"},{body:"#242424"}],
  sedan20s: [
    { body: "#2d3a4a", wheel: "#1b1b1b" },
    { body: "#5b5446", wheel: "#1b1b1b" },
    { body: "#151515", wheel: "#1b1b1b" },
    { body: "#3d4a3a", wheel: "#9a2c22" },
    { body: "#55606b", wheel: "#1b1b1b" },
  ],
  rounded: [
    { body: "#1a1a1b" },
    { body: "#2f3c33" },
    { body: "#4b4f55" },
    { body: "#5a2c27" },
    { body: "#263347", whitewall: true },
    { body: "#7a715f" },
  ],
  fifties: [
    { body: "#2e4b3d", accent: "#e4dfcf", skirt: true },
    { body: "#1c1c1e" },
    { body: "#7f9aa8", accent: "#ece7da" },
    { body: "#6a2a28", accent: "#e8e2d2", skirt: true },
    { body: "#c9bfa3" },
    { body: "#3b4b5e" },
  ],
  finned: [
    { body: "#86b1ad", accent: "#efece3" },
    { body: "#e9e4d6" },
    { body: "#8c1f22", accent: "#efece3" },
    { body: "#2a3550" },
    { body: "#d9c27e", accent: "#efece3" },
  ],
  sixties: [
    { body: "#e9e5da" },
    { body: "#6b1f1f", accent: "#1b1b1b" },
    { body: "#36506e" },
    { body: "#2f4a3a", whitewall: true },
    { body: "#c7b98e", accent: "#6b5a3a" },
    { body: "#1d1e20" },
    { body: "#8a5a2a" },
  ],
  pickup40s: [{ body: "#2b3d2b" }, { body: "#3a3f47" }, { body: "#5b2420" }, { body: "#1b1b1b" }],
  pickup60s: [{ body: "#2e5a7a" }, { body: "#c3c0b2" }, { body: "#6d2620" }, { body: "#4f6b3e" }, { body: "#d9cfae" }],
  modern: [{ body: "#b9bcbf" }, { body: "#efefec" }, { body: "#7a1d1f" }, { body: "#2a3b5c" }, { body: "#3c3e40" }],
};

export function paletteFor(style, slot) {
  const list = PALETTES[style] || PALETTES.modern;
  return list[(slot * 7 + 3) % list.length];
}

// Build a car of the given style into a Kit (positioned by the kit's base). Returns length.
export function buildCarInto(k, style, pal) {
  const length=buildBodyInto(k,style,pal);addCabin(k,style,pal,paintMat,automobilePaint);return length;
}
function buildBodyInto(k,style,pal){
  switch (style) {
    case "runabout":
      return brassCar(k, "runabout", pal);
    case "touring":
      return brassCar(k, "touring", pal);
    case "tee":
      return modelT(k, pal);
    case "teeBrass":
      return modelT(k, pal, true);
    case "sedan34":
      return sedan34(k, pal);
    case "pickupA":
      return pickupA(k, pal);
    case "sedan20s":
      return sedan20s(k, pal);
    case "sedan31":
      return sedan31(k,pal);
    case "rounded":
      return rounded40s(k, pal);
    case "fifties":
      return fifties(k, pal);
    case "finned":
      return finned(k, pal);
    case "sixties":
      return sixties(k, pal);
    case "pickup40s":
      return pickup(k, pal, false);
    case "pickup60s":
      return pickup(k, pal, true);
    case "modern":
      return modernCar(k, pal);
    default:
      throw new Error("Unknown car style: "+style);
  }
}

export const CAR_LENGTH = {
  runabout: 10.4,
  touring: 12.6,
  tee: 11.1,
  teeBrass: 11.1,
  sedan34: 14.6,
  pickupA: 12.9,
  sedan20s: 13.1,
  sedan31: 13.1,
  rounded: 16.2,
  fifties: 17.2,
  finned: 18.3,
  sixties: 18.2,
  pickup40s: 15.6,
  pickup60s: 17.0,
  modern: 15.6,
};

// ---------------------------------------------------------------- street lamps
// Kerosene lanterns on wooden posts until the electric light works (1893 Sanborn); single-globe
// cast-iron curb posts after; five-globe cluster posts on Main from the 1915 curb-light
// petition; new downtown lights in 1949 (type estimated: bracket lights on wooden utility
// poles); cobra-head lights on steel davit poles from about 1960 (estimate).
export function lampStyleFor(year) {
  if (year < 1893) return "kerosene";
  if (year < 1915) return "globe";
  if (year < 1949) return "cluster";
  if (year < 1960) return "utility";
  return "cobra";
}

const globeMat = () => paintMat("#f3efe2", 0.3, 0.05, { emissive: "#fff3d6", emissiveIntensity: 0.35 });
const lanternGlass = () => paintMat("#e9dfb8", 0.15, 0.2, { emissive: "#ffe6a8", emissiveIntensity: 0.25 });

// One lamp at the origin, its arm (if any) reaching toward +z (the street).
function lampTemplate(style, main) {
  const k = new Kit();
  if (style === "kerosene") {
    const wood = paintMat("#3b3a2c", 0.8, 0);
    k.box(wood, 0, 4.25, 0, 0.36, 8.5, 0.36);
    k.place(wood, new THREE.ConeGeometry(0.3, 0.4, 4), 0, 8.6, 0, 0, Math.PI / 4);
    k.box(wood, 0, 7.6, 0, 1.7, 0.12, 0.14);
    // Four-sided lantern with a pyramid hood and vent.
    const iron = paintMat("#222220", 0.55, 0.4);
    k.box(iron, 0, 8.85, 0, 0.6, 0.1, 0.6);
    k.box(lanternGlass(), 0, 9.35, 0, 0.62, 0.9, 0.62);
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) k.box(iron, sx * 0.33, 9.35, sz * 0.33, 0.05, 0.95, 0.05);
    k.place(iron, new THREE.ConeGeometry(0.58, 0.45, 4), 0, 10.02, 0, 0, Math.PI / 4);
    k.cyl(iron, 0.07, 0.1, 0.25, 0, 10.35, 0, "y", 6);
    k.sphere(iron, 0.08, 0, 10.5, 0, 1, 1, 1, 6);
    return k;
  }
  const castIron = paintMat("#1f2421", 0.5, 0.45);
  if (style === "globe" || (style === "cluster" && !main)) {
    // Cast-iron curb post: stepped base, fluted shaft, collar, single globe (1907 photo).
    k.cyl(castIron, 0.62, 0.75, 0.55, 0, 0.28, 0, "y", 10);
    k.cyl(castIron, 0.42, 0.6, 1.3, 0, 1.2, 0, "y", 10);
    k.cyl(castIron, 0.2, 0.28, 7.6, 0, 5.6, 0, "y", 10);
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * TAU;
      k.box(castIron, Math.cos(a) * 0.24, 5.6, Math.sin(a) * 0.24, 0.06, 7.2, 0.06, 0, -a);
    }
    k.cyl(castIron, 0.32, 0.22, 0.5, 0, 9.6, 0, "y", 10);
    k.cyl(castIron, 0.28, 0.32, 0.3, 0, 10.0, 0, "y", 10);
    k.sphere(globeMat(), 0.72, 0, 10.75, 0, 1, 1.05, 1, 14);
    k.cyl(castIron, 0.12, 0.2, 0.2, 0, 11.55, 0, "y", 8);
    return k;
  }
  if (style === "cluster") {
    // Ornamental boulevard post: four globes on scrolled arms round a taller centre globe.
    k.cyl(castIron, 0.8, 0.95, 0.6, 0, 0.3, 0, "y", 12);
    k.cyl(castIron, 0.5, 0.75, 1.6, 0, 1.4, 0, "y", 12);
    k.cyl(castIron, 0.24, 0.34, 8.6, 0, 6.5, 0, "y", 10);
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * TAU;
      k.box(castIron, Math.cos(a) * 0.29, 6.4, Math.sin(a) * 0.29, 0.06, 8.0, 0.06, 0, -a);
    }
    k.cyl(castIron, 0.4, 0.28, 0.6, 0, 11.0, 0, "y", 10);
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * TAU + Math.PI / 4;
      const ax = Math.cos(a) * 1.25;
      const az = Math.sin(a) * 1.25;
      k.rod(castIron, [0, 11.0, 0], [ax * 0.7, 11.35, az * 0.7], 0.07, 5);
      k.rod(castIron, [ax * 0.7, 11.35, az * 0.7], [ax, 11.1, az], 0.07, 5);
      k.cyl(castIron, 0.12, 0.2, 0.3, ax, 11.2, az, "y", 8);
      k.sphere(globeMat(), 0.5, ax, 11.75, az, 1, 1.1, 1, 12);
      k.place(castIron, new THREE.TorusGeometry(0.45, 0.05, 4, 10, Math.PI), ax * 0.85, 11.0, az * 0.85, 0, -a, Math.PI);
    }
    k.cyl(castIron, 0.16, 0.25, 1.2, 0, 11.8, 0, "y", 8);
    k.sphere(globeMat(), 0.62, 0, 12.85, 0, 1, 1.15, 1, 14);
    k.cyl(castIron, 0.1, 0.18, 0.25, 0, 13.6, 0, "y", 8);
    return k;
  }
  if (style === "utility") {
    // Wooden utility pole with crossarm, bracket arm and a radial-wave reflector.
    const pole = paintMat("#4a3b2c", 0.9, 0);
    const steel = paintMat("#3c4144", 0.5, 0.5);
    k.cyl(pole, 0.36, 0.5, 30, 0, 15, 0, "y", 10);
    k.box(pole, 0, 28.5, 0, 6.5, 0.35, 0.4, 0, Math.PI / 2);
    for (const dz of [-2.8, -1.2, 1.2, 2.8]) k.cyl(paintMat("#5a7a68", 0.3, 0.1), 0.12, 0.14, 0.4, 0, 28.9, dz, "y", 6);
    k.rod(steel, [0, 21.5, 0.35], [0, 22.2, 5.5], 0.08, 6);
    k.rod(steel, [0, 19.6, 0.35], [0, 22.0, 3.2], 0.06, 5);
    k.cyl(steel, 0.2, 0.2, 0.5, 0, 21.95, 5.6, "y", 8);
    // Fluted reflector dish and the bulb under it.
    const dish = new THREE.ConeGeometry(1.4, 0.65, 16, 1, false);
    k.place(paintMat("#e9e7df", 0.35, 0.3), dish, 0, 21.4, 5.6);
    k.ring(steel, 1.4, 0.05, 0, 21.08, 5.6, "y", 18);
    k.sphere(globeMat(), 0.32, 0, 21.05, 5.6, 1, 1.2, 1, 10);
    k.box(steel, 0, 12, -0.4, 0.4, 0.9, 0.12);
    return k;
  }
  // Cobra-head on a tapered galvanised davit pole.
  const galv = paintMat("#a9aeb0", 0.45, 0.6);
  k.cyl(galv, 0.75, 0.85, 1.4, 0, 0.7, 0, "y", 12);
  k.cyl(galv, 0.22, 0.42, 26, 0, 14.4, 0, "y", 10);
  // Quarter-round davit arm from the pole top out over the street.
  const arm = new THREE.TorusGeometry(3.2, 0.14, 6, 14, Math.PI / 2);
  arm.rotateZ(Math.PI / 2);
  arm.rotateY(-Math.PI / 2);
  k.place(galv, arm, 0, 27.4, 3.2);
  k.cyl(galv, 0.14, 0.14, 4.6, 0, 30.6, 5.4, "z", 8);
  k.sphere(galv, 0.75, 0, 30.4, 8.3, 0.75, 0.42, 1.4, 12);
  k.box(globeMat(), 0, 30.05, 8.4, 0.9, 0.12, 1.6);
  return k;
}

// Instanced street lamps. spots: { x, z, face: [fx, fz] (toward the street), main }.
export function addStreetLamps(scene, spots, year) {
  if (!spots.length) return;
  const style = lampStyleFor(year);
  const groups = new Map();
  for (const s of spots) {
    const key = style === "cluster" && s.main ? "main" : "plain";
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(s);
  }
  const dummy = new THREE.Object3D();
  for (const [key, list] of groups) {
    const kit = lampTemplate(style, key === "main");
    for (const [mat, geo] of kit.merged()) {
      const mesh = new THREE.InstancedMesh(geo, mat, list.length);
      list.forEach((s, i) => {
        dummy.position.set(s.x, 0, s.z);
        dummy.rotation.set(0, Math.atan2(s.face?.[0] ?? 0, s.face?.[1] ?? 1), 0);
        dummy.updateMatrix();
        mesh.setMatrixAt(i, dummy.matrix);
      });
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      scene.add(mesh);
    }
  }
}

// ---------------------------------------------------------------- railroad
// Rolling stock is built along +z, centred, ground at y = 0, rails 4 ft 8.5 in apart with the
// rail tops at y = 0.88 (as the track is drawn). Eras by year (estimates; SOURCES.md):
//   early (to 1879): 4-4-0 with balloon stack, short wood cars, link-and-pin couplers
//   wood (1880-1899): 4-4-0 with straight stack, 34 ft wood boxcars with truss rods
//   transition (1900-1914): 4-6-0, 36 ft cars, arch-bar trucks, wood cabooses
//   steel (1915-1949): 2-8-2 Mikado, 40 ft steel boxcars, steel hoppers and tank cars
//   diesel (1950 on): streamlined E-unit on the passenger train; steel freight
export function railEraFor(year) {
  if (year < 1856) return "none";
  if (year < 1880) return "early";
  if (year < 1900) return "wood";
  if (year < 1915) return "transition";
  if (year < 1950) return "steel";
  return "diesel";
}

const RT = 0.88;
const RX = 2.35;
// Distinct railroad colours: freight-car red/brown, reefer yellow, black hoppers and tanks.
const RC = {
  boxWood: "#8b3b2a",
  boxSteel: "#6b2b20",
  reefer: "#d8c9a2",
  hopper: "#232220",
  tank: "#121212",
  tankSilver: "#b8bdbf",
  caboose: "#b0301f",
  flat: "#6a4a32",
  coachWood: "#4a2e1f",
  coachGreen: "#2c3a2b",
  stainless: "#c7ccd1",
  loco: "#262a2a",
  locoRussia: "#4a5357",
  cabWood: "#6b2a1c",
  diesel: "#b9bfc4",
  dieselRed: "#a8261d",
};
const rmat = (c, rough = 0.7, metal = 0.25) => paintMat(c, rough, metal);
const steelDark = () => rmat("#1e1f1f", 0.6, 0.5);
const wheelSteel = () => rmat("#2c2b29", 0.5, 0.7);

function railWheel(k,z,r,draw){
  if(!k.railRig){draw(k);return;}
  const pivot=new THREE.Group(),local=new Kit(new THREE.Matrix4().makeTranslation(0,-RT-r,-z));
  draw(local);local.addTo(pivot);pivot.position.set(0,RT+r,z);pivot.name="rail-wheelset";
  k.railRig.parent.add(pivot);k.railRig.wheels.push({pivot,r});
}
function railWheelset(k, z, r) {
  railWheel(k,z,r,k=>{
  const y = RT + r;
  for (const sd of [-1, 1]) {
    k.cyl(wheelSteel(), r, r, 0.42, sd * RX, y, z, "x", 16);
    k.cyl(wheelSteel(), r + 0.1, r + 0.1, 0.08, sd * (RX - 0.25), y, z, "x", 16);
  }
  k.cyl(wheelSteel(), 0.2, 0.2, RX * 2 + 0.8, 0, y, z, "x", 6);
  for(const sd of [-1,1]){
   k.cyl(steelDark(),r*.46,r*.46,.08,sd*(RX+.23),y,z,"x",20);
   k.cyl(wheelSteel(),r*.19,r*.19,.16,sd*(RX+.31),y,z,"x",12);
   k.ring(rmat("#76716a",.48,.65),r*.87,.024,sd*(RX+.215),y,z,"x",24);
  }
  });
}

function freightTruck(k, zc, cast) {
  const r = 1.375;
  const y = RT + r;
  const iron = steelDark();
  for (const dz of [-2.75, 2.75]) railWheelset(k, zc + dz, r);
  for (const sd of [-1, 1]) {
    const x = sd * (RX + 0.6);
    if (cast) {
      k.box(iron, x, y + 0.15, zc, 0.35, 0.9, 6.4);
      k.box(iron, x, y - 0.35, zc, 0.3, 0.5, 3.0);
      for (const dz of [-2.75, 2.75]) k.box(iron, x + sd * 0.1, y, zc + dz, 0.45, 0.6, 0.8);
      for (const dz of [-0.6, 0, 0.6]) k.cyl(iron, 0.17, 0.17, 0.75, x, y - 0.1, zc + dz, "y", 6);
    } else {
      // Arch-bar: top arch, bottom tie bar, column bolts, journal boxes.
      k.strut(iron, x, zc - 3.2, y + 0.45, zc - 1.4, y + 0.85, 0.22, 0.12);
      k.box(iron, x, y + 0.85, zc, 0.22, 0.12, 2.8);
      k.strut(iron, x, zc + 1.4, y + 0.85, zc + 3.2, y + 0.45, 0.22, 0.12);
      k.box(iron, x, y - 0.25, zc, 0.22, 0.12, 6.4);
      k.box(iron, x, y + 0.3, zc, 0.22, 0.1, 6.4);
      for (const dz of [-2.75, 2.75]) k.box(iron, x + sd * 0.08, y + 0.1, zc + dz, 0.45, 0.65, 0.8);
      for (const dz of [-1.0, 1.0]) k.box(iron, x, y + 0.3, zc + dz, 0.25, 1.1, 0.12);
    }
  }
  k.box(iron, 0, y + 0.55, zc, RX * 2 + 1.0, 0.6, 1.0);
}

function coupler(k, z, dir, linkPin) {
  const iron = steelDark();
  const y = RT + 2.9;
  k.box(iron, 0, y, z + dir * 0.6, 0.55, 0.5, 1.2);
  if (linkPin) k.box(iron, 0, y, z + dir * 1.25, 0.12, 0.12, 0.7);
  else k.box(iron, 0, y, z + dir * 1.25, 0.8, 0.6, 0.35);
  // Uncoupling lever and air hose (not on link-and-pin cars).
  if (!linkPin) {
    k.box(iron, 1.8, y + 0.5, z + dir * 0.15, 3.6, 0.06, 0.06);
    k.rod(rmat("#141414", 0.9, 0), [0.6, y - 0.4, z + dir * 0.6], [0.6, y - 1.2, z + dir * 1.2], 0.08, 5);
  }
}

function ladder(k, x, z, y0, y1, side) {
  const iron = steelDark();
  for (let y = y0; y <= y1; y += 1.1) k.box(iron, x + side * 0.12, y, z, 0.05, 0.05, 1.5);
}

function brakeWheel(k, z, y, dir) {
  const iron = steelDark();
  k.ring(iron, 0.75, 0.05, 0, y, z + dir * 0.35, "z", 14);
  k.cyl(iron, 0.05, 0.05, 2.2, 0, y - 1.0, z + dir * 0.35, "y", 5);
}

// Boxcar: 34 ft wood with truss rods (wood/early), 36 ft single-sheathed (transition),
// 40 ft steel with outside posts (steel/diesel).
function boxcar(k, era, kind = "box") {
  const early = era === "early" || era === "wood";
  const steel = era === "steel" || era === "diesel";
  const L = early ? (era === "early" ? 28 : 34) : steel ? 40.5 : 36;
  const W = steel ? 9.6 : 8.9;
  const top = steel ? 13.6 : early ? 11.6 : 12.4;
  const fy = 4.55;
  const reefer = kind === "reefer";
  const body = rmat(reefer ? RC.reefer : steel ? RC.boxSteel : RC.boxWood, 0.8, steel ? 0.25 : 0);
  const trim = rmat(reefer ? "#7a3324" : "#2a1b16", 0.8, 0.1);
  const roofMat = rmat(steel ? "#3a3634" : reefer ? "#5a3a2a" : "#4e2e22", 0.75, 0.2);
  const tz = L / 2 - 4.5;
  freightTruck(k, tz, steel);
  freightTruck(k, -tz, steel);
  k.box(steelDark(), 0, fy - 0.45, 0, 1.4, 0.7, L);
  for (const sd of [-1, 1]) k.box(trim, sd * (W / 2 - 0.15), fy - 0.25, 0, 0.3, 0.5, L);
  k.box(body, 0, (fy + top) / 2, 0, W, top - fy, L);
  // Roof (gently pitched), running board, end fascia.
  for (const sd of [-1, 1]) k.box(roofMat, sd * W * 0.26, top + 0.12, 0, W * 0.56, 0.12, L + 0.5, 0, 0, sd * -0.08);
  k.box(rmat("#5b4632", 0.9, 0), 0, top + 0.42, 0, 1.8, 0.1, L + 0.6);
  for (const sd of [-1, 1]) {
    const x = sd * (W / 2 + 0.03);
    if (steel) {
      for (let i = 0; i <= 12; i++) k.box(body, x + sd * 0.06, (fy + top) / 2, -L / 2 + 0.6 + (i * (L - 1.2)) / 12, 0.14, top - fy - 0.2, 0.3);
    } else {
      for (let zz = -L / 2 + 0.8; zz < L / 2; zz += 0.9) k.box(trim, x, (fy + top) / 2, zz, 0.02, top - fy - 0.1, 0.04);
      k.box(trim, x + sd * 0.04, top - 0.25, 0, 0.08, 0.3, L);
    }
    // Door (plug doors on the reefer) and its track.
    const dw = reefer ? 4.0 : steel ? 6.0 : 5.0;
    k.box(trim, x + sd * 0.12, (fy + top) / 2 - 0.1, 0.6, 0.12, top - fy - 0.6, dw);
    k.box(body, x + sd * 0.21, (fy + top) / 2 - 0.1, 0.6, 0.06, top - fy - 0.9, dw - 0.3);
    if (!reefer) k.box(steelDark(), x + sd * 0.12, top - 0.2, 0.6 - dw / 2, 0.1, 0.12, dw * 2);
    if (reefer) {
      for (const dz of [-1.4, 1.4]) k.box(steelDark(), x + sd * 0.25, (fy + top) / 2, 0.6 + dz, 0.08, 0.2, 0.6);
    }
    // Ladders at diagonal corners and grab irons.
    ladder(k, x, sd > 0 ? L / 2 - 0.9 : -L / 2 + 0.9, fy + 0.6, top - 0.3, sd);
    if (steel || era === "transition") k.box(steelDark(), x + sd * 0.15, fy + 0.2, sd > 0 ? L / 2 - 0.9 : -L / 2 + 0.9, 0.06, 0.06, 1.6);
  }
  // Ends: horizontal ribs on steel cars (Dreadnaught-style), the brake wheel on the B end.
  for (const dir of [-1, 1]) {
    if (steel) for (let i = 0; i < 6; i++) k.box(body, 0, fy + 1.0 + i * 1.5, dir * (L / 2 + 0.06), W - 0.4, 0.45, 0.12);
    coupler(k, dir * (L / 2), dir, era === "early");
  }
  brakeWheel(k, L / 2, top - 0.5, 1);
  if (reefer) for (const dir of [-1, 1]) for (const sd of [-1, 1]) k.box(rmat("#4a3a30", 0.8, 0.1), sd * 2.5, top + 0.35, dir * (L / 2 - 1.8), 2.4, 0.28, 2.2);
  if (early) {
    // Queen posts and truss rods under the floor.
    for (const xr of [-3.3, -1.1, 1.1, 3.3]) {
      for (const dir of [-1, 1]) {
        k.rod(steelDark(), [xr, fy - 0.5, dir * (L / 2 - 1.0)], [xr, fy - 1.75, dir * 4.0], 0.06, 4);
        k.box(trim, xr, fy - 1.25, dir * 4.0, 0.2, 1.0, 0.2);
      }
      k.rod(steelDark(), [xr, fy - 1.75, -4.0], [xr, fy - 1.75, 4.0], 0.06, 4);
    }
  }
  return L + 2.8;
}

function hopper(k, era) {
  const steel = era === "steel" || era === "diesel";
  const L = steel ? 34 : 30;
  const W = steel ? 10.2 : 9.0;
  const top = steel ? 11 : 9.6;
  const fy = 4.4;
  const mat = rmat(steel ? RC.hopper : RC.boxWood, 0.8, steel ? 0.35 : 0);
  const tz = L / 2 - 4.2;
  freightTruck(k, tz, steel);
  freightTruck(k, -tz, steel);
  k.box(steelDark(), 0, fy - 0.3, 0, 1.4, 0.6, L);
  // Body with sloped end sheets and twin bays.
  k.profile(mat, shp([["M", -L / 2, top], ["L", -L / 2, fy + 1.6], ["L", -L / 2 + 4.0, fy - 0.2], ["L", -2.6, fy - 0.2], ["L", -1.4, fy + 1.0], ["L", 1.4, fy + 1.0], ["L", 2.6, fy - 0.2], ["L", L / 2 - 4.0, fy - 0.2], ["L", L / 2, fy + 1.6], ["L", L / 2, top], ["L", -L / 2, top]]), W, 0, 0.04);
  for (const sd of [-1, 1]) {
    for (let i = 0; i <= 8; i++) k.box(steelDark(), sd * (W / 2 + 0.08), (fy + 1.6 + top) / 2, -L / 2 + 1 + (i * (L - 2)) / 8, 0.12, top - fy - 1.6, 0.25);
    k.box(steelDark(), sd * (W / 2 + 0.08), top - 0.1, 0, 0.16, 0.25, L);
    ladder(k, sd * W / 2, sd * (L / 2 - 0.7), fy + 0.8, top - 0.3, sd);
  }
  // Coal heaped above the sides.
  const coal = rmat("#141312", 0.95, 0);
  k.box(coal, 0, top - 0.3, 0, W - 0.4, 0.4, L - 0.4);
  for (const dz of [-L / 4, L / 4]) k.sphere(coal, 4, 0, top - 0.2, dz, (W - 0.6) / 8, 0.22, (L / 2 - 1) / 8, 10);
  for (const dir of [-1, 1]) coupler(k, dir * (L / 2), dir, false);
  brakeWheel(k, L / 2, top - 0.4, 1);
  return L + 2.8;
}

function tankcar(k, era) {
  const silver = era === "diesel";
  const L = 36;
  const tankR = 3.6;
  const cy = 4.6 + tankR + 0.1;
  const mat = rmat(silver ? RC.tankSilver : RC.tank, silver ? 0.35 : 0.5, silver ? 0.55 : 0.3);
  const tz = L / 2 - 4.2;
  freightTruck(k, tz, era !== "transition");
  freightTruck(k, -tz, era !== "transition");
  k.box(steelDark(), 0, 4.3, 0, 1.6, 0.7, L);
  k.box(rmat("#5a4632", 0.9, 0), 0, 4.75, 0, 7.6, 0.25, L - 1.0);
  k.cyl(mat, tankR, tankR, L - 3.2, 0, cy, 0, "z", 20);
  for (const dir of [-1, 1]) k.sphere(mat, tankR, 0, cy, dir * (L / 2 - 1.6), 1, 1, 0.35, 16);
  k.cyl(mat, 1.5, 1.5, 1.6, 0, cy + tankR + 0.5, 0, "y", 14);
  k.cyl(steelDark(), 1.7, 1.7, 0.2, 0, cy + tankR + 1.3, 0, "y", 14);
  for (const zz of [-tz, tz]) k.ring(steelDark(), tankR + 0.05, 0.06, 0, cy, zz, "z", 22);
  for (const sd of [-1, 1]) k.box(steelDark(), sd * (tankR + 0.25), cy + 0.6, 0, 0.06, 0.06, L - 4);
  for (const dir of [-1, 1]) coupler(k, dir * (L / 2), dir, false);
  return L + 2.8;
}

function flatcar(k, era) {
  const L = era === "wood" || era === "early" ? 32 : 40;
  const deck = rmat(RC.flat, 0.9, 0);
  const tz = L / 2 - 4.5;
  freightTruck(k, tz, era === "steel" || era === "diesel");
  freightTruck(k, -tz, era === "steel" || era === "diesel");
  k.box(steelDark(), 0, 4.0, 0, 1.4, 0.8, L);
  k.box(deck, 0, 4.55, 0, 9.0, 0.35, L);
  for (const sd of [-1, 1]) for (let i = 0; i < 8; i++) k.box(steelDark(), sd * 4.4, 4.2, -L / 2 + 2 + i * ((L - 4) / 7), 0.25, 0.5, 0.25);
  // Load of sawn lumber, chained down with stakes.
  const lumber = rmat("#c19a62", 0.9, 0);
  for (let i = 0; i < 3; i++) k.box(lumber, 0, 5.4 + i * 1.3, 0, 7.6 - i * 0.4, 1.2, L - 4 - i);
  for (const sd of [-1, 1]) for (const dz of [-L / 3, 0, L / 3]) k.box(rmat("#6b5236", 0.9, 0), sd * 4.0, 6.4, dz, 0.3, 3.6, 0.3);
  for (const dir of [-1, 1]) coupler(k, dir * (L / 2), dir, era === "early");
  return L + 2.8;
}

// Wooden caboose with cupola and end platforms (steel-era cabooses kept the same outline here).
function caboose(k, era) {
  const L = 26;
  const W = 8.8;
  const fy = 4.6;
  const top = 12.2;
  const body = rmat(RC.caboose, 0.75, 0.05);
  const trim = rmat("#2b1d17", 0.8, 0.1);
  const roofMat = rmat("#3a2a22", 0.8, 0.1);
  const steel = era === "steel" || era === "diesel";
  freightTruck(k, 8, steel);
  freightTruck(k, -8, steel);
  k.box(steelDark(), 0, fy - 0.35, 0, 1.4, 0.6, L + 5);
  k.box(trim, 0, fy - 0.05, 0, W + 0.3, 0.3, L + 5);
  k.box(body, 0, (fy + top) / 2, 0, W, top - fy, L);
  k.box(roofMat, 0, top + 0.12, 0, W + 0.6, 0.18, L + 0.8);
  // Cupola.
  k.box(body, 0, top + 1.6, 0, W - 1.2, 2.9, 6.5);
  k.box(roofMat, 0, top + 3.15, 0, W - 0.6, 0.18, 7.2);
  for (const sd of [-1, 1]) {
    for (const dz of [-1.6, 1.6]) k.box(F.glass(), sd * ((W - 1.2) / 2 + 0.02), top + 1.8, dz, 0.04, 1.2, 1.6);
    for (const dz of [-8.5, -4.5, 4.5, 8.5]) {
      k.box(F.glass(), sd * (W / 2 + 0.02), fy + 4.6, dz, 0.04, 2.0, 1.6);
      k.box(trim, sd * (W / 2 + 0.04), fy + 4.6, dz, 0.03, 2.3, 1.9);
    }
  }
  // End platforms with railings, steps, doors; stove pipe; marker lamps.
  for (const dir of [-1, 1]) {
    const ez = dir * (L / 2 + 1.25);
    k.box(trim, 0, fy + 0.2, ez, W, 0.2, 2.5);
    k.box(trim, 0, (fy + top) / 2 - 0.4, dir * (L / 2 + 0.02), 2.6, 6.4, 0.06);
    for (const sd of [-1, 1]) {
      k.box(steelDark(), sd * (W / 2 - 0.1), fy + 1.9, ez, 0.08, 3.3, 0.08);
      k.box(steelDark(), sd * (W / 2 - 0.1), fy + 3.5, dir * (L / 2 + 1.25), 0.07, 0.07, 2.5);
      k.box(steelDark(), sd * (W / 2 - 0.1), fy - 0.8, dir * (L / 2 + 1.2), 0.9, 0.08, 1.4);
    }
    k.box(steelDark(), 0, fy + 3.5, dir * (L / 2 + 2.5), W - 0.2, 0.07, 0.07);
    coupler(k, dir * (L / 2 + 2.5), dir, era === "early");
  }
  k.cyl(steelDark(), 0.22, 0.22, 2.2, 1.8, top + 1.1, -6, "y", 8);
  k.cyl(steelDark(), 0.35, 0.35, 0.15, 1.8, top + 2.2, -6, "y", 8);
  for (const sd of [-1, 1]) k.box(F.tail(), sd * (W / 2 + 0.2), top - 1.2, -(L / 2 + 0.2), 0.4, 0.55, 0.4);
  return L + 7.8;
}

function passengerTruck(k, zc, six) {
  const r = 1.5;
  const y = RT + r;
  const iron = steelDark();
  const axles = six ? [-5.5, 0, 5.5] : [-4, 4];
  for (const dz of axles) railWheelset(k, zc + dz, r);
  const half = six ? 7.2 : 5.6;
  for (const sd of [-1, 1]) {
    const x = sd * (RX + 0.65);
    k.box(iron, x, y + 0.4, zc, 0.3, 0.7, half * 2);
    k.box(iron, x, y - 0.45, zc, 0.25, 0.25, half * 1.5);
    for (const dz of axles) k.box(iron, x + sd * 0.08, y, zc + dz, 0.45, 0.7, 0.9);
    for (const dz of [-1.4, 1.4]) k.cyl(iron, 0.28, 0.28, 1.0, x, y - 0.1, zc + dz, "y", 8);
  }
  k.box(iron, 0, y + 0.8, zc, RX * 2 + 1.1, 0.6, 1.2);
}

// Passenger cars: open-platform wood coaches with clerestory roofs (to 1914), heavyweight
// steel coaches in Pullman green on six-wheel trucks (1915-1949), fluted stainless
// lightweights (1950 on, Zephyr style, estimate). `baggage` makes the head-end car.
function coach(k, era, baggage = false) {
  const wood = era === "early" || era === "wood" || era === "transition";
  const steel = era === "steel";
  const stainless = era === "diesel";
  const L = wood ? (era === "early" ? 46 : 54) : steel ? 72 : 80;
  const W = wood ? 9.8 : 10.0;
  const fy = 4.6;
  const eave = wood ? 11.8 : steel ? 12.2 : 12.0;
  const color = stainless ? RC.stainless : steel ? RC.coachGreen : era === "transition" ? RC.coachGreen : RC.coachWood;
  const body = rmat(color, stainless ? 0.28 : 0.6, stainless ? 0.85 : 0.1);
  const trim = rmat(stainless ? "#9aa1a6" : "#1b1712", 0.6, stainless ? 0.8 : 0.1);
  const roofMat = rmat(stainless ? "#b7bdc2" : "#2a2a28", 0.6, stainless ? 0.8 : 0.2);
  const tz = L / 2 - (wood ? 6 : 8.5);
  passengerTruck(k, tz, steel);
  passengerTruck(k, -tz, steel);
  const bodyL = wood ? L - 5 : L;
  k.box(steelDark(), 0, fy - 0.5, 0, 2, 0.8, L);
  if (stainless) {
    // Smooth rounded roof and fluted sides with a skirt.
    if(baggage)k.box(body,0,(fy+eave)/2,0,W,eave-fy,bodyL);
    k.rbox(roofMat,0,eave+.49,0,W,1.15,bodyL,.53);
    for (const sd of [-1, 1]) {
      for (let i = 0; i < 10; i++) k.box(body, sd * (W / 2 + 0.04), fy + 0.4 + i * 0.32, 0, 0.06, 0.12, bodyL - 0.4);
      k.box(body, sd * (W / 2 + 0.02), fy - 0.6, 0, 0.06, 1.4, bodyL - 6);
    }
  } else {
    if(baggage)k.box(body,0,(fy+eave)/2,0,W,eave-fy,bodyL);
    // Clerestory roof: lower deck, clerestory with its small windows, upper deck.
    k.box(roofMat, 0, eave + 0.25, 0, W + 0.4, 0.5, bodyL + (wood ? 2.5 : 0.4));
    k.box(body, 0, eave + 1.0, 0, W * 0.55, 1.1, bodyL - (wood ? 1 : 2));
    k.box(roofMat, 0, eave + 1.65, 0, W * 0.62, 0.25, bodyL + (wood ? 1.5 : -1.2));
    if (!baggage) for (const sd of [-1, 1]) for (let zz = -bodyL / 2 + 3; zz < bodyL / 2 - 2; zz += 2.4) k.box(F.glass(), sd * (W * 0.275 + 0.02), eave + 1.0, zz, 0.03, 0.55, 1.2);
    if (wood) for (const sd of [-1, 1]) for (let zz = -bodyL / 2 + 0.6; zz < bodyL / 2; zz += 0.8) k.box(trim, sd * (W / 2 + 0.02), fy + 1.6, zz, 0.02, 2.4, 0.04);
  }
  // Windows or baggage doors.
  for (const sd of [-1, 1]) {
    const x = sd * (W / 2 + 0.03);
    if (baggage) {
      for (const dz of [-bodyL / 6, bodyL / 6]) {
        k.box(trim, x, fy + 3.4, dz, 0.06, 6.0, 5.5);
        k.box(body, x + sd * 0.03, fy + 3.4, dz, 0.04, 5.6, 5.1);
      }
      for (const dz of [-bodyL / 2 + 3, bodyL / 2 - 3]) k.box(F.glass(), x, fy + 5.0, dz, 0.04, 1.6, 1.6);
    } else {
      const step = wood ? 2.6 : steel ? 3.4 : 5.2;
      const ww = wood ? 1.5 : steel ? 2.3 : 4.2;
      const n = Math.floor((bodyL - 8) / step);
      const wh=wood?2.6:2.4,wy=fy+4.4,lo=wy-wh/2,hi=wy+wh/2,wallX=sd*(W/2-.09);
      k.box(body,wallX,(fy+lo)/2,0,.18,lo-fy,bodyL);
      k.box(body,wallX,(hi+eave)/2,0,.18,eave-hi,bodyL);
      let edge=-bodyL/2;
      for(let i=0;i<n;i++){
        const zz=-((n-1)*step)/2+i*step,left=zz-ww/2,right=zz+ww/2;
        k.box(body,wallX,wy,(edge+left)/2,.18,wh,left-edge);
        k.box(automobileGlass(),wallX,wy,zz,.025,wh,ww);
        for(const dt of [-1,1]){
          k.box(trim,x,wy+dt*wh/2,zz,.045,.09,ww+.12);
          k.box(trim,x,wy,zz+dt*ww/2,.045,wh,.085);
        }
        // Seat backs behind each window, visible through transparent glazing.
        k.rbox(rmat(wood?"#43382d":"#514e40",.86,0),sd*2.7,fy+2.1,zz-ww*.40,2.85,2.05,.31,.11);
        const velvet=rmat(wood?"#74654c":steel?"#776b57":"#93857b",.94,0);
        if(i%3!==2){const cw=ww*(i%3===0?.17:.26);k.box(velvet,wallX-sd*.11,wy,zz-ww/2+cw/2,.035,wh-.16,cw);}
        k.rbox(rmat(wood?"#594735":"#756a56",.84,0),sd*2.7,fy+1.05,zz-ww*.12,2.85,.32,Math.min(step*.66,1.9),.085);
        edge=right;
      }
      k.box(body,wallX,wy,(edge+bodyL/2)/2,.18,wh,bodyL/2-edge);
      if(sd===1){k.box(body,0,fy+.08,0,W,.16,bodyL);for(const end of [-1,1])k.box(body,0,(fy+eave)/2,end*(bodyL/2-.09),W,eave-fy,.18);}
    }
    if (!stainless) {
      k.box(trim, x, fy + 2.9, 0, 0.04, 0.12, bodyL);
      k.box(rmat(stainless ? "#888" : "#c9a24a", 0.5, 0.4), x + sd * 0.02, eave - 0.6, 0, 0.02, 0.35, bodyL * 0.5);
    }
  }
  for (const dir of [-1, 1]) {
    if (wood) {
      // Open end platform with railing and steps.
      const ez = dir * (bodyL / 2 + 1.2);
      k.box(trim, 0, fy - 0.1, ez, W - 0.6, 0.2, 2.4);
      for (const sd of [-1, 1]) {
        k.box(steelDark(), sd * (W / 2 - 0.8), fy + 1.8, ez + dir * 0.9, 1.6, 0.07, 0.07);
        k.box(steelDark(), sd * (W / 2 - 0.1), fy - 0.9, ez, 0.9, 0.07, 1.4);
        k.box(steelDark(), sd * (W / 2 - 0.1), fy + 1.2, ez, 0.07, 2.6, 0.07);
      }
    } else {
      // Diaphragm.
      k.box(rmat("#1b1b1b", 0.9, 0), 0, fy + 3.8, dir * (L / 2 + 0.3), W - 3, 7.5, 0.6);
    }
    coupler(k, dir * (L / 2 + (wood ? 0 : 0.4)), dir, era === "early");
  }
  return L + (wood ? 2.6 : 3.2);
}

function steamCab(k, zFront, zBack, floorY, roofY, mat, W = 9.4) {
  const len = zFront - zBack;
  const zc = (zFront + zBack) / 2;
  const sill=roofY-3.45,head=roofY-.95,trim=rmat("#292827",.7,.2);
  k.box(trim,0,floorY,zc,W,.18,len);
  k.box(trim,0,roofY+.13,zc,W+.7,.28,len+1.1);
  for(const sd of [-1,1]){
    const x=sd*(W/2-.09);
    k.box(mat,x,(floorY+sill)/2,zc,.18,sill-floorY,len);
    k.box(mat,x,(head+roofY)/2,zc,.18,roofY-head,len);
    for(const t of [-.46,0,.46])k.box(mat,x,(sill+head)/2,zc+len*t,.19,head-sill,.32);
    for(const t of [-.23,.23]){
      k.box(automobileGlass(),x,(sill+head)/2,zc+len*t,.035,head-sill-.10,len*.44-.27);
      k.box(trim,x+sd*.10,sill,zc+len*t,.06,.12,len*.44-.18);
    }
    k.rod(ironForCab(),[x+sd*.16,floorY+.1,zBack+.35],[x+sd*.16,sill+.45,zBack+.35],.065,8);
    k.box(mat,sd*(W*.39),(floorY+sill)/2,zFront,.95,sill-floorY,.18);
    k.box(automobileGlass(),sd*2.65,(sill+head)/2,zFront,.95,head-sill,.035);
  }
  k.box(mat,0,(floorY+sill)/2,zBack,W,sill-floorY,.16);
  k.box(mat,0,roofY-.47,zBack,W,.94,.16);
  // A standing engineer/fireman on the actual cab floor, with connected neck.
  const skin=rmat("#b48c72",.86,0),coat=rmat("#38404a",.9,0),cap=rmat("#34312e",.9,0),shirt=rmat("#c2b7a5",.9,0);
  for(const sd of [-1,1]){
    const xx=sd*(W/2-.9),zz=zc+len*.12,hs=Math.min(.92,(roofY-floorY-.45)/6.05);
    if(k.railRig){
      const crew=makeSeatedPerson(k.railRig.parent,paintMat,{x:xx,y:floorY+3.4*hs,z:zz,scale:hs,seed:sd+14,hat:false,workCap:true,standing:true,coatColor:"#38404a",grips:[[-.36,.62,.72],[.36,.62,.72]]});
      k.railRig.crew.push(crew);
      // Handles and brass valve at the cab's operating position.
      for(const side of [-1,1]){
        const gx=xx+side*.36*hs,gy=floorY+4.02*hs,gz=zz+.72*hs;
        k.rod(ironForCab(),[gx,gy-.75,gz+.24],[gx,gy,gz],.045,8);
        k.cyl(ironForCab(),.075,.075,.24,gx,gy,gz,"x",12);
      }
      continue;
    }
    for(const [fn,material,offset] of [[makeTorsoMenGeo,coat,0],[makeShirtFrontGeo,shirt,0],[makeNeckGeo,skin,0],[makeHeadGeo,skin,4.95],[makeHairBaseGeo,cap,4.95]]){
      const g=fn("hi");g.scale(hs,hs,hs);g.translate(xx,floorY+offset*hs,zz);k.put(material,g);
    }
    for(const side of [-1,1]){
      k.rod(coat,[xx+side*.22*hs,floorY+3.45*hs,zz],[xx+side*.22*hs,floorY+.22,zz],.18*hs,10);
      k.rod(coat,[xx+side*.44*hs,floorY+4.5*hs,zz],[xx+side*.40*hs,floorY+3.30*hs,zz+.42],.13*hs,9);
    }
    k.sphere(cap,.28*hs,xx,floorY+5.70*hs,zz,1,.40,1.14,16);
    k.rbox(cap,xx,floorY+5.64*hs,zz+.20*hs,.34*hs,.045,.35*hs,.02);
  }
  function ironForCab(){return rmat("#343330",.6,.48);}

}

// Steam locomotives (front at +z). Returns overall length.
function steamLoco(k, kind) {
  const spec = {
    early: { L: 31, drivers: [-6.5, -13.5], dr: 2.6, lead: [7.8, 3.0], bR: 2.15, bY: 7.4, color: RC.loco, wheel: "#7a1f18", stack: "balloon", cab: RC.cabWood, trail: null },
    wood: { L: 33, drivers: [-7, -14.5], dr: 2.75, lead: [8.4, 3.4], bR: 2.35, bY: 7.9, color: RC.locoRussia, wheel: "#1e1e1e", stack: "straight", cab: RC.cabWood, trail: null },
    transition: { L: 38, drivers: [-3, -8.6, -14.2], dr: 2.6, lead: [11.4, 6.6], bR: 2.65, bY: 8.6, color: RC.loco, wheel: "#1e1e1e", stack: "straight", cab: RC.loco, trail: null },
    steel: { L: 46, drivers: [3.8, -3.4, -10.6], dr: 3.05, lead: [16.2, 10.8], bR: 3.25, bY: 10.2, color: RC.loco, wheel: "#1e1e1e", stack: "short", cab: RC.loco, trail: -17.4 },
  }[kind];
  const F0 = spec.L / 2;
  const blk = rmat(spec.color, 0.45, 0.45);
  const iron = steelDark();
  const brass = F.brass();
  const wheelM = rmat(spec.wheel, 0.55, 0.4);
  // Wheels: lead truck, drivers with counterweights, trailing truck.
  for (const z of spec.lead) railWheelset(k,z,1.25);
  for (const z of spec.drivers) railWheel(k,z,spec.dr,k=>{
    for (const sd of [-1, 1]) {
      const x = sd * RX;
      const y = RT + spec.dr;
      const phase=sd===-1?Math.PI/2:0;
      k.within(new THREE.Matrix4().makeTranslation(0,y,z).multiply(new THREE.Matrix4().makeRotationX(phase)).multiply(new THREE.Matrix4().makeTranslation(0,-y,-z)),()=>{
      // Open spoked driver: a real annular tire and radial spokes, not a disk.
      const r=spec.dr;
      const tire=new THREE.LatheGeometry([[r-.29,-.22],[r+.09,-.22],[r+.09,-.16],[r-.015,-.12],[r,.20],[r-.06,.22],[r-.29,.22],[r-.29,-.22]].map(([a,b])=>new THREE.Vector2(a,b)),36);
      tire.rotateZ(-Math.PI/2);if(sd===-1)tire.rotateY(Math.PI);tire.translate(x,y,z);k.put(wheelSteel(),tire);
      for(let i=0;i<14;i++){
        const a=i*TAU/14,rr=spec.dr-.25;
        k.rod(wheelM,[x,y+Math.sin(a)*.38,z+Math.cos(a)*.38],[x,y+Math.sin(a)*rr,z+Math.cos(a)*rr],.115,8);
      }
      k.rbox(wheelM,x,y-.64*spec.dr,z,.37,.65,.98,.12);
      k.cyl(wheelM, 0.5, 0.5, 0.6, x + sd * 0.2, y, z, "x", 10);
      k.cyl(iron, 0.18, 0.18, 0.9, x + sd * 0.35, y + 0.7, z, "x", 6);
      k.cyl(iron,.26,.26,.20,sd*(RX+.68),y+.7,z,"x",12);
      k.cyl(rmat("#99978f",.37,.65),.15,.15,.24,sd*(RX+.68),y+.7,z,"x",10);
      });
    }
  });
  if (spec.trail != null) railWheelset(k,spec.trail,1.8);
  // Side rods, main rod, crosshead guides, cylinders and steam chests.
  const zCyl = spec.lead[0] - 2.6;
  for (const sd of [-1, 1]) {
    const x = sd * (RX + 0.65);
    const y = RT + spec.dr + (sd===-1?0:.7);
    const d0 = Math.max(...spec.drivers);
    const d1 = Math.min(...spec.drivers);
    const rodMat=rmat("#8f9396", .35, .85),crank=spec.drivers[spec.drivers.length > 2 ? 1 : 0];
    if(k.railRig){
     const side=new THREE.Mesh(new THREE.BoxGeometry(.14,.32,d0-d1+.18),rodMat);
     const mainRod=new THREE.Mesh(new THREE.CylinderGeometry(.13,.13,1,8),rodMat);
     for(const m of [side,mainRod]){m.castShadow=true;m.receiveShadow=true;k.railRig.parent.add(m);}
     side.name="steam-coupling-rod";mainRod.name="steam-main-rod";
     k.railRig.rods.push(distance=>{
      const a=distance/spec.dr+(sd===-1?Math.PI/2:0),cy=RT+spec.dr+.7*Math.cos(a),cz=.7*Math.sin(a);
      side.position.set(x,cy,(d0+d1)/2+cz);
      const a0=new THREE.Vector3(x+sd*.12,RT+3,zCyl-2+cz),b=new THREE.Vector3(x+sd*.12,cy,crank+cz);
      const d=b.clone().sub(a0);mainRod.position.copy(a0).addScaledVector(d,.5);mainRod.scale.y=d.length();mainRod.quaternion.setFromUnitVectors(new THREE.Vector3(0,1,0),d.normalize());
     });
    }else{
     k.box(rodMat,x,y,(d0+d1)/2,.14,.32,d0-d1);
     k.rod(rodMat,[x+sd*.12,RT+3,zCyl-2],[x+sd*.12,y,crank],.13,6);
    }
    k.box(rmat("#8f9396", 0.35, 0.85), x, RT + 3.0, zCyl - 2.8, 0.12, 0.5, 4.0);
    k.cyl(blk, 1.1, 1.1, 3.0, sd * (RX + 0.9), RT + 3.2, zCyl, "z", 12);
    k.box(blk, sd * (RX + 0.8), RT + 4.7, zCyl, 1.4, 1.2, 2.6);
  }
  // Frame, pilot (cow-catcher), buffer beam.
  k.box(iron, 0, RT + 3.0, 0, 3.6, 1.2, spec.L - 3);
  k.box(rmat(kind === "steel" ? "#1a1a1a" : "#7a1f18", 0.6, 0.2), 0, RT + 3.6, F0 - 1.8, 9.0, 0.9, 0.6);
  if (kind === "steel") {
    k.box(iron, 0, RT + 1.8, F0 - 1.2, 8.4, 1.6, 1.2);
    for (let i = -4; i <= 4; i++) k.box(iron, i * 0.9, RT + 1.6, F0 - 0.6, 0.15, 1.6, 0.2);
  } else {
    for (let i = -5; i <= 5; i++) k.strut(iron, i * 0.8, F0 - 2.0, RT + 3.2, F0 + 0.8 - Math.abs(i) * 0.12, RT + 0.3, 0.1, 0.1);
    k.box(iron, 0, RT + 0.35, F0 + 0.1, 8.0, 0.15, 0.4);
  }
  // Boiler, smokebox, firebox; running boards and handrails; domes, sand box, bell, whistle.
  const zSmoke = F0 - 2.2;
  const zFire = spec.drivers[spec.drivers.length - 1] - (kind === "steel" ? 0.5 : 0.8);
  const boilerLen = zSmoke - zFire;
  k.cyl(blk, spec.bR, spec.bR * 1.04, boilerLen, 0, spec.bY, zFire + boilerLen / 2, "z", 20);
  k.cyl(rmat("#222322", 0.6, 0.4), spec.bR + 0.12, spec.bR + 0.12, kind === "steel" ? 6.5 : 4.0, 0, spec.bY, zSmoke - (kind === "steel" ? 3.25 : 2.0), "z", 20);
  k.cyl(rmat("#2c2c2c", 0.5, 0.5), spec.bR * 0.95, spec.bR * 0.95, 0.4, 0, spec.bY, zSmoke + 0.15, "z", 20);
  k.ring(iron,spec.bR*.92,.055,0,spec.bY,zSmoke+.40,"z",40);
  for(let i=0;i<20;i++){const a=i*TAU/20;k.cyl(iron,.065,.065,.12,Math.cos(a)*spec.bR*.88,spec.bY+Math.sin(a)*spec.bR*.88,zSmoke+.41,"z",7);}
  k.rod(iron,[-.52,spec.bY,zSmoke+.47],[.52,spec.bY,zSmoke+.47],.085,8);
  if (kind !== "steel") for (let i = 1; i < 5; i++) k.ring(brass, spec.bR + 0.04, 0.05, 0, spec.bY, zSmoke - 4 - (i * (boilerLen - 5)) / 5, "z", 20);
  const cabBack = -F0 + 0.6;
  const cabFront = Math.max(zFire-.5,cabBack+(kind==="steel"?7.5:kind==="transition"?6.2:5.6));
  const fireboxH = kind === "steel" ? 3.6 : 2.6;
  k.box(blk, 0, spec.bY - 0.2, (zFire + cabFront) / 2 + 0.6, spec.bR * 2 + (kind === "steel" ? 0.6 : 0.2), fireboxH * 1.6, Math.max(2.4, zFire - cabFront + 4));
  for (const sd of [-1, 1]) {
    k.box(rmat("#1e1e1e", 0.7, 0.3), sd * (spec.bR + 1.2), spec.bY - spec.bR - 0.1 + (kind === "steel" ? 0.6 : 0), (zSmoke + cabFront) / 2, 1.6, 0.12, zSmoke - cabFront);
    k.cyl(brass, 0.05, 0.05, boilerLen, sd * (spec.bR + 0.25), spec.bY + spec.bR * 0.55, zFire + boilerLen / 2, "z", 5);
  }
  const top = spec.bY + spec.bR;
  const domeM = kind === "steel" ? blk : brass;
  const d1 = zFire + boilerLen * 0.38;
  const d2 = zFire + boilerLen * 0.7;
  k.cyl(domeM, 1.0, 1.25, 1.6, 0, top + 0.6, d1, "y", 14);
  k.sphere(domeM, 1.0, 0, top + 1.4, d1, 1, 0.45, 1, 12);
  k.cyl(kind === "steel" ? blk : brass, 0.85, 1.1, 1.3, 0, top + 0.5, d2, "y", 14);
  k.sphere(domeM, 0.85, 0, top + 1.15, d2, 1, 0.45, 1, 12);
  k.cyl(brass, 0.45, 0.6, 0.9, 0, top + 0.6, (d1 + d2) / 2 + (kind === "steel" ? 2.5 : 0), "y", 10);
  k.cyl(brass, 0.12, 0.12, 1.1, 0.6, top + 0.9, d1 - 0.4, "y", 6);
  // Stack.
  const zStack = zSmoke - (kind === "steel" ? 2.2 : 1.6);
  if (spec.stack === "balloon") {
    k.cyl(blk, 0.6, 0.7, 2.4, 0, top + 1.2, zStack, "y", 12);
    k.cyl(blk, 1.7, 0.65, 2.2, 0, top + 3.5, zStack, "y", 14);
    k.cyl(rmat("#3a3a3a", 0.8, 0.3), 1.72, 1.72, 0.25, 0, top + 4.7, zStack, "y", 14);
  } else if (spec.stack === "straight") {
    k.cyl(blk, 0.78, 0.7, 4.2, 0, top + 2.1, zStack, "y", 12);
    k.cyl(blk, 0.95, 0.8, 0.45, 0, top + 4.3, zStack, "y", 12);
  } else {
    k.cyl(blk, 0.95, 0.95, 1.6, 0, top + 0.8, zStack, "y", 12);
    k.cyl(blk, 1.05, 1.05, 0.25, 0, top + 1.65, zStack, "y", 12);
  }
  // Stack opening remains visibly hollow. Its lip is cast iron, not a solid plug.
  const stackHeight=top+(spec.stack==="balloon"?4.825:spec.stack==="straight"?4.525:1.775);
  const stackRadius=spec.stack==="balloon"?1.60:spec.stack==="straight"?.79:.91;
  k.cyl(rmat("#111110",.96,.08),stackRadius*.84,stackRadius*.84,.035,0,stackHeight+.005,zStack,"y",28);
  k.ring(iron,stackRadius,.065,0,stackHeight+.028,zStack,"y",28);
  k.steamOutlet=new THREE.Vector3(0,stackHeight+.12,zStack);
  // Boiler handrails raised on separate stanchions, feedwater pipe, grease line,
  // bolted cylinder cover and crosshead details; colors follow the engine era.
  for(const sd of [-1,1]){
   const railX=sd*(spec.bR+.27),railY=spec.bY+.57*spec.bR;
   k.rod(iron,[railX,railY,cabFront+.45],[railX,railY,zSmoke-.85],.045,10);
   for(let z=cabFront+1.2;z<zSmoke-1;z+=3.8){
    k.rod(iron,[sd*(spec.bR*.88),railY,z],[railX,railY,z],.035,8);
    k.sphere(iron,.074,railX,railY,z,1,1,1,8);
   }
   const px=sd*(spec.bR+.80),py=spec.bY-spec.bR+.22;
   k.rod(iron,[px,py,cabFront-.25],[px,py,zCyl+1.1],.10,10);
   k.rod(iron,[px,py,zCyl+1.1],[sd*(RX+.9),RT+4.1,zCyl+1.1],.10,10);
   k.cyl(iron,1.03,1.03,.18,sd*(RX+.90),RT+3.2,zCyl+1.57,"z",24);
   for(let j=0;j<12;j++){const a=j*TAU/12;k.cyl(iron,.075,.075,.11,sd*(RX+.9)+Math.cos(a)*.84,RT+3.2+Math.sin(a)*.84,zCyl+1.69,"z",6);}
   for(const z of spec.drivers){
    const ax=sd*(RX+.68),ay=RT+spec.dr;
    for(let j=0;j<4;j++){
     const hw=.91-j*.12;k.rod(iron,[sd*1.78,ay+spec.dr*.65+j*.06,z-hw],[sd*1.78,ay+spec.dr*.65+j*.06,z+hw],.035,6);
    }
   }
   const backX=sd*(kind==="steel"?4.80:4.15);
   for(let j=0;j<3;j++)k.rbox(iron,backX,RT+1.55+j*.93,cabBack+.52,.84,.14,.92,.035);
   k.rod(iron,[backX,RT+3.2,cabBack+.2],[backX,RT+5.65,cabBack+.2],.05,8);
  }
  // Distinct flared brass bell with dark opening and clapper.
  const bellZ=(d1+d2)/2+.35,bellY=top+.64;
  k.cyl(brass,.27,.54,.57,0,bellY,bellZ,"y",24);
  k.ring(brass,.54,.052,0,bellY-.30,bellZ,"y",24);
  k.cyl(iron,.42,.42,.025,0,bellY-.32,bellZ,"y",20);
  k.sphere(brass,.12,0,bellY-.38,bellZ,1,1,1,10);
  // Headlight: big box oil headlamp on wood-era engines, round electric on the steel era.
  if (kind === "steel") {
    k.cyl(blk, 0.75, 0.75, 1.2, 0, spec.bY + 0.4, zSmoke + 0.8, "z", 14);
    k.cyl(F.lens(), 0.62, 0.62, 0.05, 0, spec.bY + 0.4, zSmoke + 1.42, "z", 14);
    // Air pumps and the number plate.
    for (const sd of [-1, 1]) k.cyl(rmat("#2a2a2a", 0.6, 0.5), 0.6, 0.6, 2.6, sd * (spec.bR + 0.9), spec.bY - 1.1, zSmoke - 5, "y", 10);
  } else {
    k.box(blk, 0, top + 1.0, zSmoke - 0.4, 1.7, 1.9, 1.9);
    k.place(blk, new THREE.ConeGeometry(1.15, 0.6, 4), 0, top + 2.25, zSmoke - 0.4, 0, Math.PI / 4);
    k.box(F.lens(), 0, top + 1.0, zSmoke + 0.56, 1.2, 1.2, 0.05);
    k.box(brass, 0, top + 0.05, zSmoke - 0.4, 1.9, 0.12, 2.0);
  }
  // Cab.
  const cabFloor = RT + 5.2;
  const cabRoof = kind === "steel" ? 15.0 : 13.6;
  steamCab(k, cabFront, cabBack, cabFloor, cabRoof, rmat(spec.cab, 0.6, spec.cab === RC.cabWood ? 0.05 : 0.4), kind === "steel" ? 10 : 8.8);
  coupler(k, -F0, -1, kind === "early");
  return spec.L + 1;
}

function tender(k, kind) {
  const big = kind === "steel";
  const L = big ? 36 : kind === "transition" ? 28 : 22;
  const W = big ? 10 : 8.6;
  const fy = 4.8;
  const tankTop = big ? 12.6 : kind === "transition" ? 10.6 : 9.2;
  const mat = rmat(kind === "wood" ? RC.locoRussia : RC.loco, 0.5, 0.4);
  const tz = L / 2 - (big ? 6 : 4.5);
  freightTruck(k, tz, big);
  freightTruck(k, -tz, big);
  k.box(steelDark(), 0, fy - 0.3, 0, W, 0.6, L);
  k.box(mat, 0, (fy + tankTop) / 2, -L * 0.1, W, tankTop - fy, L * 0.8);
  k.box(mat, 0, (fy + tankTop - 1.2) / 2, L * 0.38, W, tankTop - 1.2 - fy, L * 0.24);
  k.box(rmat("#c9a24a", 0.5, 0.3), 0, tankTop - 0.2, -L * 0.1, W + 0.04, 0.15, L * 0.8);
  // Fuel: cordwood on early tenders, coal later.
  if (kind === "early") {
    const wood = rmat("#7a5534", 0.95, 0);
    for (let i = 0; i < 7; i++) for (let j = 0; j < 3; j++) k.cyl(wood, 0.3, 0.3, W - 1.4, 0, tankTop + 0.3 + j * 0.55, L * 0.38 - 1.6 + i * 0.6, "x", 6);
  } else {
    k.sphere(rmat("#141312", 0.95, 0), 1, 0, tankTop - 0.6, L * 0.05, W / 2 - 0.4, 1.6, L * 0.32, 10);
  }
  k.cyl(mat, 0.9, 0.9, 0.3, 0, tankTop + 0.15, -L * 0.38, "y", 12);
  coupler(k, -L / 2, -1, kind === "early");
  return L + 2;
}

// EMD E7/E8-style A-unit: a tall 70 ft carbody, short 'bulldog' nose, twin headlights,
// and stainless sides with a CB&Q red band (estimate of the paint; the earlier slant-nose
// wedge read as a modern bullet train).
function dieselE(k) {
  const L = 70;
  const W = 10.4;
  const eave = 14.45;
  const crown = 15.5;
  const zF = L / 2;
  const zR = -L / 2;
  // Short, blunt bulldog: a vertical pilot, then a steep convex nose to a nearly upright windshield.
  const zPilot = zF - 0.7;
  const yPilotBot = 4.0;
  const yPilotTop = 6.55;
  const zMid = zF - 2.5;
  const yMid = 9.15;
  const zGlassBot = zF - 4.3;
  const yGlassBot = 12.05;
  const zGlassTop = zF - 4.95;
  const yGlassTop = 14.4;
  const zBrow = zF - 6.1;
  const body = rmat(RC.diesel, 0.28, 0.82);
  const red = rmat(RC.dieselRed, 0.45, 0.2);
  const trim = rmat("#9aa1a6", 0.32, 0.8);
  const dark = rmat("#1c1c1c", 0.55, 0.4);
  // A point on the two-segment nose (pilot top → mid → windshield bottom) plus an outward offset.
  const onNose = (t, outset) => {
    const a = t < 0.5 ? 0 : 0.5;
    const u = (t - a) * 2;
    const z0 = a < 0.5 ? zPilot : zMid;
    const y0 = a < 0.5 ? yPilotTop : yMid;
    const z1 = a < 0.5 ? zMid : zGlassBot;
    const y1 = a < 0.5 ? yMid : yGlassBot;
    const z = z0 + (z1 - z0) * u;
    const y = y0 + (y1 - y0) * u;
    const dz = z1 - z0;
    const dy = y1 - y0;
    const len = Math.hypot(dz, dy) || 1;
    // Outward (forward-and-up) normal in the y–z plane.
    const nz = dy / len;
    const ny = -dz / len;
    const rx = -Math.atan2(-dz, dy);
    return { x: 0, y: y + ny * outset, z: z + nz * outset, rx };
  };
  // Two 3-axle (A1A) trucks, 43 ft between centers, 14 ft wheelbase, under the body.
  const tFront = zF - 13.5;
  const tRear = zR + 13.5;
  for (const zc of [tFront, tRear]) {
    for (const dz of [-7, 0, 7]) railWheelset(k, zc + dz, 1.5);
    for (const sd of [-1, 1]) {
      const x = sd * (RX + 0.7);
      k.box(steelDark(), x, RT + 2.15, zc, 0.38, 1.4, 16.4);
      k.box(steelDark(), x, RT + 1.15, zc, 0.32, 0.4, 14.6);
      for (const dz of [-7, 0, 7]) k.box(steelDark(), x + sd * 0.08, RT + 1.7, zc + dz, 0.5, 0.85, 1.0);
    }
    k.box(steelDark(), 0, RT + 2.9, zc, RX * 2 + 1.2, 0.7, 1.4);
  }
  k.box(steelDark(), 0, 4.45, 0, W - 0.6, 1.0, L - 3);
  const cabRear=zF-13.3;
  // Rear machinery enclosure, separate lower nose and a hollow cab. This
  // replaces the solid extrusion that hid both occupants and window depth.
  k.rbox(body,0,(4.05+crown)/2,(zR+cabRear)/2,W,crown-4.05,cabRear-zR,.36);
  // Formed sheet-metal nose: flat center curves into the side walls.
  const noseRows=[[4.05,zPilot],[6.55,zPilot],[7.6,zF-1.62],[9.15,zMid],[10.6,zF-3.4],[yGlassBot,zGlassBot]];
  const noseFront=y=>{
   for(let i=1;i<noseRows.length;i++)if(y<=noseRows[i][0]){
    const [a,b]=noseRows[i-1],[c,d]=noseRows[i];return b+(d-b)*(y-a)/(c-a);
   }return zGlassBot;
  };
  const noseCorner=(y,f)=>(1.05-.75*Math.max(0,(y-8)/4.05))*Math.pow(Math.abs(f),4);
  const noseSurface=(ys,outset=0,cap=false)=>{
   const v=[],idx=[],N=32;
   for(const y of ys){
    v.push(-W/2-outset,y,cabRear);
    for(let j=0;j<=N;j++){const f=j/N*2-1;v.push(f*(W/2+outset),y,noseFront(y)-noseCorner(y,f)+outset);}
    v.push(W/2+outset,y,cabRear);
   }
   const stride=N+3;
   for(let i=0;i<ys.length-1;i++)for(let j=0;j<stride-1;j++){const a=i*stride+j,b=a+1,c=a+stride,d=c+1;idx.push(a,b,c,b,d,c);}
   if(cap)for(const i of [0,ys.length-1])for(let j=1;j<stride-1;j++){
    const a=i*stride,b=a+j,c=b+1;idx.push(...(i===0?[a,c,b]:[a,b,c]));
   }
   const g=new THREE.BufferGeometry();g.setAttribute("position",new THREE.Float32BufferAttribute(v,3));g.setIndex(idx);g.computeVertexNormals();return g;
  };
  k.put(body,noseSurface(noseRows.map(v=>v[0]),0,true));
  k.profile(body,shp([["M",cabRear,yGlassTop],["L",zGlassTop,yGlassTop],["Q",zF-5.6,15.3,zBrow,crown],["L",cabRear,crown],["L",cabRear,yGlassTop]]),W,0,.13,18);
  for(const sd of [-1,1]){
    const x=sd*(W/2-.09);
    for(const z of [cabRear+.22,zF-11.0,zF-8.7,zF-5.55])k.box(body,x,(yGlassBot+yGlassTop)/2,z,.24,yGlassTop-yGlassBot,.35);
    k.box(body,x,yGlassBot+.07,(cabRear+zGlassTop)/2,.24,.16,zGlassTop-cabRear);
    k.box(body,x,yGlassTop-.07,(cabRear+zGlassTop)/2,.24,.16,zGlassTop-cabRear);
    // Sloping corner post joining the front glazing to the roof.
    k.rod(body,[x,yGlassBot,zGlassBot],[x,yGlassTop,zGlassTop],.19,12);
    for(const z of [zF-7.3,zF-9.9,zF-12])k.box(automobileGlass(),x,(yGlassBot+yGlassTop)/2,z,.028,2.11,z===zF-7.3?2.55:1.9);
    k.box(body,x,yGlassBot+.02,zF-12,.22,.14,2.1);
  }
  k.box(dark,0,9.10,(cabRear+zGlassTop)/2,W-.30,.18,zGlassTop-cabRear);
  k.rbox(trim,0,11.72,zGlassBot-1.1,7.5,.44,.64,.13);
  // Seated cab crew at the controls, sized to real cab floor and sightline.
  for(const sd of [-1,1]){
   const xx=sd*2.7,zz=zF-8.6,base=8.15,hs=.93;
   k.rbox(rmat("#4c443b",.9,0),xx,base+3.2*hs,zz-.18,1.6,.28,1.3,.11);
   k.rbox(rmat("#4c443b",.9,0),xx,base+3.7*hs,zz-.7,1.6,1.25,.25,.1);
   if(k.railRig){
    const crew=makeSeatedPerson(k.railRig.parent,paintMat,{x:xx,y:base+3.40*hs,z:zz,scale:hs,seed:sd+12,hat:false,coatColor:"#38434d",relaxed:true,
     grips:[[-.24,.32,.82],[.24,.32,.82]]});
    k.railRig.crew.push(crew);
   }else for(const [fn,mat,off] of [[makeTorsoMenGeo,rmat("#38434d",.87,0),0],[makeShirtFrontGeo,rmat("#d0c3ae",.91,0),0],[makeNeckGeo,rmat("#bb967a",.86,0),0],[makeHeadGeo,rmat("#bb967a",.86,0),4.95],[makeHairBaseGeo,rmat("#42382e",.92,0),4.95]]){
    const g=fn("hi");g.scale(hs,hs,hs);g.translate(xx,base+off*hs,zz);k.put(mat,g);
   }
   if(!k.railRig)k.sphere(dark,.23,xx,base+5.67*hs,zz,1.12,.38,1.1,16);
  }
  {
    const g = new THREE.CylinderGeometry(W * 0.5 - 0.1, W * 0.5 - 0.1, L - 8.5, 18, 1, false, 0, Math.PI);
    g.rotateX(Math.PI / 2);
    g.scale(1, 0.22, 1);
    g.translate(0, eave + 0.05, (zR + zBrow) / 2);
    k.put(body, g);
  }
  // Red band along the sides, stopping at the cab, and wrapping the lower bulldog.
  k.profile(
    red,
    shp([
      ["M", zR + 0.35, 7.1],
      ["L", zF - 6.4, 7.1],
      ["L", zF - 6.4, 8.25],
      ["L", zR + 0.35, 8.25],
      ["L", zR + 0.35, 7.1],
    ]),
    W + 0.12,
    0,
    0.02,
  );
  k.put(red,noseSurface([7.1,7.6,8.25],.075));
  // Windshields high on the slant: two large panes, a centre post, and a visor.
  const glassRx = -Math.atan2(zGlassBot - zGlassTop, yGlassTop - yGlassBot);
  const glassY = (yGlassBot + yGlassTop) / 2;
  const glassZ = (zGlassBot + zGlassTop) / 2 + 0.12;
  for (const sd of [-1, 1]) {
    const cx=sd*2.15;
    k.within(new THREE.Matrix4().makeRotationX(glassRx).setPosition(cx,glassY,glassZ),()=>{
      k.box(automobileGlass(),0,0,0,3.70,2.34,.028);
      for(const d of [-1,1]){k.box(trim,0,d*1.20,0,3.85,.10,.095);k.box(trim,d*1.87,0,0,.10,2.44,.095);}
      k.rod(dark,[-.68,-1.10,.07],[-.44,.40,.07],.025,7);
      k.rod(dark,[-.90,.42,.07],[.01,.42,.07],.023,7);
    });
  }
  k.box(body, 0, glassY, glassZ + 0.02, 0.28, 2.6, 0.14, glassRx);
  k.box(dark, 0, yGlassTop + 0.1, zGlassTop - 0.15, 7.8, 0.14, 0.7, 0.18);
  // Side cab windows and a cab door with steps, tucked just behind the windshield.
  for (const sd of [-1, 1]) {
    const x = sd * (W / 2 + 0.05);
    for(const [zz,ww] of [[zF-7.3,2.55],[zF-9.9,1.90],[zF-12,1.9]])for(const d of [-1,1]){
      k.box(trim,x,13.22+d*1.10,zz,.07,.095,ww+.09);
      k.box(trim,x,13.22,zz+d*ww/2,.07,2.2,.095);
    }
    k.box(body,x,10.15,zF-12,.07,3.80,2.15);
    k.rbox(trim,x+sd*.05,11.83,zF-12.55,.08,.14,.34,.035);
    k.rod(trim,[x+sd*.14,5.1,zF-11.24],[x+sd*.14,10.8,zF-11.24],.055,8);
    for (let i = 0; i < 4; i++) k.box(steelDark(), x + sd * 0.25, 4.4 + i * 0.85, zF - 12.0, 0.7, 0.08, 1.5);
  }
  // Rounded nose door on the lower bulldog, with a small window.
  {
    const p = onNose(0.34, 0.55);
    k.within(new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(p.rx, 0, 0, "YXZ")).setPosition(0, p.y, p.z), () => {
      k.rbox(trim, 0, 0, 0, 2.45, 4.0, 0.28, 0.28);
      k.rbox(rmat("#8f969a", 0.35, 0.7), 0, -0.15, 0.08, 2.1, 3.55, 0.16, 0.2);
      k.rbox(F.glass(), 0, 0.85, 0.18, 1.2, 1.2, 0.1, 0.08);
    });
  }
  // Twin headlights in a protruding housing, stacked, just below the windshield, with number boards.
  {
    const p = onNose(0.78, 0.55);
    k.within(new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(p.rx, 0, 0, "YXZ")).setPosition(0, p.y, p.z), () => {
      k.rbox(dark, 0, 0, 0, 1.55, 2.7, 0.85, 0.12);
      k.box(dark, 0, 1.42, 0.05, 1.75, 0.12, 1.05);
      for (const dy of [0.58, -0.58]) {
        k.cyl(F.chrome(), 0.52, 0.52, 0.22, 0, dy, 0.42, "z", 14);
        k.cyl(F.lens(), 0.4, 0.4, 0.08, 0, dy, 0.56, "z", 14);
      }
    });
    for (const sd of [-1, 1]) {
      k.within(new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(p.rx, sd * 0.45, 0, "YXZ")).setPosition(sd * 1.85, p.y, p.z), () => {
        k.box(dark, 0, 0, 0.05, 1.5, 1.05, 0.22);
        k.box(paintMat("#efe6c8", 0.35, 0.05, { emissive: "#efe6c8", emissiveIntensity: 0.18 }), 0, 0, 0.18, 1.28, 0.82, 0.08);
      });
    }
  }
  // Classification lights at the upper corners of the nose.
  {
    const p = onNose(0.7, 0.2);
    for (const sd of [-1, 1]) {
      k.sphere(F.lens(), 0.18, sd * 3.6, p.y + 0.7, p.z - 0.8, 1, 1, 1, 8);
      k.cyl(trim, 0.22, 0.22, 0.16, sd * 3.6, p.y + 0.7, p.z - 0.9, "z", 8);
    }
  }
  // Anticlimber ribs on the short vertical pilot, coupler, and steps.
  for (let i = 0; i < 4; i++) k.box(trim, 0, yPilotBot + 0.4 + i * 0.55, zPilot + 0.12, 8.8, 0.13, 0.22);
  k.box(steelDark(), 0, 3.7, zPilot + 0.25, 2.4, 1.1, 0.55);
  coupler(k, zPilot, 1, false);
  for (const sd of [-1, 1]) {
    k.box(steelDark(), sd * 3.6, 3.2, zF - 1.6, 1.5, 0.1, 2.2);
    k.box(steelDark(), sd * 4.1, 3.7, zF - 2.2, 0.12, 1.0, 0.12);
  }
  // Grab irons up the nose corners, on the surface.
  for (const sd of [-1, 1]) {
    for (let i = 0; i < 5; i++) {
      const p = onNose(0.08 + i * 0.18, 0.12);
      k.box(steelDark(), sd * 2.45, p.y, p.z, 0.7, 0.05, 0.05);
    }
  }
  // Four porthole windows along each engine-room side.
  for (const sd of [-1, 1]) {
    for (let i = 0; i < 4; i++) {
      const z = zF - 18.5 - i * 6.6;
      k.cyl(trim, 0.88, 0.88, 0.12, sd * (W / 2 + 0.05), 11.35, z, "x", 16);
      k.cyl(F.glass(), 0.7, 0.7, 0.1, sd * (W / 2 + 0.1), 11.35, z, "x", 16);
    }
  }
  // Stainless fluting on the long sides, under the portholes.
  for (const sd of [-1, 1]) {
    for (let i = 0; i < 7; i++) {
      k.box(rmat("#a3a9ae", 0.35, 0.85), sd * (W / 2 + 0.05), 9.05 + i * 0.22, -6.0, 0.04, 0.08, 42);
    }
  }
  // Rear side radiator / intake grilles.
  for (const sd of [-1, 1]) {
    k.box(dark, sd * (W / 2 + 0.06), 10.15, zR + 10.5, 0.1, 5.6, 10.5);
    for (let i = 0; i < 9; i++) k.box(trim, sd * (W / 2 + 0.1), 7.7 + i * 0.62, zR + 10.5, 0.04, 0.07, 10.1);
  }
  // Roof radiator fan housings (two 36-inch fans toward the rear) and a cab horn.
  for (const z of [zR + 11.5, zR + 18]) {
    k.cyl(trim, 2.05, 2.05, 0.4, 0, crown + 0.15, z, "y", 16);
    k.cyl(dark, 1.85, 1.85, 0.08, 0, crown + 0.38, z, "y", 16);
    for (let i = 0; i < 4; i++) k.box(trim, 0, crown + 0.42, z, 3.5, 0.05, 0.07, 0, (i / 4) * Math.PI);
  }
  k.box(dark, 0.35, crown + 0.45, zBrow - 1.6, 0.28, 0.7, 1.5);
  k.box(dark, -0.35, crown + 0.35, zBrow - 1.4, 0.22, 0.5, 1.1);
  k.box(rmat("#1b1b1b", 0.9, 0), 0, 9.6, zR - 0.25, W - 3.2, 8.2, 0.7);
  coupler(k, zR, -1, false);
  return L + 1.5;
}


// Lay units nose-to-tail: the first unit's front at `start`, the rest trailing behind it,
// all facing `dir` (a unit vector in x–z). Each unit is [builder, ...args].
function layConsist(kit, units, start, dir, rig=null) {
  const yaw = Math.atan2(dir[0], dir[1]);
  let d = 0;
  for (const [fn, ...args] of units) {
    const unit = new Kit();
    const host=rig?new THREE.Group():null;
    if(rig)unit.railRig={parent:host,wheels:rig.wheels,rods:rig.rods,crew:rig.crew};
    const len = fn(unit, ...args);
    const c = d + len / 2;
    const m = new THREE.Matrix4().makeRotationY(yaw);
    m.setPosition(start[0] - dir[0] * c, 0, start[1] - dir[1] * c);
    if(rig){host.position.setFromMatrixPosition(m);host.rotation.y=yaw;unit.addTo(host);rig.group.add(host);}else kit.absorb(unit, m);
    if(unit.steamOutlet)(kit.steamOutlets??=[]).push(unit.steamOutlet.clone().applyMatrix4(m));
    d += len;
  }
  return d;
}

// Point on a polyline track at a given x (tracks here run east-west in straight pieces).
function trackAtX(track, x) {
  const pts = track.points;
  for (let i = 0; i < pts.length - 1; i++) {
    const [x1, z1] = pts[i];
    const [x2, z2] = pts[i + 1];
    if ((x - x1) * (x - x2) <= 0 && x1 !== x2) {
      const t = (x - x1) / (x2 - x1);
      const len = Math.hypot(x2 - x1, z2 - z1);
      const s = Math.sign(x2 - x1);
      return { p: [x, z1 + t * (z2 - z1)], dir: [(s * (x2 - x1)) / len, (s * (z2 - z1)) / len],ahead:(s>0?1-t:t)*len,behind:(s>0?t:1-t)*len };
    }
  }
  return null;
}

const FREIGHT_CUTS = {
  wood: [[boxcar, "wood"], [boxcar, "wood"], [flatcar, "wood"], [boxcar, "wood", "reefer"], [boxcar, "wood"], [caboose, "wood"]],
  transition: [[boxcar, "transition"], [boxcar, "transition", "reefer"], [hopper, "transition"], [tankcar, "transition"], [boxcar, "transition"], [caboose, "transition"]],
  steel: [[boxcar, "steel"], [hopper, "steel"], [tankcar, "steel"], [boxcar, "steel", "reefer"], [boxcar, "steel"], [hopper, "steel"], [caboose, "steel"]],
  diesel: [[boxcar, "diesel"], [hopper, "diesel"], [tankcar, "diesel"], [boxcar, "diesel"], [hopper, "diesel"], [caboose, "diesel"]],
};

function passengerTrain(era) {
  if (era === "diesel") return [[dieselE], [coach, era, true], [coach, era], [coach, era]];
  const loco = era === "steel" ? "steel" : era;
  const units = [[steamLoco, loco], [tender, loco], [coach, era, true], [coach, era]];
  if (era !== "early") units.push([coach, era]);
  return units;
}

// A passenger train standing at the depot on the main line, and a cut of freight cars on the
// house track between Hail and Gridley streets (clear of the street crossings).
export function addRolling(scene, data, year, addReview=()=>{}) {
  const era = railEraFor(year);
  if (era === "none") return;
  const kit = new Kit(), passengerKit=new Kit(),passenger=new THREE.Group(),rig={group:passenger,wheels:[],rods:[],crew:[]};
  let control=createDeparture(0),direction=[0,0];
  const main = data.tracks.find((t) => t.id === "cbq-main");
  const siding = data.tracks.find((t) => t.id === "cbq-siding");
  if (main) {
    const at = trackAtX(main, -40);
    if (at) {
      const length=layConsist(passengerKit, passengerTrain(era), at.p, at.dir,rig);
      direction=at.dir;
      control=createDeparture(at.behind>=length?Math.max(0,Math.min(720,at.ahead-55)):0);
      const [x,z]=at.p,[dx,dz]=at.dir,offset=era==="diesel"?29:17,tx=x-offset*dx,tz=z-offset*dz;
      // Sunlit three-quarter view at eye level above the ballast: avoids
      // cutting the stack off the top of the screen as the closer stop did.
      const distance=era==="diesel"?53:36;
      for(const side of [1,-1])addReview("train-close","Railway · locomotive close-up",tx+side*dz*distance+dx*13,tz-side*dx*distance+dz*13,tx,tz,{altitude:7.6,pitch:era==="diesel"?.05:.12});
      const cy=era==="diesel"?9:6.8,back=era==="diesel"?12:offset*1.77;
      for(const side of [1,-1])addReview("train-cab","Railway · cab and crew",x-back*dx+side*dz*23,z-back*dz-side*dx*23,x-back*dx,z-back*dz,{altitude:cy,pitch:.13});
    }
  }
  if (siding && FREIGHT_CUTS[era]) {
    const at = trackAtX(siding, 375);
    if (at) layConsist(kit, FREIGHT_CUTS[era], at.p, at.dir);
  }
  const root = new THREE.Group();
  root.name = "rolling-stock";
  kit.addTo(root);root.add(passenger);passenger.name="passenger-consist";
  ensureColor(root);
  scene.add(root);
  const plumes=(passengerKit.steamOutlets||[]).map((p,i)=>createRailPlume(passenger,p,{seed:i+year}));
  const update=(t,camera)=>{
   const motion=control.update(t);
   passenger.position.set(direction[0]*motion.distance,0,direction[1]*motion.distance);
   for(const w of rig.wheels)w.pivot.rotation.x=motion.distance/w.r;
   for(const rod of rig.rods)rod(motion.distance);
   for(const c of rig.crew)c.update(t,motion.speed);
   for(const p of plumes)p.update(t,camera,{direction,speed:motion.speed,distanceAt:control.distanceAt});
  };
  update.control=control;
  root.userData.railRig={plumes,update,control,passenger,wheels:rig.wheels,rods:rig.rods,crew:rig.crew};update(0);
  return update;
}

// Remount key: changes whenever the cars, lamps, rolling stock, or wagons change.
export function vehicleBand(year) {
  const mix = horseMixFor(year);
  const wagon = `${year >= 1925 ? "w2" : year >= 1890 ? "w1" : "w0"}-${mix.wagons.join("")}-${mix.horses.join("")}`;
  return `${carBand(year)}:${lampStyleFor(year)}:${railEraFor(year)}:${wagon}`;
}
