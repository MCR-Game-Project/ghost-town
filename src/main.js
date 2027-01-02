import {createRainField,setWeather,WEATHER_PRESETS,townWeather} from "./weather.js";
import {createDaylightRig,createDaylightSky} from "./daylight.js";
import {createContactLighting} from "./contact-lighting.js";
import { architecturalProfile } from "./architecture-profile.js";
import { commercialProfile } from "./commercial-profile.js";
import { correctLandmarks } from "./historic-landmarks.js";
import { correctHistoricParks } from "./historic-parks.js";
import * as THREE from "three";
import { resolveStartYear } from "./start-year.js";
import { createYearBuildLock } from "./year-build-lock.js";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { buildTown } from "./town.js";
import { loadPhotographicSurfaces } from "./textures.js";
import { ORIENT, platToEnu, worldToPlat, mirrorPlat } from "./orient.js";
import { planTimeChange, animateTimeChange } from "./time-change.js";
import { vehicleBand } from "./vehicles.js";
import { peopleBand } from "./people.js";
import { disposeObjects } from "./dispose-town.js";
import { bindPhotoViewer, openBuildingPhotos } from "./photo-album.js";

const params = new URLSearchParams(location.search);
const shot = params.get("shot");
const demoMode = !shot && params.get("demo") === "1";

const canvas = document.getElementById("view");
const renderer = new THREE.WebGLRenderer({
  canvas,
  antialias: true,
  powerPreference: "high-performance",
});
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, shot ? 2 : 1.6));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.localClippingEnabled = true;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.02;

const scene = new THREE.Scene();
scene.background = new THREE.Color(0xb9d0e4);
scene.fog = new THREE.FogExp2(0xb7c9d6, 0.00016);
scene.environmentIntensity = 0.5;

const atmosphere=createDaylightSky();
const sky=atmosphere.sky;
scene.add(sky);
let photoSky=null, photoEnvironment=null, proceduralEnvironment=null;
const camera = new THREE.PerspectiveCamera(66, window.innerWidth / window.innerHeight, 0.25, 40000);
camera.rotation.order = "YXZ";

const daylight=createDaylightRig(scene,renderer,{quality:shot?"cinema":"balanced"});
const contact=createContactLighting(renderer);
const rainField=createRainField(scene);
const motionPreference=matchMedia("(prefers-reduced-motion: reduce)");
let weatherKey="dry";
let lightingQuality=shot?"cinema":"balanced";

function bakeEnvironment() {
  const env = new THREE.Scene();
  const dome = new THREE.Mesh(new THREE.SphereGeometry(40, 24, 14), sky.material);
  const ground = new THREE.Mesh(
    new THREE.SphereGeometry(40, 16, 8, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2),
    new THREE.MeshBasicMaterial({ color: "#8aa07a", side: THREE.BackSide }),
  );
  env.add(dome, ground);
  const pmrem = new THREE.PMREMGenerator(renderer);
  const map = pmrem.fromScene(env, 0.04).texture;
  pmrem.dispose();
  proceduralEnvironment?.dispose();
  proceduralEnvironment=map;
  scene.environment = map;
}
bakeEnvironment();

// Use the illustrated sky in both the root and GitHub Pages builds. Retain
// the procedural sky and lighting if an optional visual asset fails to load.
async function loadPhotographicSky() {
  try {
    const texture = await new THREE.TextureLoader().loadAsync(
      `${import.meta.env.BASE_URL}visuals/afternoon-sky.webp`,
    );
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.mapping = THREE.EquirectangularReflectionMapping;
    const pmrem = new THREE.PMREMGenerator(renderer);
    const previous = scene.environment;
    try {
      photoEnvironment=pmrem.fromEquirectangular(texture).texture;
      photoSky=texture;
      scene.environment=photoEnvironment;
      scene.environmentIntensity = 0.65;
      scene.environmentRotation.y = Math.PI;
      scene.background = texture;
      scene.backgroundIntensity = 1.05;
      scene.backgroundRotation.y = Math.PI;
      sky.visible = false;
      if(previous!==proceduralEnvironment)previous?.dispose();
    } finally {
      pmrem.dispose();
    }
  } catch (error) {
    console.warn("Using procedural sky:", error);
  }
}

function setLighting(name){
  daylight.setPreset(name);atmosphere.setPreset(name);
  scene.fog.color.set(name==="overcast"?0xd2d8dc:0xb7c9d6);
  scene.fog.density=(name==="overcast"?.00055:.00016)+WEATHER_PRESETS[weatherKey].fog;
  if(name==="afternoon"&&photoSky){
    scene.environment=photoEnvironment;scene.background=photoSky;scene.backgroundRotation.y=Math.PI;scene.environmentRotation.y=Math.PI;sky.visible=false;
  }else{
    scene.background=new THREE.Color(0xb9d0e4);scene.environmentRotation.y=0;sky.visible=true;bakeEnvironment();
  }
}

const orbit = new OrbitControls(camera, canvas);
orbit.enableDamping = true;
orbit.enableZoom = false;
orbit.maxPolarAngle = Math.PI / 2.08;
orbit.minDistance = 8;
orbit.maxDistance = 22000;
orbit.enabled = false;
orbit.target.set(-180, 0, 20);

const player = new THREE.Vector3(48, 0, -160);
let yaw = 1.05;
let pitch = -0.08;
let bob = 0;
let mode = "walk";
let colliders = [];
let picks = null;
let townUpdate = null;
let railControl = null;
const railButton=document.getElementById('rail-depart');
railButton.addEventListener('click',()=>{
  if(!railControl?.available)return;
  if(railControl.state==='parked')railControl.depart();else railControl.reset();
  railButton.textContent=railControl.state==='parked'?'Depart train':'Return train to depot';
});
let town = null;
let townSource = null;
let populationByYear = new Map();
let townPatches = {};
let shownBuiltYear = null;
let shownSliderYear = null;
let syncYearControls = () => {};
const yearBuildLock = createYearBuildLock(year => {
  const status = document.getElementById("status");
  status.hidden = year === null;
  status.textContent = year === null ? "" : `Building ${year}… Please wait.`;
  document.getElementById("change-replay").disabled = year !== null;
  syncYearControls();
});
const townGroup = new THREE.Group();
townGroup.name = "town";
townGroup.rotation.y = ORIENT;
scene.add(townGroup);
const keys = new Set();
let eye = 5.5;
const raycaster = new THREE.Raycaster();
const clock = new THREE.Clock();
let timeChange = null;
let changeClock = 0, lastChangeFrame = 0, changePaused = false;
let example = null, exampleTimer = null, selectHistoricalYear = null;
const EXAMPLES = {
  construct: { from: 1870, to: 1880, id: "bushnell-house-9", title: "Bushnell House · construction", stand: {x:-122,z:115}, look:{x:-122,z:230}, detail:"The hotel appears in the later model. Watch the illustrative foundation, crew, hoist and scaffolding; exact construction date is not documented." },
  demolish: { from: 1950, to: 1960, id: "cole-building-10", title: "Cole Block · demolition", stand:{x:-67,z:125}, look:{x:-67,z:215}, detail:"The centennial history says the Cole Block had recently been torn down by 1954. The sequence is an interpretation." },
  fire: { from: 1930, to: 1940, id: "west-side-school-1897", title:"West Side School · fire", stand:{x:1280,z:-791}, look:{x:1150,z:-791}, detail:"The school burned in August 1936. The flames, smoke and damage are illustrative, not a recorded reenactment." },
};
const changePanel = document.getElementById("time-change");
function showChange(title, detail, phase, progress=0) {
  changePanel.hidden = false;
  document.getElementById("change-title").textContent = title;
  document.getElementById("change-detail").textContent = detail;
  showChangePhase(phase, progress);
}
function showChangePhase(phase, progress) {
  const label = document.getElementById("change-phase");
  if (label.textContent !== phase) label.textContent = phase;
  document.getElementById("change-progress").value = Math.round(progress * 100);
}
function finishTimeChange() {
  if (timeChange) { timeChange.finish(); timeChange = null; }
  changePaused = false;
  document.getElementById("change-pause").hidden = true;
  document.getElementById("change-pause").textContent = "Pause";
}
function cancelExample() {
  clearTimeout(exampleTimer);
  example = null;
  finishTimeChange();
  changePanel.hidden = true;
  document.getElementById("change-replay").hidden = true;
}
function beginExample(key) {
  if (yearBuildLock.busy || !town || !selectHistoricalYear || !EXAMPLES[key]) return;
  const e = EXAMPLES[key];
  cancelExample();
  example = {key, stage:"before"};
  setDrawer(false);
  document.getElementById("help").hidden = true;
  keys.clear();
  showChange(e.title,e.detail,"Before the change");
  document.getElementById("change-replay").hidden = false;
  selectHistoricalYear(e.from, "example");
}
function beforeExampleMounted() {
  if (!example || example.stage !== "before") return;
  const e = EXAMPLES[example.key];
  const stand = nearestClear(e.stand.x, e.stand.z);
  landAndWalk(stand,e.look);
  pitch = example.key === "fire" ? .14 : .11;
  applyWalkCamera();
  showChange(e.title,e.detail,"Before the change");
  const advanceExample = () => {
    if (!example || example.stage !== "before") return;
    if (yearBuildLock.busy) {
      exampleTimer = setTimeout(advanceExample, 150);
      return;
    }
    example.stage = "after";
    selectHistoricalYear(e.to,"example");
  };
  exampleTimer = setTimeout(advanceExample,1500);
}
document.getElementById("change-replay").addEventListener("click", () => {if(example)beginExample(example.key);});
document.getElementById("change-pause").addEventListener("click", () => {
  if (!timeChange) return;
  changePaused = !changePaused;
  document.getElementById("change-pause").textContent = changePaused ? "Resume" : "Pause";
});
document.getElementById("change-close").addEventListener("click",cancelExample);


