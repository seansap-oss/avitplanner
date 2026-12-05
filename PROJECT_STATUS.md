# Project status

Application v0.6.0 adds stage production and discipline progress at http://127.0.0.1:4173/. Earlier drawings and the local team database use the same storage. The Vercel build includes browser-local drawings, progress, and 3D previews. Hosted team collaboration requires durable storage.

| Requirement | Delivered | Open work |
|---|---|---|
| F01–F06 | Local project and floor setup, editable plan, zoom, snapping, undo, calibration, layer toggles and locks, drafts and checkpoint restore. Stage 2 adds window and polygon tools, circular arcs, editable vertices and openable CAD linework. | Multi-building and multi-floor project hierarchy, advanced transforms, nested layers and specialized measurement tools. |
| F07 | Searchable library with 74 symbols across building systems and stage production, reusable customer symbols, and separate physical and drawing dimensions. | Manufacturer-specific models and dimensions. |
| F08 | Ceiling view filters floor furniture, displays HVAC hatching and ceiling systems, uses mounting elevation and tilt in 3D. | Dedicated ceiling subdivisions and verified elevations for the INA pilot. |
| F09 | Straight and wall-following trusses, signed offsets, dimensions, elevations and fractional/evenly spaced equipment mounting. | Validate real truss sections and mounting dimensions from the project, and extend tests to surveyed wall geometry. |
| F10 | Editable segmented routes, connected equipment endpoints, system styles, waypoints and elevations, containment, status, assignment, route totals and CSV. | Native curved route segments and automatic routing/separation analysis. |
| F11 | Generated zone-aware equipment and cable references, duplicate checks, stable object IDs and exports. | Project-wide reference rules for future multi-floor projects. |
| 3D and CAD | Same-model orbit, top view, cutaway/full walls and properties selection. Limited ASCII DXF linework import and visible-layer export with units and origin handling. | IFC exchange and validation against an architect-supplied CAD/BIM file. |
| F12 | Local accounts and roles, access by user ID, manual invitation codes, hosted invitation-only registration, and optional SMTP invitation delivery. | Configure and validate the approved hosted origin and mail relay. Discipline-specific layer permissions remain future refinement. |
| F13–F14 | Color-coded pins and sticky notes, object and coordinate anchors, note discussions, project chat, replies, emoji, and note resolution. Movable tool palette and styled, wrapped, resizable text. | Additional markup primitives, file attachments and assignment workflows. |
| F15 | Private autosaved branches, named versions, comparison to a parent, review submissions, issued snapshots, working copies, content hashes and protected audit records. Verified database backup and recovery copy, and previous application rollback rehearsal. | Conflict-aware merging and recovery rehearsal on the selected host. |
| Site directory | Project number, manager, discipline contacts, access instructions, work hours, schematic site points and map link. | Owner-supplied contact and site details. |
| F16–F18 | Existing equipment status, schedules, JSON and DXF exports. | Installation tracking and additional imports/reports. |
| F19 | Pilot acceptance form and report, Node release bundle and GitHub checks workflow, application rollback rehearsal, backup verification, local browser and performance checks. | Measured INA plan, owner sign-off, authorised durable host, and hosted smoke tests. |
| Workspace and media | Windows app window, fullscreen, compact chrome, dockable panels, isolated selection, rotation and resize handles, browser-local images and video in the plan/3D model, and PNG screenshots. | Shared media storage is separate release work. |
| Stage production | Layered stage, runway, scenic, sound, lighting, projection, LED, AV and IT equipment. An editable example shows eye-level viewing, preview effects and curved trusses with linked mounts. | Manufacturer-specific optics, projection mapping and lighting measurements. |
| Discipline progress | Role-scoped posting, retained update history, reviewer visibility, CSV reporting and links to discipline chat. | Hosted collaboration validation. |

No site dimensions or proposed exits have been professionally verified. The optional INA engineering example and the pilot plan are provisional.
