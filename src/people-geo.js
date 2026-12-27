import * as THREE from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";

// Procedural sculpted geometry builders for period pedestrians (no photo textures).
// Every geometry preserves smooth vertex normals across curved surfaces and carries
// a vertex `color` attribute so `instanceColor` tints cleanly with folds and AO.

export function ensureVertexColors(geo, r = 1, g = 1, b = 1) {
  const pos = geo.getAttribute("position");
  const count = pos.count;
  if (!geo.getAttribute("color")) {
    const colors = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
      colors[i * 3] = r;
      colors[i * 3 + 1] = g;
      colors[i * 3 + 2] = b;
    }
    geo.setAttribute("color", new THREE.BufferAttribute(colors, 3));
  }
  return geo;
}

// Compute smooth normals on each indexed part BEFORE converting to non-indexed,
// so merging heterogeneous parts never degrades smooth shading into flat facets.
function mergeParts(parts) {
  const prepped = parts.map((g) => {
    const src = g.clone();
    if (!src.getAttribute("normal")) src.computeVertexNormals();
    const nonIdx = src.index ? src.toNonIndexed() : src;
    nonIdx.deleteAttribute("uv");
    return ensureVertexColors(nonIdx);
  });
  return mergeGeometries(prepped, false);
}

const segs = (lod, hi, lo) => (lod === "lo" ? lo : hi);

const smoothstep = (e0, e1, x) => {
  const t = Math.max(0, Math.min(1, (x - e0) / (e1 - e0)));
  return t * t * (3 - 2 * t);
};

// Smooth elliptical loft with optional pleats, front flattening, bustle curve, and
// seam-free 360-degree vertex normals (plus optional crisp flat end-caps).
// theta = 0 faces +Z (front), theta = PI/2 faces +X, theta = PI faces -Z (back).
export function buildLoft(rings, radialSegs = 24, options = {}) {
  const {
    thetaStart = 0,
    thetaLen = Math.PI * 2,
    capBottom = false,
    capTop = false,
  } = options;
  const openArc = Math.abs(thetaLen - Math.PI * 2) > 1e-4;
  const cols = openArc ? radialSegs + 1 : radialSegs;
  const positions = [];
  const colors = [];
  const indices = [];

  for (let r = 0; r < rings.length; r++) {
    const ring = rings[r];
    const {
      y,
      rx,
      rz,
      ox = 0,
      oz = 0,
      pleatAmp = 0,
      pleatFreq = 8,
      pleatPhase = 0,
      shade = 1.0,
      backBustle = 0,
      frontPinch = 0,
    } = ring;

    for (let c = 0; c < cols; c++) {
      const u = c / radialSegs;
      const theta = thetaStart + u * thetaLen;
      const s = Math.sin(theta);
      const cs = Math.cos(theta);
      const pleatWave = Math.cos(pleatFreq * theta + pleatPhase);
      const pleat = 1 + pleatAmp * pleatWave;

      let x = ox + rx * s * pleat;
      let z = oz + rz * cs * pleat;

      if (backBustle > 0 && cs < 0) {
        z -= backBustle * Math.pow(-cs, 1.55);
      }
      if (frontPinch > 0 && cs > 0) {
        z -= frontPinch * Math.pow(cs, 2.0);
      }

      positions.push(x, y, z);

      const foldShade = pleatAmp !== 0 ? 1 - Math.min(0.16, Math.abs(pleatAmp) * 2.1) * (0.5 - 0.5 * pleatWave) : 1.0;
      const vShade = Math.max(0.55, Math.min(1.06, shade * foldShade));
      colors.push(vShade, vShade, vShade);
    }
  }

  for (let r = 0; r < rings.length - 1; r++) {
    for (let c = 0; c < radialSegs; c++) {
      const cNext = openArc ? c + 1 : (c + 1) % radialSegs;
      const a = r * cols + c;
      const b = r * cols + cNext;
      const d = (r + 1) * cols + c;
      const e = (r + 1) * cols + cNext;
      indices.push(a, b, d);
      indices.push(b, e, d);
    }
  }

  const wallGeo = new THREE.BufferGeometry();
  wallGeo.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  wallGeo.setAttribute("color", new THREE.Float32BufferAttribute(colors, 3));
  wallGeo.setIndex(indices);
  wallGeo.computeVertexNormals();

  if ((!capBottom && !capTop) || openArc) {
    return wallGeo;
  }

  // Keep caps as separate indexed pieces so flat cap normals never crease the smooth side loft
  const parts = [wallGeo];
  const makeCap = (ringIdx, isTop) => {
    const ring = rings[ringIdx];
    const ox = ring.ox || 0;
    const oz = ring.oz || 0;
    const cPos = [ox, ring.y, oz];
    const cs = Math.max(0.55, (ring.shade ?? 1.0) * (isTop ? 1.0 : 0.85));
    const cCol = [cs, cs, cs];
    const cIdx = [];
    for (let c = 0; c < radialSegs; c++) {
      const src = (ringIdx * cols + c) * 3;
      cPos.push(positions[src], positions[src + 1], positions[src + 2]);
      cCol.push(colors[src], colors[src + 1], colors[src + 2]);
    }
    for (let c = 0; c < radialSegs; c++) {
      const n = (c + 1) % radialSegs;
      if (isTop) cIdx.push(0, 1 + c, 1 + n);
      else cIdx.push(0, 1 + n, 1 + c);
    }
    const cg = new THREE.BufferGeometry();
    cg.setAttribute("position", new THREE.Float32BufferAttribute(cPos, 3));
    cg.setAttribute("color", new THREE.Float32BufferAttribute(cCol, 3));
    cg.setIndex(cIdx);
    cg.computeVertexNormals();
    return cg;
  };

  if (capBottom) parts.push(makeCap(0, false));
  if (capTop) parts.push(makeCap(rings.length - 1, true));
  return parts.length === 1 ? wallGeo : mergeParts(parts);
}

