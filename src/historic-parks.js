// Historical park locations in the original (unmirrored) Bushnell plat.
// Sources: Bushnell, Illinois Centennial 1854–1954, "The Beginning" and p.39;
// https://libsysdigi.library.illinois.edu/oca/Books2008-06/bushnellillinois00bush/bushnellillinois00bush.pdf
// 1983 city map, Exhibit A, PDF p.13:
// https://pcb.illinois.gov/documents/dsweb/Get/Document-74195/R83-32%2C112183%20Petition.pdf#page=13
// Each park was one full reserved 360-foot block. The later map labels both.
// The geometry and ornament are illustrative; this is not a surveyed site plan.
export const PARKS = [
  { id: "east-park", name: "East Park", block: "hurst-hail__rile-crafford",
    oldBlock: "barnes-hurst__crafford-east-main", x0: -390, x1: -30, z0: -971, z1: -611,
    frontage: "East Main", innerStreet: "Crafford", outerStreet: "Rile", z: -791 },
  { id: "west-park", name: "West Park", block: "hurst-hail__dean-jackson",
    oldBlock: "barnes-hurst__west-main-dean", x0: -390, x1: -30, z0: 611, z1: 971,
    frontage: "West Main", innerStreet: "Dean", outerStreet: "Jackson", z: 791 },
];
const inBlock = (v, b) => v.x >= b.x0 && v.x <= b.x1 && v.z >= b.z0 && v.z <= b.z1;
const angles = { "+z": 0, "-z": Math.PI, "+x": Math.PI / 2, "-x": -Math.PI / 2 };

// Conservative envelope of the rotated building footprint: protect the whole park,
// not only its center or buildings of kind "house". Use a small roof/porch margin.
export function overlapsPark(building, park) {
  const a = (angles[building.facing] ?? 0) + (building.rotation || 0) * Math.PI / 180;
  const w = (building.width || 0) / 2, d = (building.depth || 0) / 2;
  const rx = Math.abs(Math.cos(a)) * w + Math.abs(Math.sin(a)) * d + 3;
  const rz = Math.abs(Math.sin(a)) * w + Math.abs(Math.cos(a)) * d + 3;
  return building.x + rx > park.x0 && building.x - rx < park.x1 &&
    building.z + rz > park.z0 && building.z - rz < park.z1;
}

// Apply after every era patch and historical landmark correction, before mirroring.
// Keep the underlying data records intact so patch keep/remove IDs still work, and
// retain uncertain sourced buildings separately rather than inventing a new lot.
export function correctHistoricParks(data, year) {
  if (data.meta?.oriented) throw new Error("Park correction needs original plat coordinates");
  const oldBlocks = PARKS.map(p => data.blocks.find(b => b.id === p.oldBlock)).filter(Boolean);
  for (const park of PARKS) {
    const old = data.blocks.find(b => b.id === park.oldBlock);
    if (old) Object.assign(old, {
      name: "Mixed block between Barnes and Hurst, " + old.parallelStreets.join(" and "),
      use: "commercial", confidence: "inferred",
      notes: "Not a park. Historical building records show mixed commercial, residential and civic uses. The 1983 city map locates the park one block north and one block farther from the tracks.",
    });
    const block = data.blocks.find(b => b.id === park.block);
    if (!block) throw new Error("Missing historic park block: " + park.block);
    Object.assign(block, {name: park.name + " between Hurst and Hail, " + park.innerStreet + " and " + park.outerStreet,
      x0: park.x0, x1: park.x1, z0: park.z0, z1: park.z1,
      use: "park", confidence: "sourced", notes: "Full block reserved in 1854; boundaries confirmed by the 1983 city map, Exhibit A (PDF p.13)."});
    for (const lot of data.lots || []) {
      if (lot.block === park.block) {
        lot.use = "park";
        lot.notes = "Reserved public park block; this is not an individual residential lot.";
      } else if (lot.block === park.oldBlock) {
        lot.use = lot.frontStreet === park.frontage ? "commercial" : "residential";
      }
    }
  }

  const displaced = [];
  data.buildings = data.buildings.filter(b => {
    const park = PARKS.find(p => overlapsPark(b, p));
    if (!park) return true;
    if (b.confidence === "sourced") displaced.push({...b,
      placementIssue: park.name + " occupies this block. The recorded building location requires verification; do not draw it at an invented address."});
    return false;
  });
  data.unplacedBuildings = [...(data.unplacedBuildings || []), ...displaced];

  // Remove the landscaping from the two misidentified park blocks; replant
  // orderly rows of maples in the documented blocks, leaving central open lawns.
  // The centennial account describes rows of soft maples and silver poplars.
  data.trees = (data.trees || []).filter(t =>
    !oldBlocks.some(b => inBlock(t,b)) && !PARKS.some(b => inBlock(t,b)));
  for (const park of PARKS) {
    for (const off of [-135, -90, -45, 45, 90, 135]) {
      for (const edge of [-135, 135]) {
        data.trees.push({x: -210 + off, z: park.z + edge, kind: "maple", scale: 1.08});
        if (Math.abs(off) < 135) data.trees.push({x: -210 + edge, z: park.z + off, kind: "maple", scale: 1.02});
      }
    }
  }

  // The prior reconstruction already draws East Park's bandstand from 1880.
  // Its exact construction/removal dates and placement are not documented.
  // Offset it from the central fountains (the historical caption locates those
  // in the center). The fountains were placed in early 1906; water was later
  // discontinued and the statues removed. 1906–1908 is a conservative display
  // window, not a claim about the exact removal year.
  data.props = (data.props || []).filter(p => p.type !== "bandstand" && p.type !== "park-fountain");
  if (year >= 1880 && year < 1926) data.props.push({type: "bandstand", x: -290, z: PARKS[0].z});
  if (year >= 1906 && year <= 1908) {
    for (const park of PARKS) data.props.push({type: "park-fountain", x: -210, z: park.z});
  }

  for (const park of PARKS) {
    // Open lawn, well clear of the tree rows, fountain and bandstand.
    const place = {id: park.id, name: park.name, x: -110, z: park.z,
      look: [-210, park.z], blurb: "Original 1854 public park, between Hail, Hurst, " +
        park.innerStreet + " and " + park.outerStreet + " streets."};
    data.places = (data.places || []).filter(p => p.id !== park.id);
    data.places.push(place);
  }
  return data;
}
