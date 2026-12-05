# Feature register (initial; all planned)
IDs below are stable requirement groups. Phase 0 should expand each into atomic requirements with dependencies, acceptance tests and status. Nothing is implemented yet.

| ID | Phase | Requirements |
|---|---|---|
| F01 | 1 | Project/building/floor creation, pilot dataset, expandable canvas, pan/zoom/fit, grid and snapping controls |
| F02 | 1 | Select/multiselect/marquee, drag/drop, move, rotate, resize, free-transform handles, numeric X/Y/width/height/angle, copy/paste/duplicate/delete in drafts, group/ungroup, mirror, align/distribute, reorder, lock, keyboard shortcuts, right-click menu, undo/redo |
| F03 | 1 | Straight/connected walls, thickness, joints/endpoints, partitions, curves/arcs, doors/swings attached to walls, windows/openings, floor and zone boundaries, ceiling regions, labels, dimensions, reference grid; optional constraints preserve connections |
| F04 | 1 | Nested custom layers, visibility, lock, rename, reorder, opacity, colour, duplicate, reassignment; visibility never changes geometry; saved views |
| F05 | 1 | Measurement/calibration: two known points, metric/imperial display, distance, horizontal/vertical/aligned dimensions, angle, area, perimeter, arc radius/length, clearance, offset, height, actual route length; uncalibrated/provisional status |
| F06 | 1 | Save/reload reliable canonical drawing, unique IDs, draft state, local/project persistence and no data loss |
| F07 | 2 | Searchable drag/drop equipment library, custom reusable symbols, manufacturer/model/datasheet, physical size vs symbol size, mass, power, price, mounting details, notes and status |
| F08 | 2 | Ceiling mode hides furniture, artifacts and ground fixtures by default; retains walls; ceiling zones, elevation, mounting heights, orientation/tilt, HVAC hatching and service overlays |
| F09 | 2 | Straight/curved truss: width, radius, endpoints, sweep, control handles, true offset to wall, parametric relationship, attached projectors/lights, equal spacing, rotation/direction, mounting height; e.g. C-TR01 3 ft from C1 |
| F10 | 2 | Service routing: lines/polylines/arcs, editable nodes, source/destination links, containment, horizontal and vertical travel, service allowance, cable type/ID/status/assignment, length schedules, customizable colours/patterns, proposed separation and spare conduits |
| F11 | 2 | Asset reference generation, duplicate warnings, permanent UUID independent of editable human-readable label; future QR labels |
| F12 | 3 | Project/organization membership, invitations, roles and discipline-specific edit access, read-only reviewers, private drawings, server authorization and isolation |
| F13 | 3 | Text/arrows/leaders/callouts/circles/rectangles/clouds/highlights/hatches/freehand/sticky notes/pins/revision clouds/custom symbols, authorship/time, layer assignment, editable and exportable |
| F14 | 3 | Comments on object/wall/coordinate, threaded replies, mentions, assignees, due date, priority/status, photos, resolution history; object-anchored notes follow moves, historical notes survive deletion |
| F15 | 3 | Private working copies/autosave, immutable issued snapshots, author/version/parent/timestamp/description/approval, branching, comparison added/removed/changed, reviewed merge/conflicts, restore as new revision, supersede without deletion; append-only audit, hashes, backups |
| F16 | 3 | Installation lifecycle proposed/review/approved/ordered/delivered/installed/tested/commissioned/attention, progress photos, assignee, due dates, serial/warranty, commissioning and as-built records |
| F17 | 4 | PNG/JPG/PDF/SVG import, locked reference opacity, manual tracing/correction, AI-assisted wall/curve/door/object/OCR detection, uncertain candidates and verification; tested DXF milestone |
| F18 | 4 | Wall/ceiling/equipment/cable/network/electrical load schedules, BOQ/procurement, installation checklist, assignment/open issue/revision reports, maintenance and as-built registers; PNG/SVG/PDF/CSV/native JSON, Excel and DXF milestones; scale, legend, revision, page settings, chosen layers |
| F19 | 5 | GitHub/Vercel controlled release, integration/security/performance/browser/tablet testing, backup/recovery, onboarding, verified pilot configuration and acceptance report |
| F20 | Future | Projector throw/coverage, speaker coverage, collision warnings, route suggestions, optional 3D, QR service records, authorized facility controls; not yet approved for current build |

## Required layer catalogue
Reference raster; architectural walls; doors/openings; floor boundaries; ceiling boundaries; zone colours; labels/dimensions; furniture; exhibition cabinets; artifacts; reception; tablet dock; Living Book; theatre seating; projectors; screens; touchscreens; digital signage; racks; speakers; microphones; lighting; tracks; trusses; rigging/suspension; outlets; normal power; UPS; data outlets; network; fibre; AV signal; speaker cables; lighting control; HVAC units/ducts/control; CCTV/security; fire/life safety; comments; sticky notes; annotations. Custom sublayers and saved presets for architectural/interior/AV/IT/electrical/HVAC/RCP/safety/coordination.

## Equipment catalogue
Laser/short/ultra-short throw projectors, brackets, screens, LED displays, touch panels, signage, directional/conventional/ceiling speakers, subwoofer, amplifier, wireless mic receiver, AV cabinets, network racks, servers, switches, APs, CCTV, lights, tracks, straight/curved trusses, AC units, supply/return grilles, ducts, sensors, cable trays, conduits, junction boxes, power/data outlets, DBs, UPS, reception desk, tablet dock/tablets, display cabinets, pedestals, chairs, seating blocks, Living Book, doors/windows, smoke detectors and maintenance access. All independently editable where appropriate. Safety/structural calculations require professional review.