// Subtle anatomical pigment variation; all RGB multipliers apply to the
// actor's own skin tone, so faces stay varied without painting on features.
export function facialPigment(vx,vy,vz){
 const g=(x,y,sx,sy)=>Math.exp(-((x/sx)**2+(y/sy)**2));
 const front=smoothstep(.12,.72,vz);
 const cheek=g(Math.abs(vx)-.46,vy+.075,.29,.23)*front;
 const nose=g(vx,vy+.18,.19,.21)*front;
 const lowerEye=g(Math.abs(vx)-.36,vy+.075,.20,.10)*front;
 const temple=g(Math.abs(vx)-.70,vy-.28,.23,.33)*front;
 const lip=g(vx,vy+.35,.28,.10)*front;
 const mottling=(Math.sin(vx*17+vy*9)*Math.cos(vy*21+vz*13)*.008)*front;
 return [1+.035*cheek+.022*nose+.028*lip-.025*temple+mottling,
         1-.036*cheek-.027*nose-.037*lip-.025*lowerEye-.018*temple+mottling,
         1-.045*cheek-.035*nose-.045*lip-.012*lowerEye-.008*temple+mottling];
}

// Sculpted head centered on headPivot (base of skull at y = 0, crown at y = 0.76).
// Includes brow ridge, recessed eye sockets, defined nose bridge/tip + under-nose shadow,
// cheekbone fullness, jaw/chin taper, lip contour, ears, and soft facial AO.
export function makeHeadGeo(lod = "hi") {
  const high=lod!=="lo";
  const geo = new THREE.SphereGeometry(1, high?64:16, high?48:12);
  const pos=geo.getAttribute("position"),colors=new Float32Array(pos.count*3);
  const gauss=(x,y,sx,sy)=>Math.exp(-((x/sx)**2+(y/sy)**2));
  for(let i=0;i<pos.count;i++){
    const vx=pos.getX(i),vy=pos.getY(i),vz=pos.getZ(i),front=smoothstep(.10,.72,vz);
    // Adult skull, flatter forehead and cheeks, stronger mandibular silhouette.
    let x=vx*.279*(1-.19*Math.max(0,-vy)**1.3);
    let y=vy*.378+.379;
    let z=vz*.315-(1-front)*.015;
    const jaw=gauss(Math.abs(vx)-.58,vy+.56,.34,.30)*front;
    x*=1+jaw*.075;
    const cheek=gauss(Math.abs(vx)-.43,vy+.07,.28,.25)*front;
    const socket=gauss(Math.abs(vx)-.36,vy-.055,.22,.17)*front;
    const brow=gauss(Math.abs(vx)-.34,vy-.235,.29,.115)*front;
    const noseBridge=gauss(vx,vy-.075,.115,.32)*front;
    const noseTip=gauss(vx,vy+.165,.158,.125)*front;
    const noseAlar=gauss(Math.abs(vx)-.115,vy+.195,.095,.075)*front;
    const lip=gauss(vx,vy+.355,.28,.105)*front;
    const chin=gauss(vx,vy+.655,.37,.20)*front;
    z+=.037*cheek-.035*socket+.019*brow+.075*noseBridge+.099*noseTip+.030*noseAlar+.019*lip+.052*chin;
    // Subtle nasolabial and mouth contours, no separate toy-like facial slabs.
    const nostril=gauss(Math.abs(vx)-.10,vy+.246,.053,.042)*front;
    const mouth=gauss(vx,vy+.397,.29,.037)*front;
    const philtrum=gauss(vx,vy+.283,.057,.085)*front;
    const smile=gauss(Math.abs(vx)-.29,vy+.32,.083,.19)*front;
    const neckShade=smoothstep(.4,.9,-vy);
    const underEye=gauss(Math.abs(vx)-.39,vy+.072,.20,.075)*front;
    const lipRidge=gauss(Math.abs(vx)-.075,vy+.304,.048,.085)*front;
    z-=.008*mouth+.007*philtrum+.009*nostril+.006*underEye;
    z+=.004*lipRidge;
    const shade=1-.12*socket-.10*neckShade-.25*nostril-.18*mouth-.06*smile-.043*underEye;
    pos.setXYZ(i,x,y,z);
    const pigment=facialPigment(vx,vy,vz);
    colors[i*3]=Math.min(1.055,shade*(1+.048*cheek+.020*lip+.012*noseTip)*pigment[0]);
    colors[i*3+1]=shade*(1-.022*cheek-.022*lip-.008*noseTip)*pigment[1];
    colors[i*3+2]=shade*(1-.036*cheek-.028*lip-.020*noseTip)*pigment[2];
  }
  geo.setAttribute("color",new THREE.BufferAttribute(colors,3));geo.computeVertexNormals();
  // Ears are attached to the head with shallow helix/concha relief, not a
  // deformation that looks like a sharp lump from side-on.
  const ears=[];
  for(const side of [-1,1]){
    const ear=new THREE.SphereGeometry(1,high?28:10,high?24:8);
    const v=ear.getAttribute("position"),c=new Float32Array(v.count*3);
    for(let i=0;i<v.count;i++){
     const x=v.getX(i),y=v.getY(i),z=v.getZ(i),forward=Math.max(0,z);
     // Recessed concha, broad helix and rounded lobe within one pinna.
     const hollow=gauss(x-side*.16,y-.04,.53,.65)*forward;
     const ridge=gauss(x+side*.14,y-.12,.19,.59)*forward;
     const lobe=gauss(x,y+.80,.66,.30);
     v.setXYZ(i,.065*x*(1-.16*lobe),.116*y,.061*z-.033*hollow+.010*ridge);
     const tone=.96-.23*hollow+.04*ridge;
     c.set([tone, tone*(.91-.08*hollow),tone*(.89-.10*hollow)],i*3);
    }
    ear.setAttribute("color",new THREE.BufferAttribute(c,3));
    ear.rotateZ(side*-.13);ear.rotateY(side*.19);ear.translate(side*.268,.37,-.038);
    ear.computeVertexNormals();ears.push(ear);
  }
  return mergeParts([geo,...ears]);
}
// Small recessed almond-shaped lights, with a proportionate iris and a
// subtle dark pupil. The eyelid opening is ~1.1 inches across, not round eyes.
export function makeEyeWhitesGeo(lod="hi"){
 const parts=[];
 for(const side of [-1,1]){
  const eye=new THREE.SphereGeometry(1,segs(lod,24,8),segs(lod,16,6));
  eye.scale(.048,.020,.015);eye.rotateY(side*.14);eye.translate(side*.103,.401,.286);ensureVertexColors(eye,.88,.85,.82);parts.push(eye);
 }
 return mergeParts(parts);
}
// Fine skin-colored eyelid rims follow the almond opening, not floating spheres.
export function makeEyelidsGeo(){
 const parts=[];
 for(const side of [-1,1])for(const upper of [false,true]){
  const points=[];
  for(let j=0;j<=16;j++){
   const a=j*Math.PI/16,x=Math.cos(a)*.046;
   points.push(new THREE.Vector3(side*.103+x,.399+(upper?1:-1)*Math.sin(a)*(upper?.020:.017),.291+Math.sin(a)*.011-side*x*.10));
  }
  const lid=new THREE.TubeGeometry(new THREE.CatmullRomCurve3(points),20,upper?.0045:.0035,6,false);
  ensureVertexColors(lid,upper?.89:.96,upper?.84:.92,upper?.82:.90);parts.push(lid);
 }
 return mergeParts(parts);
}
export function makeIrisesGeo(lod="hi"){
 const parts=[];
 for(const side of [-1,1]){
  const iris=new THREE.SphereGeometry(1,segs(lod,16,7),segs(lod,12,5));iris.scale(.0165,.017,.006);iris.translate(side*.103,.402,.301);ensureVertexColors(iris,.80,.82,.80);
  const ip=iris.getAttribute("position"),ic=iris.getAttribute("color");
  for(let i=0;i<ip.count;i++){
    const dx=(ip.getX(i)-side*.103)/.0165,dy=(ip.getY(i)-.402)/.017;
    const ring=smoothstep(.68,1,Math.hypot(dx,dy)),angle=Math.atan2(dy,dx);
    const shade=.89-ring*.29+Math.sin(angle*17)*.045;
    ic.setXYZ(i,shade,shade*.98,shade*.96);
  }
  parts.push(iris);
  const pupil=new THREE.SphereGeometry(1,12,8);pupil.scale(.0075,.008,.004);pupil.translate(side*.103,.402,.307);ensureVertexColors(pupil,.22,.22,.22);parts.push(pupil);
 }
 return mergeParts(parts);
}
export function makeBrowsGeo(lod="hi"){
 const parts=[];
 for(const side of [-1,1]){
  const points=[new THREE.Vector3(side*.057,.449,.309),new THREE.Vector3(side*.099,.464,.301),new THREE.Vector3(side*.147,.45,.282)];
  const brow=new THREE.TubeGeometry(new THREE.CatmullRomCurve3(points),12,.0065,6,false);
  ensureVertexColors(brow,.80,.77,.72);parts.push(brow);
 }
 return mergeParts(parts);
}
export function makeMouthGeo(lod="hi"){
 const points=[new THREE.Vector3(-.062,.233,.298),new THREE.Vector3(-.025,.236,.318),new THREE.Vector3(0,.232,.323),new THREE.Vector3(.025,.236,.318),new THREE.Vector3(.062,.233,.298)];
 const crease=new THREE.TubeGeometry(new THREE.CatmullRomCurve3(points),16,.0045,6,false);ensureVertexColors(crease,.70,.63,.61);
 const lower=new THREE.SphereGeometry(1,24,12);lower.scale(.050,.009,.011);lower.translate(0,.221,.309);ensureVertexColors(lower,.97,.91,.90);
 return mergeParts([crease,lower]);
}
// Thin shaped moustache and jaw contour with strand-scale color variation.
// This follows the skull rather than the old flat, detached beard polygon.
export function makeBeardGeo(lod="hi"){
 const parts=[];
 for(const side of [-1,1]){
  const curve=new THREE.CatmullRomCurve3([new THREE.Vector3(side*.014,.281,.328),new THREE.Vector3(side*.056,.270,.326),new THREE.Vector3(side*.087,.258,.312)]);
  const mustache=new THREE.TubeGeometry(curve,14,.0105,8,false);ensureVertexColors(mustache,.79,.72,.67);parts.push(mustache);
 }
 const jaw=buildLoft([
  {y:.026,rx:.063,rz:.042,oz:.075,shade:.86},
  {y:.082,rx:.122,rz:.095,oz:.110,shade:.91,pleatAmp:.02,pleatFreq:19},
  {y:.139,rx:.166,rz:.116,oz:.099,shade:.93,pleatAmp:.02,pleatFreq:22},
  {y:.185,rx:.185,rz:.125,oz:.070,shade:.96}
 ],segs(lod,40,12),{thetaStart:-Math.PI*.36,thetaLen:Math.PI*.72});
 parts.push(jaw);return mergeParts(parts);
}
export function makeNeckGeo(lod = "hi") {
  return buildLoft(
    [
      { y: 4.70, rx: 0.200, rz: 0.180, shade: 0.92 },
      { y: 4.86, rx: 0.155, rz: 0.150, shade: 0.98 },
      { y: 5.04, rx: 0.145, rz: 0.145, shade: 0.96 },
      { y: 5.16, rx: 0.150, rz: 0.150, shade: 0.90 },
    ],
    segs(lod, 16, 7),
  );
}

