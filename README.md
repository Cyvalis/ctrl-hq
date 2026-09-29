# CTRL HQ v0.5.0

Personal Windows creator control centre for streams, clips, media, publishing and post-stream production.

## v0.5 — Post-stream Clip Workspace

- New **Clip Workspace** for completed streams.
- Captured clips, Twitch markers, notes and saved replays appear chronologically with their stream timestamp.
- Filter by stream, capture type and review status.
- See which moments already have a content project and which still need review.
- Open Twitch-created clips directly from the workspace.
- Convert any captured moment into a content project.
- Set title, pipeline stage, priority, hook, caption, edit notes and target platforms.
- Set a source trim window around the original stream timestamp.
- Link imported video/image/audio assets directly from the post-stream workspace.
- Mark moments reviewed/unreviewed.
- Content cards now retain caption and trim-window fields when edited later in the main Content pipeline.
- Stream history has a direct **Clips** button for each completed session.
- Saving a post-stream review takes you straight into that stream's unreviewed moments.
- Existing v0.4 workspace data migrates automatically.

## Existing live companion features

v0.5 keeps the working v0.4 integration layer intact:

- Twitch Device Authorization in the installed Windows app.
- Twitch live/offline detection.
- Twitch clip creation from Stream Mode.
- Twitch stream markers from Stream Mode.
- Streamlabs Desktop Remote Control support.
- Streamlabs scene switching and stream/record/replay status.
- Streamlabs replay-buffer save control.
- OBS Studio WebSocket 5.x alternative support.
- Sensitive Twitch and Streamlabs credentials stay in Windows/Electron secure storage.

## Build through GitHub Actions

Upload/replace the files in your existing CTRL HQ repository and commit to `main`.

The included `.github/workflows/build-windows.yml` workflow will build the Windows installer automatically. When the run is green:

1. Open the workflow run in **Actions**.
2. Download the `CTRL-HQ-Windows-<number>` artifact.
3. Extract the ZIP.
4. Run the CTRL HQ Setup `.exe`.

## Using the Clip Workspace

1. Run a stream with CTRL HQ Stream Mode.
2. Use **Clip This**, **Mark Moment**, **Add Note** and/or **Save Replay** during the session.
3. Finish the stream and save the post-stream review.
4. CTRL HQ opens that stream in **Clip Workspace**.
5. Open each useful moment and create/update its content project.
6. Add the hook, caption, trim window, platforms and edit notes.
7. Import your recording/replay into Library and link it to the project.
8. Continue the project through **Inbox → Planned → Editing → Ready → Published**.

## Notes

- Native Twitch authorization and Streamlabs Desktop controls require the installed Electron build; the standalone HTML remains a planning/testing preview.
- Streamlabs replay saving requires Replay Buffer to be enabled and running.
- Imported media is stored locally in IndexedDB and is not included in the JSON workspace backup.