function lookVector() {
  return new THREE.Vector3(-Math.sin(yaw), 0, -Math.cos(yaw));
}

function vPlat(x, y, z) {
  const p = platToEnu(x, z);
  return new THREE.Vector3(p.x, y, p.z);
}

function applyWalkCamera() {
  camera.position.copy(vPlat(player.x, eye + bob, player.z));
  camera.rotation.order = "YXZ";
  camera.rotation.y = yaw + ORIENT;
  camera.rotation.x = pitch;
}

function blocked(x, z) {
  for (const c of colliders) {
    if (x > c.minX - 1.4 && x < c.maxX + 1.4 && z > c.minZ - 1.4 && z < c.maxZ + 1.4) return true;
  }
  return false;
}

function tryMove(nx, nz) {
  if (!blocked(nx, player.z)) player.x = nx;
  if (!blocked(player.x, nz)) player.z = nz;
}

const QUALITY = {
  fast: { dpr: 1, shadow: 1024, aniso: 2 },
  street: { dpr: 1.5, shadow: 2048, aniso: 8 },
  fine: { dpr: 2, shadow: 4096, aniso: 16 },
};

function applyQuality(name) {
  const q = QUALITY[name] || QUALITY.street;
  const cap = renderer.capabilities.getMaxAnisotropy();
  const native = window.devicePixelRatio || 1;
  const desired = name === "fine" ? Math.max(1.4, Math.min(native, q.dpr)) : Math.min(native, q.dpr);
  renderer.setPixelRatio(Math.min(desired, Math.sqrt(4300000 / (window.innerWidth * window.innerHeight))));
  renderer.setSize(window.innerWidth, window.innerHeight);
  lightingQuality=name==="fine"?"cinema":name==="fast"?"fast":"balanced";
  daylight.setQuality(lightingQuality);
  scene.traverse((obj) => {
    const list = obj.material ? (Array.isArray(obj.material) ? obj.material : [obj.material]) : [];
    for (const mat of list) {
      for (const key of ["map", "normalMap", "roughnessMap"]) {
        const tex = mat[key];
        if (!tex) continue;
        tex.anisotropy = Math.min(q.aniso, cap);
        tex.needsUpdate = true;
      }
    }
  });
}

let lockExitReason = null;
let wasLocked = false;
let lockCooldown = false;

function menuIsOpen() {
  return !document.getElementById("help").hidden;
}

function syncHint() {
  const clean = document.body.classList.contains("clean");
  document.body.dataset.mode = mode;
  document.getElementById("walk-hint").hidden = clean || mode !== "walk" || menuIsOpen();
  document.getElementById("overview-hint").hidden = clean || mode !== "overview";
}

function showMenu(focusStart) {
  if (lockExitReason === "overview") return;
  if (document.pointerLockElement) {
    lockExitReason = "menu";
    document.exitPointerLock();
  }
  document.getElementById("help").hidden = false;
  if (focusStart) document.getElementById("menu-stop").hidden = false;
  syncHint();
  if (focusStart) document.getElementById("menu-stop").focus({ preventScroll: true });
}

function releaseToMenu() {
  lockCooldown = true;
  lockExitReason = "menu";
  keys.clear();
  showMenu(true);
  window.setTimeout(() => {
    lockCooldown = false;
  }, 400);
}

// The 1854 plat fits in a smaller box. Later streets, including Lakelawn, sit outside it.
// Three miles from Hail and the tracks is about 15,840 feet.
const REACH_X = [-17000, 17000];
const REACH_Z = [-17000, 17000];

function frameOverview() {
  const wide = shownBuiltYear >= 1970;
  const focus = wide ? vPlat(-400, 0, 3000) : vPlat(-160, 0, 0);
  orbit.target.copy(focus);
  // Sit the camera due south of the focus so true north is toward the top of the picture.
  camera.position.set(focus.x, wide ? 4000 : 980, focus.z + (wide ? 320 : 820));
  orbit.update();
  setOverviewCaption();
}

function setOverviewCaption() {
  const where = document.getElementById("where");
  if (!where || mode !== "overview") return;
  where.textContent = shownBuiltYear >= 1970
    ? "Looking down on the town, with Lakelawn to the southeast"
    : "Looking down on Hail, Hurst, and the two railroads";
}

function enterOverview() {
  flight = null;
  mode = "overview";
  lockExitReason = "overview";
  if (document.pointerLockElement) document.exitPointerLock();
  else lockExitReason = null;
  canvas.classList.remove("looking");
  orbit.enabled = true;
  frameOverview();
  document.getElementById("help").hidden = true;
  document.getElementById("mode").textContent = "Street view";
  document.getElementById("card").hidden = true;
  syncHint();
}

function enterWalk() {
  flight = null;
  mode = "walk";
  orbit.enabled = false;
  document.getElementById("mode").textContent = "Aerial view";
  applyWalkCamera();
  syncHint();
}

const groundPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
const _compassQuat = new THREE.Quaternion();
let flight = null;
let overviewClickTimer = 0;

function easeInOut(t) {
  return t < 0.5 ? 2 * t * t : 1 - ((-2 * t + 2) ** 2) / 2;
}

function pointerNdc(event) {
  const rect = canvas.getBoundingClientRect();
  return new THREE.Vector2(
    ((event.clientX - rect.left) / rect.width) * 2 - 1,
    -((event.clientY - rect.top) / rect.height) * 2 + 1,
  );
}

function groundUnderPointer(event) {
  raycaster.setFromCamera(pointerNdc(event), camera);
  const hit = new THREE.Vector3();
  if (!raycaster.ray.intersectPlane(groundPlane, hit)) return null;
  const plat = worldToPlat(hit.x, hit.z);
  plat.x = Math.max(REACH_X[0], Math.min(REACH_X[1], plat.x));
  plat.z = Math.max(REACH_Z[0], Math.min(REACH_Z[1], plat.z));
  return { world: vPlat(plat.x, 0, plat.z), plat };
}

function nearestClear(x, z) {
  if (!blocked(x, z)) return new THREE.Vector3(x, 0, z);
  for (let radius = 6; radius <= 96; radius += 6) {
    for (let step = 0; step < 10; step++) {
      const angle = (step / 10) * Math.PI * 2;
      const nx = x + Math.cos(angle) * radius;
      const nz = z + Math.sin(angle) * radius;
      if (!blocked(nx, nz)) return new THREE.Vector3(nx, 0, nz);
    }
  }
  return new THREE.Vector3(x, 0, z);
}

function startFlight(toPos, toTarget, seconds, land) {
  flight = {
    fromPos: camera.position.clone(),
    toPos,
    fromTarget: orbit.target.clone(),
    toTarget,
    started: performance.now(),
    seconds,
    land,
  };
  orbit.enabled = false;
}

function landAndWalk(stand, look) {
  player.set(stand.x, 0, stand.z);
  const dx = look.x - stand.x;
  const dz = look.z - stand.z;
  if (Math.hypot(dx, dz) > 1) yaw = Math.atan2(-dx, -dz);
  pitch = -0.06;
  bob = 0;
  flight = null;
  mode = "walk";
  orbit.enabled = false;
  document.getElementById("mode").textContent = "Aerial view";
  document.getElementById("help").hidden = true;
  applyWalkCamera();
  syncHint();
}

function flyToward(hit, allTheWay) {
  if (!hit || flight) return;
  const cam = camera.position.clone();
  if (allTheWay || cam.y < 26) {
    let dx = cam.x - hit.world.x;
    let dz = cam.z - hit.world.z;
    let len = Math.hypot(dx, dz);
    if (len < 8) {
      dx = 0;
      dz = 18;
      len = 18;
    }
    const standWorld = worldToPlat(hit.world.x + (dx / len) * 16, hit.world.z + (dz / len) * 16);
    const stand = nearestClear(standWorld.x, standWorld.z);
    startFlight(vPlat(stand.x, eye, stand.z), vPlat(hit.plat.x, 5, hit.plat.z), 1.15, {
      stand,
      look: hit.plat,
    });
    return;
  }
  const next = hit.world.clone().add(cam.clone().sub(hit.world).multiplyScalar(0.46));
  next.y = Math.max(next.y, 20);
  const delta = next.clone().sub(cam);
  startFlight(next, orbit.target.clone().add(delta), 0.72, null);
}

function zoomTowardPointer(event) {
  if (flight) return;
  const hit = groundUnderPointer(event);
  if (!hit) return;
  const cam = camera.position.clone();
  const dist = cam.distanceTo(hit.world);
  if (event.deltaY < 0 && (cam.y < 18 || dist < 24)) {
    flyToward(hit, true);
    return;
  }
  const factor = Math.exp(event.deltaY * 0.00115);
  const next = hit.world.clone().add(cam.clone().sub(hit.world).multiplyScalar(factor));
  if (next.y < 8) {
    flyToward(hit, true);
    return;
  }
  if (next.y > 16000) return;
  const delta = next.clone().sub(cam);
  camera.position.copy(next);
  orbit.target.add(delta);
  orbit.update();
}

function goToPlace(place) {
  player.set(place.x, 0, place.z);
  const dx = place.look[0] - place.x;
  const dz = place.look[1] - place.z;
  yaw = Math.atan2(-dx, -dz);
  pitch = place.pitch ?? -0.05;
  if (mode !== "walk") enterWalk();
  applyWalkCamera();
  const where = document.getElementById("where");
  if (place.blurb) where.textContent = place.blurb;
}