// Smooth, voluminous hair cap using continuous smoothstep blending (no faceted vertex jumps).
export function makeHairBaseGeo(lod="hi"){
 // Open scalp cap: the hairline is higher at the forehead and lower at the
 // nape. Unlike a tinted sphere, no vertices cover the cheeks or eyes.
 const n=segs(lod,64,16),rows=segs(lod,22,8);
 const positions=[],colors=[],indices=[];
 for(let r=0;r<=rows;r++)for(let c=0;c<=n;c++){
  const theta=c/n*Math.PI*2,cs=Math.cos(theta),sn=Math.sin(theta);
  const low=.08+.39*Math.max(0,cs)**.6-.13*Math.max(0,-cs);
  const top=Math.PI/2-.006;
  const phi=low+(top-low)*r/rows;
  const swept=theta+.16*Math.sin(phi*2)+.12*Math.sin(theta-.44)*Math.cos(phi);
  const part=Math.exp(-((Math.sin((theta-.52)/2)/.038)**2))*Math.max(0,Math.cos(phi))**.5;
  const wave=.0037*Math.cos(swept*27+phi*5)+.0021*Math.sin(swept*43-phi*13)-.008*part;
  const radius=.022+wave+.010*Math.sin(phi);
  const x=Math.cos(phi)*sn*(.279+radius);
  const y=Math.sin(phi)*(.378+radius)+.379;
  const z=Math.cos(phi)*cs*(.315+radius)-.01;
  positions.push(x,y,z);
  const shade=.89+.055*Math.cos(swept*27+phi*5)+.032*Math.sin(swept*43-phi*13)+.025*Math.sin(phi*9)-.10*part;
  colors.push(shade,shade*.99,shade*.97);
 }
 for(let r=0;r<rows;r++)for(let c=0;c<n;c++){const a=r*(n+1)+c,b=a+1,d=a+n+1;indices.push(a,b,d,b,d+1,d);}
 const g=new THREE.BufferGeometry();g.setAttribute("position",new THREE.Float32BufferAttribute(positions,3));g.setAttribute("color",new THREE.Float32BufferAttribute(colors,3));g.setIndex(indices);g.computeVertexNormals();return g;
}
export function makeHairBunGeo(lod = "hi") {
  const g = new THREE.SphereGeometry(1, segs(lod, 16, 8), segs(lod, 12, 6));
  g.scale(0.160, 0.140, 0.135);
  g.translate(0, 0.38, -0.34);
  return ensureVertexColors(g, 0.94, 0.94, 0.94);
}

