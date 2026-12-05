# AVITPlanner roadmap

The assessment precedes four build stages. Work stays in D:\avitplanner, with one local address during development and one stable application address when deployment is approved. The footer shows the app version and release date and time in IST. The drawing checkpoint is tracked independently.

| Stage | Scope | Acceptance gate |
|---|---|---|
| 1. Editable 2D foundation | Projects, buildings and floors, editable geometry, deep zoom, layers, transforms, calibration, local autosave and recoverable drawing checkpoints. Use a provisional INA pilot. Covers F01–F06. | Real edits survive reopening. Door and wall relationships persist. Restore preserves the displaced draft. |
| 2. Engineering and 3D coordination | Equipment library, reflected ceiling, elevations, trusses, service routes and cable schedules. Add a 3D coordination view derived from the shared model, and evaluate DXF and IFC exchange using representative files. Covers F07–F11 and the first 3D increment. | Plan and 3D agree on object placement and elevation. Engineering distances follow model geometry. Sample imports preserve scale and origin. |
| 3. Team review, protected revisions and deliverables | Project and discipline permissions, markups, comments, issues, installation tracking, issued drawings, branch/diff/merge and audit. Add assisted imports, reporting, schedules, BOQ and exports. Covers F12–F18. | Cross-project access is denied, issued drawings stay intact after branches and restores, and exports agree with the model. |
| 4. Pilot validation and release | Verify museum inputs, test security, performance, browsers and tablets, rehearse recovery, prepare onboarding and publish the approved release. Covers F19. | The owner accepts the pilot and a previous release can be recovered. |

The detailed feature register still applies. F20 items outside the approved 3D coordination increment remain future scope. See PROJECT_STATUS.md for the first milestone and remaining work.
