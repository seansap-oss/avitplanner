# AVITPlanner

A desktop-first engineering coordination editor with one drawing model for Plan, Ceiling/MEP, and 3D. The INA Museum sample is provisional until there is a measured source plan.

## Run locally

Use Node.js 22.18 or later. Run `npm.cmd ci` once to install the dependencies and then run `npm.cmd start`. Open [AVITPlanner](http://127.0.0.1:4173/). Use this address for browser-local drawings and the local team workspace. The 3D view uses WebGL when available and falls back to a software renderer.

On Windows, **Open AVITPlanner.cmd** opens the same address in a separate Microsoft Edge app window without browser tabs or an address bar. The **Fullscreen** button opens fullscreen from a browser tab. The local server keeps running when the app window closes.

## Workspace and media

- Drag the grip on either side panel to float it. Drop it at the edge to dock, or use a dock arrow. Drag the resize edge or corner. The minus button collapses to an icon. **Reset workspace layout** restores the standard arrangement.
- Drag one object to move it. Shift-click adds or removes objects from the selection. Shift-drag moves that group. **Shapes → Select zones** enables editing of background zones without changing layer locks. Drag a curved-arrow handle to rotate, hold Shift for 15° increments, or drag the resize handles. Wall openings and equipment mounts retain their geometric constraints.
- Use **File → Insert image or video** for PNG, JPEG, WebP, GIF, MP4, WebM, or Ogg video up to 30 MB. A floor placement appears on the plan. For a wall display, click a wall to align the screen, then play the clip and use **See display in 3D**. Media is kept in browser-local projects and included in portable project backups.
- Use the camera button or **File → Export screenshot** for a PNG of the current drawing or 3D view. Download or copy it, or use the device share sheet when available.

## Draw and coordinate

- Scroll to zoom at the pointer. Drag with **Pan** or hold **Space** and drag. **Fit** returns to the full drawing.
- Use **Wall**, **Curve**, **Door**, and **Shapes** to draw. **Shapes** includes attached windows, editable zone boundaries, and straight trusses.
- Open **Assets** to drag or click-place building elements and equipment. The plus button saves a custom symbol. Use **Properties** to edit the equipment reference, dimensions, mount elevation and other metadata.
- To offset a truss, select a straight or curved wall and choose **Create offset truss**. Assign equipment to the truss in **Properties**. Select the truss to space attached equipment evenly.
- Click **Route**, place waypoints, then choose **Finish**. Drag waypoints and use **Properties** to set elevations, endpoints, system, cable type and allowance. **Schedules** shows lengths and exports cable and equipment CSVs. The INA project offers an optional editable systems example under **Schedules**.
- **3D** shows the same objects and elevation values. Drag to orbit, use **Top** to look down, and select objects to inspect them. Full walls can be toggled.
- The **CAD exchange** menu beside Import supports ASCII DXF linework. It imports supported entities into a new or current drawing and exports the visible 2D geometry. Exchange does not carry native equipment IDs, version history, relationships or other semantic metadata. Use the native backup format for those.

## Stage and AV production

Open **Project → Open stage production example** for an editable event hall with a stage, runway, ramp, LED wall, PA, curved truss and audience seating. The example opens separately from the current drawing. Search **Assets** for production equipment and use its layer to control visibility.

- In **Shapes**, choose **Curved truss** and pick the start, a point on the arc, and the end. **Invert curve** mirrors the arc and updates attached fixtures. **Create offset truss** follows a selected wall.
- Select a lighting fixture to set colour, brightness, pan, tilt, beam angle and reach. Select a projector to set throw ratio, image proportions and distance. **Aim on plan** sets the aim from a position you choose. Select an LED wall or projector to preview a test pattern or choose a locally inserted image or video.
- Choose **3D → Audience** for an eye-level preview. Use **Shapes → Set audience viewpoint** to pick where to stand and look. Toggle **Effects** to show or hide preview beams and haze.

## Save and recover

Use **Undo** and **Redo** for recent edits. Use **Save checkpoint** and **Versions** for named drawing history that survives a reload. A restore first saves the current draft. **Export backup** saves a drawing and its checkpoints together.

## Team projects, notes, and text tools

- Open **Team**, create a local account, then choose **Create shared project**. This copies the open browser-local drawing. Use **Team → People** to grant access by an existing user ID or create an email-bound invitation code. The recipient signs in using that email address and redeems the code. Share the code through your chosen channel.
- Owners and editors work in personal copies. Edits autosave to new numbered versions. Use **Versions** to view a previous version, start a working copy, compare a version to its parent, submit it for review, or issue a read-only snapshot. Reviewers can discuss and annotate drawings.
- Drag the grip at the top of the tool palette to move it. Use the **T** menu to choose horizontal, vertical, curved, reverse-curved, vertical-curved or wave text. Click a shape to attach the text. Select the text to resize it with its handle or use **Style text** to edit width, wrapping, size and colour. Select a box or ellipse to lock its proportions or apply the golden ratio.
- Use **Pin** or **Sticky note** in the palette. Team notes are shared across the project. Click a pin to open its discussion. **Chat** has discipline channels, replies, and emoji reactions.
- Open **Project progress** to record status, percentage, target date and an update by discipline. Owners and project-management editors can post across disciplines. Other editors post for their assigned discipline. Choose **Share with invited reviewers** to publish that update. The latest **Team only** update hides the discipline from reviewers. Use **Open chat** on a card for discussion or **Export progress CSV** for reporting.
- Use the project name menu to open **Project directory & site map**. Enter the project number, manager, discipline contacts, hours and access instructions. The site sketch is schematic. Add site points or link an external map.

Open **Project → Pilot acceptance review** to record source evidence, dimensions, circulation and exit review, engineering coordination, and owner sign-off. The saved review can be exported. The supplied INA plan remains provisional.

The server keeps team records in `.avitplanner-data/team.sqlite`. Use `npm.cmd run backup` to create a checked database backup and `npm.cmd run restore-backup` to create a separate recovery copy. The default app remains on the local address. A hosted installation can enable invitation-only registration and automatic SMTP invitations through its server configuration.

Run `npm.cmd test` for model, exchange, team and recovery tests. See the [release and recovery guide](docs/RELEASE.md) and [project status](PROJECT_STATUS.md).