// Smoothly sculpted voluminous bob / swept nape hair
export function makeHairSideBobGeo(lod = "hi") {
  const hood = buildLoft(
    [
      { y: 0.12, rx: 0.33, rz: 0.34, oz: -0.06, pleatAmp: 0.032, pleatFreq: 10, shade: 0.86 },
      { y: 0.28, rx: 0.36, rz: 0.38, oz: -0.04, pleatAmp: 0.028, pleatFreq: 10, shade: 0.94 },
      { y: 0.48, rx: 0.35, rz: 0.38, oz: -0.03, pleatAmp: 0.018, pleatFreq: 10, shade: 0.99 },
      { y: 0.66, rx: 0.28, rz: 0.31, oz: -0.02, shade: 1.00 },
    ],
    segs(lod, 20, 8),
    { thetaStart: Math.PI * 0.32, thetaLen: Math.PI * 1.36 },
  );
  const backRoll = new THREE.SphereGeometry(1, segs(lod, 16, 8), segs(lod, 12, 6));
  backRoll.scale(0.28, 0.18, 0.18);
  backRoll.translate(0, 0.24, -0.25);
  ensureVertexColors(backRoll, 0.92, 0.92, 0.92);
  return mergeParts([hood, backRoll]);
}

// Anatomical men's coat/jacket torso (y = 3.24..4.80)
export function makeTorsoMenGeo(lod = "hi") {
  return buildLoft(
    [
      { y: 3.24, rx: 0.50, rz: 0.33, ox: 0, oz: 0.00, pleatAmp: 0.020, pleatFreq: 8, shade: 0.93 },
      { y: 3.48, rx: 0.46, rz: 0.30, ox: 0, oz: 0.00, pleatAmp: 0.016, pleatFreq: 8, shade: 0.96 },
      { y: 3.88, rx: 0.52, rz: 0.34, ox: 0, oz: 0.02, pleatAmp: 0.012, pleatFreq: 8, shade: 0.99 },
      { y: 4.30, rx: 0.59, rz: 0.36, ox: 0, oz: 0.03, pleatAmp: 0.008, pleatFreq: 8, shade: 1.02 },
      { y: 4.62, rx: 0.62, rz: 0.31, ox: 0, oz: 0.01, pleatAmp: 0.005, pleatFreq: 8, shade: 1.00 },
      { y: 4.80, rx: 0.24, rz: 0.20, ox: 0, oz: 0.00, shade: 0.92 },
    ],
    segs(lod, 32, 10),
    { capBottom: true, capTop: true },
  );
}