let dragging = false;
let photoTap = null;
canvas.addEventListener("pointerdown", (event) => {
  if (event.pointerType === "mouse" && event.button !== 0) return;
  dragging = true;
  photoTap = { x: event.clientX, y: event.clientY, moved: 0, id: event.pointerId };
});
window.addEventListener("pointermove", (event) => {
  if (!photoTap || event.pointerId !== photoTap.id) return;
  photoTap.moved = Math.max(
    photoTap.moved,
    Math.hypot(event.clientX - photoTap.x, event.clientY - photoTap.y),
  );
});
window.addEventListener("pointerup", (event) => {
  dragging = false;
  if (!photoTap || event.pointerId !== photoTap.id) return;
  const tap = photoTap;
  photoTap = null;
  if (photoViewerOpen() || tap.moved > 8) return;
  if (mode === "walk") openMarkerPhotos(event);
});
window.addEventListener("pointercancel", () => {
  photoTap = null;
});
window.addEventListener("pointermove", (event) => {
  // Fingers are handled below by position, since phones do not all report movementX.
  if (event.pointerType === "touch") return;
  if (mode !== "walk") return;
  if (event.target instanceof Element && event.target.closest("#stats, #tools, #help, #walk-hint")) return;
  const locked = document.pointerLockElement === canvas;
  if (!locked && !dragging) return;
  const sens = locked ? 0.0022 : 0.0055;
  yaw -= event.movementX * sens;
  pitch = Math.max(-1.15, Math.min(1.05, pitch - event.movementY * sens));
});

// Drag a finger on the picture to look around while walking. Each finger is
// tracked on its own, so holding a walk arrow does not also turn the view.
const lookTouches = new Map();
canvas.addEventListener("pointerdown", (event) => {
  if (event.pointerType !== "touch") return;
  lookTouches.set(event.pointerId, { x: event.clientX, y: event.clientY });
});
window.addEventListener("pointermove", (event) => {
  const last = lookTouches.get(event.pointerId);
  if (!last) return;
  const dx = event.clientX - last.x;
  const dy = event.clientY - last.y;
  last.x = event.clientX;
  last.y = event.clientY;
  if (mode !== "walk") return;
  yaw -= dx * 0.006;
  pitch = Math.max(-1.15, Math.min(1.05, pitch - dy * 0.006));
});
for (const type of ["pointerup", "pointercancel"]) {
  window.addEventListener(type, (event) => lookTouches.delete(event.pointerId));
}

document.addEventListener("pointerlockchange", () => {
  const locked = document.pointerLockElement === canvas;
  canvas.classList.toggle("looking", locked);
  // Letting go of the mouse must not open the menu. That menu is what
  // covered the year slider. Only Esc, Q, or Stop walking asks for it.
  wasLocked = locked;
  if (!locked && lockExitReason !== "menu") lockExitReason = null;
  syncHint();
});

function exitKey(event) {
  return event.code === "Escape" || event.code === "KeyQ" || event.code === "Tab";
}

window.addEventListener("keydown", (event) => {
  if (demoMode || photoViewerOpen() || event.target.closest?.("input, select, button, a, textarea")) return;
  if (exitKey(event) && mode === "walk" && !menuIsOpen()) {
    if (event.code !== "Escape") event.preventDefault();
    releaseToMenu();
    return;
  }
  keys.add(event.code);
  if (event.code === "KeyM") {
    document.getElementById("help").hidden = true;
    if (mode === "walk") enterOverview();
    else enterWalk();
  }
}, true);
window.addEventListener("keyup", (event) => {
  keys.delete(event.code);
  if (event.code === "Escape" && mode === "walk" && !menuIsOpen()) releaseToMenu();
}, true);

document.getElementById("start").addEventListener("click", () => {
  lockCooldown = false;
  document.getElementById("help").hidden = true;
  enterWalk();
});
document.getElementById("stop").addEventListener("click", () => {
  releaseToMenu();
});
document.getElementById("menu-stop").addEventListener("click", () => {
  releaseToMenu();
});
document.getElementById("overview").addEventListener("click", () => {
  document.getElementById("help").hidden = true;
  enterOverview();
});
document.getElementById("mode").addEventListener("click", () => {
  document.getElementById("help").hidden = true;
  if (mode === "walk") enterOverview();
  else enterWalk();
});
let overviewPointer = null;
canvas.addEventListener("pointerdown", (event) => {
  if (mode !== "overview" || event.button !== 0) return;
  overviewPointer = { x: event.clientX, y: event.clientY };
});
canvas.addEventListener("pointerup", (event) => {
  if (!overviewPointer || mode !== "overview") {
    overviewPointer = null;
    return;
  }
  const moved = Math.hypot(event.clientX - overviewPointer.x, event.clientY - overviewPointer.y);
  overviewPointer = null;
  if (moved > 7) return;
  if (openMarkerPhotos(event)) return;
  const hit = groundUnderPointer(event);
  if (!hit) return;
  window.clearTimeout(overviewClickTimer);
  overviewClickTimer = window.setTimeout(() => flyToward(hit, false), 260);
});
canvas.addEventListener("dblclick", (event) => {
  if (mode !== "overview") return;
  event.preventDefault();
  window.clearTimeout(overviewClickTimer);
  flyToward(groundUnderPointer(event), true);
});
canvas.addEventListener(
  "wheel",
  (event) => {
    if (mode !== "overview") return;
    event.preventDefault();
    zoomTowardPointer(event);
  },
  { passive: false },
);

document.querySelectorAll("#touch button").forEach((btn) => {
  const code = btn.dataset.key;
  const down = (event) => {
    event.preventDefault();
    keys.add(code);
  };
  const up = (event) => {
    event.preventDefault();
    keys.delete(code);
  };
  btn.addEventListener("pointerdown", down);
  btn.addEventListener("contextmenu", (event) => event.preventDefault());
  btn.addEventListener("pointerup", up);
  btn.addEventListener("pointercancel", up);
});

// Phone layout: one Menu button opens the year, Go to, and Picture drawer.
// On a desktop the button is hidden and the panels are already stacked.
const menuButton = document.getElementById("menu-btn");
function setDrawer(open) {
  if (open && document.getElementById("stats").classList.contains("open")) document.getElementById("stats-toggle").click();
  document.body.classList.toggle("menu-open", open);
  menuButton.setAttribute("aria-expanded", open ? "true" : "false");
  menuButton.textContent = open ? "Close settings" : "Settings";
}
menuButton.addEventListener("click", () => setDrawer(!document.body.classList.contains("menu-open")));
canvas.addEventListener("pointerdown", () => setDrawer(false));
document.getElementById("mode").addEventListener("click", () => setDrawer(false));
document.getElementById("places").addEventListener("change", () => setDrawer(false));
document.getElementById("stop").addEventListener("click", () => setDrawer(false));
document.getElementById("controls-help").addEventListener("click", () => { setDrawer(false); showMenu(false); });
const fullscreen = document.getElementById("fullscreen");
fullscreen.addEventListener("click", async () => {
  try { if (document.fullscreenElement) await document.exitFullscreen(); else await document.documentElement.requestFullscreen(); }
  catch { fullscreen.textContent = "Fullscreen unavailable"; }
});
document.addEventListener("fullscreenchange", () => { fullscreen.textContent = document.fullscreenElement ? "Exit fullscreen" : "Fullscreen"; });

// On a phone a small year dial sits in the top right corner. It works the
// slider's own - and + buttons, so both always show the same year stop.
const dialYear = document.querySelector("#dial-year b");
const dialEarlier = document.getElementById("dial-earlier");
const dialLater = document.getElementById("dial-later");
function syncDial() {
  const readout = document.getElementById("year-readout");
  const earlier = document.getElementById("year-earlier");
  const later = document.getElementById("year-later");
  if (!readout || !earlier || !later) return;
  const year = readout.firstChild ? readout.firstChild.textContent.trim() : "";
  if (dialYear.textContent !== year) dialYear.textContent = year;
  dialEarlier.disabled = yearBuildLock.busy || earlier.disabled;
  dialLater.disabled = yearBuildLock.busy || later.disabled;
}
dialEarlier.addEventListener("click", () => document.getElementById("year-earlier")?.click());
dialLater.addEventListener("click", () => document.getElementById("year-later")?.click());
new MutationObserver(syncDial).observe(document.getElementById("timeline-host"), {
  childList: true,
  characterData: true,
  attributes: true,
  attributeFilter: ["disabled"],
  subtree: true,
});

// On a phone the building card shows only its name; a tap opens the notes.
const buildingCard = document.getElementById("card");
buildingCard.addEventListener("click", () => buildingCard.classList.toggle("expanded"));
const cardTitle = document.getElementById("card-title");
let cardFor = "";
new MutationObserver(() => {
  if (cardTitle.textContent === cardFor) return;
  cardFor = cardTitle.textContent;
  buildingCard.classList.remove("expanded");
}).observe(
  cardTitle,
  { childList: true, characterData: true, subtree: true },
);

// Keep a pinch from zooming the whole page on a phone (iOS ignores user-scalable).
if (window.matchMedia("(pointer: coarse)").matches) {
  document.addEventListener("gesturestart", (event) => event.preventDefault());
}

function describePlace() {
  if (!town) return;
  let cross = null;
  let para = null;
  let crossDist = Infinity;
  let paraDist = Infinity;
  for (const street of town.streets) {
    if (street.axis === "z") {
      const dist = Math.abs(player.x - street.at);
      if (dist < crossDist) {
        crossDist = dist;
        cross = street;
      }
    } else {
      const dist = Math.abs(player.z - street.at);
      if (dist < paraDist) {
        paraDist = dist;
        para = street;
      }
    }
  }
  const forward = lookVector();
  const facing =
    Math.abs(forward.x) > Math.abs(forward.z)
      ? forward.x > 0
        ? "toward Gridley and Galesburg"
        : "toward Hurst and Quincy"
      : forward.z > 0
        ? "toward East Main"
        : "toward West Main";
  const crossName = cross ? cross.name.replace(" Street", "") : "";
  const paraName = para ? para.name.replace(" Street", "") : "";
  let where = "Out on the prairie";
  if (crossDist < 42 && paraDist < 48) where = `Corner of ${crossName} and ${paraName}`;
  else if (paraDist <= crossDist) where = `${paraName} Street`;
  else where = `${crossName} Street`;
  document.getElementById("where").textContent = `${where}, looking ${facing}`;
}

