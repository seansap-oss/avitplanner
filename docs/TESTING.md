# Acceptance tests (planned, not run)
- Create/move/resize connected walls, preserve configured joints; attached door tracks parent; arc edits remain valid.
- Select individual/multiple objects, transform numerically and via handles, duplicate with unique IDs, undo/redo, layer reassignment preserves properties.
- Hide/lock layers independently; presets never mutate geometry; ceiling hides ground furniture; save/reload exact positions.
- Calibrate with known reference; unit conversion round trips; verify lengths, angles, area and arcs against known fixtures; flag uncalibrated drawings.
- Curved truss maintains 3 ft offset when constraint enabled; attached equipment follows; real geometry, not schematic slider values.
- Cable route lengths include vertical and allowance; route endpoints and references remain valid after editing.
- Comments follow moved objects; historical comments remain when object deleted in newer revision; attachments protected.
- Issued snapshots cannot be updated/deleted by ordinary users via UI/API/database roles; branch leaves parent unchanged; restore creates new revision; compare and merge detect conflicts; audit/backup recovery tested.
- Unauthorized and cross-project reads/writes denied; discipline edit permissions enforced; secrets absent from browser and Git; private storage access scoped.
- Import uncertain geometry flagged for manual review; original reference preserved; no fabricated measured dimensions or construction approval.
- Exports respect selected layers, scale, legend, revision and provisional status; reports match object data.
- Browser/desktop/tablet review, keyboard shortcuts, accessibility, performance on representative drawings, save failure recovery.
- INA pilot matches authority layout, Zones A–E preserved, F gallery, G one screen facing seats, clear left aisle and proposed left exit; professional approval outstanding.

Phase 0 expand to traceable IDs with fixtures, expected results, test commands and evidence; no claim of passing until observed.

## Local v0.4.0 release evidence

- `npm test` exercised the geometry, legacy snapshots, project isolation, immutable revisions, hosted invitation policy, invitation composition, and verified recovery.
- Headless Microsoft Edge and Google Chrome exercised the evidence gate and report download, real WebGL rendering, the security policy, 1024 × 768 layout, and zoom. The synthetic 1,289-object plan loaded in 290 ms in Edge and 336 ms in Chrome on the development machine. These are single-run local observations.
- Edge also passed the previous milestone's browser sequence for drawing edits, directory, invitations, notes, chat, and version submission.
- The runtime was rehearsed locally. The owner-supplied measured plan, site sign-off, production DNS, TLS proxy, SMTP provider and hosted recovery are still open.