export function makeTorsoShirtGeo(lod = "hi") {
  return buildLoft(
    [
      { y: 3.34, rx: 0.39, rz: 0.23, pleatAmp: 0.0, pleatFreq: 10, shade: 0.90 },
      { y: 3.56, rx: 0.435, rz: 0.275, pleatAmp: 0.014, pleatFreq: 10, shade: 0.96 },
      { y: 4.02, rx: 0.53, rz: 0.34, ox: 0, oz: 0.02, pleatAmp: 0.012, pleatFreq: 10, shade: 1.01 },
      { y: 4.44, rx: 0.58, rz: 0.33, ox: 0, oz: 0.02, pleatAmp: 0.008, pleatFreq: 10, shade: 1.02 },
      { y: 4.68, rx: 0.56, rz: 0.28, shade: 0.99 },
      { y: 4.82, rx: 0.22, rz: 0.19, shade: 0.92 },
    ],
    segs(lod, 32, 10),
    { capBottom: true, capTop: true },
  );
}

export function makeTorsoWomenGeo(lod = "hi") {
  return buildLoft(
    [
      { y: 3.36, rx: 0.37, rz: 0.25, pleatAmp: 0.016, pleatFreq: 8, shade: 0.94 },
      { y: 3.62, rx: 0.39, rz: 0.26, pleatAmp: 0.014, pleatFreq: 8, shade: 0.97 },
      { y: 4.08, rx: 0.48, rz: 0.33, ox: 0, oz: 0.045, pleatAmp: 0.009, pleatFreq: 8, shade: 1.02 },
      { y: 4.45, rx: 0.50, rz: 0.28, ox: 0, oz: 0.015, shade: 1.00 },
      { y: 4.65, rx: 0.46, rz: 0.23, shade: 0.98 },
      { y: 4.78, rx: 0.19, rz: 0.17, shade: 0.92 },
    ],
    segs(lod, 32, 10),
    { capBottom: true, capTop: true },
  );
}

export function makePelvisGeo(lod = "hi") {
  return buildLoft(
    [
      { y: 2.68, rx: 0.44, rz: 0.31, shade: 0.90 },
      { y: 2.96, rx: 0.48, rz: 0.33, shade: 0.96 },
      { y: 3.26, rx: 0.455, rz: 0.295, shade: 0.98 },
      { y: 3.42, rx: 0.445, rz: 0.285, shade: 0.78 },
      { y: 3.48, rx: 0.440, rz: 0.280, shade: 0.88 },
    ],
    segs(lod, 22, 8),
    { capBottom: true, capTop: true },
  );
}

// Open-front coat skirt / tails for frock coats and sack suits (y = 2.18..3.44)
export function makeCoatTailGeo(lod = "hi") {
  return buildLoft(
    [
      { y: 2.18, rx: 0.58, rz: 0.40, pleatAmp: 0.030, pleatFreq: 9, shade: 0.90 },
      { y: 2.62, rx: 0.54, rz: 0.37, pleatAmp: 0.024, pleatFreq: 9, shade: 0.94 },
      { y: 3.05, rx: 0.50, rz: 0.34, pleatAmp: 0.016, pleatFreq: 9, shade: 0.97 },
      { y: 3.44, rx: 0.47, rz: 0.31, pleatAmp: 0.009, pleatFreq: 9, shade: 0.95 },
    ],
    segs(lod, 22, 8),
    { thetaStart: Math.PI * 0.16, thetaLen: Math.PI * 1.68 },
  );
}

export function makeShirtFrontGeo(lod = "hi") {
  const vFront = new THREE.ConeGeometry(0.145, 0.78, 4);
  vFront.rotateY(Math.PI / 4);
  vFront.rotateX(Math.PI);
  vFront.scale(1.0, 1.0, 0.24);
  vFront.translate(0, 4.36, 0.366);
  const collarRing = buildLoft(
    [
      { y: 4.66, rx: 0.23, rz: 0.21, ox: 0, oz: 0.02, shade: 0.94 },
      { y: 4.78, rx: 0.19, rz: 0.18, ox: 0, oz: 0.01, shade: 1.00 },
    ],
    segs(lod, 18, 7),
  );
  return mergeParts([vFront, collarRing]);
}

// Modest rounded collar for women's dresses and blouses
export function makeWomanCollarGeo(lod = "hi") {
  return buildLoft(
    [
      { y: 4.62, rx: 0.26, rz: 0.23, oz: 0.02, shade: 0.94 },
      { y: 4.74, rx: 0.21, rz: 0.19, oz: 0.01, shade: 1.00 },
      { y: 4.82, rx: 0.18, rz: 0.17, shade: 0.96 },
    ],
    segs(lod, 18, 7),
  );
}

export function makeLapelsGeo(lod = "hi") {
  const mk = (sx) => {
    // Notched folded cloth; follow the convex chest rather than floating strips.
    const outline=[[.10,3.89,.365],[.33,4.38,.343],[.25,4.45,.365],[.35,4.52,.300],[.22,4.69,.284],[.12,4.56,.355]];
    const triangles=[0,1,2,0,2,5,2,3,4,2,4,5],v=[];
    for(let i=0;i<triangles.length;i+=3){
      const order=sx===1?[0,1,2]:[0,2,1];
      for(const j of order){const [x,y,z]=outline[triangles[i+j]];v.push(x*sx,y,z+.025);}
    }
    const g=new THREE.BufferGeometry();g.setAttribute("position",new THREE.Float32BufferAttribute(v,3));g.computeVertexNormals();
    return ensureVertexColors(g,.90,.90,.90);
  };
  return mergeParts([mk(-1), mk(1)]);
}

export function makeTieGeo(lod = "hi") {
  const knot = new THREE.BoxGeometry(0.075, 0.075, 0.045);
  knot.translate(0, 4.66, 0.375);
  const blade = new THREE.ConeGeometry(0.052, 0.52, 4);
  blade.rotateY(Math.PI / 4);
  blade.rotateX(Math.PI);
  blade.scale(1.0, 1.0, 0.28);
  blade.translate(0, 4.38, 0.386);
  return mergeParts([knot, blade]);
}

