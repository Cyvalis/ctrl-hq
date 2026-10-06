# MATHAN HQ v0.8.0 — Session → Story

v0.8 connects tracked streams to actual video production. It deliberately uses creator-confirmed evidence before adding automated transcription or AI interpretation.

## Session → Story

- **Session recording:** attach one original VOD to a completed stream without copying the file.
- **Timeline calibration:** set where MATHAN HQ session 00:00 appears inside the recording, so tracked timestamps seek to the correct frame even if recording started earlier.
- **Evidence Lab:** combine captured Clips, Marks, Notes, Creator Journey events and completed objectives into one trusted story timeline.
- **Story Harvest:** classify evidence as Keep, Maybe or Ignore; assign narrative roles such as Hook, Failure, Progress, Payoff or Conclusion; and add creator context notes.
- **VOD review:** click a timestamp to seek directly to the evidence, then set precise IN/OUT points from the video player.
- **Video handoff:** send verified evidence into a chosen Video Workshop or create a new video directly from the session.
- **Batch harvest:** add every Keep item to the selected video in one action.
- **Traceable storyboard:** harvested beats keep their stream, evidence key, recording, session timestamp and VOD IN/OUT range.
- **Source review:** a storyboard beat can jump back to its Evidence Lab source.
- **Paper-edit runtime:** Video Workshop totals the sourced VOD duration and shows how many beats are evidence verified.
- **Beat ordering:** move storyboard beats up/down before opening DaVinci Resolve.
- **Post-stream flow:** saving a post-stream review now opens Story Harvest, while the existing Clip Workspace remains available separately.

### What v0.8 does not do

v0.8 does **not** guess what is happening in footage. There is no automatic speech-to-text, computer vision or AI-generated edit decision list yet. The purpose of this release is to create a trustworthy evidence layer those systems can use later.

The intended workflow is:

`Tracked stream → trusted events → recording → Story Harvest → verified storyboard → paper edit → Resolve`

---

# MATHAN HQ v0.7.1 — profile restoration hotfix

## v0.7.1 — Legacy profile restoration

v0.7.0 accidentally pointed Electron at `%APPDATA%\\CTRL HQ` instead of the existing v0.6.x profile at `%APPDATA%\\ctrl-hq`. That made the app appear reset even though the original Chromium localStorage, secure integrations and workspace files were still present.

v0.7.1 restores the exact legacy `ctrl-hq` user-data directory. Existing workspace state and encrypted integrations should reappear automatically after installing this hotfix.

The mistaken v0.7.0 profile is left untouched; the hotfix does not delete either profile.

---

# MATHAN HQ v0.7.0 — Creator Journeys + Video Workshop

MATHAN HQ is the private JackMathan creator studio: a Windows workspace for planning streams, running live sessions, capturing evidence, shaping video stories, managing media and keeping creator projects moving.

## v0.7.0 — MATHAN HQ Foundation

This release deliberately focuses on creator structure rather than automatic AI editing.

- **JackMathan rebrand:** the visible app is now MATHAN HQ with one grounded bear-led visual identity. The old vaporwave/Win95 themes are retired from the selectable UI.
- **Migration safety:** the legacy `uk.ctrlbxt.ctrlhq` application id, `ctrl-hq-state-v6` workspace key and legacy Windows user-data directory remain in place so existing plans, integrations, secure tokens and media links carry forward.
- **Creator Journeys:** track a long-form challenge across streams, hours, finished videos, shorts, competency scores and a concrete next mission.
- **Tarkov template:** one click creates the 20-hour “The Worst PMC” experiment with the progression structure designed for the returning-player PvE series.
- **Journey-linked streams:** stream plans can belong to a Journey, and Control Room can log failure, success, lessons and milestones against the session timeline.
- **Video Workshop:** Videos gain a manual paper-edit workspace with premise, viewer promise, target length, style, VO gaps, storyboard beats, explicit source/timecode evidence and coverage.
- **Evidence-first design:** storyboard beats can be marked evidence-verified. Future transcript/vision tooling is expected to propose evidence, not silently invent events.
- **Updater replacement:** the hidden PowerShell updater has been replaced with `electron-updater`. MATHAN HQ now downloads while still open, reports progress/errors, hands installation to NSIS, and requests an automatic relaunch.
- **Release metadata:** GitHub builds now include the installer, `latest.yml` and blockmap metadata required by the native updater.

