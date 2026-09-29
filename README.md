# CTRL HQ v0.4.0

Personal desktop creator control centre for planning streams, capturing moments, managing content, tracking publishing and reviewing performance.

## What is new in v0.4

- Native Twitch Device Authorization in the installed Windows app.
- Twitch live-status detection.
- Real Twitch clip creation from Stream Mode while live.
- Real Twitch stream markers from Stream Mode while live.
- Streamlabs Desktop Remote Control support.
- Streamlabs live/recording/replay-buffer status.
- Streamlabs scene switching from Stream Mode.
- Streamlabs Save Replay from Stream Mode.
- OBS Studio WebSocket 5.x remains supported as an alternative stream app.
- Stream app state is shown on Today and inside Stream Mode.
- Twitch OAuth and Streamlabs Remote Control tokens are kept in Electron/Windows secure storage.
- JSON backups omit Twitch access tokens, Streamlabs tokens, OBS passwords and YouTube API keys.
- GitHub Actions Windows build workflow included.

## Install / build through GitHub Actions

Upload the contents of this project into your existing CTRL HQ GitHub repository and commit to `main`.

The included `.github/workflows/build-windows.yml` workflow runs automatically. When it turns green:

1. Open the completed workflow run.
2. Scroll to **Artifacts**.
3. Download `CTRL-HQ-Windows-<number>`.
4. Extract the ZIP.
5. Run the CTRL HQ Setup `.exe`.

You can also run the workflow manually from **Actions → Build CTRL HQ for Windows → Run workflow**.

## Connect Streamlabs Desktop

1. Open Streamlabs Desktop.
2. Open **Settings → Remote Control**.
3. Click the QR code and choose **Show details**.
4. Copy the API token shown there. The default port is `59650`.
5. Open **CTRL HQ → Settings → Streamlabs Desktop → Connect**.
6. Leave host as `127.0.0.1` and port as `59650` if Streamlabs is on the same computer.
7. Paste the token and press **Save & connect**.
8. Enable auto-connect if you want CTRL HQ to reconnect whenever it opens.

Once connected, Stream Mode can show the active scene, stream/record/replay status, switch scenes and save the Streamlabs replay buffer.

## Connect Twitch

The installed app uses Twitch's device authorization flow. It does not need your Client Secret and it does not ask you to paste an OAuth access token.

1. Create a Twitch developer application and copy its **Client ID**.
2. Open **CTRL HQ → Settings → Twitch → Connect**.
3. Paste the Client ID.
4. Press **Connect with Twitch**.
5. CTRL HQ opens Twitch in your browser and shows an activation code.
6. Approve the requested permissions.
7. Return to CTRL HQ. The connection completes automatically.

CTRL HQ requests permissions for stream markers and clip creation. When your channel is live, **Clip This** creates a Twitch clip as well as a Content Inbox item, and **Mark Moment** creates a Twitch stream marker as well as the local timestamp.

## OBS Studio instead of Streamlabs

CTRL HQ also supports OBS Studio WebSocket 5.x. In OBS Studio open **Tools → WebSocket Server Settings**, then enter its host, port and password in **CTRL HQ → Settings → OBS Studio**.

If both Streamlabs and OBS are connected, Streamlabs is treated as the primary Stream Mode control surface.

## Existing v0.3 data

CTRL HQ automatically migrates the existing local v0.3 workspace when v0.4 starts. Your content pipeline, streams, reviews, media metadata and targets remain available.

## Notes

- The standalone HTML preview remains useful for the planning/content-management features, but native Twitch authorization and Streamlabs Desktop controls require the installed Electron build.
- Streamlabs replay saving requires Replay Buffer to already be enabled and running in Streamlabs Desktop.
- Media files stored in IndexedDB are not included in the JSON workspace export.