export function makeVestGeo(lod = "hi") {
  return buildLoft(
    [
      { y: 3.36, rx: 0.47, rz: 0.320, shade: 0.90 },
      { y: 3.74, rx: 0.51, rz: 0.352, ox: 0, oz: 0.018, shade: 0.97 },
      { y: 4.12, rx: 0.53, rz: 0.368, ox: 0, oz: 0.025, shade: 1.00 },
    ],
    segs(lod, 22, 9),
    { thetaStart: -Math.PI * 0.14, thetaLen: Math.PI * 0.28 },
  );
}

// Curved denim bib + shoulder straps hugging torsoShirt cleanly
export function makeOverallsBibGeo(lod = "hi") {
  const bib = buildLoft(
    [
      { y: 3.36, rx: 0.485, rz: 0.318, shade: 0.94 },
      { y: 3.82, rx: 0.550, rz: 0.375, ox: 0, oz: 0.02, shade: 0.98 },
      { y: 4.24, rx: 0.565, rz: 0.390, ox: 0, oz: 0.025, shade: 1.00 },
    ],
    segs(lod, 22, 9),
    { thetaStart: -Math.PI * 0.24, thetaLen: Math.PI * 0.48 },
  );
  const mkStrap = (sx) => {
    const strap = new THREE.BoxGeometry(0.095, 0.52, 0.52);
    strap.rotateX(-0.14);
    strap.translate(sx * 0.22, 4.46, 0.08);
    return ensureVertexColors(strap, 0.95, 0.95, 0.95);
  };
  return mergeParts([bib, mkStrap(-1), mkStrap(1)]);
}

export function makeShawlGeo(lod = "hi") {
  return buildLoft(
    [
      { y: 3.88, rx: 0.60, rz: 0.38, pleatAmp: 0.028, pleatFreq: 10, shade: 0.90 },
      { y: 4.24, rx: 0.58, rz: 0.36, pleatAmp: 0.020, pleatFreq: 10, shade: 0.97 },
      { y: 4.56, rx: 0.54, rz: 0.30, shade: 1.00 },
      { y: 4.74, rx: 0.24, rz: 0.20, shade: 0.94 },
    ],
    segs(lod, 22, 8),
    { thetaStart: Math.PI * 0.14, thetaLen: Math.PI * 1.72 },
  );
}

export function makeSkirtFullGeo(lod = "hi") {
  return buildLoft(
    [
      { y: 0.26, rx: 0.98, rz: 0.90, pleatAmp: 0.052, pleatFreq: 10, shade: 0.88 },
      { y: 0.98, rx: 0.88, rz: 0.80, pleatAmp: 0.046, pleatFreq: 10, shade: 0.92 },
      { y: 1.85, rx: 0.74, rz: 0.66, pleatAmp: 0.036, pleatFreq: 10, shade: 0.96 },
      { y: 2.75, rx: 0.57, rz: 0.48, pleatAmp: 0.024, pleatFreq: 10, shade: 0.99 },
      { y: 3.25, rx: 0.44, rz: 0.34, pleatAmp: 0.014, pleatFreq: 10, shade: 0.98 },
      { y: 3.44, rx: 0.39, rz: 0.27, pleatAmp: 0.008, pleatFreq: 10, shade: 0.93 },
    ],
    segs(lod, 28, 8),
    { capBottom: true },
  );
}

export function makeSkirtBustleGeo(lod = "hi") {
  return buildLoft(
    [
      { y: 0.26, rx: 0.92, rz: 0.84, backBustle: 0.22, pleatAmp: 0.050, pleatFreq: 10, shade: 0.88 },
      { y: 1.05, rx: 0.82, rz: 0.74, backBustle: 0.28, pleatAmp: 0.044, pleatFreq: 10, shade: 0.92 },
      { y: 2.00, rx: 0.68, rz: 0.58, backBustle: 0.36, pleatAmp: 0.036, pleatFreq: 10, shade: 0.96 },
      { y: 2.82, rx: 0.54, rz: 0.42, backBustle: 0.42, pleatAmp: 0.026, pleatFreq: 10, shade: 1.00 },
      { y: 3.26, rx: 0.43, rz: 0.32, backBustle: 0.20, pleatAmp: 0.014, pleatFreq: 10, shade: 0.98 },
      { y: 3.44, rx: 0.39, rz: 0.27, backBustle: 0.06, pleatAmp: 0.008, pleatFreq: 10, shade: 0.93 },
    ],
    segs(lod, 28, 8),
    { capBottom: true },
  );
}

export function makeSkirtMidGeo(lod = "hi") {
  return buildLoft(
    [
      { y: 1.24, rx: 0.74, rz: 0.70, pleatAmp: 0.046, pleatFreq: 9, shade: 0.89 },
      { y: 1.90, rx: 0.67, rz: 0.61, pleatAmp: 0.038, pleatFreq: 9, shade: 0.94 },
      { y: 2.65, rx: 0.58, rz: 0.48, pleatAmp: 0.022, pleatFreq: 9, shade: 0.98 },
      { y: 3.18, rx: 0.46, rz: 0.34, pleatAmp: 0.012, pleatFreq: 9, shade: 0.99 },
      { y: 3.44, rx: 0.40, rz: 0.28, pleatAmp: 0.006, pleatFreq: 9, shade: 0.93 },
    ],
    segs(lod, 26, 8),
    { capBottom: true },
  );
}