function showBuilding() {
  const card = document.getElementById("card");
  if (!picks || mode !== "walk") {
    card.hidden = true;
    return;
  }
  raycaster.setFromCamera(new THREE.Vector2(0, 0), camera);
  const hits = raycaster.intersectObjects(picks.children, false);
  const hit = hits.find((item) => item.distance < 90);
  if (!hit) {
    card.hidden = true;
    return;
  }
  const building = hit.object.userData.building;
  card.hidden = false;
  document.getElementById("card-tag").textContent = building.facade?.photoMatch
    ? "Matched to a historic photo"
    : building.confidence === "sourced"
      ? "Named in the old records"
      : "A stand-in for this block";
  document.getElementById("card-title").textContent = building.name;
  const stories = building.stories
    ? `${building.stories} ${building.stories > 1 ? "stories" : "story"}`
    : "";
  document.getElementById("card-use").textContent = [building.use, building.material, stories, building.sourceMap]
    .filter(Boolean)
    .join(" · ");
  document.getElementById("card-notes").textContent = building.notes || "";
  showCardPhotos(building);
}

// Approved contributor photos on the building card, and "Share a photo" links that
// carry the building in view and the year on the slider into the upload form.
let photoIndex = null;
let photoAlbums = {};
let cardPhotoFor = null;
const cardPhotoCache = new Map();

function loadPhotoIndex() {
  fetch(`${import.meta.env.BASE_URL}api/photos-index`)
    .then((response) => (response.ok ? response.json() : { buildings: {} }))
    .then((data) => {
      photoIndex = data.buildings || {};
      photoAlbums = data.albums || {};
      cardPhotoFor = null;
      placePhotoMarkers();
      window.__photoMarkersReady = true;
    })
    .catch(() => {
      photoIndex = {};
      photoAlbums = {};
      window.__photoMarkersReady = true;
    });
}

function cameraIconTexture() {
  const canvasIcon = document.createElement("canvas");
  canvasIcon.width = 128;
  canvasIcon.height = 128;
  const g = canvasIcon.getContext("2d");
  g.clearRect(0, 0, 128, 128);
  g.fillStyle = "#5c3a22";
  g.beginPath();
  g.moveTo(64, 120);
  g.lineTo(46, 98);
  g.lineTo(82, 98);
  g.closePath();
  g.fill();
  g.fillStyle = "#f6eddc";
  g.strokeStyle = "#3f2a18";
  g.lineWidth = 5;
  g.beginPath();
  const r = 10, x = 22, y = 16, w = 84, h = 82;
  g.moveTo(x + r, y);
  g.lineTo(x + w - r, y);
  g.quadraticCurveTo(x + w, y, x + w, y + r);
  g.lineTo(x + w, y + h - r);
  g.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  g.lineTo(x + r, y + h);
  g.quadraticCurveTo(x, y + h, x, y + h - r);
  g.lineTo(x, y + r);
  g.quadraticCurveTo(x, y, x + r, y);
  g.closePath();
  g.fill();
  g.stroke();
  g.fillStyle = "#3f2a18";
  g.fillRect(38, 42, 52, 32);
  g.fillRect(54, 34, 16, 10);
  g.beginPath();
  g.fillStyle = "#f6eddc";
  g.arc(64, 58, 11, 0, Math.PI * 2);
  g.fill();
  g.beginPath();
  g.fillStyle = "#3f2a18";
  g.arc(64, 58, 6, 0, Math.PI * 2);
  g.fill();
  const tex = new THREE.CanvasTexture(canvasIcon);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

function placePhotoMarkers() {
  const old = townGroup.getObjectByName("photo-markers");
  if (old) {
    townGroup.remove(old);
    old.traverse((node) => {
      if (node.material?.map) node.material.map.dispose();
      if (node.material) node.material.dispose();
    });
  }
  if (!picks || !photoIndex) return;
  const group = new THREE.Group();
  group.name = "photo-markers";
  const map = cameraIconTexture();
  const material = new THREE.SpriteMaterial({
    map,
    color: 0xffffff,
    transparent: true,
    depthTest: false,
    depthWrite: false,
    sizeAttenuation: true,
    alphaTest: 0.1,
  });
  for (const pick of picks.children) {
    const building = pick.userData.building;
    if (!building?.id || !photoIndex[building.id]) continue;
    const sprite = new THREE.Sprite(material);
    sprite.scale.set(10, 10, 1);
    sprite.renderOrder = 10;
    sprite.position.set(pick.position.x, pick.position.y + pick.scale.y / 2 + 10, pick.position.z);
    sprite.userData.building = building;
    sprite.userData.photoMarker = true;
    group.add(sprite);
  }
  townGroup.add(group);
  window.__photoMarkerCount = group.children.length;
  window.__photoMarkerDebug = group.children.map((sprite) => ({
    id: sprite.userData.building?.id,
    x: sprite.position.x,
    y: sprite.position.y,
    z: sprite.position.z,
    scale: sprite.scale.x,
  }));
}


function photoViewerOpen() {
  const viewer = document.getElementById("photo-viewer");
  return Boolean(viewer && !viewer.hidden);
}

function ndcFromEvent(event) {
  const box = canvas.getBoundingClientRect();
  return new THREE.Vector2(
    ((event.clientX - box.left) / box.width) * 2 - 1,
    -((event.clientY - box.top) / box.height) * 2 + 1,
  );
}

function hitPhotoMarker(event) {
  const group = townGroup.getObjectByName("photo-markers");
  if (!group || !group.children.length) return null;
  raycaster.setFromCamera(ndcFromEvent(event), camera);
  const hits = raycaster.intersectObjects(group.children, false);
  return hits[0]?.object?.userData?.building || null;
}

function openMarkerPhotos(event) {
  const building = hitPhotoMarker(event);
  if (!building) return false;
  openBuildingPhotos(building);
  return true;
}

function renderCardAlbums(building) {
  const row = document.getElementById("card-albums");
  if (!row) return;
  row.replaceChildren();
  const album = photoAlbums[building.id] || {};
  const add = (kind, label, count) => {
    if (!count) return;
    const button = document.createElement("button");
    button.type = "button";
    button.textContent = count === 1 ? `${label} (1)` : `${label} (${count})`;
    button.addEventListener("click", (event) => {
      event.preventDefault();
      event.stopPropagation();
      openBuildingPhotos(building, kind);
    });
    row.append(button);
  };
  add("interior", "Inside photos", album.interior || 0);
  add("exterior", "Outside photos", album.exterior || 0);
  row.hidden = row.childElementCount === 0;
}

function shareLink(building) {
  const query = new URLSearchParams();
  if (building?.id) query.set("building", building.id);
  if (Number.isFinite(shownSliderYear)) query.set("year", String(shownSliderYear));
  return `${import.meta.env.BASE_URL}contribute.html?${query}`;
}

function renderCardPhotos(root, photos) {
  root.replaceChildren();
  for (const photo of photos.slice(0, 3)) {
    const figure = document.createElement("figure");
    const link = document.createElement("a");
    link.href = `${import.meta.env.BASE_URL}${photo.url.replace(/^\//, "")}`;
    link.target = "_blank";
    link.rel = "noopener";
    const img = document.createElement("img");
    img.loading = "lazy";
    img.alt = "Contributed photo";
    img.src = link.href;
    link.append(img);
    const caption = document.createElement("figcaption");
    const text = [photo.year, photo.note].filter(Boolean).join(". ");
    caption.textContent = text.length > 140 ? `${text.slice(0, 137)}…` : text;
    if (photo.reviewerNote) caption.append(` (Reviewer: ${photo.reviewerNote})`);
    const credit = document.createElement("b");
    credit.textContent = photo.credit;
    caption.append(credit);
    figure.append(link, caption);
    root.append(figure);
  }
  if (photos.length > 3) {
    const more = document.createElement("p");
    more.className = "more";
    more.textContent = `and ${photos.length - 3} more`;
    root.append(more);
  }
  root.hidden = photos.length === 0;
}

function showCardPhotos(building) {
  const key = `${building.id}|${shownSliderYear}`;
  if (key === cardPhotoFor) return;
  cardPhotoFor = key;
  const href = shareLink(building);
  document.getElementById("card-add").href = href;
  document.getElementById("share-photo").href = href;
  document.getElementById("drawer-share").href = href;
  const root = document.getElementById("card-photos");
  renderCardAlbums(building);
  if (!photoIndex || !photoIndex[building.id]) {
    root.hidden = true;
    root.replaceChildren();
    return;
  }
  const cached = cardPhotoCache.get(building.id);
  if (cached) {
    renderCardPhotos(root, cached);
    return;
  }
  root.hidden = true;
  fetch(`${import.meta.env.BASE_URL}api/building/${encodeURIComponent(building.id)}`)
    .then((response) => (response.ok ? response.json() : { photos: [] }))
    .then((data) => {
      cardPhotoCache.set(building.id, data.photos || []);
      if (cardPhotoFor === key) renderCardPhotos(root, data.photos || []);
    })
    .catch(() => {});
}

function frame(now=performance.now()) {
  requestAnimationFrame(frame);
  if (timeChange && !changePaused) {
    changeClock += Math.min(.15,(now-(lastChangeFrame||now))/1000);
    const active=timeChange.update(changeClock*1000);
    showChangePhase(timeChange.phase,timeChange.progress);
    if(!active){
      timeChange=null;document.getElementById("change-pause").hidden=true;
      if (!example) changePanel.hidden=true;
    }
  }
  lastChangeFrame=now;
  const detail = townGroup.getObjectByName("building-detail");
  if (detail) detail.visible = camera.position.y < 160;
  const dt = Math.min(clock.getDelta(), 0.05);
  if (townUpdate) townUpdate(shot ? 0 : clock.elapsedTime, camera);
  if (mode === "walk" && town && !photoViewerOpen()) {
    const speed = keys.has("ShiftLeft") || keys.has("ShiftRight") ? 34 : 16;
    const forward = lookVector();
    const right = new THREE.Vector3(-forward.z, 0, forward.x);
    let mx = 0;
    let mz = 0;
    if (keys.has("KeyW") || keys.has("ArrowUp")) {
      mx += forward.x;
      mz += forward.z;
    }
    if (keys.has("KeyS") || keys.has("ArrowDown")) {
      mx -= forward.x;
      mz -= forward.z;
    }
    if (keys.has("KeyD") || keys.has("ArrowRight")) {
      mx += right.x;
      mz += right.z;
    }
    if (keys.has("KeyA") || keys.has("ArrowLeft")) {
      mx -= right.x;
      mz -= right.z;
    }
    const len = Math.hypot(mx, mz);
    if (len > 0) {
      tryMove(player.x + (mx / len) * speed * dt, player.z + (mz / len) * speed * dt);
      bob = Math.sin(performance.now() * 0.012) * 0.1;
    } else {
      bob *= 0.85;
    }
    player.x = Math.max(REACH_X[0], Math.min(REACH_X[1], player.x));
    player.z = Math.max(REACH_Z[0], Math.min(REACH_Z[1], player.z));
    applyWalkCamera();

    describePlace();
    showBuilding();
  } else if (mode === "overview") {
    if (flight) {
      const u = easeInOut(Math.min(1, (performance.now() - flight.started) / (flight.seconds * 1000)));
      camera.position.lerpVectors(flight.fromPos, flight.toPos, u);
      orbit.target.lerpVectors(flight.fromTarget, flight.toTarget, u);
      if (u >= 1) {
        const land = flight.land;
        camera.position.copy(flight.toPos);
        orbit.target.copy(flight.toTarget);
        flight = null;
        if (land) landAndWalk(land.stand, land.look);
        else {
          orbit.enabled = true;
          orbit.update();
        }
      }
    } else {
      orbit.update();
    }

  }
  const compass = document.getElementById("compass");
  if (compass) {
    const show = mode === "overview";
    compass.hidden = !show;
    if (show) {
      const north = new THREE.Vector3(0, 0, -1).applyQuaternion(camera.getWorldQuaternion(_compassQuat).invert());
      compass.querySelector(".rose").style.transform = `rotate(${Math.atan2(north.x, north.y)}rad)`;
    }
  }
  sky.position.copy(camera.position);
  daylight.position(camera,Math.max(5.55,camera.position.y),mode==="overview"?orbit.target:null);
  townWeather.time.value=shot||motionPreference.matches?0:clock.elapsedTime;
  townWeather.wind.value=shot||motionPreference.matches?0:WEATHER_PRESETS[weatherKey].wind;
  rainField.update(camera,dt,lightingQuality,camera.position.y,Boolean(shot)||motionPreference.matches||mode!=="walk");
  contact.render(scene,camera,{quality:lightingQuality,altitude:camera.position.y,enabled:mode!=="overview"});
  // Release only after the new scene is drawn (and its transition is complete).
  yearBuildLock.rendered(Boolean(timeChange));
}

window.addEventListener("resize", () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
});

