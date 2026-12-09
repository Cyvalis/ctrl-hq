# MATHAN HQ v0.11.0 — The creative workstation

MATHAN HQ now brings the **Cadence Studio planning system** into the existing creator workspace. This is an integrated workspace, not a second app or a duplicated calendar.

## Cadence planning

- **Cadence** is a first-class Plan destination for long-range music releases, sustainable weekly targets, energy-aware next steps, studio setup and stream hooks.
- The 2027 cover runway starts with three editable release projects. Each has its own milestone checklist and progress, with a direct handoff into the existing Stories / Edit Studio workflow.
- Weekly rhythm targets draw on existing MATHAN HQ records for completed streams and published short-form work. Music sessions and community touches can be logged manually.
- Stream hooks can be sent directly into the existing stream backlog. Calendar, content pipeline, Journeys, Footage Pool, Story Room, Edit Studio and Control Room remain the single source of truth for their own work.
- Cadence data is stored inside the existing workspace state and is included in normal local backup/restore. Existing user data and integrations are retained.

## A complete creative loop

**Plan → Stream → Capture → Shape the story → Edit → Publish → Review → Adjust.**

Use Cadence to decide what matters and how much to take on. Use Journeys and Streams to plan the recording, Control Room to run it, Footage Pool and Story Room to find the story, Edit Studio to build a non-destructive rough cut, and Content Pipeline / Calendar / Insights to finish and learn from the release.

The existing local-first AI policy, streaming integrations, editing tools and DaVinci Resolve handoff remain part of MATHAN HQ. No automatic cloud-AI fallback is introduced.

---

Edit Studio now produces an **editable FCPXML rough cut**, rather than treating the CSV/JSON plan as the primary output.

- **Export to DaVinci Resolve** in the Edit Studio header opens a Save dialog and writes a linked-source .fcpxml file plus a companion -director-notes.txt file. The FCPXML carries V1, V2 and sourced A1 clip placement/trims on separate connected lanes. No original recording is cut or transcoded. Note-only A1/N1 blocks become markers; narration scripts and unplaced recommendations are included in the companion.
- **Timeline playback** follows a playhead, respects source in/out, advances across adjacent clips, handles gaps and shows V2 above V1. Select a source in the media bin to inspect the entire original file; **Timeline** returns you to the assembled cut. The in-app monitor is NOT a compositing or audio-mixing renderer; Resolve handles the layered final edit.
- **Vision** keeps a persistent description of what the finished video should feel like, plus tone, pacing and things to avoid. Leaving the panel or saving preserves the direction.
- **Director** uses the configured AI provider (Ollama by default) to propose time-specific voice-over scripts, delivery guidance, edits, music, or intentional silence. It only uses clip IDs already on your timeline and clearly treats suggested narration as drafts. Approving a proposal adds an editable VO placeholder to A1 or a note marker to N1. All changes retain Undo/Redo support.
- **References** continue to require an accessible local copy for visual analysis; links alone are only inspiration notes. The model does not claim to have watched full footage.
- **Offline/paid API policy** is unchanged. Ollama mode remains local-only, without silent cloud fallback.
- **Identity/data migration** is unchanged: appId, saved userData folder, and existing editing state are preserved. New fields are optional and survive reopening.

## Resolve import

1. In MATHAN HQ, open **Stories → Edit Studio** and build your rough cut.
2. Under **Vision**, describe the mood/tone/pacing and save it. Under **Director**, request narration or edit suggestions and optionally add placeholders.
3. Select **Export to DaVinci Resolve**. Save the .fcpxml next to your project (a -director-notes.txt file is written alongside it).
4. In DaVinci Resolve use **File → Import → Timeline** and select the .fcpxml. If recordings were moved, relink the originals.
5. Confirm track stacking, clip timing, source audio, and markers in Resolve before finalising the edit. FCPXML interoperability varies by Resolve version and source codec; these connected-lane exports still require a real Resolve import check.

## Known limitations

- No rendered MP4 export has been added; Resolve remains the finishing and rendering environment.
- Electron preview displays only the topmost picture layer. It does not mix A1 against V1 audio or composite simultaneous video layers.
- FCPXML exports reference original **local path** media. Browser-only/IndexedDB assets and still-image overlays must be linked/imported as local files first.
- Non-rendered ideas remain in the companion notes unless placed. Unsupported source links are skipped with explicit warnings; if *all* links are missing, export is blocked.

---

# MATHAN HQ v0.10.3 — AI Assemble All Found Clips

A one-click paper-edit assembly action is now available in **Stories → Edit Studio → Find clips** and in the timeline toolbar.