export function makeSkirtShortGeo(lod = "hi") {
  return buildLoft(
    [
      { y: 1.66, rx: 0.72, rz: 0.66, pleatAmp: 0.048, pleatFreq: 10, shade: 0.90 },
      { y: 2.25, rx: 0.65, rz: 0.57, pleatAmp: 0.036, pleatFreq: 10, shade: 0.95 },
      { y: 2.85, rx: 0.56, rz: 0.45, pleatAmp: 0.020, pleatFreq: 10, shade: 0.98 },
      { y: 3.24, rx: 0.45, rz: 0.33, pleatAmp: 0.012, pleatFreq: 10, shade: 0.99 },
      { y: 3.44, rx: 0.40, rz: 0.28, pleatAmp: 0.005, pleatFreq: 10, shade: 0.93 },
    ],
    segs(lod, 26, 8),
    { capBottom: true },
  );
}

// Sculpted 2-segment leg: thigh (hip=0 to knee=-1.36) and calf (knee=0 to ankle=-1.34)
export function makeThighGeo(lod = "hi") {
  const shaft = buildLoft(
    [
      { y: -1.36, rx: 0.160, rz: 0.160, shade: 0.90 },
      { y: -0.95, rx: 0.184, rz: 0.186, shade: 0.95 },
      { y: -0.45, rx: 0.215, rz: 0.218, shade: 0.99 },
      { y: 0.00, rx: 0.228, rz: 0.222, shade: 0.97 },
    ],
    segs(lod, 22, 9),
  );
  const hipCap = new THREE.SphereGeometry(1, segs(lod, 12, 6), segs(lod, 8, 5));
  hipCap.scale(0.220, 0.215, 0.205);
  const kneeCap = new THREE.SphereGeometry(0.158, segs(lod, 12, 6), segs(lod, 8, 5));
  kneeCap.translate(0, -1.36, 0);
  return mergeParts([shaft, hipCap, kneeCap]);
}

export function makeCalfGeo(lod = "hi") {
  const shaft = buildLoft(
    [
      { y: -1.34, rx: 0.112, rz: 0.115, shade: 0.89 },
      { y: -0.92, rx: 0.132, rz: 0.140, oz: -0.01, shade: 0.94 },
      { y: -0.40, rx: 0.166, rz: 0.175, oz: -0.02, shade: 0.99 },
      { y: 0.00, rx: 0.158, rz: 0.158, shade: 0.96 },
    ],
    segs(lod, 22, 9),
  );
  const ankleCap = new THREE.SphereGeometry(0.112, segs(lod, 10, 6), segs(lod, 8, 5));
  ankleCap.translate(0, -1.34, 0);
  return mergeParts([shaft, ankleCap]);
}

export function makeShoeGeo(lod = "hi") {
  const vamp = new THREE.SphereGeometry(1, segs(lod, 12, 6), segs(lod, 8, 5));
  vamp.scale(0.148, 0.105, 0.275);
  vamp.translate(0, -0.115, 0.14);
  const heel = new THREE.BoxGeometry(0.23, 0.10, 0.20);
  heel.translate(0, -0.17, -0.06);
  const sole = new THREE.BoxGeometry(0.25, 0.045, 0.44);
  sole.translate(0, -0.197, 0.17);
  const collar = new THREE.CylinderGeometry(0.125, 0.14, 0.14, segs(lod, 12, 6));
  collar.translate(0, -0.05, 0);
  const parts=[vamp,heel,sole,collar];
  if(lod==="hi"){
    // Toe-cap seam and understated leather laces.
    const seam=new THREE.TubeGeometry(new THREE.CatmullRomCurve3([
      new THREE.Vector3(-.117,-.114,.245),new THREE.Vector3(-.07,-.031,.268),
      new THREE.Vector3(0,-.020,.277),new THREE.Vector3(.07,-.031,.268),
      new THREE.Vector3(.117,-.114,.245)]),16,.0045,5,false);
    ensureVertexColors(seam,.66,.65,.62);parts.push(seam);
    for(let i=0;i<3;i++){
      const z=.040+i*.040,lace=new THREE.CylinderGeometry(.005,.005,.124,5);
      lace.rotateZ(Math.PI/2);lace.translate(0,-.004,z);ensureVertexColors(lace,.62,.59,.55);parts.push(lace);
    }
  }
  return mergeParts(parts);
}

export function makeUpperArmGeo(lod = "hi") {
  const shaft = buildLoft(
    [
      { y: -0.98, rx: 0.138, rz: 0.138, shade: 0.91 },
      { y: -0.52, rx: 0.160, rz: 0.160, shade: 0.97 },
      { y: -0.14, rx: 0.175, rz: 0.175, shade: 1.00 },
      { y: 0.00, rx: 0.168, rz: 0.168, shade: 0.98 },
    ],
    segs(lod, 22, 9),
  );
  const deltoid = new THREE.SphereGeometry(0.168, segs(lod, 12, 6), segs(lod, 8, 5));
  const elbow = new THREE.SphereGeometry(0.138, segs(lod, 10, 6), segs(lod, 8, 5));
  elbow.translate(0, -0.98, 0);
  return mergeParts([shaft, deltoid, elbow]);
}

export function makeForearmGeo(lod = "hi") {
  const shaft = buildLoft(
    [
      { y: -0.86, rx: 0.102, rz: 0.098, shade: 0.90 },
      { y: -0.45, rx: 0.128, rz: 0.124, shade: 0.96 },
      { y: -0.12, rx: 0.140, rz: 0.138, shade: 1.00 },
      { y: 0.00, rx: 0.134, rz: 0.134, shade: 0.97 },
    ],
    segs(lod, 22, 9),
  );
  const wristCap = new THREE.SphereGeometry(0.098, segs(lod, 10, 6), segs(lod, 8, 5));
  wristCap.translate(0, -0.86, 0);
  return mergeParts([shaft, wristCap]);
}

