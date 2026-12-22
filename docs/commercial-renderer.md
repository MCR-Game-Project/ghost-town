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