- Uses all distinct source-backed candidates discovered for this video from its footage scans, indexed library footage and its existing shortlists.
- Sends their source-backed descriptions and the project's premise, Journey and creative direction to the **chosen AI provider** (Ollama by default). It **does not** analyse previously unindexed video just by clicking Assemble; run Visual Skim and optional transcript analysis first.
- The AI places candidates into a coherent narrative arc: **Hook → Setup → Complication → Escalation → Payoff → Outro**. For large clip sets, the model is asked to position clips in groups, then all groups are merged by narrative stage. It never invents additional moments; IDs returned by the model are validated against the real candidate index, and model omissions are still included.
- All usable candidates are placed **sequentially** across the existing V1/V2/A1 tracks. B-roll is identified as such, not turned into narration. Audio/graphics are still edited in Resolve; this is a paper edit, not a composite renderer.
- **Source IN** is advanced by up to one second, and **Source OUT** shortened by up to one second. Very short review windows retain at least 0.5 seconds and may be trimmed less.
- This action creates a **new timeline draft**. Before replacing the visible edit, the prior timeline, storyboard beats and associated media links are saved (last three versions) in the project. **Restore previous** and session Undo are available. The original recorded files are never modified.
- No saved timeline is replaced when the AI call fails or a plan is invalid. Progress and errors appear in the existing Edit Studio status strip.
- AI choices and clip positions should be reviewed manually: automatic ordering is a story hypothesis, not confirmation of the events inside the footage.
- The local Ollama setting is respected, and there is no silent paid API fallback.

---

# MATHAN HQ v0.10.2 — Visual Skim visibility and diagnostics

This maintenance release addresses the case where Visual Skim activates the PC briefly without showing an outcome.

- **Visible progress strip:** Edit Studio now reports video preparation, frame extraction (e.g. 8/16 frames), local vision analysis batches, and final candidate counts without having to open another view.
- **Persistent errors:** Ollama connection/model failures, FFmpeg errors and invalid scan responses remain visible in Edit Studio instead of disappearing behind the full-screen editor.
- **Vision model preflight:** Before extracting frames, confirm the chosen AI provider actually has a working vision model. In Ollama mode, a text-only model is not sufficient.
- **Automatic results:** When the skim succeeds, Edit Studio switches to the Find clips panel and opens the Assistant drawer even in compact windows.
- **Useful empty results:** If no clips are suggested, say so and suggest a more specific story goal or Detailed mode. Zero results are no longer indistinguishable from a silent failure.
- **Lower local VRAM demand:** Local vision batches contain 4 sampled frames rather than 8, helping 12 GB GPUs run inference more comfortably alongside streaming/gaming.
- **No paid fallback:** Ollama mode remains local-only. These changes do not alter provider settings or upload any source video.
- **Logging:** The desktop log now records Visual Skim start, success or error, plus sampled frames/candidate counts (but not private video frame content).

## First troubleshooting check

In Settings → AI provider, confirm Ollama is connected **and** a compatible vision model is installed and selected (e.g. `gemma3:4b`). Then open **Stories → Edit Studio**, choose a file, and press **Visual skim**.

The progress strip should advance through frame extraction and local inference. On completion, the Find clips Assistant should open and display the returned suggestions; otherwise a persistent error reports what failed. All saved video/Story Room data and the `%APPDATA%\\ctrl-hq` identity are preserved.

---

# MATHAN HQ v0.10.1 — Ollama-first, no token bills

AI defaults to **local Ollama** in this release, even on an existing installation that has an OpenAI API key saved. No OpenAI calls are made in Ollama mode. To use a paid provider, explicitly select **OpenAI · Optional paid API** in Settings → AI provider.

## Quick setup

1. Open Ollama on your Windows PC; MATHAN HQ connects only to `http://127.0.0.1:11434`.
2. Open **Settings → AI provider**. It discovers installed Ollama models automatically; no account, API key, or token-based bill is required for local inference.
3. Assign a text model and a vision-enabled model. Recommended for a 12 GB GPU:
   - `ollama pull qwen3:8b` for video concepts, creative direction, pacing critique, clip ranking and voiceover drafts.
   - `ollama pull gemma3:4b` for sampled-frame and style-reference analysis.
   - `ollama pull qwen3-vl:8b` is a more demanding optional vision model.
   - Existing local models such as `qwen2.5:14b` can be selected if already installed.
4. Refresh models and choose the desired installed entries.

Ollama models using cloud routing are excluded by the local backend. There is **no automatic fallback** to a paid service, so missing models produce an actionable error instead of a bill.

## Offline speech recognition

