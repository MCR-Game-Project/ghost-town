// Frees everything a built town holds on the graphics card, so changing the year
// does not leave the old town's buffers behind. Takes the top-level objects that
// were taken out of the scene.
//
// An InstancedMesh (trees, grass, hitch rails, people, cars) keeps its own GPU
// buffers for matrices and colours. Disposing only its geometry and material does
// not free those, so they have to be disposed on the mesh itself.
const TEXTURE_KEYS = ["map", "normalMap", "roughnessMap", "emissiveMap"];

export function disposeObjects(objects) {
  for (const obj of objects) {
    obj.traverse((node) => {
      if (node.geometry) node.geometry.dispose();
      if (node.isInstancedMesh) node.dispose();
      const list = node.material ? (Array.isArray(node.material) ? node.material : [node.material]) : [];
      for (const mat of list) {
        for (const key of TEXTURE_KEYS) {
          if (mat[key]) mat[key].dispose();
        }
        mat.dispose();
      }
    });
  }
}
