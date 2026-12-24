# Reusable architectural detail

The building renderer now supports foot-scaled turned porch posts, real balusters, sloping curved porch roofs, recessed canted bay windows, raised gable trim and optional octagonal turrets. Existing commercial and hand-authored facade renderers retain their selection priority. These components are independent of town name and coordinates.

Where a residential record supports the generic architectural envelope, optionally set `facade.ornament`: `porchStyle` = `rounded`, `turned` or `simple`; `bay`, `turret`, and `gableTrim` = booleans. Rounded porches, bays and turrets must be supported by the building record or reviewed photo evidence, not asserted as documented historical details merely because the components exist. The porch flag, roof type, footprint, entrance clearance and available building width constrain placement. If features cannot fit together, the renderer conservatively omits the incompatible projection.

Photo-derived color maps remain unchanged; material relief is computed separately for masonry, wood, stone and metal. Glass has angle-dependent reflection. The workshop at `details/` demonstrates the shared renderer on synthetic sample buildings; it is not a catalog of identified historical addresses.

No database, authentication, access, or deployment settings are changed.