function addNorthArrow(parent) {
  const group = new THREE.Group();
  group.name = "north-arrow";
  // Open ground west of Washington, beside Hail, then a step true north so it sits clear of the houses.
  const anchor = vPlat(40, 0, -1760);
  anchor.z -= 30;
  group.position.copy(anchor);

  const iron = new THREE.MeshLambertMaterial({ color: "#3a291c" });
  const brick = new THREE.MeshLambertMaterial({ color: "#7c342c" });
  const shaft = new THREE.Mesh(new THREE.BoxGeometry(16, 1.4, 120), iron);
  shaft.position.set(0, 1.2, -30);
  const head = new THREE.Mesh(new THREE.ConeGeometry(26, 52, 4), brick);
  head.rotation.x = -Math.PI / 2;
  head.position.set(0, 1.6, -116);
  group.add(shaft, head);

  const canvas = document.createElement("canvas");
  canvas.width = 128;
  canvas.height = 128;
  const g = canvas.getContext("2d");
  g.fillStyle = "#f6ecd8";
  g.beginPath();
  g.arc(64, 64, 58, 0, Math.PI * 2);
  g.fill();
  g.lineWidth = 8;
  g.strokeStyle = "#6d4b32";
  g.stroke();
  g.fillStyle = "#7c342c";
  g.font = "700 78px Georgia";
  g.textAlign = "center";
  g.textBaseline = "middle";
  g.fillText("N", 64, 70);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  const badge = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, depthTest: false }));
  badge.position.set(0, 42, -150);
  badge.scale.set(54, 54, 1);
  group.add(badge);
  parent.add(group);
}

function addLine(parent, className, text) {
  const p = document.createElement("p");
  p.className = className;
  p.textContent = text;
  parent.appendChild(p);
  return p;
}

function fillFacts(parent, facts) {
  parent.replaceChildren();
  if (!facts || !facts.length) {
    addLine(parent, "figure", "No data found");
    return;
  }
  for (const fact of facts) {
    addLine(parent, "figure", fact.text);
    const source = document.createElement("p");
    source.className = "note";
    source.textContent = fact.source;
    parent.appendChild(source);
  }
}

function fillBusinesses(parent, items) {
  parent.replaceChildren();
  if (!items || !items.length) {
    addLine(parent, "figure", "No data found");
    return;
  }
  const list = document.createElement("ul");
  list.className = "biz";
  for (const item of items) {
    const li = document.createElement("li");
    const name = document.createElement("b");
    name.textContent = item.name;
    li.appendChild(name);
    li.appendChild(document.createTextNode(` — ${item.type} `));
    const year = document.createElement("span");
    year.className = "year";
    year.textContent = `(${item.year})`;
    li.appendChild(year);
    if (item.note) {
      const note = document.createElement("span");
      note.className = "note";
      note.textContent = item.note;
      li.appendChild(note);
    }
    const source = document.createElement("span");
    source.className = "note";
    source.textContent = item.source;
    li.appendChild(source);
    list.appendChild(li);
  }
  parent.appendChild(list);
}

function renderStats(data, requested) {
  const root = document.getElementById("stats-content");
  root.replaceChildren();
  const years = data.years.map((entry) => entry.year);
  const startYear = requested;
  const start = years.indexOf(startYear);
  const initial = start >= 0 ? start : 0;

  const head = document.createElement("div");
  head.className = "year-head";
  const label = document.createElement("p");
  label.className = "eyebrow";
  label.textContent = "Year & Population";
  const readout = document.createElement("p");
  readout.className = "year-readout";
  readout.id = "year-readout";
  const setReadout = (yearText, popLabel) => {
    readout.replaceChildren(document.createTextNode(String(yearText)));
    if (popLabel) {
      const pop = document.createElement("span");
      pop.className = "year-pop";
      pop.textContent = ` - ${popLabel}`;
      readout.appendChild(pop);
    }
  };
  const slider = document.createElement("input");
  slider.type = "range";
  slider.id = "year-slider";
  slider.min = "0";
  slider.max = String(years.length - 1);
  slider.step = "1";
  slider.value = String(initial);
  slider.setAttribute("aria-label", "Year");
  const yearRow = document.createElement("div");
  yearRow.className = "year-row";
  const earlier = document.createElement("button");
  earlier.type = "button";
  earlier.className = "year-step";
  earlier.id = "year-earlier";
  earlier.textContent = "−";
  earlier.setAttribute("aria-label", "Earlier year");
  const later = document.createElement("button");
  later.type = "button";
  later.className = "year-step";
  later.id = "year-later";
  later.textContent = "+";
  later.setAttribute("aria-label", "Later year");
  yearRow.append(earlier, slider, later);
  const scale = document.createElement("div");
  scale.className = "year-scale";
  const first = document.createElement("span");
  first.textContent = String(years[0]);
  const last = document.createElement("span");
  last.textContent = String(years[years.length - 1]);
  scale.append(first, last);
  head.append(label, readout, yearRow, scale);
  document.getElementById("timeline-host").replaceChildren(head);

  const drops = {};
  for (const [id, title] of [
    ["census", "Census"],
    ["school", "School"],
    ["businesses", "Businesses"],
  ]) {
    const details = document.createElement("details");
    details.className = "year-drop";
    details.id = `drop-${id}`;
    const summary = document.createElement("summary");
    summary.textContent = title;
    const body = document.createElement("div");
    body.className = "drop-body";
    details.append(summary, body);
    root.appendChild(details);
    drops[id] = body;
  }

  let acceptedIndex = initial;
  const show = (index, source = "user") => {
    acceptedIndex = index;
    const entry = data.years[index];
    setReadout(entry.year, entry.populationLabel);
    slider.setAttribute("aria-valuetext", entry.populationLabel ? `${entry.year} - ${entry.populationLabel}` : String(entry.year));
    syncYearControls();
    fillFacts(drops.census, entry.census);
    fillFacts(drops.school, entry.school);
    fillBusinesses(drops.businesses, entry.businesses);
    onCensusYear(entry.year, source);
  };
  const note = document.createElement("p");
  note.id = "town-note";
  note.className = "town-note";
  note.hidden = true;
  head.appendChild(note);
  syncYearControls = () => {
    const busy = yearBuildLock.busy;
    slider.disabled = busy;
    earlier.disabled = busy || acceptedIndex <= 0;
    later.disabled = busy || acceptedIndex >= years.length - 1;
    syncDial();
  };
  selectHistoricalYear = (year,source) => {
    if (yearBuildLock.busy) return;
    const index = years.indexOf(year);
    if (index < 0) return;
    slider.value = String(index);
    show(index,source);
  };
  slider.addEventListener("input", () => {
    if (yearBuildLock.busy) {
      slider.value = String(acceptedIndex);
      return;
    }
    show(Number(slider.value));
  });
  const stepYear = (direction) => {
    if (yearBuildLock.busy) return;
    const index = Math.min(years.length - 1, Math.max(0, Number(slider.value) + direction));
    slider.value = String(index);
    show(index);
  };
  earlier.addEventListener("click", () => stepYear(-1));
  later.addEventListener("click", () => stepYear(1));
  // A year between stops, such as 1945, is already built. The figures stay on the nearest earlier stop.
  if (!years.includes(requested)) {
    const nearest = years.reduce((found, year, index) => (year <= requested ? index : found), initial);
    const entry = data.years[nearest];
    const betweenPop = entry.populationLabel ? `${entry.populationLabel} (${entry.year})` : "";
    setReadout(requested, betweenPop);
    slider.setAttribute("aria-valuetext", betweenPop ? `${requested} - ${betweenPop}` : String(requested));
    slider.value = String(nearest);
    acceptedIndex = nearest;
    syncYearControls();
    fillFacts(drops.census, entry.census);
    fillFacts(drops.school, entry.school);
    fillBusinesses(drops.businesses, entry.businesses);
    onCensusYear(requested);
  } else {
    show(initial);
  }
  setTownNote(requested, builtTownYear(requested));
}

