# Release and recovery

The local app runs at http://127.0.0.1:4173/. The Vercel edition serves the editor with browser-local drawings, media and progress. A hosted collaboration installation uses one HTTPS address and one persistent SQLite data directory. The release checks workflow runs tests and builds the release bundle.

## Pilot acceptance

Open **Project → Pilot acceptance review**. Record source, measured dimensions, the visitor route and theatre exit, ceiling and service coordination, and owner sign-off with evidence references. Owners can update the shared review. The report uses the saved evidence and shows whether the open drawing is calibrated. An evidence check does not change the canvas calibration.

The supplied portfolio includes the owner reference render, a secondary render, and generated drawings. The first two establish design intent. The proposed left-wall exit and any plan dimensions require verified material before sign-off. Use an architect-marked top-down plan for final fit and reference measurements. The example systems and site sketch are provisional.

## Build and package

1. Use Node.js 22.18 or newer and an installed `tar` command.
2. Run `npm ci`, `npm test`, and `npm run bundle`. The bundle goes to `.avitplanner-data/releases`.
3. Copy the application bundle through your approved release channel. It excludes the live database, backups, local logs, and private reference files.

## Backup and recovery

From the app folder, use the following commands. Each recovery target must be a new directory.

```powershell
npm.cmd run backup
npm.cmd run verify-backup -- ".avitplanner-data/backups/<backup-name>"
npm.cmd run restore-backup -- ".avitplanner-data/backups/<backup-name>" ".avitplanner-data/rehearsal-copy"
```

A team backup includes database records and a manifest. Verification checks the whole backup checksum, SQLite integrity, relationships, and drawing revision hashes. A recovery copy starts with inactive session tokens and unused invitations revoked. Review membership against current access decisions before using a recovered copy. Keep SMTP credentials in the host's secret store.

Keep browser-local drawings by exporting native JSON backups from the app. The server's SQLite backup covers shared projects. Store backups with the same access controls as the live database.

From v0.5.0, native local exports include attached images and video. To reopen a media-bearing project, use v0.5.0 or newer. An older application release can still use compatible shared SQLite data, or a local drawing exported before media was added.

To rehearse recovery, start the app against the new data directory on a separate loopback port and inspect the restored project while signed in. For a live switch, stop writes, take and verify a fresh backup, then restart the service with `AVITPLANNER_DATA_DIR` set to the verified data directory. Keep the public origin and browser address unchanged. Retain the old data directory. Before switching back, account for any writes made after the cutover.

To roll back application code, unpack the previous source bundle in a separate release directory, run its pinned install, and start it against a verified recovery copy first. Confirm the health response for v0.4.0 or newer, the release version, sign-in, and drawing access. Switch the service's application directory after verifying compatibility. Keep the same public origin.

## Vercel browser deployment

Run `npm ci` and `npm run build:web` to build `dist/`. The build includes the editor, pinned 3D libraries, and release metadata. The existing Vercel project uses `vercel.json` to build and serve this directory. Drawings, imported media, and progress are scoped to the browser and site address. Use the native backup to transfer a drawing from localhost. Shared sign-in, chat, versions, and progress publication require the collaboration service below.

## Hosted collaboration

The collaboration backend runs as a long-running Node service with a loopback listener. Use persistent storage and put a TLS reverse proxy on the same host. The included Linux systemd and Caddy examples describe that arrangement. Vercel Functions offer writable scratch space, so running collaboration on Vercel would require a durable database migration. [Vercel runtime filesystem](https://vercel.com/docs/functions/runtimes#file-system-support)

Set the public HTTPS origin and an absolute persistent data directory in the host configuration, based on `.env.example`. For the included systemd example use `/var/lib/avitplanner` and provision the named service user and group. Keep the Node port private. Send requests through the reverse proxy, preserving the public Host header.

For a new empty hosted database, set the initial email and a random setup token of at least 32 characters, then register the first account using them. Remove the setup token from service configuration after successful registration. Thereafter, registration requires an email-bound invitation. Configure SMTP only if automatic delivery is needed. Transport uses TLS and email is sent when an owner chooses **Send one invitation email**. If SMTP fails, the owner gets a code to distribute. [Nodemailer SMTP options](https://nodemailer.com/smtp)

Before release, verify the HTTPS origin, cookie behavior, user invitation and sign-in, private project isolation, hosted backup locations, and one recovery rehearsal. Confirm the museum acceptance evidence with its owner.
