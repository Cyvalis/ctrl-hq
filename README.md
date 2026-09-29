# CTRL HQ v0.3

Desktop-first personal creator control centre for streaming, clips, videos, publishing and creator analytics.

## v0.3 highlights

- Today creator dashboard and Ctrl+K quick capture
- Five-stage content pipeline with scheduling, platforms, hooks, notes and manual performance metrics
- Media Library with drag/drop import, image previews, video/audio playback and links back to content items
- Imported media stored locally in IndexedDB instead of localStorage
- Stream planner and full-screen Stream Mode with timer, goals, talking points and timestamped moments
- `Clip This` creates a new Content Inbox item automatically
- Completed stream History with duration, goals, captured moments and generated clips
- Post-stream reviews with rating, recap, what worked, improvements and next-stream idea
- Publishing calendar
- Insights based on real values you enter or sync; CTRL HQ does not invent platform performance
- Optional read-only Twitch Helix connection for account/live status
- Optional read-only YouTube Data API connection for channel statistics
- JSON workspace backup/restore

## Fastest way to use it

Open `CTRL-HQ-Preview.html` in a modern desktop browser. There is no setup and the app saves locally.

## Run as a desktop window

1. Install Node.js LTS.
2. Double-click `START-CTRL-HQ.bat`.
3. The first launch installs Electron; later launches open CTRL HQ directly.

Or from a terminal:

```powershell
npm install
npm start
```

## Build a Windows installer

Double-click `BUILD-WINDOWS.bat`, or run:

```powershell
npm install
npm run dist
```

The NSIS installer is produced inside the `dist` folder.

## Platform integrations

Twitch currently uses a channel username, Twitch developer Client ID, and OAuth access token for read-only Helix calls. The standalone preview stores these values in localStorage, so only configure it on your own computer.

YouTube currently uses a Channel ID and YouTube Data API key for read-only channel statistics. Uploading and publishing OAuth are intentionally not faked in this release.

## Storage

Workspace data is stored locally. Large imported media blobs are stored separately in IndexedDB and therefore are not included in the JSON workspace backup.
