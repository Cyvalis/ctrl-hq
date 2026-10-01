# CTRL HQ v0.5.3 — Cave95 UX / Visual Identity Pass

CTRL HQ is a personal Windows creator control centre for stream planning, live Stream Mode, Twitch/Streamlabs control, clip review, content production, media linking, scheduling and creator analytics.

v0.5.3 deliberately keeps the v0.5.2 feature set intact. The work in this release is UI identity, readability and responsive desktop behaviour.

## What changed

### Cave95 visual identity
The default interface now combines the channel's vaporwave/Win95 direction with the warmer Mathan bear-cave theme:

- square, beveled Win95-inspired window chrome instead of generic rounded SaaS cards
- purple/pink/cyan vaporwave title bars and status lighting
- warmer cave/amber accents
- subtle CRT scanline treatment
- custom Mathan/Cave95 branding in the navigation shell
- more deliberate status LEDs, inset inputs and broadcast-console styling
- Stream Mode now looks like a broadcast cockpit rather than a generic dashboard

### Three built-in themes
Go to **Settings → Appearance** and choose:

- **Cave95** — hybrid vaporwave Win95 + warm cave glow; the default
- **Fatal Desktop** — colder neon purple/cyan/hot-pink workstation
- **Bear Cave** — warmer timber/amber/moss palette with retro chrome

The theme is stored with the CTRL HQ workspace and survives upgrades/backups.

### UI scaling
Settings now includes persistent UI scale choices:

- 90%
- 100%
- 110% (new default)
- 120%
- 130%

Small labels, form controls, navigation, chat and production metadata now use a responsive type scale with higher minimum sizes.

### Compact window support
The installed Windows app can now shrink to **760 px wide** instead of 1120 px.

At narrower sizes CTRL HQ automatically:

- collapses the sidebar into an icon rail
- keeps quick capture accessible
- reduces page gutters
- rearranges dashboard grids
- stacks Stream Mode when required
- preserves horizontal scrolling for the production board rather than crushing cards

### Stream Mode readability
The v0.5.2 Control Room features are unchanged, but the UI has been reskinned and reprioritised:

- larger live timer and status treatment
- stronger VIDEO PREVIEW / STUDIO CONTROL / TWITCH DASHBOARD hierarchy
- CRT-style program/preview frame
- clearer Twitch chat typography
- more obvious Studio TAKE control
- distinct colour language for preview, Twitch, capture actions and session status

## Existing functionality retained

v0.5.3 still includes:

- Twitch Device Authorization and live/offline status
- Twitch title/category management
- Twitch EventSub live chat + sending messages
- real Twitch clip and marker requests
- Streamlabs Desktop remote control
- OBS Studio support
- offline Control Room
- native local video preview
- Studio Mode scene preview / TAKE transitions
- replay saving
- stream planning and post-stream reviews
- Clip Workspace
- content pipeline
- local/path-based Media Library
- Calendar
- Insights
- workspace backup/restore
- secure desktop storage for credentials

## Upgrading from v0.5.2

Do not uninstall CTRL HQ.

Replace the repository files with the contents of this release, commit to `main`, and let the existing GitHub Actions workflow create the Windows installer. Run the new installer over the current CTRL HQ installation.

Your existing workspace, Twitch login, Streamlabs configuration and linked media remain in place. Existing workspaces migrate automatically to schema 5.3 and receive Cave95 at 110% scale unless they already contain appearance preferences.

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

v0.5.3 has **15 regression tests**. In addition to the existing migration, privacy, media, streaming and integration checks, the suite now verifies:

- appearance migration
- theme controls
- UI scale controls
- responsive compact-navigation rules
- the lowered Electron minimum window width

GitHub Actions runs the test suite before packaging the Windows installer.

## Recommended QA

After installing v0.5.3:

1. Open Settings and switch between all three themes.
2. Try 90%, 110%, 120% and 130% UI scale.
3. Resize the application from fullscreen down to a narrow window and verify the sidebar collapses cleanly.
4. Open Content, Library, Streams, Clip Workspace and Settings at both large and compact sizes.
5. Open offline Control Room and test preview, Studio Mode, scene switching and Twitch chat.
6. Go live once and verify the visual overhaul did not affect Twitch/Streamlabs behaviour.

The next release should remain a QA/fix pass if any awkwardness appears in real use rather than immediately adding another large feature.
