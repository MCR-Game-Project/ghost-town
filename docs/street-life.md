## Street life: pedestrian realism

`src/street-life.js` provides foot-scale sampled route validation,
population-based illustrative crowd sizing, smooth stop-and-turn motion, and
distance-linked two-leg inverse kinematics. The existing pedestrian renderer
uses these routines with individual period wardrobes, anatomical procedural
face meshes, hair, hands, varied stature and carried parcels, and a close-up
destination selected from actual sidewalk actors. Recorded population, when
available, controls the estimate; the count is not a historical headcount.
The high-detail models use instancing and near/far levels of detail. The
figures are original procedural models, not scanned people or verified
historical identities. Dress is an era approximation. Route sampling and
reserved paths are not a complete navigation mesh or real-time crowd collision
system. The existing horse, wagon, automobile, and rail systems are unchanged.
Run node scripts/test-street-life.mjs.

## Street life: facial performance and cloth deformation
`src/person-motion.js` supplies seeded, continuous independent blinking,
gaze, smile, brow, and small conversational jaw motion; conversational motion
is limited to idle gesturing actors with another nearby pedestrian. Sculpted
eyelid rims and localized cheek/lip deformations use native Three instanced
morph targets. Gait phase, speed, weight transfer and a gentle illustrative
air movement drive separate hem/drag/ripple modes on full, bustle, mid and
short skirts, coat tails and shawls, with waist and shoulder anchor vertices
remaining fixed. Both garment LODs share motion and normal morphs, and the
shadow renderer uses the same displaced geometry. Close facial geometry is
kept at the near LOD. Two review destinations are generated from actual idle
adult actors and occupied garment-wearing pedestrian paths when available.
No facial identity, recorded conversation, historical wind measurement,
or full cloth collision simulation is claimed; trousers and fitted sleeves
continue using the existing articulated limb meshes. Run
`node scripts/test-person-motion.mjs`.