let onCensusYear = () => {};

function setTownNote(sliderYear, shownYear) {
  const note = document.getElementById("town-note");
  if (!note) return;
  const same = Number(sliderYear) === Number(shownYear);
  note.hidden = same;
  note.textContent = same ? "" : `Town shown as of ${shownYear}`;
}

function bindStats() {
  const panel = document.getElementById("stats");
  const toggle = document.getElementById("stats-toggle");
  const setOpen = (open) => {
    if (open) setDrawer(false);
    panel.classList.toggle("open", open);
    toggle.setAttribute("aria-expanded", open ? "true" : "false");
    toggle.textContent = open ? "Hide town figures" : "Town figures";
  };
  setOpen(panel.classList.contains("open"));
  toggle.addEventListener("click", () => setOpen(!panel.classList.contains("open")));
}

function builtTownYear(sliderYear) {
  const year = Number(sliderYear);
  if (!Number.isFinite(year)) return 1880;
  if (year >= 2010) return 2010;
  if (year >= 1980) return 1980;
  if (year >= 1970) return 1970;
  if (year >= 1960) return 1960;
  if (year >= 1950) return 1950;
  if (year >= 1940) return 1940;
  if (year >= 1920) return 1920;
  if (year >= 1910) return 1910;
  if (year >= 1905) return 1905;
  if (year >= 1900) return 1900;
  if (year >= 1890) return 1890;
  if (year >= 1880) return 1880;
  if (year >= 1870) return 1870;
  if (year >= 1860) return 1860;
  return 1854;
}

function applyTownPatch(data, patch) {
  if (Array.isArray(patch.keep)) {
    const keep = new Set(patch.keep);
    data.buildings = data.buildings.filter((building) => keep.has(building.id));
  }
  const remove = new Set(patch.remove || []);
  data.buildings = data.buildings.filter((building) => !remove.has(building.id));
  const byId = new Map(data.buildings.map((building) => [building.id, building]));
  for (const update of patch.update || []) {
    const found = byId.get(update.id);
    if (found) Object.assign(found, update);
  }
  for (const building of patch.add || []) data.buildings.push(structuredClone(building));
  if (patch.streetStyle) data.streetStyle = { ...(data.streetStyle || {}), ...patch.streetStyle };
  if (patch.props) {
    data.props = data.props || [];
    for (const prop of patch.props) data.props.push(structuredClone(prop));
  }
  for (const street of patch.streets || []) {
    if (street.points || !data.streets.some((item) => item.name === street.name && !item.points)) {
      data.streets.push(structuredClone(street));
    }
  }
  for (const lake of patch.water || []) {
    data.water = data.water || [];
    data.water.push(structuredClone(lake));
  }
  if (patch.removeStreetNames) {
    const drop = new Set(patch.removeStreetNames);
    data.streets = data.streets.filter((street) => !drop.has(street.name));
  }
  if (patch.extendStreets) {
    for (const change of patch.extendStreets) {
      const street = data.streets.find((item) => item.name === change.name && !item.points);
      if (!street) continue;
      if (Number.isFinite(change.from)) street.from = Math.min(street.from, change.from);
      if (Number.isFinite(change.to)) street.to = Math.max(street.to, change.to);
    }
  }
  if (patch.removeTracks) {
    const drop = new Set(patch.removeTracks);
    data.tracks = data.tracks.filter((track) => !drop.has(track.id));
  }
  if (patch.removePropTypes) {
    const drop = new Set(patch.removePropTypes);
    data.props = (data.props || []).filter((prop) => !drop.has(prop.type));
  }
  if (patch.removeRailroads) {
    const drop = new Set(patch.removeRailroads);
    data.props = (data.props || []).filter((prop) => !drop.has(prop.railroad));
  }
  if (patch.removeBoardwalks) data.boardwalks = [];
}

function disposeTown() {
  finishTimeChange();
  townUpdate = null;
  railControl=null;railButton.hidden=true;
  const doomed = [...townGroup.children];
  for (const obj of doomed) townGroup.remove(obj);
  disposeObjects(doomed);
}

function refreshLandmarkPlaces() {
  const select = document.getElementById("places");
  if (!select || !town?.places) return;
  const selected = select.value;
  select.replaceChildren();
  for (const place of town.places) {
    const option = document.createElement("option");
    option.value = place.id;
    option.textContent = place.name;
    select.appendChild(option);
  }
  if (town.places.some(place => place.id === selected)) select.value = selected;
}

