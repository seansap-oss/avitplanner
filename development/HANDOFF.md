# Handoff

v0.4.0 is the local release candidate at the same address. It adds the pilot acceptance review, validated SQLite backup and recovery, release packaging and GitHub checks, and optional hosted origin and SMTP invitation configuration. Follow docs/RELEASE.md before configuring a host or restoring data.

Preserve the existing browser storage key and previous drawing snapshots. Team records are stored in the local SQLite database under .avitplanner-data. The app binds to loopback. Local and team drawings are distinct copies. Mounting, routing and object-anchored annotations derive from the canonical model. Run npm.cmd test and browser acceptance checks before changing geometry, permissions, revisions or imports.

The INA pilot is provisional pending measured references, exit verification and owner sign-off. Optional sample engineering objects are user-added and undoable. The public GitHub repository remains untouched. Obtain approval for the persistent host and release destination before publishing. Vercel deployment would need a durable external database migration.
