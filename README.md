# Deepvoice

A complete, local-first voice studio with a strict black-and-white look — styled like a modern app home (ElevenLabs-inspired): sidebar workspace, greeting hero, quick-action cards, recent takes, voices, usage chart and projects. Two monochrome themes (**Paper**, warm off-white, default; **Ink**, dark) and no build step.

**Version 1.2 adds:** 300+ online neural voices (English accents, Hindi, 70+ languages), ElevenLabs-style voice settings (Stability, Similarity, Style/Expressiveness, Speaker Boost, Speed + presets), and an optional **free cloud mode** that publishes Deepvoice to the internet with **GitHub Pages + Supabase** — see [DEPLOY.md](DEPLOY.md) for the simple step-by-step Hinglish guide.

Local desktop mode still works exactly as before: `Deepvoice.bat` on the Desktop starts a tiny zero-dependency Node server on `http://127.0.0.1:4180/`, speech takes render as **real MP3 files**, can be **downloaded** and **saved to a folder** (`Music\Deepvoice`) that opens in File Explorer with the file selected.

## Launch (local desktop mode)

Double-click **Deepvoice.bat** on the Desktop (or run it from anywhere).

- Starts the local server on `http://127.0.0.1:4180/` and opens your default browser.
- If Deepvoice is already running, it simply opens the existing instance.
- If port 4180 is taken, it automatically uses the next free port (4181, 4182, …).
- Keep the small console window open while you use the app. The console prints `MP3 engine : Windows speech + ffmpeg ready` when everything is available.

Manual start from a terminal:

```
C:\Users\pald3\.local\share\rea\node\node.exe C:\Users\pald3\deepvoice\server.mjs --open
```

Optional flags: `--port 5000`, `--open` (open the browser automatically). You can also set `DEEPVOICE_PORT`.

## Two ways to run

| | Local desktop (`server.mjs`) | Cloud mode (GitHub Pages + Supabase) |
| --- | --- | --- |
| Address | `http://127.0.0.1:4180/` | `https://<username>.github.io/deepvoice/` |
| Activated by | Default — always local-first | Filling `public/config.js` with Supabase URL + anon key |
| Workspace data | `data\state.json` + browser mirror | Supabase `workspaces` table (private anonymous account) + browser mirror |
| 306 catalog neural voices | Edge neural TTS via built-in zero-dependency WebSocket client; offline → Windows voice fallback | Supabase Edge Function `tts` → Edge neural TTS |
| 10 original studio voices | Windows voices (Ravi/Heera) + ffmpeg → MP3 | Mapped to matching neural voice |
| Save to folder | Writes to `Music\Deepvoice`, reveals in File Explorer | Browser Save dialog / Downloads |
| Sound effects | Browser Web Audio → WAV | Browser Web Audio → WAV |

The local server **always serves `config.js` as local mode**, so your PC desktop app stays local-first even after you put Supabase keys in `public/config.js` for the hosted site. (Set `DEEPVOICE_CLOUD_CONFIG=1` if you ever want to preview cloud mode through the local server.)

## Your data (local mode)

- Everything saves automatically to `C:\Users\pald3\deepvoice\data\state.json` (atomic writes, 650 ms debounce, flushed when the tab hides or closes).
- Every save keeps a rolling backup in `C:\Users\pald3\deepvoice\data\backups\` (latest 10 kept).
- The browser mirrors the workspace in `localStorage` (`deepvoice.state.v1`) so the UI stays responsive if the server is briefly unreachable; the server file is the source of truth.
- The `data\` folder is excluded by `.gitignore` and never uploaded when you publish the site.
- First run seeds a lively demo workspace: profile **Aarav**, 6 sample takes (3 speech, 3 sound effects), 3 projects, 3 favourite voices and 3,420 / 10,000 characters used. Reset or erase it any time in **Settings → Data & backups**.

## Voices — 316 built in + browser voices

- **10 original studio voices** (`aarav`, `mira`, `kabir`, `noor`, `ishaan`, `tara`, `dev`, `anaya`, `rohan`, `zoya`) — handcrafted Indian English characters with styles, pitch/rate presets and Windows voice mapping.
- **306 neural catalog voices** (`edge-…`) with rich metadata (tagline, accent, language, gender, style tags, description, sample text):
  - **English — 49 voices across 14 accents:** Indian (3), British (7), American (17), Australian (2), Canadian (2), Irish (2), New Zealand (2), South African (2), Singaporean (2), Hong Kong (2), Kenyan (2), Nigerian (2), Filipino (2), Tanzanian (2).
  - **Hindi — 2 voices:** Madhur (male) and Swara (female).
  - **74 languages total** (English, Hindi + 72 more) with native sample scripts.
- **Custom voices** you create in **Voices → Create a voice** (name, tagline, description, accent, gender, style, pitch, pace).
- **Browser system voices** exposed by your browser.

### Voice library (`#/voices`)

