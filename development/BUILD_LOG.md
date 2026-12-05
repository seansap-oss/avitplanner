# Build log
Initial planning handoff only; no implementation or tests.

## v0.1.0 · 5 December 2026

- Added an editable local editor with the handoff logo and provisional INA pilot.
- Added version metadata, browser-local autosave, named drawing checkpoints, restore with draft preservation, and JSON backup/import.
- Passed Node model tests for provisional geometry, wall and door behavior, checkpoint preservation, backup and calibration.
- Passed an Edge smoke test covering wall creation and numeric editing, undo/redo, reload, Plan/Ceiling switching, zoom/fit, restore, backup import/export and narrow layout.

## v0.2.0 · 5 December 2026

- Added a shared 3D model, 26 starter symbols, custom reusable symbols, attached windows, editable zone boundaries and circular walls.
- Added wall-following trusses and mounts, equipment properties, route waypoints and endpoint links, cable and equipment CSVs, and an optional INA systems example.
- Added limited ASCII DXF import and export. Kept the existing browser storage key and preserved prior drawing checkpoints.
- Nine model tests passed. Edge acceptance checks covered symbol placement, route links and allowance, the sample truss, undo/redo, window and zone drawing, actual WebGL rendering, CSV downloads, DXF round trip, persistence and narrow layout.
- IFC exchange, representative architect-file validation and site-measured geometry remain pending.

## v0.3.0 · 5 December 2026

- Added local Team authentication, protected project membership, direct grants by user ID, and one-time email-bound invitation codes.
- Added personal autosaves, version branching and comparison, review submission and issue actions, snapshots protected from update and deletion, and project-scoped audit events.
- Added shared discussion channels, note threads, replies, emoji reactions, pinned annotations, and an editable project directory and site sketch.
- Added a movable palette, object-attached text with six styles, wrapping and text scaling handles, plus locked and golden proportions for boxes and ellipses.
- Thirteen automated tests passed. In Microsoft Edge, separate owner and reviewer sessions verified invitation, read-only review, shared notes/chat and reactions. The browser checks also exercised palette drag, curved text, golden resize, directory and site points, autosave and submission.

## v0.4.0 · 5 December 2026

- Added pilot evidence review and export, optional hosted signup and SMTP invitations, deployment configuration and an offline release bundle.
- Added verified SQLite backup and restoration with session and invitation invalidation, a prior-version bundle, and a recovery guide.
- Eighteen automated tests passed, and the dependency advisory check reported no findings. Edge and Chrome passed release checks for the review report, content security policy, WebGL, tablet viewport, zoom and a synthetic 1,289-object plan.
- A populated test database was backed up and verified. The prior app release opened the restored project after a fresh sign-in and read its revisions, notes and chat. The live database was backed up separately and preserved. Hosted validation and site acceptance remain open.

## v0.5.0 · Workspace and media

- Added the Windows app launcher, fullscreen, compact layout, movable and resizable panels, edge docking, collapse and layout reset.
- Added isolated object selection, rotation and resize handles. Background zones are edited through Select zones. Existing engineering attachments retain their constraints.
- Added browser-local media placement, portable media backup, 3D wall display playback and software projection fallback, plus PNG screenshot download and device sharing controls.
- Twenty-one automated tests passed. Edge covered fullscreen, panel positions and sizes, object isolation, rotations, video placement and playback with WebGL enabled and disabled, PNG exports, reload and portable media recovery. Chrome verified imported image pixels in a PNG and compact mobile panels. The earlier team collaboration browser sequence also passed.

## v0.6.0 · Stage production and project progress

- Added 48 production symbols with editable plan geometry and 3D previews, covering stage and runway, lighting, projection and LED, sound, atmospherics, and IT/control equipment.
- Added free circular trusses with inversion, mounted fixtures that follow the truss, fixture aiming and optics, and an editable stage example with an eye-level audience view.
- Added discipline progress, links to team chat, retained history, CSV reports and publication to invited reviewers.
- Twenty-four automated tests passed. Edge checks covered the stage example, audience view, WebGL and software rendering, screenshot capture, truss inversion, projector placement and report persistence and export. API tests covered posting permissions and reviewer visibility.
