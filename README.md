# CTRL HQ v0.5.4 — Reliability / Recovery Pass

CTRL HQ is a personal Windows creator control centre for stream planning, live Control Room/Stream Mode, Twitch and Streamlabs/OBS control, post-stream clip review, content production, media linking, scheduling and creator analytics.

v0.5.4 deliberately adds no new product area. It hardens the v0.5.3 Cave95 build so failures are visible, recoverable and easier to diagnose.

## What changed

### Session recovery
If CTRL HQ opens while a tracked stream is still marked Live, it now offers a recovery screen with three choices:

- **Resume session** — reopen the active Stream Mode session with its original timer and captured moments.
- **Finish & keep** — close the session cleanly and keep it in History.
- **Discard active session** — return the stream to Planned while preserving captured moments.

CTRL HQ also keeps a lightweight runtime marker so it can identify when the previous renderer did not record a clean shutdown.

### System Status
Settings now contains a **System Status** panel covering:

- Twitch connection state
- Streamlabs Desktop / OBS state
- Media Library missing-file count
- workspace save and backup timestamps
- installed CTRL HQ version

Use **Run health check** before a stream to rescan linked media and refresh local health information.

### Diagnostics logging
The installed desktop build now writes a rotating local diagnostic log under the CTRL HQ application-data folder.

The log records app startup/shutdown, renderer crashes, connection failures, media relinks, backup/restore events and other useful reliability signals. It does not intentionally log Twitch/Streamlabs tokens, OBS passwords or YouTube API keys.

Open **Settings → System Status → Open logs** to open the diagnostics folder.

### Connection recovery feedback
Temporary integration failures now surface as small Cave95 system notices rather than disappearing silently.

Examples include:

- Streamlabs connection lost / reconnected
- OBS WebSocket disconnected / reconnected
- Twitch session requiring attention
- Twitch chat connection errors

Existing auto-connect behaviour remains in place.

### Missing media relinking
Path-based media references can now be repaired without removing/reimporting the library item.

If a recording or image has moved:

1. Open the media item.
2. Press **Locate file…**.
3. Select its new location.

The existing content links remain attached to the same CTRL HQ media item. CTRL HQ never deletes the original source file.

### Safer backup restore
Before a workspace import replaces the current state, CTRL HQ automatically stores an **undo snapshot** of the current workspace.

After a restore, Settings exposes **Undo last restore** until that snapshot is used.

Backups remain credential-sanitised and do not contain large media files.

### Persistent desktop window state
The Windows build now remembers its normal window size, position and maximised state between launches. If the saved window position is no longer visible after changing monitors, CTRL HQ falls back to a visible position instead of reopening off-screen.

The last selected CTRL HQ section is also remembered.

### Keyboard / accessibility tightening
- visible keyboard focus states across controls
- `Ctrl + K` — Quick Capture
- `Ctrl + Shift + C` — Clip This while Stream Mode is open
- `Ctrl + Shift + M` — Mark Moment while Stream Mode is open

### Large-workspace rendering
Heavy card/media lists now use Chromium content-visibility containment so off-screen cards cost less to render in larger workspaces.

## Existing functionality retained

v0.5.4 keeps the v0.5.3 Cave95 interface and existing feature set:

- Cave95 / Fatal Desktop / Bear Cave themes
- adjustable UI scale
- compact-window navigation
- Twitch Device Authorization
- Twitch live/offline state
- Twitch title/category management
- Twitch EventSub chat + sending messages
- Twitch clips and markers
- Streamlabs Desktop Remote Control
- OBS Studio WebSocket support
- offline Control Room
- native local video preview
- Streamlabs/OBS Studio Mode preview + TAKE controls
- replay saving
- stream planning / reviews
- Clip Workspace
- content pipeline
- Media Library
- Calendar
- Insights
- secure desktop credential storage

## Upgrading from v0.5.3

Do **not** uninstall CTRL HQ.

Replace the repository files with the contents of this release, commit them to `main`, and let the existing GitHub Actions workflow build the Windows installer. Run the v0.5.4 installer over the existing installation.

Your current workspace, appearance settings, Twitch login, Streamlabs token, OBS password, YouTube API key and path-based media references remain in place.

## Build locally

```powershell
npm install
npm test
npm run dist
```

Or double-click:

```text
BUILD-WINDOWS.bat
```

The installer is written to `dist/`.

The direct Electron, electron-builder and SockJS versions remain pinned. A new `package-lock.json` was not fabricated for this release because dependency resolution in the artifact environment timed out; GitHub Actions remains the authoritative clean dependency/build environment.

## Automated checks

v0.5.4 currently passes **20 regression tests**. GitHub Actions runs them before it is allowed to package the Windows installer.

The suite covers:

- JavaScript syntax
- removal of prototype prompt dialogs
- pinned direct dependency versions
- old-workspace migration
- local/BST calendar handling
- credential-free backups
- duplicate live-session prevention
- secure/native media bridges
- many-to-many media links
- theme/UI-scale migration
- compact-window behaviour
- source-file deletion protection
- offline Control Room
- Stream Mode preview/Studio controls
- Twitch dashboard/chat bridge
- interrupted-session recovery
- diagnostics/window persistence
- moved-media relinking
- pre-restore undo snapshots
- System Status + UI navigation migration

## Recommended real-PC QA

Before starting v0.6 feature work, test these on the installed Windows build:

1. Start a tracked session, close CTRL HQ, reopen it and exercise all recovery choices.
2. Restart Streamlabs Desktop during Control Room and confirm CTRL HQ reports the loss and reconnects.
3. If using OBS, restart OBS and test the same behaviour.
4. Move or rename a referenced recording, run System Status, then use **Locate file…**.
5. Export a backup, make a visible workspace change, restore the backup, then use **Undo last restore**.
6. Resize/move/maximise CTRL HQ, restart it, and verify the window returns sensibly.
7. Open **System Status → Open logs** and verify the diagnostics file exists.
8. Run a normal stream and confirm Twitch chat, clips, markers, replay saving and Studio transitions still behave normally.

If those pass, the v0.5 foundation is ready for new feature development.
