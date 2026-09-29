# CTRL HQ v0.5.2 — Stream Mode Overhaul

CTRL HQ is a personal Windows creator control centre for stream planning, live control, clips, media, scheduling and post-stream production.

v0.5.2 stays inside the current feature freeze: it does not add a new product area. It upgrades **Stream Mode** into a proper control room while keeping the v0.5.1 foundation and data model intact.

## What changed in v0.5.2

### Control Room — Stream Mode without going live

- **Open Control Room** from Streams even when Twitch is offline and no CTRL HQ stream session is running.
- Use scenes, preview, Studio Mode, Twitch channel setup and chat without creating stream history.
- A planned stream can be loaded into Control Room and later converted into a tracked session with **Start tracked session**.
- Clip/note/moment capture stays disabled in the untracked Control Room so rehearsal work does not pollute stream history.
- A normal tracked CTRL HQ stream session can still run while Twitch itself is offline.

### Live video preview

- The installed desktop app can capture a Streamlabs Desktop, OBS Studio, projector, or screen source directly into Stream Mode.
- CTRL HQ remembers the selected preview source.
- A Streamlabs/OBS projector window is recommended when you want the cleanest program-only picture.
- Preview is local desktop capture, so it does not depend on Twitch playback delay.
- The standalone browser preview intentionally does not expose native desktop capture.

### Streamlabs / OBS Studio controls

- Stream Mode now exposes Studio Mode state.
- **Enable Studio / Disable Studio** controls Streamlabs Studio Mode or OBS Studio Mode.
- When Studio Mode is on, the scene selector targets preview rather than immediately changing program.
- **TAKE** performs the Studio Mode transition to program.
- Existing stream/record/replay status and Save Replay remain available.
- OBS Studio receives equivalent preview/program controls through obs-websocket where supported.

### Twitch dashboard controls

- Stream Mode can load and edit the Twitch channel title.
- Twitch category/game search is built into the channel panel.
- **Update Twitch** writes the selected title/category using the connected Twitch account.
- The dashboard remains useful while offline, so the next stream can be prepared before going live.

### Twitch live chat

- Twitch chat is displayed directly inside Stream Mode using Twitch EventSub WebSockets.
- CTRL HQ can send chat messages as the connected broadcaster account.
- Chat reconnects automatically after ordinary EventSub disconnects/reconnect requests.
- The chat view keeps a bounded in-memory recent-message list instead of writing every chat message into the workspace.

### Twitch permission change

v0.5.2 adds two permissions to the existing Twitch authorization:

- `user:read:chat`
- `user:write:chat`

Existing v0.5.1 users should open **Settings → Twitch → Configure → Reconnect Twitch** once after installing v0.5.2. Your Client ID does not change.

The existing `channel:manage:broadcast` and `clips:edit` permissions are retained.

## Existing foundation retained

Everything from v0.5.1 remains in place, including:

- Today creator dashboard and Quick Capture (`Ctrl+K`).
- Content pipeline: Inbox → Planned → Editing → Ready → Published.
- Stream planning, tracked sessions, objectives, talking points and moment capture.
- Twitch clips and stream markers.
- Streamlabs Remote Control and OBS Studio WebSocket support.
- Stream History and post-stream reviews.
- Post-stream Clip Workspace.
- Path-referenced desktop media library and many-to-many content/media links.
- Local-time calendar handling.
- Secure desktop credential storage.
- Sanitised versioned workspace backups.
- Automatic Streamlabs/OBS reconnect attempts.
- Pinned dependencies and GitHub Actions regression checks.

## Updating from v0.5.1

Install v0.5.2 over the existing installation. **Do not uninstall first.**

CTRL HQ continues using the same local workspace and automatically migrates the workspace version to 5.2.

After installing, reconnect Twitch once to grant the new chat permissions:

1. Open **Settings**.
2. Find **Twitch**.
3. Choose **Configure**.
4. Choose **Reconnect Twitch**.
5. Approve the Twitch authorization page.

Streamlabs does not need to be reconfigured.

## Using the new Stream Mode

### Offline rehearsal / setup

1. Open **Streams**.
2. Click **Open Control Room**.
3. Choose a preview source.
4. Press **Start preview**.
5. Enable Studio Mode if wanted.
6. Select scenes and use **TAKE** to test transitions.
7. Prepare the Twitch title/category.
8. Read/send Twitch chat if Twitch is connected.
9. Exit Control Room without creating a completed stream session.

### Tracked stream session

Start a planned stream as before. Stream Mode now opens the same cockpit, but session goals, timestamps, clips, notes and moments are active and are stored in Stream History.

## Preview source recommendation

For the best result, open a projector/output window in Streamlabs Desktop or OBS Studio and select that window in CTRL HQ's preview selector. Capturing the entire Streamlabs/OBS editor window also works, but naturally shows the editor chrome.

## Build through GitHub Actions

Replace the previous project files in your private `ctrl-hq` repository and commit to `main`.

The included workflow will:

1. Install the pinned dependencies.
2. Run `npm test`.
3. Require all regression checks to pass.
4. Build the private Windows NSIS installer.
5. Upload `CTRL-HQ-Windows-<run number>` as the workflow artifact.

v0.5.2 currently has **13 regression tests** covering source parsing, migration, calendar time handling, backup sanitisation, duplicate-session protection, media safety/linking, offline Control Room, preview/studio IPC, and Twitch dashboard/chat wiring.

## Current QA focus

The next work should remain QA-oriented rather than expanding into v0.6. In particular, live-test:

- Streamlabs preview source capture on the actual streaming PC.
- Streamlabs Studio Mode scene preview + TAKE during a real session.
- Twitch category search and title/category update.
- Twitch EventSub chat receive/send and reconnect behaviour.
- CTRL HQ restart while a tracked stream session is running.
- Streamlabs restart while Control Room remains open.

Any failures or awkward behaviour from those tests should be fixed before major new features resume.
