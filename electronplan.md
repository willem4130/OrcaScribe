# DropScribe V2 — Electron Plan

**Goal:** Create a parallel, independent DropScribe V2 with the OrcaZeroViva theme system ported in, plus `electron-builder` packaging so the app can be shared as a one-click installer.

**Source project (V1):** `C:\Users\taylo\_New_Projects_April_20_2026\DropScribe`
**Target project (V2):** `C:\Users\taylo\_New_Projects_April_20_2026\DropScribe-V2`
**Theme source:** `C:\Users\taylo\_New_Projects_March_11_2026\orca-zero-viva-v1\desktop\src\renderer\`

---

## Guiding Principles

- **Parallel, not coupled** — V1 remains fully functional. V2 is a hard copy with its own `node_modules`, its own settings file, its own build output.
- **Visual theming only** — we port wallpapers, sliders, design tokens, and the Appearance dropdown. We do NOT port OrcaZeroViva's sidebar/navrail, brain widget, or chat UI.
- **Distributable** — at the end of Phase 5, a single `.exe` installer exists that any Windows user can double-click to install DropScribe V2.
- **Mac later** — Mac installer requires a Mac (or GitHub Actions macOS runner). Electron-builder config will be Mac-ready so Phase 6 is just "run it on a Mac."
- **Every phase has exit criteria** — nothing advances until the prior phase is demonstrably working.

---

## Phase 0 — Scaffold V2 (S, ~15 min)

**What:**
1. Create `DropScribe-V2/` directory
2. Copy all source files from V1 (everything EXCEPT `node_modules/`, `test-fixtures/`, any large cache dirs):
   - `main.js`, `preload.js`, `renderer.js`, `transcribe.js`, `speak.js`
   - `index.html`, `styles.css`
   - `package.json`, `package-lock.json`
   - `start.bat`, `README.md`
   - Test files (`test*.js`)
3. Bump `package.json` → `"version": "0.2.0"`, `"name": "dropscribe-v2"` (so settings path differs from V1 automatically — Electron's userData dir is keyed on app name)
4. Update `main.js` window title: `'DropScribe V2'`
5. Run `npm install` fresh in V2

**Exit criteria:**
- `cd DropScribe-V2 && npm start` launches the app
- STT drop-zone works (drop a short audio file, .md appears in `transcripts/`)
- TTS synth works (type text, hit Speak, hear voice)
- V1 at `../DropScribe` is untouched and still runs independently

**Rollback:** Delete `DropScribe-V2/` folder.

---

## Phase 1 — Port Design Tokens (S, ~30 min)

**What:**
Rewrite V2's `styles.css` to use OrcaZeroViva's token system.

Port from `orca-zero-viva-v1/desktop/src/renderer/styles.css`:
- `:root` token block (surfaces, text, accent, borders, status, typography, radii)
- Base reset (`*`, scrollbars, `body` font)
- Keep all DropScribe-specific selectors (`.dropzone`, `.tabs`, `.tts-*`, `.row`, etc.) but swap hardcoded colors → CSS variables:
  - `#0f0f14` → `var(--bg-primary)`
  - `#15151d` → `var(--bg-secondary)`
  - `#6b8afd` → `var(--accent)`
  - `#e8e8ef` → `var(--text-primary)`
  - `#8a8a9a` → `var(--text-secondary)`
  - `#22222e` → `var(--border)`
  - etc.

**Testing:**
- App visually looks similar to V1 but with sky-blue accent instead of purple-blue
- All four panels (STT, TTS, debug, status) still render correctly
- Dropzone hover state still visible
- Tabs still switch

**Exit criteria:**
- No hardcoded hex colors remain in `styles.css` outside `:root`
- App launches without console errors
- Manual smoke test: drop audio, switch tabs, synth voice — all work

---

## Phase 2 — Animated Wallpaper Background (M, ~45 min)

**What:**
Port the 8-color radial-gradient wallpaper system from OrcaZeroViva.

1. Add `--wp-1` through `--wp-8` tokens to `:root` (defaults to Twilight)
2. Add `--user-brightness`, `--user-saturation` tokens
3. Rewrite `body { background: ... }` to use the 7-layer radial-gradient stack from `mc-styles.css:164-174`
4. Apply `filter: brightness(var(--user-brightness)) saturate(var(--user-saturation));` on body
5. Wrap DropScribe's content in a `.glass-card` container so the wallpaper shows through at the edges

**Testing:**
- Open V2 → see a twilight-purple gradient wallpaper behind content
- Content is legible (glass card with 60–70% opacity dark surface)
- No layout shift compared to Phase 1

**Exit criteria:**
- Wallpaper renders correctly on launch
- Window resize doesn't break the gradient
- Screenshot saved to `dropscribe-v2/docs/phase2-wallpaper.png` for reference

