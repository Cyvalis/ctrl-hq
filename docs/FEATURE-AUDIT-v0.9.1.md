# MATHAN HQ — Feature & Navigation Audit (v0.9.1)

**Scope:** review of implemented creator tools and their position in the creator workflow. This is a **product-purpose audit**, not a usage-telemetry report. The app has no reliable evidence that a particular button is or is not used by the creator. Avoid inferring lack of usage from absence of saved records.

## Workflow boundaries

The main intended journey is:

**Journey → recording mission → stream / off-stream footage → Footage Pool → Story Room → Content Pipeline → publication → Insights.**

Control Room provides live production and evidence capture; Clips provides a faster short-form branch; Calendar surfaces scheduled work; Settings holds integrations, privacy and backup/reliability. Each feature should answer a distinct practical question and send the user to an obvious next destination.

| Capability | Main question it answers | Distinct job | Recommendation | Navigation |
|---|---|---|---|---|
| Home | What needs my attention now? | Dashboard, shortcuts and active-state overview | Keep, never hide | Always visible |
| Journeys | What story is developing, and what should I record next? | Narrative context, unresolved threads and session missions | Keep core | Main navigation |
| Stories / Story Room | What video am I making from the evidence I have? | A/B-roll/VO assembly and paper edit | Keep core; promote to first-class tab | Main navigation |
| Footage Pool | What have I captured on or off stream? | Originals, classifications, Journey links and optional skim | Keep core | Main navigation |
| Streams | What should I stream, and what did I learn? | Unscheduled/scheduled plans, tracked sessions, retrospective | Keep core | Main navigation |
| Control Room | What do I control while live? | Streaming app, preview, Twitch interactions/moderation/ads | Keep core but task-specific | Main navigation; also top quick action |
| Content Pipeline | What's in production or ready to publish? | Output-level workflow, status, captions and publishing metadata | Keep **separate** from Story Room | Main navigation; may hide |
| Clip Review | Which short highlights can become posts? | Fast short-form highlight workflow | Keep; do not merge with long-form edit | Main navigation; may hide |
| Calendar | When is work scheduled? | Unified date view | Keep **on demand**; Streams and Content remain sources of schedule edits | More tools by default |
| Insights | Which published content worked? | Performance and publication metrics, currently partly manual | Keep **on demand**; useful only when there is metric coverage | More tools by default |
| Post-stream Review | What did the session achieve? | Structured feedback, lessons and handoff to story evidence | Keep embedded in session workflow | No standalone sidebar destination |
| Story Harvest / Evidence Lab | Which captured events have actual evidence? | Provenance, VOD calibration and verified moment links | Keep available from completed sessions | No duplicate top-level tab |
| AI Footage Skim | Where might useful material be in hours of video? | Explicit per-file transcription, sampled-frame tags and candidate generation | Optional, conservative, subject to API charges; never auto-run | Footage Pool / Settings |
| Twitch moderation and ads | What needs action during live chat? | Moderation, commercials, channel events | Keep contextual inside Control Room | No separate sidebar tab |
| Streamlabs/OBS integration | How do I control current scenes and sources? | App-specific remote controls and live preview | Keep contextual inside Control Room | No separate sidebar tab |
| Spotify remote | How do I control personal playback? | Optional listening convenience; no broadcast audio routing | Retain as optional | Settings + unobtrusive mini-player |
| Health checks / backups / updater | Is my work safe and restorable? | Profile safety, encrypted secrets, file link checks, safe updates | Essential; don't hide or disable | Settings |

## Consolidation decisions