- Filter chips: All, Narration, Conversational, Character, Calm, Custom, System, Favorites.
- Secondary filters: **Language**, **Accent / Region** (enabled for the chosen language), **Gender**, **Style**, plus search across names, accents, languages, descriptions and tags, and a one-click **Clear filters**.
- Richer cards show accent/language flag, tagline · region · gender, description and tags.
- **Preview** plays the real MP3 (neural voice when online; browser speech as fallback), with live Playing state.
- Favourite with a star, **Use voice** to carry it straight into the Studio, delete custom voices.

### Voice settings (ElevenLabs-style)

In **Studio → Voice Settings**, every speech take stores its settings and re-renders automatically when changed:

- **Stability** (0–100): lower = more variable/expressive pacing, higher = steadier.
- **Similarity** (0–100): character fidelity slider (saved per take; primes voice selection for upload/clone features later).
- **Style / Expressiveness** (0–100): Neutral ↔ Dramatic — nudges delivery energy.
- **Speaker Boost** toggle: adds presence/volume.
- **Speed** (0.70×–1.30×).
- **Model** select: `Deepvoice v2 · Natural` / `Deepvoice v1 · Classic`.
- **Presets**: Natural, Narration · steady, Podcast host, Cinematic trailer, Bright ad read, Calm meditation — plus **Save** your own presets (stored in the browser) and **Reset**.

### How MP3 rendering works

- **Catalog voices:** online neural engine (Microsoft Edge read-aloud neural protocol) via the local server's embedded zero-dependency WebSocket client (or the Supabase Edge Function in cloud mode). If the network is unavailable in local mode, they gracefully fall back to the matching Windows voice (Ravi/Heera) so MP3 export still works.
- **Original studio voices (local mode):** Windows speech (`System.Speech` / WinRT voices such as *Microsoft Ravi* and *Microsoft Heera*; SAPI fallback) writes a temporary WAV, then `ffmpeg` normalises loudness (`loudnorm I=-16`) and encodes `MP3 128 kbps, 44.1 kHz, mono` with ID3 tags (title = take title, artist = voice name, album = Deepvoice Studio).
- **Caching:** local MP3s are cached in `data\audio\` with an index (`fingerprint` includes edge voice, pitch, rate, speaker boost) so replays are instant; saved files are remembered in `data\saved-audio.json`.
- **Download MP3:** Studio take card, Home recent rows, History rows and project takes trigger a normal browser download (local URLs support `?download=1&name=`; cloud uses blob URLs).
- **Save to folder:** local mode copies into `C:\Users\pald3\Music\Deepvoice` and opens File Explorer with the file selected (override with `DEEPVOICE_EXPORT_DIR`). Cloud mode opens the browser's **Save As** dialog (`showSaveFilePicker`) or falls back to a Downloads download.
- **Playback:** play buttons try the real MP3 first (small spinner while first render runs) and fall back to the browser's Web Speech voice when audio is unavailable.

## Cloud mode & free deployment

Follow **[DEPLOY.md](DEPLOY.md)** — 5 parts, about 10–15 minutes:

1. Create a free Supabase project.
2. Run `supabase/schema.sql` in the SQL Editor (creates `workspaces` table with row-level security).
3. Enable **Anonymous sign-ins** in Authentication.
4. Deploy the `tts` Edge Function by pasting `supabase/functions/tts/index.ts`.
5. Copy Project URL + anon/publishable key into `public/config.js`, publish the repo on GitHub (Desktop app or `git push`), and set **Settings → Pages → Source = GitHub Actions**. The included workflow `.github/workflows/pages.yml` deploys `public/` to `https://<username>.github.io/<repo>/`.

Cloud files: `public/config.js`, `public/js/cloud.js`, `supabase/schema.sql`, `supabase/functions/tts/index.ts`, `supabase/functions/tts/deno.json`, `supabase/config.toml`, `.github/workflows/pages.yml`, `DEPLOY.md`.

## Features

**Home**
- Greeting hero with a slowly orbiting waveform emblem, today's date, live counts (voices, takes kept, characters left).
- Four quick-action cards: Text to speech, Sound design, Voice library, Projects.
- Recent generations (play in place, download MP3, jump to Studio), favourite voices with previews, a 7-day usage chart and a project strip.