---

## Phase 3 — Appearance Dropdown UI (M, ~90 min)

**What:**
Build DropScribe's own Appearance panel. No sidebar to inject into → we add a `⚙` icon button in the top-right of the header.

1. Add to `index.html`: header right-aligned button `#appearanceBtn` + hidden `#appearanceDropdown` panel
2. Port from `mc-theme.js`:
   - `THEMES` object (all 8 themes verbatim)
   - `loadState` / `saveState` — but persist via `api.settings.set({ appearance: {...} })` instead of `localStorage` (keeps everything in one settings file, survives reinstall)
   - `applyTheme`, `applyBrightness`, `applySaturation`, `applyGlass`
   - `setTheme`, `setBrightness`, `setSaturation`, `setGlass`
3. Port from `mc-styles.css` (selectors starting at line 4521): `.mc-appearance-toggle`, `.mc-appearance-dropdown`, `.mc-appearance-dropdown-title`, `.mc-theme-dots`, `.mc-theme-dot`, `.mc-appearance-slider-*`
4. Rename selectors `mc-*` → `ds-*` (DropScribe namespace, avoids future collision if OrcaZeroViva is ever embedded)
5. Wire click handlers: theme dot click → `setTheme(name)`; sliders → `input` event → setter
6. On app load: read saved appearance from settings, apply before first paint (prevents flash)

**Testing checklist:**
- [ ] Click ⚙ → dropdown opens
- [ ] Click outside → dropdown closes
- [ ] Click each of 8 theme dots → wallpaper changes instantly, active dot highlighted
- [ ] Drag brightness slider → wallpaper darkens/brightens
- [ ] Drag saturation slider → wallpaper colors intensify/desaturate
- [ ] Drag glass slider → content card becomes more/less transparent
- [ ] Close app, reopen → last theme and slider positions restored
- [ ] All 8 themes are legible (text contrast OK) at default glass/brightness

**Exit criteria:**
- All 8 themes switchable and persisted
- No regressions on STT or TTS functionality
- Screenshot of all 8 themes saved to `dropscribe-v2/docs/themes/`

---

## Phase 4 — Electron-Builder Setup (M, ~60 min)

**What:**
Configure `electron-builder` for one-click Windows installer generation.

1. `npm install --save-dev electron-builder`
2. Add to `package.json`:
   ```json
   "scripts": {
     "dist": "electron-builder",
     "dist:win": "electron-builder --win",
     "dist:mac": "electron-builder --mac",
     "pack": "electron-builder --dir"
   },
   "build": {
     "appId": "com.squarecirclelabs.dropscribe-v2",
     "productName": "DropScribe V2",
     "directories": { "output": "dist-installer" },
     "files": [
       "main.js", "preload.js", "renderer.js", "transcribe.js", "speak.js",
       "index.html", "styles.css",
       "assets/**/*",
       "node_modules/**/*",
       "package.json"
     ],
     "asar": true,
     "asarUnpack": [
       "node_modules/ffmpeg-static/**",
       "node_modules/@huggingface/transformers/**"
     ],
     "win": {
       "target": "nsis",
       "icon": "assets/icon.ico"
     },
     "mac": {
       "target": "dmg",
       "icon": "assets/icon.icns",
       "category": "public.app-category.productivity"
     },
     "nsis": {
       "oneClick": false,
       "allowToChangeInstallationDirectory": true,
       "createDesktopShortcut": true,
       "createStartMenuShortcut": true
     }
   }
   ```
3. Create `assets/` dir and generate an icon (512×512 PNG → `.ico` via online converter or `electron-icon-builder`)
4. Add `dist-installer/` to `.gitignore`
5. Run `npm run pack` first — this produces an unpacked build in `dist-installer/win-unpacked/` without making the installer (fast sanity check)

**Testing — `pack` stage:**
- [ ] `dist-installer/win-unpacked/DropScribe V2.exe` exists
- [ ] Double-click it → app launches
- [ ] STT works end-to-end (drop a file, see transcript)
- [ ] TTS works end-to-end (synth + playback)
- [ ] Theme picker works, settings persist
- [ ] ffmpeg binary is present and executable (check `win-unpacked/resources/app.asar.unpacked/node_modules/ffmpeg-static/`)
- [ ] Whisper model download works on first use

**Testing — `dist` stage:**
- [ ] `npm run dist:win` completes without errors
- [ ] `dist-installer/DropScribe V2 Setup 0.2.0.exe` exists (~250–400 MB)
- [ ] Run the installer on a clean Windows user profile (or VM):
  - [ ] Installer UI appears (not silent)
  - [ ] Can choose install location
  - [ ] Desktop + Start Menu shortcuts created
  - [ ] App launches from shortcut
  - [ ] STT + TTS + themes all work post-install
  - [ ] Uninstaller appears in Add/Remove Programs
  - [ ] Uninstall removes app files (user data optionally preserved — confirm behavior)

