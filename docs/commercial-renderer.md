# Our Town reusable commercial renderer

The 300, 400 and 500 blocks of Bushnell East Main are a development test district;
the renderer itself has no dependence on those streets or any town-specific ID.

## Building record contract
- Required: stable id, kind, use, material, footprint (x, z, width, depth in feet),
  stories, facing; architectural construction year where documented.
- Optional: facade fields for bays, upperBays, arches, door position, floorH,
  cornice, storefront, side windows/party walls, trim color, and photo/source data.
- Prefer a dedicated constructionYear/builtYear attribute to a general year label,
  which may describe first recorded appearance rather than construction.
- A photographic or measured facade record overrides inferred visual defaults;
  unsupported explicit/custom features stay on the existing specialized renderer.
- Era and trade defaults are illustrative, not evidence of a building's appearance.
  They do not move footprints, assert businesses, add undocumented construction
  or demolition dates, or invent historic names or signage.

## Portability
commercial-profile.js classifies eligible low-rise commercial buildings and
commercial-facade.js renders them, including automatically inferred recesses,
window and door modules, reusable surface materials, and trade display profiles.
New records of supported types use that path regardless of their ID or location.
A shared generic material fallback avoids showing another town's specific shop
interior when one is unknown. Existing photomatched landmarks remain separate.

For other cities, the remaining tasks are generic town onboarding (footprint
import/georeferencing, historical event data/source provenance), more building
typologies including tall buildings, and spatial level-of-detail/streaming for
large downtowns. This module alone does not guarantee historical accuracy or
large-city scalability.

## Regression checks
npm test (or node scripts/test-visual-upgrade.mjs)

Geometry tests instantiate new sample building IDs and compare Bushnell's three
blocks across historical dates. The test canvas is a stand-in; it does not test GPU
frame rate, pixel fidelity or mobile-browser performance.

## Universal envelope extension
`architecture-profile.js` provides a shared architectural classification for
commercial, residential, worship, school/civic, industrial, utility, rail
station and low-rise apartment records. `architectural-envelope.js` assembles
walls around real recesses (not painted windows), shaped arch surrounds,
foot-scaled texture coordinates, foundations, porch columns and steps, roof
forms, attic openings, chimneys and drainage details. Materials are shared and
pieces join the town's batched geometry path, including time-change groups.
Unknown construction years use conservative 1880-era assumptions rather than
morphing buildings simply because the slider moves. Explicit roof, pitch,
bay count, floor height, door position, sash, porch and steeple fields take
priority where supported. The high-detail commercial renderer remains active.
Complex house plans (gable-ell, I-house, Queen Anne), elevators and explicitly
photographed/custom landmark records retain the existing specialized path.
Models beyond the low-rise limits or carrying unsupported features fall back
to the previous renderer rather than silently discarding recorded features.
All newly inferred features are illustrative, not claims about a historical
building. No additional invented businesses or footprints have been added.
The production location menu samples residential, church, utility and industrial
records when present, with a historic school site for comparison. Larger-city
streaming remains future work.

Run the additional checks with:
`node scripts/test-architecture.mjs`.
This validates portable profiles, actual recessed window geometry using ray
intersection, historical district samples, full-scene building selection,
navigation and compatibility with construction transitions. It does not verify
pixel fidelity or target-device frame rate.

## Storefront displays and glass

The shared `src/storefront-interior.js` kit makes bounded, batched physical
merchandise and timber/metal display fixtures, with transparent angle-dependent
glazing. Recorded business use takes precedence over a name mentioning a later
tenant. The selected scene year determines fixture and inventory styles, even
when the building is older. The commercial facade and Cole landmark use this
kit; custom facades without 3D openings retain existing image-backed windows
with improved environment reflection. Inventories and arrangement are
illustrative, not documented stock. These exhibition-depth interiors are
viewable from the sidewalk, not navigable rooms. Glass reflects the
environment map, not exact real-time reflections of the opposite buildings.
The location menu includes close-ups of currently recorded shops; links such
as `/?year=1900&place=shop-drug` open a matching storefront if present.