function mountTown(builtYear, sliderYear = builtYear, source = "user") {
  const previous = town;
  disposeTown();
  const data = structuredClone(townSource);
  if (builtYear < 1880) applyTownPatch(data, townPatches[builtYear]);
  // Cole Street meets the cross streets from 1880. The 1854 survey does not name it.
  if (builtYear >= 1880) {
    applyTownPatch(data, {
      extendStreets: [
        { name: "Davis Street", from: -1871 },
        { name: "Barnes Street", from: -1871 },
        { name: "Hurst Street", from: -1871 },
        { name: "Hail Street", from: -1871 },
        { name: "Gridley Street", from: -1871 },
        { name: "Wells Street", from: -1871 },
        { name: "Twyman Street", from: -1871 },
      ],
    });
  }
  if (builtYear >= 1880 && townPatches.rural1880) applyTownPatch(data, townPatches.rural1880);
  if (builtYear >= 1890) applyTownPatch(data, townPatches[1890]);
  if (builtYear >= 1900) applyTownPatch(data, townPatches[1900]);
  if (builtYear >= 1905) applyTownPatch(data, townPatches[1905]);
  if (builtYear >= 1910) applyTownPatch(data, townPatches[1910]);
  if (builtYear >= 1920) applyTownPatch(data, townPatches[1920]);
  if (builtYear >= 1940) applyTownPatch(data, townPatches[1940]);
  if (builtYear >= 1950) applyTownPatch(data, townPatches[1950]);
  if (builtYear >= 1960) applyTownPatch(data, townPatches[1960]);
  if (builtYear >= 1970) applyTownPatch(data, townPatches[1970]);
  if (builtYear >= 1980) applyTownPatch(data, townPatches[1980]);
  if (builtYear >= 2010) applyTownPatch(data, townPatches[2010]);
  correctLandmarks(data, sliderYear);
  correctHistoricParks(data, sliderYear);
  // The 1960 stop still has the Mickelberry plant. It burned on 26 February 1965.
  // Years 1965 through 1969 keep only the cold room and the shed. 1970 drops those too.
  if (sliderYear >= 1965 && sliderYear < 1970) {
    const burned = new Set(["mickelberry-main", "mickelberry-office", "mickelberry-north"]);
    data.buildings = data.buildings.filter((building) => !burned.has(building.id));
  }
  // The postcard signs and flags are drawn through 1940. From 1941 on, the same barns stay as plain white barns.
  if (sliderYear > 1940) {
    for (const building of data.buildings) {
      if (!String(building.id).startsWith("truman-")) continue;
      building.sign = "";
      if (building.facade) {
        building.facade.flags = false;
        delete building.facade.sign2;
        delete building.facade.sign3;
        delete building.facade.upperSign;
      }
    }
  }
  // The location menu is stable during time travel; each position remains
  // usable even in an era before or after the particular business existed.
  const detailPlaces = [
    { id: "cole-close", name: "Cole Building · storefront", x: -58, z: -174, look: [-58, -214], blurb: "Cole Building site; select 1900 for the detailed reconstruction." },
    { id: "east-300-overview", name: "300 block · East Main", x: -760, z: -150, look: [-470, -217], blurb: "Walk along the 300 block toward Hurst." },
    { id: "east-500-overview", name: "500 block · East Main", x: 50, z: -150, look: [350, -217], blurb: "Walk along the 500 block toward Gridley." },
    { id: "east-300-shops", name: "300 block · storefronts", x: -598, z: -156, look: [-598, -217] },
    { id: "east-500-shops", name: "500 block · storefronts", x: 150, z: -156, look: [150, -217] },
    { id: "east-400-overview", name: "400 block · East Main", x: -50, z: -120, look: [-350, -201], blurb: "Walk along the historic block toward Hurst." },
    { id: "east-400-shops", name: "400 block · shops", x: -252, z: -173, look: [-252, -220], blurb: "Boston Store site and neighboring shops." },
    { id: "east-400-bank", name: "Bank of Bushnell · Hurst corner", x: -364, z: -122, look: [-305, -217], blurb: "Bank of Bushnell site." },
  ];
  data.places.push(...detailPlaces.filter(place => !data.places.some(p => p.id === place.id)));
  for (const building of data.buildings) {
    if (commercialProfile(building, sliderYear) || (building.id === "cole-building-10" && sliderYear >= 1900 && sliderYear < 1920)) {
      building.notes = (building.notes || "") + " Detailed storefront rendering uses available dimensions and façade records; undocumented finishes, windows, joinery and interior displays are interpretive, not historical evidence.";
    }
  }
 // Close-up storefront stops derive from the recorded frontage orientation.
 const shopTrades=[["bread","Bakery window"],["drug","Drugstore window"],["cloth","Dry goods window"],["hardware","Hardware window"],["hats","Millinery window"],["grocery","Grocery window"],["bank","Bank interior"]];
 const facingAngles={"+z":0,"-z":Math.PI,"+x":Math.PI/2,"-x":-Math.PI/2};
 for(const [trade,label] of shopTrades){
   const candidates=data.buildings.filter(b=>commercialProfile(b,sliderYear)?.trade===trade&&b.z< -185&&b.z> -300&&b.x>-850&&b.x<450).sort((a,b)=>Math.abs(a.x+200)-Math.abs(b.x+200));
   for(const b of candidates){
     const angle=(facingAngles[b.facing]??0)+(b.rotation||0)*Math.PI/180,fx=Math.sin(angle),fz=Math.cos(angle),sx=Math.cos(angle),sz=-Math.sin(angle);
     const side=b.width/4,dist=b.depth/2+10;
     const x=b.x+fx*dist+sx*side,z=b.z+fz*dist+sz*side;
     if(data.buildings.some(o=>o!==b&&Math.abs(o.x-x)<o.width*.48&&Math.abs(o.z-z)<o.depth*.48))continue;
     data.places.push({id:"shop-"+trade,name:label+" · "+b.name,x,z,look:[b.x+fx*b.depth/2+sx*side,b.z+fz*b.depth/2+sz*side]});break;
   }
 }
  const architecturalDestinations = [["residential","Residential architecture"],["worship","Church architecture"],["institution","School / civic architecture"],["industrial","Industrial architecture"],["utility","Utility architecture"]];
  const angles = {"+z":0,"-z":Math.PI,"+x":Math.PI/2,"-x":-Math.PI/2};
  for (const [family,label] of architecturalDestinations) {
    const matches = data.buildings.filter(b => {
      const p = architecturalProfile(b, sliderYear);
      return p?.renderer === "envelope" && p.family === family && b.id !== "high-school" && b.id !== "reformed-church";
    }).sort((a,b) => Math.hypot(a.x,a.z) - Math.hypot(b.x,b.z));
    for (const b of matches) {
      const angle = (angles[b.facing] ?? 0) + (b.rotation || 0) * Math.PI / 180;
      const x = b.x + Math.sin(angle) * (b.depth / 2 + 24), z = b.z + Math.cos(angle) * (b.depth / 2 + 24);
      if (data.buildings.some(o => o !== b && Math.abs(x-o.x) < Math.max(o.width,o.depth)/2+3 && Math.abs(z-o.z) < Math.max(o.width,o.depth)/2+3)) continue;
      const id = "architecture-" + family;
      if (!data.places.some(p => p.id === id)) data.places.push({id,name:label,x,z,look:[b.x,b.z],blurb:"Illustrative architectural details from the building record."});
      break;
    }
    if (family === "institution" && !data.places.some(p => p.id === "architecture-institution" || p.id === "architecture-school-site")) {
      const b = data.buildings.find(b => b.kind === "school");
      if (b) {
        const angle = (angles[b.facing] ?? 0) + (b.rotation || 0) * Math.PI / 180;
        data.places.push({id:"architecture-school-site",name:"School architecture · historic site",x:b.x+Math.sin(angle)*(b.depth/2+26),z:b.z+Math.cos(angle)*(b.depth/2+26),look:[b.x,b.z]});
      }
    }
  }
  for (const b of data.buildings) {
    if (architecturalProfile(b,sliderYear)?.renderer === "envelope" && b.id !== "high-school" && b.id !== "reformed-church") {
      b.notes = (b.notes || "") + " Architectural reconstruction: the recorded footprint, material and known features are retained; unrecorded roof, windows, trim and finishes use illustrative period defaults.";
    }
  }
  town = data;
  data.meta = data.meta || {};
  data.meta.shownYear = builtYear;
  // Round 4: the street surface and the cars follow the slider year inside a stop.
  data.meta.sliderYear = sliderYear;
  data.meta.population = populationByYear.get(sliderYear) ?? null;
  mirrorPlat(data);
  townGroup.updateMatrixWorld(true);
  const focus = mode === "overview" ? worldToPlat(orbit.target.x,orbit.target.z) : player;
  const detailed = source === "example" && example?.stage === "after";
  const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  let plan = previous && !shot && !reduced && !(source === "example" && example?.stage === "before")
    ? planTimeChange(previous, data, focus, detailed ? 14 : 6) : null;
  if (plan) {
    const selectedId = detailed ? EXAMPLES[example.key].id : null;
    const near = item => selectedId ? item.building.id === selectedId : Math.hypot(item.building.x-focus.x,item.building.z-focus.z) < (mode === "overview" ? 1600 : 680);
    plan.incoming = plan.incoming.filter(near);
    plan.outgoing = plan.outgoing.filter(near);
  }
  const built = buildTown(town,townGroup,{changeIds:new Set(plan?.incoming.map(v=>v.building.id)||[])});
  let outgoing = new Map();
  if (plan?.outgoing.length) {
    outgoing = buildTown({...previous,buildings:plan.outgoing.map(v=>v.building)},townGroup,{buildingsOnly:true}).changeGroups;
  }
  townGroup.updateMatrixWorld(true);
  if (plan && (plan.incoming.length || plan.outgoing.length)) {
    changeClock=0; lastChangeFrame=performance.now();
    timeChange=animateTimeChange({plan,incoming:built.changeGroups,outgoing,parent:townGroup,now:0,detailed});
    if (!detailed) showChange(`${plan.from} to ${plan.to}`,"Illustrative building changes near your viewpoint. Fires are shown only for documented losses.","Changing the streetscape");
    else showChange(EXAMPLES[example.key].title,EXAMPLES[example.key].detail,"Beginning the change");
    document.getElementById("change-pause").hidden=false;
  }
  colliders = built.colliders;
  picks = built.picks;
  townUpdate = built.update || null;
  railControl=built.rail||null;railButton.hidden=!railControl?.available;railButton.textContent='Depart train';
  shownBuiltYear = builtYear;
  const quality = document.getElementById("quality");
  if (quality) applyQuality(quality.value);
  placePhotoMarkers();
  refreshLandmarkPlaces();
  if (source === "example" && example?.stage === "before") beforeExampleMounted();
  else if (detailed && example) {
    example.stage="playing";
    if (!timeChange) showChange(EXAMPLES[example.key].title,EXAMPLES[example.key].detail,"Complete (reduced motion or no modeled change)",1);
  }
}

onCensusYear = (year, source = "user") => {
  if (!townSource || yearBuildLock.busy) return;
  if (source !== "example") cancelExample();
  const built = builtTownYear(year);
  setTownNote(year, built);
  const eraBand = (value) => {
    const bands = [];
    if (value >= 1965 && value < 1970) bands.push("after-mickelberry");
    // 1941–1949 keep the 1920 town and take the stud-farm signs and flags off.
    if (value > 1940 && value < 1950) bands.push("after-stud-farm");
    // Round 4 & preview/paving: paving spans and W.P.A. black-top change with the slider year.
    const paveYears = [1902, 1904, 1907, 1909, 1910, 1911, 1923, 1924, 1926, 1928];
    bands.push("pave-" + paveYears.filter((y) => value >= y).length);
    if (value >= 1938) bands.push("blacktop");
    // preview/vehicles: cars, street lamps, rolling stock, and wagons change with the slider year.
    bands.push("landmarks-" + [1881, 1882, 1885, 1902, 1903, 1933, 1939, 1955].filter(y => value >= y).length);
    bands.push(vehicleBand(value));
    bands.push(peopleBand(value, populationByYear.get(value)));
    return bands.join("|") || "same";
  };
  if (built === shownBuiltYear && eraBand(year) === eraBand(shownSliderYear)) {
    shownSliderYear = year;
    if (town?.meta) town.meta.sliderYear = year;
    if (source === "example" && example?.stage === "before") beforeExampleMounted();
    return;
  }
  // Lock synchronously, even before yielding to paint the loading message.
  // Repeated clicks/drag events must not replace or queue this request.
  if (!yearBuildLock.begin(year)) return;
  shownSliderYear = year;
  setTimeout(() => {
    try {
      mountTown(built, year, source);
      // The year changes the town. It does not move the camera.
      if (mode === "overview") setOverviewCaption();
      yearBuildLock.mounted();
    } catch (error) {
      shownBuiltYear = null;
      yearBuildLock.fail();
      const status = document.getElementById("status");
      status.hidden = false;
      status.textContent = `Could not build ${year}. Select a year to try again.`;
      console.error(error);
    }
  }, 150);
};

function welcomeMessage(data) {
  const town = typeof data?.town === "string" ? data.town.trim() : "";
  const state = typeof data?.state === "string" ? data.state.trim() : "";
  if (!town || !state) return "";
  return `Welcome to a walk thru history of ${town}, ${state}. Walk down streets, flip thru time to see how things have changed. Upload photos to add to the accuracy of this history.`;
}

function fadeWelcome(band) {
  band.classList.add("welcome-out");
  const done = () => {
    band.hidden = true;
  };
  band.addEventListener("transitionend", done, { once: true });
  setTimeout(done, 1500);
}

