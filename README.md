# CTRL HQ v0.6.2 — Control Room Expansion

CTRL HQ is a personal Windows creator control centre for stream planning, live Control Room/Stream Mode, Twitch and Streamlabs/OBS control, Spotify playback control, post-stream clip review, content production, media linking, scheduling and creator analytics.

v0.6.2 is focused on the live-stream cockpit after real-world use of v0.6.0. It adds the controls that were still forcing you to leave CTRL HQ during a stream.

## v0.6.2 corrective fixes

- Streamlabs Sources now shows only source items from the **current active scene**. Global sources from other scenes are no longer displayed.
- Scene-item visibility calls now carry the exact `sceneItemId`, so repeated instances of one source use the correct visibility state.
- Twitch chat now labels your own broadcaster messages as `YOU`. Twitch does not allow the broadcaster's own message to be deleted and you cannot timeout/ban yourself, so per-message moderation controls intentionally appear only on other users.
- The channel-wide moderation toolbar is labelled **MODS** and remains visible independently of per-message controls.


## What changed

### Streamlabs source controls
Control Room now has a **Streamlabs Sources** panel for the active scene.

It can:

- list active Streamlabs sources
- show / hide scene sources
- inspect editable source properties
- update supported source properties directly in CTRL HQ
- open the native Streamlabs properties window as a fallback

CTRL HQ reads the source-property metadata Streamlabs exposes instead of hard-coding one editor for every source type. This means common source properties such as Text source content and Game Capture options can be surfaced when Streamlabs exposes them through the local API.

### Program Preview
The video area is now explicitly a **Program Preview**.

Use **Auto Program** after opening a Streamlabs/OBS projector/program-output window. CTRL HQ prioritises projector and Streamlabs/OBS windows instead of blindly selecting another desktop window.

This is a local preview of the output leaving Streamlabs/OBS, so it avoids the broadcast delay of watching the Twitch player.

### Twitch moderation
Live chat now has moderation controls.

From a user's message you can:

- delete the message
- timeout for 10 seconds, 1 minute, 10 minutes or 1 hour
- ban the user

The Control Room toolbar also provides:

- Slow Mode
- Followers-only Mode
- Subscribers-only Mode
- Emote-only Mode
- Clear Chat

### Ads Manager
Control Room now includes an Ads Manager with:

- current Twitch ad schedule
- next-ad countdown
- remaining snoozes
- pre-roll-free time
- **Snooze +5m**
- manual 30 / 60 / 90 / 120 / 180 second commercial controls

Manual commercial availability still follows Twitch account eligibility, live-state and cooldown rules.

### Event Log
Control Room now has a persistent Twitch Event Log for supported EventSub activity, including:

- follows
- custom Channel Point redemptions
- automatic Channel Point redemptions
- subscriptions
- resub messages
- gifted subscriptions
- Bits / cheers
- raids
- ad-break starts

Important activity such as follows, Channel Point redemptions and raids can also produce Cave95 notifications while you stream.

The workspace keeps the most recent 300 activity events.

### Spotify volume in Control Room
The compact Stream Mode Spotify remote now includes its own volume slider, so normal music controls no longer require opening the larger bottom player.

### Existing systems retained
The Cave95 UI, offline Control Room, Studio Mode, Twitch dashboard/chat, Twitch clips/markers, Streamlabs scene/replay controls, Spotify mini-player, post-stream Clip Workspace, recovery, diagnostics, media relinking and safer backup/restore systems remain in place.

## One-time Twitch reconnect

v0.6.2 requests additional permissions for moderation, activity events and ad controls.

After installing this release:

1. Open **Settings → Twitch**.
2. Choose **Configure / Reconnect Twitch**.
3. Approve the updated permissions in the browser.
4. Return to Control Room and let Twitch status/chat reconnect.

Your existing Twitch Developer Application and Client ID do not need to be replaced.

The added permissions cover:

```text
moderator:manage:chat_messages
moderator:manage:banned_users
moderator:manage:chat_settings
moderator:read:followers
channel:read:redemptions
channel:read:subscriptions
bits:read
channel:read:ads
channel:manage:ads
channel:edit:commercial
```

Existing Twitch permissions for stream metadata, clips and chat remain requested as well.

## Streamlabs source editing

Streamlabs Desktop Remote Control must already be connected in CTRL HQ.

In Control Room:

1. Open **Streamlabs Sources**.
2. Press **↻ Sources** if needed.
3. Use the eye control to toggle source visibility.
4. Select **Edit** to open CTRL HQ's property editor.
5. Save supported properties directly, or choose **Open native properties** for anything CTRL HQ does not render safely.

For Game Capture, useful fields such as capture mode / target window should appear when Streamlabs exposes them in the source property metadata.

For Text sources, the text value can be edited when exposed by that source type.

## Program Preview setup

For the cleanest preview:

1. In Streamlabs Desktop / OBS, open a projector or program-output window.
2. Open CTRL HQ Control Room.
3. Press **Auto Program**.
4. Start the preview if it has not started automatically.

You can still manually choose another desktop capture source from the selector.

Program Preview is intentionally local output monitoring rather than a Twitch CDN-player embed.

## Upgrading from v0.6.0

Do **not** uninstall CTRL HQ first.

Replace the repository files with this release, commit to `main`, let GitHub Actions build the new Windows installer, and run the v0.6.2 installer over the existing installation.

The workspace migrates from schema 6.0 to 6.1 automatically. Existing content, streams, media links, appearance, connection configuration, Spotify setup and other workspace data are retained.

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

## Automated checks

v0.6.2 currently passes **28 regression tests**. GitHub Actions runs them before packaging the Windows installer.

New coverage includes:

- Streamlabs source listing / property editing / visibility controls
- Twitch moderation permissions and endpoints
- Twitch Ads permissions and endpoints
- EventSub activity subscriptions
- Program Preview selection logic
- Stream Mode Spotify volume control

All previous migration, privacy, recovery, Twitch, Streamlabs, Spotify, media and Cave95 checks remain.

## Recommended real-PC QA

After GitHub builds v0.6.2:

1. Confirm your v0.6.0 workspace and integrations are intact.
2. Reconnect Twitch once and approve the new permissions.
3. Open Control Room while offline and confirm normal preparation still works.
4. Open a Streamlabs projector/program window, press **Auto Program**, and confirm the local output preview is correct.
5. Load **Streamlabs Sources**, hide/show a harmless source, then edit a Text source.
6. Test a Game Capture source and confirm available capture/window properties are shown. Use **Open native properties** for anything not exposed cleanly.
7. Send a chat message from a safe test account and test Delete / short Timeout where appropriate.
8. Toggle Slow / Followers / Subs / Emote modes and return them to your preferred state.
9. Confirm Ads Manager loads the schedule. Test Snooze only when you actually want to move the next ad; test a manual commercial only while live and eligible.
10. Confirm follow / Channel Point / subscription / Bits / raid / ad events appear in Event Log as those events occur.
11. Test the Spotify volume slider inside Control Room.
12. Restart Streamlabs during a Control Room session and confirm CTRL HQ reconnects and refreshes sources.
13. Restart CTRL HQ and confirm the existing session/recovery behaviour still works.

If any of those behaviours are awkward on the real streaming PC, treat that as v0.6.2.x polish before adding another major feature area.
