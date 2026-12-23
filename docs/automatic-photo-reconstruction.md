# Automated facade reconstruction
The walk and contributor pages link to reconstruction.html. A user can
select local photos (up to ten per batch) or use the three existing
Bushnell examples. Photos selected here are processed locally and are
not submissions. The regular photo submission form is unchanged.

The administrator's existing waiting rendering requests link to
admin/reconstruction.html?request=ID. The workbench reads the request
and approved source through the existing protected, same-origin API,
then starts facade analysis immediately. No database, authentication
or authorization changes are made. The accepted draft JSON retains
the original photo ID, rendering ID, building ID and review round.
Review and export are local, not publication, and do not mark a request
ready in the existing before/after approval process.

The portable image analysis proposes a crop, corrects perspective,
identifies potential rectangular window/door openings and generates a
textured 3D facade with actual recesses. Users may adjust the corners,
reject candidates, mark missing openings, change dimensions and inspect
geometry without the texture. All detections require review. Roof,
rear, depth and scale are estimates. Complex ornament, hidden elevations,
multi-photo photogrammetry and automatic application to the live map
are not implemented. The three examples have initial reviewed crops.
The engine does not use town-specific geometry templates.

Run npm test and npx vite build --base=/ before publishing.
