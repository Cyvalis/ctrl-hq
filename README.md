# CTRL HQ v0.5.1 — Foundation Pass

CTRL HQ is a personal Windows creator control centre for stream planning, live capture, clips, media, scheduling and post-stream production.

v0.5.1 deliberately adds **no major new product area**. It hardens and finishes the workflows already present in v0.5 before feature expansion resumes.

## What changed in v0.5.1

### Stream planning and live sessions

- Replaced the prototype `prompt()` stream editor with a proper desktop editor.
- Stream title, category, date, time, goals and talking points can all be edited in one place.
- A second stream can no longer accidentally be started while another CTRL HQ session is already live.
- If CTRL HQ is closed/restarted during a session, the active session remains in the workspace and Today shows a **Resume Stream Mode** recovery banner.
- Active stream plans cannot be deleted until the session is finished.
- Finishing a stream now asks for confirmation before moving it to History.
- Streamlabs Desktop and OBS auto-connect configurations now retry after a disconnect/restart.

### Media Library

- The installed Windows app no longer copies newly imported large recordings into browser IndexedDB.
- New desktop imports store a **reference to the original file path** instead.
- Original media files are never deleted by CTRL HQ; removing an item removes the Library reference only.
- Missing/moved source files are detected in preview instead of failing silently.
- Native media items can be revealed in File Explorer with **Show in folder**.
- Existing v0.5 IndexedDB media remains compatible and can still be previewed.
- One recording can now be linked to **multiple content projects**. This is important for a single stream/VOD feeding many clips.
- Content edits and Clip Workspace edits keep the reverse media relationships in sync.

### Content safety and consistency

- Content deletion now requires confirmation.
- Deleting content also clears its media links and source-moment project pointer.
- Media linking uses a proper in-app picker instead of a numbered browser prompt.

### Calendar and scheduling

- Fixed local-date handling so scheduled content around midnight does not jump to the wrong calendar day because of UTC/BST conversion.
- Stream-plan date defaults also use the computer's local date.

### Credentials and privacy

- Twitch and Streamlabs credentials continue to use Electron/Windows secure storage.
- OBS WebSocket passwords now use secure storage in the installed app.
- YouTube API keys now use secure storage in the installed app.
- Existing OBS/YouTube secrets stored by v0.5 are migrated to secure storage on startup where possible.
- Workspace exports strip Twitch, Streamlabs, OBS and YouTube secrets.

### Backup / restore

- New backups include a CTRL HQ format/version envelope and export timestamp.
- Restore validates that the file contains CTRL HQ workspace data before replacing the current workspace.
- Restore shows the content/stream/media counts and requires confirmation.
- Media metadata/path references are backed up; the original media files themselves are not copied into the JSON backup.

### Build reliability

- Electron, electron-builder and sockjs-client are pinned to exact versions instead of `latest`/range dependencies.
- `npm test` now runs before every GitHub Actions Windows build.
- GitHub Actions uses Node 24 and will stop before packaging if the regression checks fail.
- The current test suite checks source parsing, migration, local-time calendar behavior, credential stripping, duplicate-session protection, media IPC, many-to-many media links and non-destructive media removal.

## Existing features retained

- Today creator dashboard and Quick Capture (`Ctrl+K`).
- Content pipeline: Inbox → Planned → Editing → Ready → Published.
- Content hooks, captions, notes, schedules, platforms, trim metadata and performance metrics.
- Stream Planner, Stream Mode, objectives, talking points and moment log.
- Twitch Device Authorization, live detection, clip creation and stream markers.
- Streamlabs Desktop Remote Control, scene switching, status and replay-buffer saves.
- OBS Studio WebSocket alternative support.
- Stream History and post-stream reviews.
- Post-stream Clip Workspace.
- Media previews and content linking.
- Weekly publishing calendar.
- Manual Insights plus Twitch/YouTube account snapshots.
- Workspace backup and restore.

## Updating from v0.5.0

Install v0.5.1 over the existing CTRL HQ installation. Do **not** uninstall first.

The application keeps using the same local workspace. v0.5 data is migrated automatically. Existing browser-stored media remains available; new media imported through the installed v0.5.1 desktop app uses path references.

As with any development build, exporting a workspace backup before installing is sensible.

## Build through GitHub Actions

Upload/replace the v0.5.1 project files in your existing private `ctrl-hq` repository and commit to `main`.

The included `.github/workflows/build-windows.yml` workflow will:

1. Install the pinned dependencies.
2. Run `npm test`.
3. Build the NSIS Windows installer.
4. Upload `CTRL-HQ-Windows-<run number>` as a private workflow artifact.

When the run is green, download the artifact, extract it and run the CTRL HQ Setup `.exe` over your current installation.

## What is still intentionally not considered finished

This release is a foundation pass, not a declaration that every external workflow has been proven in every condition. The next work should remain QA/UX focused: live-test Twitch clip + marker failure cases, long Streamlabs sessions/restarts, missing/moved media paths, backup/restore from real data, and end-to-end post-stream production with an actual long recording.

Major v0.6 feature development should wait until those real-world tests are clean.