The old repository name and some internal identifiers still use `ctrl-hq` intentionally for compatibility.

---

## Previous release — v0.6.6 Stream Browser

MATHAN HQ is a personal Windows creator workspace for stream planning, live Twitch/Streamlabs control, Spotify playback control, post-stream clip review, media linking, content production, scheduling and creator analytics.

## v0.6.6 — Stream browser

The Streams page now scales cleanly to large imported series such as the 48-plan ATM10 roadmap.

- **Compact view** is the default, showing stream number, title, phase, checklist progress and quick actions without expanding every objective.
- **Detailed view** keeps the previous full-card layout when you want to inspect goals and talking points.
- Search matches stream titles, categories, series, phases, tags, goals and talking points.
- Filter by imported **series** or **phase**.
- Use **Jump to a plan** to load any matching backlog item directly into Control Room.
- Backlog plans are paginated at **12 per page**.
- Scheduled, backlog and history sections can be collapsed independently; history starts collapsed.
- Existing stream plans and imported ATM10 data require no migration.

## v0.6.5 — In-app updates

MATHAN HQ can now update itself from private GitHub Releases.

- The installed app checks the latest `Cyvalis/ctrl-hq` release when private update access is configured.
- Use a fine-grained GitHub token restricted to this repository with **Contents: Read-only**.
- The token is encrypted with Electron/Windows `safeStorage` and is never written to workspace state or backups.
- When an update is available, Settings offers an **Install** button. MATHAN HQ downloads the release installer, closes, installs it silently, and reopens.
- GitHub Actions publishes each successful versioned Windows build as a Release in addition to keeping the normal Actions artifact.
- v0.6.5 requires one final manual install; future versions can then be installed from inside MATHAN HQ.

## v0.6.4 — Stream plan backlog

Stream planning no longer requires a date or time.

- Create stream plans as an unscheduled backlog and schedule them only when useful.
- Import JSON bundles with `format: "ctrlhq-stream-plans"`; imported objectives become Control Room checklist goals.
- Imported bundles retain series/phase metadata and duplicate imports are skipped safely.
- Open Control Room without starting a tracked session, choose any planned stream from the backlog, review its objectives, then start it when you are ready to go live.
- Dated plans still appear in Calendar; unscheduled plans stay out of Calendar automatically.
- Existing v0.6.x workspace data migrates without requiring changes.


v0.6.3 is deliberately a **UX release**, not a feature expansion. Everything added through v0.6.2 remains available, but the interface has been reorganised so the most important information stays visible and secondary controls appear only when needed.

## What changed

### Studio is the new default appearance

The default interface is now **Studio**: a calmer neutral dark workspace with restrained mauve/blue channel accents.

It removes most of the heavy Win95 bevels, neon framing and CRT treatment from the everyday interface while keeping enough personality that MATHAN HQ does not feel like a generic dashboard template.

Existing appearance options remain available in **Settings → Appearance**:

- **Studio** — calm default workspace
- **Cave95** — vaporwave / Win95 treatment
- **Fatal Desktop** — stronger neon workstation
- **Bear Cave** — warmer cave-inspired treatment

A workspace that was still using the old default Cave95 theme migrates to Studio once when v0.6.3 loads. Explicit Fatal Desktop or Bear Cave choices are preserved. You can switch back to Cave95 at any time.

### Navigation is simpler

The sidebar is now grouped around the actual workflow:

**Create**
- Home
- Streams
- Content
- Clips

**Organise**
- Media
- Calendar
- Insights

Settings remains at the bottom. Connection status has been reduced to small health indicators rather than four full status rows competing with navigation.

At narrower desktop sizes the sidebar collapses into an icon rail without hiding the workspace.

### Cleaner app chrome

The top bar now shows the current workspace area, search, Control Room and Capture actions instead of decorative desktop chrome.