**Studio — Text to speech (`#/studio`)**
- Serif script editor with live `n / 5,000` counter, sample openers, paste, clear and `Ctrl+Enter` to generate.
- **Voice picker** with search + filters: Language, Accent / Region, Gender, Style — showing live counts, source badges (Studio / Neural / Custom / System), and a "first 80 — refine filters" hint for long lists.
- Model select, Stability, Similarity, Style / Expressiveness, Speaker Boost, Speed, presets (built-in + saved), and voice picker tag with accent label.
- Generates a take saved to History and renders it as a real MP3 with an animated waveform, play/pause, progress clock and speed badge, cost preview in characters, and a latest-take card with **Download MP3** and **Save to folder**.
- **Save to project** picker, copy script, export `.txt`. Takes are filed automatically into the active project, if one is set.

**Studio — Sound effects (`#/studio/sound`)**
- Six presets — Tape bloom, Deep impact, Signal pulse, Vinyl air, Glass chime, Room tone — each with its own character.
- Duration (1–8 s), tone (dark ↔ bright) and motion (still ↔ restless) sliders, with an estimated credit cost.
- Real synthesis in the browser using the Web Audio API (`OfflineAudioContext`): each render produces an actual 44.1 kHz WAV you can play in place or **download** as `.wav`. Waveforms are drawn from the rendered audio peaks.
- Also saved to History (about 40 credits per second).

**Projects (`#/projects`, `#/projects/:id`)**
- Folder cards with generated monochrome cover art, take counts, descriptions and updated time.
- Create, edit/rename, duplicate and delete (deleting keeps takes in History). Choose an **active project** so new Studio takes are filed there automatically.
- Detail view: stats row (takes, speech, sound, characters, credits, created), take list with play, MP3 download/save, open in Studio, move to another project, remove from project and delete; empty and not-found states.

**History (`#/history`)**
- Summary strip (takes kept, speech, sound effects, credits spent) and day-grouped rows (Today, Yesterday, dates).
- Filter by All / Speech / Sound effects, search across titles, scripts, voices, presets and project names (`/` focuses search).
- Play any take in place, download/save speech takes as MP3, open in Studio (restores the script, voice and voice settings — or the preset and parameters for sound effects), save/move to a project, delete, clear all history, and export History as JSON.

**Settings (`#/settings`)**
- Profile: display name and email (local labels only; saved to your private workspace in cloud mode), avatar initials everywhere.
- Appearance: Paper / Ink theme cards with miniature previews, and a Reduce motion switch.
- Studio defaults: default voice, preview speed, auto-play new takes.
- **Cloud sync & neural voices** (cloud mode only): live connection status, anonymous workspace ID, TTS function, and how cloud saving works.
- MP3 voice folder: shows the export folder, opens it in File Explorer, reports whether ffmpeg and the Windows speech helper are ready (cloud mode explains the Save dialog / Downloads flow).
- Plan & usage: cycle progress bar, reset usage, transparent character budget.
- Data & backups: export the whole workspace as JSON, import a backup file (validated), load the demo workspace, erase all data.
- About card: Version 1.2 and quick links.

**Shell & everywhere**
- Command palette (`Ctrl+K` or the top-bar search): jump to pages, run actions, pick any of the 316+ voices for the Studio, or open a project.
- Account menu, workspace menu (local vs cloud aware), notifications panel and keyboard-shortcut sheet.
- Toasts, inline save status ("Saving to your cloud workspace…" / "Saved to your cloud workspace" / "All changes saved locally" / error states), focus-trapped modals with `Esc` to close.
- Fully responsive: sidebar collapses to an overlay drawer under 960 px; grids, editors, pickers and history rows reflow cleanly down to phone widths.

## Keyboard shortcuts

| Keys | Action |
| --- | --- |
| `Ctrl+K` (or `Cmd+K`) | Command palette |
| `Alt+1` … `Alt+6` | Home, Studio, Voices, Projects, History, Settings |
| `N` | New generation (opens Studio and focuses the script) |
| `Ctrl+Enter` | Generate speech (in Studio) |
| `/` | Focus search in Voices or History |
| `?` | Keyboard shortcuts |
| `Esc` | Close dialog, palette or the mobile sidebar |
| `↑` / `↓` / `Enter` | Move through palette results / open the highlighted one |

## Project layout