Ollama text and vision models are not a drop-in replacement for the prior API speech-to-text pipeline. Full offline transcript search is optionally provided through **whisper.cpp**, which runs separately on your machine.

- Get a Windows `whisper-cli.exe` from a trusted whisper.cpp build, or build it yourself from https://github.com/ggml-org/whisper.cpp.
- Obtain a suitable local `ggml-*.bin` model (for example `ggml-base.en.bin` or `ggml-small.en.bin`).
- In **Settings → AI provider**, select the executable and model using the two Browse controls.
- MATHAN HQ uses bundled FFmpeg to create local 16 kHz mono WAV chunks, then calls whisper-cli with JSON output and merges timestamped speech segments into the existing transcript index.

With Ollama selected **and without Whisper**, reference/visual skimming, creative direction, candidate matching and pacing critique still work, but **spoken-line transcription is skipped** and this limitation is shown in the app. It never silently contacts OpenAI for missing transcription.

## Privacy and performance

- Ollama requests are sent to loopback only. Model names are checked against installed local models, and known cloud-routed tags are excluded.
- Audio transcription and extracted frames stay on this computer in local mode; no original video files or transcripts are uploaded by the AI pipeline.
- Local inference is free of API token charges, but model downloads, GPU/CPU work and electricity still cost resources; performance is lower while a game and streaming software are competing for GPU memory.
- Settings save only provider/model choices and Whisper file locations in the existing app-local settings store. The prior encrypted OpenAI key (if any) remains preserved but inactive unless explicitly selected.
- All existing Journeys, Edit Studio projects, Story Room beats, Footage Pool links, clips and secure Twitch/Spotify connections are preserved. Keep `ctrl-hq-state-v6`, appId `uk.ctrlbxt.ctrlhq`, and `%APPDATA%\ctrl-hq` unchanged.

---
# MATHAN HQ v0.10.0 — AI Edit Studio

v0.10 introduces a non-destructive Resolve-inspired **Edit Studio** and an AI-assisted video director.

## From video idea to edit plan

Use **Stories → Open Edit Studio** or **Story Room → Open Edit Studio**.

1. **Vision:** Press *Build creative direction*. The assistant uses video premise, Journey chapter/open threads, available footage and references to propose one story, viewer promise, act structure, pacing, B-roll coverage, VO prompts and missing pickups. Nothing enters the edit without user action.
2. **References:** Add an inspiration by name, notes and optional URL. A URL alone is not watched. For automatic style analysis, attach an accessible local reference video from the Footage Pool. The app extracts ten sparse low-resolution frames and approximate cut cadence from up to the first three minutes, then summarises transferable editing principles. It does not infer exact dialogue, story beats, soundtrack or full-film rhythm.
3. **Footage:** Import local files or reuse existing Footage Pool recordings including off-stream footage. The v0.9 light skim/transcript index is reused. An optional Quick (16 frames) or Detailed (48 frames) visual skim gives suggested review windows, not verified segment boundaries.
4. **Find clips:** Enter a story question such as "Where do I finally stop getting lost?" The assistant ranks stored transcript and visual candidates, returns original source IDs/timestamps and suggests placement and pacing. Unknown candidate IDs are discarded.
5. **Timeline:** Drag original files or accepted candidates into V1 (main footage), V2 (B-roll), A1 (voiceover/audio) or N1 (notes/graphics). Move, trim, split, snap, inspect and undo. Original media is never modified.
6. **Handoff:** Export a CSV shot list with timeline and source IN/OUT ranges, or a complete JSON edit plan. Continue assembly, sound, effects and rendering in DaVinci Resolve.

### Scope and limitations

This is not a DaVinci Resolve replacement or native Resolve project generator. It provides an interactive editing decision timeline and original-source monitor, but does not composite the tracks into a rendered video. When overlapping tracks exist, the source monitor previews one selected original at a time. Some codec-specific files that cannot play in Electron may still be scannable through bundled FFmpeg.

AI works from supplied notes, transcripts and selected video frames; a four-hour video is NOT watched frame by frame. Sparse screenshots alone cannot prove audio, exact action or transitions. AI-origin suggestions are unverified until reviewed.

### Privacy and costs

The features are optional and use the same encrypted OpenAI API key under Settings → Footage intelligence. Original media stays local; when you explicitly request analysis, low-resolution frames and relevant supplied text are sent to the API. Existing transcript skims also upload compressed audio chunks. Detailed skim can incur higher API usage charges.

### Migration safety

- Existing Story Room beats become timeline clips once, using stable linked beat IDs, without duplicates on reopen.
- Existing storyboard beats, source evidence, Footage Pool assets, streams and Journeys remain intact.
- Editor data lives under each video's workshop.editStudio in the existing ctrl-hq-state-v6 workspace.
- The Windows app ID and %APPDATA%/ctrl-hq profile path are unchanged.
- Editor undo/redo is session-local and saved project state persists.