function playWelcome(message) {
  const band = document.getElementById("welcome");
  const text = document.getElementById("welcome-text");
  if (!band || !text || !message || band.dataset.started) return;
  // Documentary shots stay clean unless the URL asks for the ticker.
  if (params.get("shot") && params.get("welcome") !== "1") return;
  band.dataset.started = "1";
  text.textContent = message;
  band.hidden = false;
  if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
    band.classList.add("welcome-static");
    setTimeout(() => fadeWelcome(band), 8000);
    return;
  }
  const from = `${band.clientWidth}px`;
  const distance = band.clientWidth + text.scrollWidth;
  const seconds = Math.max(14, Math.min(28, distance / 120));
  text.style.setProperty("--welcome-from", from);
  text.style.setProperty("--welcome-duration", `${seconds}s`);
  text.style.animation = "none";
  text.getBoundingClientRect();
  text.style.animation = "";
  text.addEventListener("animationend", () => fadeWelcome(band), { once: true });
}

function scheduleWelcome(message) {
  if (!message) return;
  const help = document.getElementById("help");
  const start = () => playWelcome(message);
  if (!help || help.hidden) {
    start();
    return;
  }
  const obs = new MutationObserver(() => {
    if (help.hidden) {
      obs.disconnect();
      start();
    }
  });
  obs.observe(help, { attributes: true, attributeFilter: ["hidden"] });
}

async function fetchYears() {
  const response = await fetch(`${import.meta.env.BASE_URL}data/bushnell-years.json`);
  if (!response.ok) throw new Error("The town figures did not load.");
  return response.json();
}

async function loadStats(yearsPromise, openingYear) {
  const data = await yearsPromise;
  if (!demoMode) scheduleWelcome(welcomeMessage(data));
  renderStats(data, openingYear);
}

async function main() {
  bindStats();
  const visualsPromise = Promise.all([
    loadPhotographicSurfaces(import.meta.env.BASE_URL),
    loadPhotographicSky(),
  ]);
  const yearsPromise = fetchYears();
  yearsPromise.catch(() => {});
  const files = [
    ["base", "bushnell-1880.json"],
    [1854, "bushnell-1854.json"],
    [1860, "bushnell-1860.json"],
    [1870, "bushnell-1870.json"],
    [1890, "bushnell-1890.json"],
    [1900, "bushnell-1900.json"],
    [1905, "bushnell-1905.json"],
    [1910, "bushnell-1910.json"],
    [1920, "bushnell-1920.json"],
    [1940, "bushnell-1940.json"],
    [1950, "bushnell-1950.json"],
    [1960, "bushnell-1960.json"],
    [1970, "bushnell-1970.json"],
    [1980, "bushnell-1980.json"],
    [2010, "bushnell-2010.json"],
  ];
  const responses = await Promise.all(
    files.map(([, name]) => fetch(`${import.meta.env.BASE_URL}data/${name}`)),
  );
  if (responses.some((response) => !response.ok)) throw new Error("A town file did not load.");
  const payloads = await Promise.all(responses.map((response) => response.json()));
  townSource = payloads[0];
  const ruralNotes = await Promise.all(
    ["bushnell-rural-1880.json", "bushnell-rural-1920.json", "bushnell-rural-1950.json", "bushnell-rural-1970.json"].map(async (name) => {
      const response = await fetch(`${import.meta.env.BASE_URL}data/${name}`);
      if (!response.ok) throw new Error("A countryside file did not load.");
      return response.json();
    }),
  );
  townPatches = {
    1854: payloads[1],
    1860: payloads[2],
    1870: payloads[3],
    1890: payloads[4],
    1900: payloads[5],
    1905: payloads[6],
    1910: payloads[7],
    1920: payloads[8],
    1940: payloads[9],
    1950: payloads[10],
    1960: payloads[11],
    1970: payloads[12],
    1980: payloads[13],
    2010: payloads[14],
  };
  townPatches.rural1880 = ruralNotes[0];
  for (const [year, extra] of [[1920, ruralNotes[1]], [1950, ruralNotes[2]], [1970, ruralNotes[3]]]) {
    const patch = townPatches[year];
    patch.add = [...(patch.add || []), ...(extra.add || [])];
    patch.streets = [...(patch.streets || []), ...(extra.streets || [])];
    if (extra.remove?.length) patch.remove = [...(patch.remove || []), ...extra.remove];
  }
  addNorthArrow(scene);
  const quality = document.getElementById("quality");
  quality.value = shot || demoMode ? "fine" : "street";
  quality.addEventListener("change", () => applyQuality(quality.value));
  const light=document.getElementById("daylight");
  light.addEventListener("change",()=>setLighting(light.value));
  // Open at ?year=, else the town's startYear (bushnell-years.json), else its earliest year. Never year 0.
  const yearsData = await yearsPromise.catch(() => null);
  populationByYear = new Map((yearsData?.years || []).filter(row=>Number.isFinite(row.population)).map(row=>[row.year,row.population]));
  const sliderYear = resolveStartYear(params.get("year"), yearsData);
  shownSliderYear = sliderYear;
  await visualsPromise;
  const weather=document.getElementById("weather");
  function applyWeather(key){
    weatherKey=Object.hasOwn(WEATHER_PRESETS,key)?key:"dry";
    weather.value=weatherKey;setWeather(weatherKey);
    if(weatherKey==="rain")light.value="overcast";
    setLighting(light.value);
  }
  weather.addEventListener("change",()=>applyWeather(weather.value));
  if(params.has("weather"))applyWeather(params.get("weather"));
  const immersive=document.getElementById("immersive"),restore=document.getElementById("restore-controls");
  const setImmersive=enabled=>{
    document.body.classList.toggle("immersive",enabled);immersive.setAttribute("aria-pressed",String(enabled));restore.hidden=!enabled;
    if(enabled)setDrawer(false);
  };
  immersive.addEventListener("click",()=>setImmersive(true));
  restore.addEventListener("click",()=>setImmersive(false));
  window.addEventListener("keydown",e=>{if(e.code==="Escape"&&document.body.classList.contains("immersive"))setImmersive(false);});
  yearBuildLock.begin(sliderYear);
  mountTown(builtTownYear(sliderYear), sliderYear);
  yearBuildLock.mounted();

  const select = document.getElementById("places");
  select.addEventListener("change", () => {
    const place = town.places.find((item) => item.id === select.value);
    if (place) goToPlace(place);
    document.getElementById("help").hidden = true;
    syncHint();
  });

  const initialPlace = town.places.find(place => place.id === params.get("place")) || town.places[0];
  if (initialPlace) {
    select.value = initialPlace.id;
    goToPlace(initialPlace);
  }
  loadPhotoIndex();
  bindPhotoViewer();
  loadStats(yearsPromise, sliderYear).catch((error) => {
    const root = document.getElementById("stats-content");
    root.replaceChildren();
    addLine(root, "lead", error.message);
  });

  if (shot) {
    if (params.get("card") !== "1") document.body.classList.add("clean");
    document.getElementById("help").hidden = true;
    if (shot === "overhead") {
      enterOverview();
      const focus = vPlat(-200, 0, 0);
      orbit.target.copy(focus);
      camera.position.set(focus.x, 1280, focus.z + 980);
      orbit.update();
    } else if (shot === "overhead-500") {
      enterOverview();
      const focus = vPlat(200, 0, 0);
      orbit.target.copy(focus);
      camera.position.set(focus.x, 720, focus.z + 520);
      orbit.update();
    } else if (shot === "bird") {
      enterOverview();
      const focus = vPlat(Number(params.get("x")) || 0, 0, Number(params.get("z")) || 0);
      orbit.target.copy(focus);
      const height = Number(params.get("h")) || 320;
      const back = Number(params.get("back")) || 260;
      camera.position.set(focus.x, height, focus.z + back);
      orbit.update();
    } else if (shot === "at") {
      goToPlace({
        x: Number(params.get("x")),
        z: Number(params.get("z")),
        look: [Number(params.get("lx")), Number(params.get("lz"))],
        blurb: params.get("blurb") || "",
      });
      if (params.get("fov")) {
        camera.fov = Number(params.get("fov"));
        camera.updateProjectionMatrix();
      }
      if (params.get("eye")) eye = Number(params.get("eye"));
      else eye = 5.25;
      if (params.get("pitch")) pitch = Number(params.get("pitch"));
      applyWalkCamera();
    } else {
      const named = town.places.find((place) => place.id === shot);
      goToPlace(named || town.places.find((place) => place.id === "hail-main"));
    }
    syncHint();
  }

  if (demoMode) startLiveDemo();
  window.__townReady = true;
}

function startLiveDemo() {
  document.body.classList.add("clean", "live-demo");
  document.getElementById("help").hidden = true;
  const panel = document.getElementById("demo-controls");
  panel.hidden = false;
  const pause = document.getElementById("demo-pause");
  const caption = document.getElementById("demo-caption");
  const exit = document.getElementById("demo-exit");
  let paused = false, index = 0, elapsed = 0, placed = false;
  const stops = [
    {year:1900, place:"hail-main"},
    {year:1900, place:"east-400-shops"},
    {year:1950, place:"hail-main"}
  ];
  pause.onclick = () => { paused = !paused; pause.textContent = paused ? "Resume tour" : "Pause tour"; };
  const tick = () => {
    if (paused || document.hidden || yearBuildLock.busy || !town || !selectHistoricalYear) return;
    const stop = stops[index];
    if (shownSliderYear !== stop.year) { selectHistoricalYear(stop.year, "demo"); return; }
    if (!placed) {
      const place = town.places.find(p => p.id === stop.place) || town.places.find(p => p.id === "hail-main") || town.places[0];
      if (place) goToPlace(place);
      caption.textContent = `Bushnell, Illinois · ${stop.year} · Live 3D`;
      exit.href = `/?year=${stop.year}`;
      placed = true;
    }
    if (++elapsed >= 9) { index = (index + 1) % stops.length; elapsed = 0; placed = false; }
  };
  tick();
  window.setInterval(tick, 1000);
  syncHint();
}
main().catch((error) => {
  yearBuildLock.fail();
  const status = document.getElementById("status");
  status.hidden = false;
  status.textContent = `The town could not be opened. ${error.message}`;
  console.error(error);
});

requestAnimationFrame(frame);

