# CTRL HQ v0.6.0 — Spotify Remote

CTRL HQ is a personal Windows creator control centre for stream planning, live Control Room/Stream Mode, Twitch and Streamlabs/OBS control, post-stream clip review, content production, media linking, scheduling and creator analytics.

v0.6.0 is the first feature release after the v0.5 foundation freeze. It adds a private Spotify Connect remote without changing CTRL HQ's stream-audio path.

## What changed

### Cave95 Spotify mini-player
A persistent player now sits along the bottom of the desktop workspace. When Spotify is connected it shows:

- current track / episode
- artist or show name
- album artwork
- play / pause
- previous / next
- seek position
- Spotify volume
- Spotify Connect device selector
- click the track to open it in Spotify

The mini-player is responsive: on smaller CTRL HQ windows it drops the less-important seek/device controls before sacrificing track readability.

### Stream Mode Spotify controls
Stream Mode now contains a compact Spotify remote beside the session workflow. You can pause, resume, skip back and skip forward without leaving the Control Room.

This works in the offline Control Room too, so it can be used while preparing a stream or testing scenes.

### Secure Spotify sign-in
The installed Windows build uses Spotify Authorization Code with PKCE.

CTRL HQ stores the resulting access/refresh tokens in Electron / Windows secure storage. No Spotify Client Secret is embedded in the application or stored in the workspace JSON.

The OAuth callback used by this release is:

```text
http://127.0.0.1:43821/callback
```

### Spotify System Status
Settings → System Status now shows Spotify as an optional integration, including the active device/current track when available.

Spotify does not make the overall creator-health indicator fail if you choose not to connect it.

### Existing reliability retained
The v0.5.4 recovery, diagnostics, media relinking, safer restore, window persistence, Cave95 themes, Stream Mode, Twitch, Streamlabs Desktop and OBS functionality remain intact.

## One-time Spotify developer setup

Spotify's current Development Mode is suitable for a personal project like CTRL HQ. The app owner must have Spotify Premium, and playback-control endpoints require Premium.

1. Open the Spotify Developer Dashboard.
2. Create your developer application.
3. Add this exact Redirect URI:

```text
http://127.0.0.1:43821/callback
```

4. Copy the application's **Client ID**.
5. Install / open CTRL HQ v0.6.0.
6. Go to **Settings → Spotify → Connect**.
7. Paste the Client ID.
8. Press **Connect with Spotify**.
9. Approve CTRL HQ in the browser window.

You do not need to place a Spotify Client Secret in CTRL HQ.

CTRL HQ requests only:

```text
user-read-playback-state
user-modify-playback-state
```

These let it read your current Spotify Connect playback/device state and send player-control commands.

## Important Spotify boundary

The Spotify integration is deliberately a **private remote for your own playback**.

CTRL HQ does not:

- capture Spotify audio
- download Spotify tracks
- mix Spotify audio into OBS / Streamlabs
- rebroadcast Spotify content
- synchronise Spotify audio to recorded or streamed video

If you need music that is licensed for Twitch/YouTube broadcasting, that remains a separate content/licensing decision outside this integration.

## Upgrading from v0.5.4

Do **not** uninstall CTRL HQ.

Replace the repository files with the contents of this release, commit them to `main`, and let the existing GitHub Actions workflow build the Windows installer. Run the v0.6.0 installer over your existing installation.

The workspace storage key moves from v5 to v6 and automatically migrates your existing content, streams, media links, Cave95 appearance, Twitch login, Streamlabs token, OBS password and YouTube configuration.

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

v0.6.0 currently passes **24 regression tests**. GitHub Actions runs them before packaging the Windows installer.

The existing v0.5 foundation checks remain, with additional coverage for:

- Spotify PKCE authentication
- fixed loopback OAuth callback
- absence of a Spotify Client Secret
- secure native Spotify bridge
- player-control endpoint allowlist
- v5 → v6 workspace migration
- Spotify mini-player / Stream Mode UI
- non-broadcast Spotify policy messaging

## Recommended real-PC QA

After GitHub builds v0.6.0:

1. Verify v0.5.4 workspace data is still present.
2. Create the Spotify developer app and add `http://127.0.0.1:43821/callback`.
3. Connect Spotify from CTRL HQ Settings.
4. Start Spotify playback on your PC and confirm title, artist and artwork appear.
5. Test pause/resume, previous, next and seek.
6. Test Spotify volume.
7. Open Spotify on a second available Connect device and test the device selector.
8. Open offline Control Room and verify the compact Spotify controls work there.
9. Open Stream Mode during a live stream and confirm Spotify controls do not interfere with Twitch / Streamlabs functionality.
10. Restart CTRL HQ and confirm Spotify reconnects using the securely stored refresh token.
11. Disconnect Spotify in Settings and verify the tokens are cleared and the player returns to the disconnected state.

If Spotify returns a Premium/development-mode restriction, confirm the Spotify account that owns the developer application still has Premium and that the account using CTRL HQ is authorized for that Development Mode app.