export function makeHandGeo(lod="hi"){
 const palm=new THREE.SphereGeometry(1,segs(lod,20,8),segs(lod,14,6));palm.scale(.061,.125,.089);palm.translate(0,-.111,.008);
 const parts=[palm];
 if(lod==="lo"){const fingers=new THREE.SphereGeometry(1,8,6);fingers.scale(.050,.12,.080);fingers.translate(0,-.25,.014);parts.push(fingers);}
 else{
  for(let i=0;i<4;i++){
   const len=[.137,.159,.148,.116][i],z=-.052+i*.034;
   const finger=new THREE.CapsuleGeometry(.018,len,4,8);finger.rotateZ(-.13-i*.025);finger.translate(.017,-.211-len*.29,z);parts.push(finger);
  }
 }
 const thumb=new THREE.CapsuleGeometry(.026,.073,segs(lod,5,2),segs(lod,10,5));thumb.rotateX(.44);thumb.rotateZ(.24);thumb.translate(0,-.125,.085);parts.push(thumb);
 return mergeParts(parts);
}
export function makePuffSleeveGeo(lod = "hi") {
  const g = new THREE.SphereGeometry(1, segs(lod, 16, 8), segs(lod, 12, 6));
  g.scale(0.195, 0.25, 0.20);
  g.translate(0, -0.22, 0);
  return ensureVertexColors(g, 0.98, 0.98, 0.98);
}

export function makeHatCrownCylGeo(lod = "hi") {
  const g = new THREE.CylinderGeometry(0.32, 0.36, 1.0, segs(lod, 22, 8));
  return ensureVertexColors(g, 0.96, 0.96, 0.96);
}

export function makeFedoraCrownGeo(lod = "hi") {
  return buildLoft(
    [
      { y: -0.20, rx: 0.36, rz: 0.40, shade: 0.92 },
      { y: -0.02, rx: 0.34, rz: 0.39, shade: 0.98 },
      { y: 0.16, rx: 0.25, rz: 0.36, frontPinch: 0.03, shade: 1.00 },
      { y: 0.22, rx: 0.18, rz: 0.30, frontPinch: 0.04, shade: 0.94 },
    ],
    segs(lod, 22, 8),
    { capBottom: true, capTop: true },
  );
}

export function makeHatDomeGeo(lod = "hi") {
  const g = new THREE.SphereGeometry(1, segs(lod, 20, 8), segs(lod, 14, 6));
  g.scale(0.36, 0.32, 0.38);
  return ensureVertexColors(g, 0.96, 0.96, 0.96);
}

export function makeHatBrimCurvedGeo(lod = "hi") {
  const geo = new THREE.CylinderGeometry(1.0, 1.0, 0.055, segs(lod, 28, 10), 1);
  const pos = geo.getAttribute("position");
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const r = Math.hypot(x, z);
    const curl = Math.max(0, r - 0.35) * (0.14 * (x * x) - 0.09 * (z * z));
    pos.setY(i, y + curl);
  }
  geo.computeVertexNormals();
  return ensureVertexColors(geo, 0.95, 0.95, 0.95);
}

export function makeHatBrimFlatGeo(lod = "hi") {
  const g = new THREE.CylinderGeometry(1.0, 1.0, 0.045, segs(lod, 28, 10));
  return ensureVertexColors(g, 0.97, 0.97, 0.97);
}

export function makeHatBandGeo(lod = "hi") {
  const g = new THREE.CylinderGeometry(0.37, 0.38, 0.11, segs(lod, 22, 8));
  return ensureVertexColors(g, 0.92, 0.92, 0.92);
}

export function makeBonnetGeo(lod = "hi") {
  const hood = buildLoft(
    [
      { y: -0.20, rx: 0.42, rz: 0.46, shade: 0.88 },
      { y: 0.04, rx: 0.45, rz: 0.50, shade: 0.96 },
      { y: 0.28, rx: 0.39, rz: 0.43, shade: 1.00 },
      { y: 0.40, rx: 0.25, rz: 0.29, shade: 0.96 },
    ],
    segs(lod, 32, 10),
    { thetaStart: Math.PI * 0.24, thetaLen: Math.PI * 1.52 },
  );
  const back = new THREE.SphereGeometry(1, segs(lod, 16, 8), segs(lod, 12, 6));
  back.scale(0.36, 0.34, 0.34);
  back.translate(0, 0.06, -0.13);
  return mergeParts([hood, back]);
}

// Small everyday paper-wrapped purchase, with twine loops. Origin is at
// wrist; the item hangs from the grip and moves with the hand.
export function makeParcelGeo(){
 const b=new THREE.BoxGeometry(.36,.41,.55);b.translate(.045,-.43,.03);ensureVertexColors(b,1,.96,.91);
 const p=[b];
 for(const theta of [0,Math.PI/2]){
  const loop=new THREE.TorusGeometry(.205,.010,5,18);loop.scale(1,1.12,1);loop.rotateY(theta);loop.translate(.046,-.43,.03);ensureVertexColors(loop,.60,.56,.49);p.push(loop);
 }
 return mergeParts(p);
}
export function makeShoppingBagGeo(){
 const b=buildLoft([{y:-.72,rx:.15,rz:.23,shade:.83},{y:-.33,rx:.18,rz:.25,shade:.97}],12,{capBottom:true,capTop:true});
 const parts=[b];
 for(const sx of [-.13,.13]){
  const handle=new THREE.TubeGeometry(new THREE.CatmullRomCurve3([new THREE.Vector3(sx,-.34,-.12),new THREE.Vector3(sx,-.17,.0),new THREE.Vector3(sx,-.34,.12)]),12,.011,5,false);
  ensureVertexColors(handle,.67,.60,.52);parts.push(handle);
 }
 return mergeParts(parts);
}