---

# MATHAN HQ v0.9.1 — Responsive & Configurable Workspace

v0.9.1 is a usability and feature-purpose pass, not another feature-expansion release.

- Responsive application shell, cards and Story Room dialog that adapt to actual available space.
- Sidebar: Auto compact, Expanded and Icons modes (narrow windows safely collapse).
- Layout presets: Creator, Live, Editing, Minimal and All tools.
- User-reorderable sidebar navigation groups, per-tab show/hide, and permanent Home / Settings.
- Hidden destinations are always accessible under **More tools**. Hiding never deletes data.
- Dedicated **Stories** tab for quickly returning to video Story Room projects.
- Comfortable / Compact density, Focused / Wide page width, and Story Room Footage / Story / Assistant emphasis.
- Control Room Balanced / Larger preview / Larger chat layout choices in wide windows.
- Settings includes a **Feature-purpose audit** with live workspace counts and direct links to relevant tools.
- Keyboard navigation shortcuts: Alt+1 Home, Alt+2 Journeys, Alt+3 Stories, Alt+4 Footage Pool, Alt+5 Streams.
- Layout preferences are stored in the existing workspace under `state.ui.workspaceLayout`. Original profile and encrypted integrations remain unchanged.

See [Feature Audit](docs/FEATURE-AUDIT-v0.9.1.md) for the reason each capability stays, is contextual, or is hidden by default.

---

# MATHAN HQ v0.9.0 — Story Room + Footage Intelligence

v0.9 reshapes the creator workflow around three ideas:

**Journey = the ongoing story.**  
**Footage Pool = everything you recorded, on or off stream.**  
**Story Room = where footage becomes a video.**

## Journey redesign

Journeys now foreground the creative state rather than a progress spreadsheet:

- the question/premise the Journey is trying to answer
- the **current chapter**
- **open story threads** that still need resolution
- a concrete **Record next** goal
- direct actions to add footage, plan a stream or open the active Story Room

Hours, completed streams and other metrics still exist, but they are supporting information rather than the main task.

## Universal Footage Pool

The old Media view becomes a Footage Pool. Recordings do not have to come from Twitch or a tracked MATHAN HQ session.

Footage can be lightly classified as:

- Gameplay
- A-roll
- B-roll
- Facecam
- Voiceover
- Screen recording
- Other

Each file can optionally belong to a Journey. Stream-linked VODs and completely off-stream recordings use the same creative workflow and original files remain in place.

## Story Room

The form-heavy Video Workshop is replaced by a three-part workspace:

1. **Footage Pool** — relevant recordings and source material
2. **Story** — ordered A-roll, B-roll and Voiceover beats with narrative roles
3. **Assistant** — optional AI candidates that must be previewed/accepted manually

The Story Room shows missing narrative roles such as Hook, Setup, Failure, Progress, Turning Point, Payoff and Conclusion. Existing v0.8 evidence-linked beats remain compatible.

## Optional footage intelligence

Footage intelligence is opt-in and requires the creator's own OpenAI API key.

For a file that is explicitly skimmed, MATHAN HQ:

- uses bundled FFmpeg locally to probe the file
- extracts compressed mono audio in 8-minute chunks
- transcribes those chunks with `gpt-4o-transcribe-diarize`
- stores the derived timestamped transcript under the local MATHAN HQ analysis directory rather than workspace localStorage
- asks `gpt-6-luna` to propose conservative spoken A-roll/story candidates from transcript evidence
- samples at most 10 low-detail JPEG frames from a video and asks `gpt-6-luna` for conservative visual A-roll/B-roll possibilities
- can suggest Voiceover/context gaps based on the Journey and story already being built

AI suggestions **never enter the story automatically**. Accepted AI beats remain marked as AI-originated and unverified until the creator reviews them.

The original full video is not uploaded as a video by this workflow. Only extracted audio chunks and sparse sampled JPEG frames leave the machine when the creator explicitly presses **AI skim**.

The API key is encrypted through Windows secure storage and is not included in workspace state or backups.

## Windows identity cleanup

v0.9 explicitly names Start Menu/installer entries **MATHAN HQ** and sets the Windows App User Model ID while preserving:

- application id `uk.ctrlbxt.ctrlhq`
- user-data directory `%APPDATA%\ctrl-hq`
- workspace key `ctrl-hq-state-v6`

Those legacy identifiers remain intentionally stable so upgrades do not strand existing data or secure integration tokens.

---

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