```
deepvoice\
  server.mjs                    zero-dependency local HTTP server (127.0.0.1), state API + MP3 engine + built-in neural voice client
  package.json
  README.md
  DEPLOY.md                     step-by-step Hinglish deploy guide (GitHub Pages + Supabase)
  .gitignore                    keeps data\, node_modules, caches and secrets out of git
  .github\workflows\pages.yml   GitHub Actions workflow that publishes public\ to GitHub Pages
  scripts\
    tts-winrt.ps1               Windows speech helper (WinRT/SAPI TTS → WAV, ASCII only)
  supabase\
    schema.sql                  workspaces table + RLS policies + trigger (run once in SQL Editor)
    config.toml                 function settings (tts, verify_jwt = true)
    functions\tts\index.ts      Edge Function: neural voice → MP3 (Deno + npm:ws)
    functions\tts\deno.json     local/CLI Deno config (nodeModulesDir auto)
  public\                       ← this folder becomes the website
    index.html                  app shell (relative paths + config.js)
    config.js                   Supabase URL + anon key (empty = local mode; local server ignores it)
    favicon.svg
    .nojekyll
    css\base.css                design tokens, themes (Paper/Ink), buttons, inputs, primitives
    css\app.css                 shell, sidebar, topbar, hero, home, studio, take, sfx, responsive
    css\views.css               toolbars, voices, projects, history, settings, pickers, modals, filter/preset styles
    js\app.js                   boot, shell sync, account/workspace/notifications, palette, keys
    js\cloud.js                 optional Supabase mode: anonymous session, workspace load/save, cloud TTS
    js\router.js                hash router (#/page/sub), crumbs, title, cleanup + audio stop
    js\store.js                 seed, normalize, persistence (local server or Supabase), actions, export/import
    js\voices.js                10 curated studio voices + 306 neural catalog merge, filters, custom voices, cloud voice mapping
    js\voice-catalog.js         generated catalog of 306 neural voices with metadata + native samples
    js\audio.js                 MP3 client: local/cloud synth cache, playTake, download, save to folder, reveal
    js\speech.js                Web Speech preview fallback, WebAudio SFX → WAV
    js\player.js                one-at-a-time playback for take lists
    js\ui.js                    icons, formatting, art, toasts, modals, palette, shortcuts
    js\pickers.js               project picker used by History and projects
    js\icons.js                 inline SVG icon set + Deepvoice logo
    js\views\home.js            Home dashboard
    js\views\studio.js          Studio: speech + sound effects + voice settings/presets/catalog picker
    js\views\library.js         Voices library (filters, previews, create voice)
    js\views\projects.js        Projects grid + detail
    js\views\history.js         History
    js\views\settings.js        Settings (incl. cloud status in cloud mode)
  data\                         (local only, not in git) state.json, backups\, audio\, saved-audio.json, tmp\
```

## Requirements

**Local desktop mode**
- Windows with the portable Node.js at `C:\Users\pald3\.local\share\rea\node\node.exe` (v24).
- **ffmpeg** on `PATH` (for example `winget install Gyan.FFmpeg`) — needed for local MP3 encoding (original studio voices + neural offline fallback). Without it, neural catalog voices may still play/store raw MP3 when online, but download/save report the engine is unavailable.
- At least one Windows speech voice (English voices such as *Microsoft Ravi* / *Microsoft Heera*; add more in Windows Settings → Time & language → Speech). The helper also supports *David*, *Mark* and *Zira*.
- Internet connection recommended for the 306 neural catalog voices (if offline, they fall back to Windows voices).
- A modern browser (Chrome or Edge recommended for the widest Web Speech voice selection and Web Audio support).

**Cloud mode**
- A free Supabase project + free GitHub account (see `DEPLOY.md`). No Node, ffmpeg or Deno needed on the visitor's device.

## Troubleshooting

- **Nothing opens in the browser** — open `http://127.0.0.1:4180/` manually; check the console window for the actual port.
- **"Deepvoice is already running"** — the launcher reused the running server and opened the browser.
- **A catalog voice says "Neural voice unavailable"** — the free neural service may be busy or blocked by your network/firewall; wait a minute and retry. In local mode a Windows voice is used automatically as fallback.
- **Download MP3 / Save to folder says the engine is unavailable (local mode)** — check the server console; ffmpeg must be on `PATH` and `scripts\tts-winrt.ps1` must be allowed by PowerShell execution policy. `GET /api/audio/info` shows `ffmpeg`, `ttsHelper`, the export folder and neural status.
- **File Explorer did not pop up** — the MP3 is still saved; open **Settings → MP3 voice folder → Open folder**, or browse to `C:\Users\pald3\Music\Deepvoice` manually.
- **A preview is silent** — check the OS volume and the browser tab's mute state; if the MP3 engine is unavailable, playback uses browser voices, and sound effects always play because they are synthesised locally.
- **Cloud mode problems** — see the troubleshooting table in `DEPLOY.md` (anonymous sign-ins, schema, function name, keys, JWT, paused project).
- **Start over** — in **Settings → Data & backups**, choose **Load demo workspace** or **Erase all data**; or, with the server stopped, delete `data\state.json` and the `data\backups\` folder. Cached MP3s live in `data\audio\` and exported copies in `Music\Deepvoice` — both can be deleted safely at any time.
- **Reset only the character counter** — **Settings → Plan & usage → Reset usage**. Takes, projects and voices are untouched.
