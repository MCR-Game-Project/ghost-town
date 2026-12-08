// Copy of building-list.js for the admin bundle only, so the public contribute page build stays byte-identical. Keep in sync; scripts/test-admin-photo-details.mjs checks they match.
// Lists every building that appears at any year stop, for the upload form.
// Mirrors the stacking in main.js mountTown(): the 1880 file is the base, the
// earlier stops patch it back, and the later stops patch it forward.

const STOPS = [1854, 1860, 1870, 1880, 1890, 1900, 1905, 1910, 1920, 1950, 1960, 1970];
const LATER = [1890, 1900, 1905, 1910, 1920, 1950, 1960, 1970];

function apply(buildings, patch) {
  if (!patch) return buildings;
  let list = buildings;
  if (Array.isArray(patch.keep)) {
    const keep = new Set(patch.keep);
    list = list.filter((b) => keep.has(b.id));
  }
  const remove = new Set(patch.remove || []);
  list = list.filter((b) => !remove.has(b.id));
  const byId = new Map(list.map((b) => [b.id, b]));
  for (const update of patch.update || []) {
    const found = byId.get(update.id);
    if (found && update.name) found.name = update.name;
    if (found && update.address) found.address = update.address;
  }
  for (const b of patch.add || []) list.push({ id: b.id, name: b.name, address: b.address || "" });
  return list;
}

export async function loadBuildings(base) {
  const get = async (name) => {
    const response = await fetch(`${base}data/${name}`);
    if (!response.ok) throw new Error("The building list did not load.");
    return response.json();
  };
  const source = await get("bushnell-1880.json");
  const patches = {};
  await Promise.all(
    STOPS.filter((y) => y !== 1880).map(async (y) => {
      patches[y] = await get(`bushnell-${y}.json`);
    }),
  );
  const rural = {};
  await Promise.all(
    [1880, 1920, 1950, 1970].map(async (y) => {
      rural[y] = await get(`bushnell-rural-${y}.json`);
    }),
  );
  for (const y of [1920, 1950, 1970]) {
    patches[y].add = [...(patches[y].add || []), ...(rural[y].add || [])];
    if (rural[y].remove?.length) patches[y].remove = [...(patches[y].remove || []), ...rural[y].remove];
  }
  const seen = new Map();
  for (const stop of STOPS) {
    let list = source.buildings.map((b) => ({ id: b.id, name: b.name, address: b.address || "" }));
    if (stop < 1880) list = apply(list, patches[stop]);
    else {
      list = apply(list, rural[1880]);
      for (const y of LATER) if (stop >= y) list = apply(list, patches[y]);
    }
    for (const b of list) {
      const entry = seen.get(b.id) || { id: b.id, name: b.name, address: b.address || "", names: [], first: stop, last: stop };
      entry.name = b.name;
      if (b.address) entry.address = b.address;
      const clean = String(b.name || "").replace(/\.$/, "");
      if (clean && !entry.names.includes(clean)) entry.names.push(clean);
      entry.last = stop;
      seen.set(b.id, entry);
    }
  }
  const all = [...seen.values()].map((b) => ({
    ...b,
    name: String(b.name || "Building").replace(/\.$/, ""),
    span: b.last === 1970 ? `shown from ${b.first}` : b.first === b.last ? `shown ${b.first}` : `shown ${b.first}–${b.last}`,
  }));
  for (const b of all) {
    const earlier = b.names.filter((n) => n !== b.name).reverse().slice(0, 2);
    b.label = `${b.name} (${b.span})${earlier.length ? ` · earlier: ${earlier.join("; ")}` : ""}`;
    b.search = `${b.label} ${b.names.join(" ")} ${b.id}`.toLowerCase();
  }
  const counts = new Map();
  for (const b of all) counts.set(b.label, (counts.get(b.label) || 0) + 1);
  for (const b of all) if (counts.get(b.label) > 1) b.label += ` · ${b.id}`;
  all.sort((a, b) => a.label.localeCompare(b.label));
  return all;
}