1. **Stories is a first-class destination.** A user should not have to open the Content Pipeline simply to edit a storyboard.
2. **Journey is not a stats spreadsheet.** Production counters belong behind the question/chapter/open-threads/next-footage progression.
3. **Story Room and Content Pipeline are not duplicates.** Story Room is about the *narrative*; Pipeline is about getting the *deliverable* published.
4. **Stream session notes and off-stream recordings converge in the Footage Pool** without requiring a fabricated stream session.
5. **Clip Review and long-form Story Room should not be forcibly combined.** They answer different editing time horizons.
6. **Calendar and Insights are not removed**, but become easier to tuck under More tools if the user does not currently need them.
7. **Live-only controls stay inside Control Room**, avoiding a proliferation of permanent tabs for niche tasks.
8. **AI remains opt-in per recording** and candidate-only; provenance and creator confirmation are more valuable than a long list of confident guesses.

## Layout and navigation policy

- Navigation groups: Overview, Plan, Produce, Live, Review; Settings remains pinned.
- Creator preset: keep core tabs visible, Calendar/Insights tucked under More tools.
- Live preset: streamline navigation and increase preview emphasis.
- Editing preset: favour Stories/Footage and centre-heavy storyboard.
- Minimal preset: focus on core creative work and tuck everything else away.
- All tools preset: show every available destination.
- User may show/hide and move destinations **within their group**; hidden destinations are still reachable under More tools.
- Home and Settings cannot be hidden. No layout setting may delete workspace data.
- Sidebar Auto/Expanded/Icons, Density, Page Width, Story Emphasis, Control Room Emphasis saved as `state.ui.workspaceLayout` inside the existing workspace backup.
- The app automatically collapses even a forced expanded sidebar at narrow window widths to preserve workspace usability.
- Responsive layout rules are unified in `workspace-layout.css`, loaded after the inherited CSS and Story Room CSS.
- Story Room uses a container query based on its own dialog width, not just screen width.

## Important migration and implementation guardrails

- **Do not change** `appId: uk.ctrlbxt.ctrlhq`.
- **Do not change** `%APPDATA%\\ctrl-hq`.
- **Do not change** `ctrl-hq-state-v6`.
- **Do not change** the stored platform integration secrets, or include them in backups.
- Preserve v0.8 verified beats and v0.9 footage/AI metadata. A hidden tab is not an archive, disable operation or delete request.
- Retain accessible paths to old Evidence Lab and backup/restore operations until real end-to-end editing verifies they can be safely refactored.

## Issues to watch and defer

- There are several inherited CSS generations and legacy Video Workshop DOM paths. The override layer unifies the visible response without attempting a risky wholesale rewrite. Remove old style layers only after screenshot comparison/regression.
- Existing UI has several unusually small font declarations (7–9px), particularly in Story Room and footage cards. v0.9.1 raises visible key controls and labels while maintaining the established theme; scan all pages on Windows across 760, 1000, 1280, 1600, and maximised widths.
- No code inspection can confirm a feature's value in real use. The next review should track **friction** (steps/clicks/hidden controls) during a real Journey → recording → Story Room → finished video; do not add invasive analytics to an intentionally private app.
- The AI skim API path and inference quality must be evaluated with real recordings; a green build cannot prove transcript or visual suggestion quality. Do not describe this as automatic video understanding.
- Verify that long backlog navigation, source editors, Control Room preview and mod/ads panels remain usable when the window changes size. Don't automatically re-render open dropdowns when resizing.
- Legacy style rules and unused settings may eventually be removed *after* evidence from a real workflow, not based solely on superficial code-size reduction.

## Practical acceptance test

1. Launch in a normal window, expand and narrow it repeatedly; ensure controls remain clickable and readable and no work disappears outside the viewport.
2. Switch Creator → Live → Editing → Minimal → All tools; use More tools to navigate to a hidden destination.
3. Show/hide and reorder tabs; close/reopen and verify settings persist.
4. Open a Story from the new Stories tab; resize the window while editing a beat.
5. Compare Balanced vs Story first vs Footage first vs Assistant first.
6. Open Control Room; compare Balanced, Larger preview, Larger chat at wide window sizes, and compact stacking at narrow sizes.
7. Confirm previously saved streams, Journeys, Story Harvest evidence, footage paths, integration connections and backups remain intact.
8. Run the existing regression suite and Windows NSIS build before releasing.