**Exit criteria:**
- A signed-or-not `.exe` installer exists that a non-technical user can run
- Known limitations documented (unsigned → SmartScreen warning, model download on first use)
- Installer size recorded

**Known risks:**
- `@huggingface/transformers` + ONNX runtime is large; may need `asarUnpack` tweaks
- `ffmpeg-static` must be unpacked (can't execute from inside ASAR)
- First-run Whisper download (~250 MB) happens in user's home dir cache — not in app dir — so installer stays slim

---

## Phase 5 — Distribution Docs (S, ~20 min)

**What:**
Write a short `DISTRIBUTION.md` covering:

1. **For end users** (plain English):
   - Where to download the installer
   - Why Windows shows "unknown publisher" (unsigned build) and how to proceed
   - What happens on first run (model download, ~250 MB, one-time)
   - System requirements (Windows 10+, internet for first transcription + all TTS)

2. **For the developer (you)** — how to cut a release:
   ```
   1. Bump version in package.json
   2. npm run dist:win
   3. Test installer on a clean VM
   4. Upload to release channel (GitHub Releases / your site / direct share)
   ```

3. **Roadmap notes:**
   - Mac build: needs a Mac, run `npm run dist:mac`
   - Code signing (future): Apple Developer cert ($99/yr), Windows EV cert (~$300/yr)

**Exit criteria:**
- `DISTRIBUTION.md` exists at V2 root
- Link to it added in `README.md`

---

## Phase 6 — Mac Build (L, deferred; needs Mac hardware or CI)

**What (when Mac access available):**
1. Clone V2 repo on a Mac
2. Generate `.icns` icon from same source as `.ico`
3. `npm install && npm run dist:mac`
4. Test `.dmg` on clean Mac user account
5. Document Gatekeeper bypass for unsigned builds

**Alternative:** GitHub Actions workflow (`.github/workflows/build.yml`) with `macos-latest` runner — free for public repos, produces Mac builds in the cloud on every tag push. This is the recommended long-term path.

**Exit criteria:** `.dmg` installer runs on a clean Mac.

---

## Risk Register

| Risk | Likelihood | Mitigation |
|------|-----------|------------|
| ffmpeg fails to execute inside ASAR | High | `asarUnpack` already configured for it |
| Transformers.js ONNX files missing in build | Medium | Verify in Phase 4 `pack` stage; add to `asarUnpack` if needed |
| Windows SmartScreen blocks unsigned installer | Certain | Document bypass; plan signing for v1.0 |
| Installer size >500 MB | Medium | Acceptable for desktop AI app; compare to Whisper.cpp apps (~300 MB) |
| Settings path conflict with V1 | Low | App name differs → Electron auto-isolates userData dirs |
| Theme port breaks STT/TTS | Low | Phase 1 and Phase 3 each have regression test checklists |

---

## File Inventory — What Gets Created in V2

New or rewritten (vs V1):
- `styles.css` — rewritten with tokens + wallpaper + appearance panel
- `theme.js` — new, ported from `mc-theme.js`
- `index.html` — small additions (appearance button + dropdown, glass-card wrapper)
- `renderer.js` — wire Appearance panel load/save through `api.settings`
- `package.json` — `electron-builder` config block added
- `assets/icon.ico` + `assets/icon.icns` — new
- `DISTRIBUTION.md` — new
- `docs/themes/*.png` — reference screenshots
- `electronplan.md` — this file

Unchanged from V1:
- `main.js` (window title only)
- `preload.js`
- `transcribe.js`, `speak.js`
- All `test*.js` files

---

## Timeline Summary

| Phase | Effort | Cumulative |
|-------|--------|------------|
| 0 — Scaffold | S (15m) | 15m |
| 1 — Design tokens | S (30m) | 45m |
| 2 — Wallpaper | M (45m) | 1h 30m |
| 3 — Appearance panel | M (90m) | 3h |
| 4 — Electron-builder | M (60m) | 4h |
| 5 — Docs | S (20m) | 4h 20m |
| 6 — Mac (deferred) | L | — |

**Total to shareable Windows installer:** ~4 hours of focused work, checkpointed at every phase.

---

## Go/No-Go Checkpoint

Before starting Phase 0, confirm:
- [ ] V1 (`DropScribe/`) is working and its running process is shut down (it'll conflict on Whisper model cache otherwise — low risk but cleaner)
- [ ] Disk has ~2 GB free (V2 `node_modules` + `dist-installer` output)
- [ ] User approves plan as written

**Next action after approval:** Execute Phase 0.
