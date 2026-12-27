// Frees everything a built town holds on the graphics card, so changing the year
// does not leave the old town's buffers behind. Takes the top-level objects that
// were taken out of the scene.
//
// An InstancedMesh (trees, grass, hitch rails, people, cars) keeps its own GPU
// buffers for matrices and colours. Disposing only its geometry and material does
// not free those, so they have to be disposed on the mesh itself.
const TEXTURE_KEYS = ["map", "normalMap", "roughnessMap", "emissiveMap"];

// Textures that are made once and reused by every year (the procedural brick,
// siding and roof maps, and the street-name labels). They are never freed on a
// rebuild. Kept by their image source, so copies made with texture.clone() count too.
const keptTextures = new WeakSet();
const keptSources = new WeakSet();

export function keepTexture(tex) {
  if (!tex || !tex.isTexture) return tex;
  keptTextures.add(tex);
  if (tex.source) keptSources.add(tex.source);
  return tex;
}

export function isKeptTexture(tex) {
  return Boolean(tex && keptTextures.has(tex));
}

// True for a kept texture and for any copy of one (copies share the image).
export function sharesKeptImage(tex) {
  return Boolean(tex && tex.source && keptSources.has(tex.source));
}

// A canvas keeps its pixel memory until the browser collects it, which Safari
// can be slow to do. Shrinking it to 0 x 0 frees that memory straight away.
function releaseCanvas(image) {
  if (!image || typeof image.getContext !== "function") return;
  if ("width" in image) image.width = 0;
  if ("height" in image) image.height = 0;
}

function freeTexture(tex) {
  if (isKeptTexture(tex)) return;
  tex.dispose();
  // A copy of a kept texture shares its canvas, so the canvas must stay.
  if (!sharesKeptImage(tex)) releaseCanvas(tex.image);
}

export function disposeObjects(objects) {
  for (const obj of objects) {
    obj.traverse((node) => {
      if (node.geometry) node.geometry.dispose();
      if (node.isInstancedMesh) node.dispose();
      const list = node.material ? (Array.isArray(node.material) ? node.material : [node.material]) : [];
      for (const mat of new Set([...list,node.customDepthMaterial,node.customDistanceMaterial].filter(Boolean))) {
        for (const key of TEXTURE_KEYS) {
          if (mat[key]) freeTexture(mat[key]);
        }
        mat.dispose();
      }
    });
  }
}
