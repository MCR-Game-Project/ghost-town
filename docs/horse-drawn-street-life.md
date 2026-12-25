## Horse-drawn street life

`src/equine-motion.js` is the town-independent foot-scale route and gait
module. Four-beat walking and diagonal-pair trotting use distance-linked hoof
stance/swing and sagittal-plane limb IK. `horse-rig.js` generates articulated
driving and heavier draft horses with sculpted barrel, head, neck, ears,
mane, tail, haunches and hooves; saddled horses wear saddle/bridle rather
than draft collars. Harness straps, bits, traces, reins, yokes and holdbacks
connect to live points on the neck, head, body and vehicle. Wagon kits retain
the farm/freight/buggy/surrey variants and add a driver, rotating spoked wheels,
pivoting front axle, differential wheel distance on turns and small sprung-body
motion. Roadway loops are selected from broad straight roads and cross-street
bounds, one moving rig per road; other rigs remain parked and saddled horses
stand near hitching rails where available. Existing town horse-count/year
policy is preserved. Review stops come from actual moving and parked
rigs rather than fixed coordinates. The scene uses an illustrative walking
speed and gentle idle motion; it is not a full equine musculoskeletal or
harness/road collision simulation. The road loops are representative rather
than recorded journeys.
Run `node scripts/test-equine-motion.mjs`.