Across the normal app:

- borders are quieter
- panel shadows and bevels are reduced
- page headings are smaller
- colour accents are used more selectively
- content cards reveal secondary actions more gently
- settings rows are flatter and easier to scan
- the Spotify mini-player reads more like a footer control than another dashboard panel

### Control Room has been reorganised

Control Room no longer presents every capability at the same time.

The primary layout is now:

```text
PROGRAM / PREVIEW                         LIVE CHAT
────────────────────────────────────     ───────────────
Local Streamlabs / OBS output            Messages
Studio scene controls                    Moderation

CAPTURE BAR
Clip · Mark · Note · Replay

TOOL TRAY
Session | Sources | Events | Ads | Music | Twitch
```

**Program Preview and Chat stay visible.** Everything else lives in one contextual tool tray.

The tool tray includes:

- **Session** — objectives, talking points and session log
- **Sources** — active-scene Streamlabs source controls and property editing
- **Events** — Twitch follows, rewards, subscriptions, Bits, raids and ad events
- **Ads** — ad schedule, snooze and eligible manual commercials
- **Music** — Spotify playback/volume controls
- **Twitch** — title and category management

The last selected Control Room tool is remembered in workspace state.

### Stream capture is more immediate

Clip, Mark, Note and Replay now live in one horizontal capture strip directly beneath the program preview instead of being mixed into session planning controls.

The moment input remains available and Enter still triggers **Clip This**.

## Existing functionality retained

v0.6.3 keeps the v0.6.2 feature set intact, including:

- Twitch Device Authorization and token refresh
- Twitch title/category controls
- Twitch EventSub chat
- chat moderation and channel chat modes
- Ads Manager
- Twitch event/activity log
- Twitch clips and stream markers
- Streamlabs active-scene sources and property editing
- Streamlabs scene switching, Studio Mode, TAKE and replay controls
- optional OBS Studio WebSocket control
- local program preview
- offline Control Room
- Spotify PKCE authentication and remote controls
- post-stream Clip Workspace
- content pipeline
- media library with path-based desktop references
- calendar and insights
- crash/session recovery
- diagnostics and System Status
- backup/restore with undo snapshot
- persistent window geometry

## Upgrading from v0.6.2

Do **not** uninstall MATHAN HQ first.

1. Replace the files in your private GitHub repository with the contents of this release.
2. Commit to `main`.
3. Let the existing GitHub Action run the regression suite and build the Windows installer.
4. Run the v0.6.3 installer over your current installation.

Your existing workspace, Twitch/Spotify authentication, Streamlabs configuration, content, streams, media references and other data are retained.

No Twitch or Spotify reconnect is required solely for v0.6.3.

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

v0.6.3 currently passes **32 regression tests**.

New coverage includes:

- Studio default-theme migration
- preservation of non-default theme choices
- Control Room progressive-disclosure tabs
- persistent Control Room tool selection
- preview and chat remaining first-class Control Room surfaces

All previous Twitch, Streamlabs, Spotify, source-scoping, moderation, ads, EventSub, recovery, media, backup and privacy checks remain.

## Recommended real-PC QA

After GitHub builds v0.6.3:

1. Confirm your existing workspace and integrations are intact.
2. Check Home, Content, Streams, Clips, Media and Settings at normal window size.
3. Resize MATHAN HQ down until the compact navigation appears and confirm labels/content remain readable.
4. Open Control Room offline and confirm Program Preview + Chat remain visible.
5. Move between Session / Sources / Events / Ads / Music / Twitch and confirm the tray does not affect preview or chat.
6. Start a real or test session and confirm Clip / Mark / Note / Replay still work from the new capture bar.
7. Test Studio Mode and TAKE.
8. Edit an active-scene Streamlabs source.
9. Confirm chat moderation, Event Log, Ads Manager and Spotify volume still behave normally.
10. Restart MATHAN HQ and confirm window position, appearance and session recovery remain intact.

Treat any awkward spacing or workflow friction found during a real stream as v0.6.3.x polish rather than adding more controls to the screen.
