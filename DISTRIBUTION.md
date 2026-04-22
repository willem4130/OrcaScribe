# OrcaScribe — Distribution Guide

How to install OrcaScribe, and how to cut new releases.

---

## For end users — installing on Windows

### 1. Download
Grab the latest installer:
**`OrcaScribe-Setup-0.0.1.exe`** (~187 MB)

### 2. Run it
Double-click the installer.

### 3. Handle the SmartScreen warning
Windows will show:

> **Windows protected your PC**
> Microsoft Defender SmartScreen prevented an unrecognized app from starting.

This is **normal for unsigned software** — it doesn't mean anything is wrong. OrcaScribe is safe; it's just not code-signed yet (a $300/year certificate we haven't purchased).

To proceed:
1. Click **More info**
2. Click **Run anyway**

### 4. Choose where to install
The installer lets you pick the install location and asks whether to create Desktop + Start Menu shortcuts. Defaults are fine.

### 5. Launch OrcaScribe
Use the new Desktop or Start Menu shortcut.

### 6. First-run expectations

- **First transcription** downloads the Whisper model (~250 MB) into your HuggingFace cache folder (`%USERPROFILE%\.cache\huggingface\`). One-time, needs internet. Transcriptions after that work fully offline.
- **TTS always needs internet** — it streams from Microsoft Edge's free neural voice endpoint.

### System requirements
- Windows 10 or 11, 64-bit
- ~300 MB disk for the app + ~250 MB for the Whisper model on first use
- 4 GB RAM recommended
- Internet on first transcription and for all TTS

### Uninstall
Start → Settings → Apps → **OrcaScribe** → Uninstall.
Settings file (`%APPDATA%\orcascribe\settings.json`) is preserved — delete manually if you want a fully clean uninstall.

---

## For end users — installing on macOS

### 1. Download
Grab the DMG that matches your chip:
- Apple Silicon (M1/M2/M3/M4): **`OrcaScribe-0.0.9-arm64.dmg`**
- Intel Mac: **`OrcaScribe-0.0.9-x64.dmg`**

Not sure which? Apple menu → About This Mac — if it says "Apple M…", take arm64.

### 2. Install
Double-click the DMG, then drag **OrcaScribe** onto the **Applications** shortcut.

### 3. Handle the Gatekeeper warning
First launch from Applications will show:

> **"OrcaScribe" can't be opened because Apple cannot check it for malicious software.**

This is normal — the current build is signed but **not notarised**, so Gatekeeper won't auto-approve direct downloads until we run Apple's notarisation service. OrcaScribe is safe; this is the same experience most small indie apps have.

To proceed:
1. Right-click (or Ctrl-click) **OrcaScribe** in Applications
2. Choose **Open**
3. Click **Open** in the follow-up dialog

After the first approval, subsequent launches work normally.

If you still get blocked, run this once in Terminal:
```bash
xattr -cr /Applications/OrcaScribe.app
```

### 4. First-run expectations

- **First transcription** downloads the Whisper model (~380 MB) into `~/Library/Application Support/OrcaScribe/models/`. One-time, needs internet. Subsequent transcriptions are fully offline.
- **TTS always needs internet** — streams from Microsoft Edge's free neural voice endpoint.

### System requirements
- macOS 10.15 (Catalina) or newer
- Apple Silicon or Intel 64-bit
- ~300 MB disk for the app + ~380 MB for the Whisper model on first use
- 4 GB RAM recommended
- Internet on first transcription and for all TTS

### Uninstall
Drag **OrcaScribe** from `Applications` to the Trash.
User data (settings + downloaded model) is preserved at `~/Library/Application Support/OrcaScribe/`. Delete that folder manually for a fully clean uninstall.

---

## For you — cutting a new release

### 1. Bump version
Edit two places so they match:

```jsonc
// package.json
"version": "0.0.2",
```

```html
<!-- index.html header -->
<h1>OrcaScribe <span class="version">v0.0.2</span></h1>
```

### 2. Verify changes pass locally
```bash
npm start                # confirm app still launches & core flows work
```

### 3. Build the installer

#### Windows
```bash
npm run dist:win
```

**Gotcha:** Kill any running Electron / OrcaScribe processes first. A running `.exe` holds files locked in `dist-installer/win-unpacked/` and the build will fail with `Access is denied`:

```bash
taskkill //F //IM OrcaScribe.exe
taskkill //F //IM electron.exe
```

Output: `dist-installer\OrcaScribe-Setup-X.X.X.exe`.

#### macOS (needs a Mac)
```bash
npm run dist:mac
```

Produces two DMGs (one per arch):
- `dist-installer/OrcaScribe-X.X.X-arm64.dmg`
- `dist-installer/OrcaScribe-X.X.X-x64.dmg`

**Gotcha:** Quit any running OrcaScribe / Electron before building, otherwise the `.app` inside `dist-installer/mac*/` may be partially locked:

```bash
pkill -f "OrcaScribe.app" || true
pkill -f "node_modules/electron" || true
```

If an Apple signing identity is present in your keychain, electron-builder picks it up automatically. Confirm what happened by running:
```bash
codesign -dv --verbose=4 "dist-installer/mac-arm64/OrcaScribe.app" 2>&1 | grep Authority
```

For **fully Gatekeeper-clean** public distribution you need two things beyond a code signature:
1. A **Developer ID Application** cert (not an "Apple Distribution" cert — that one is for the Mac App Store)
2. **Notarisation** via Apple's service. Set env vars before `npm run dist:mac`:
   ```bash
   export APPLE_ID="you@example.com"
   export APPLE_APP_SPECIFIC_PASSWORD="xxxx-xxxx-xxxx-xxxx"   # from appleid.apple.com
   export APPLE_TEAM_ID="XXXXXXXXXX"
   npm run dist:mac
   ```
   electron-builder will submit, wait (~2–5 min), and staple the ticket to the DMG automatically.

Without notarisation, end users see the Gatekeeper warning documented in the "installing on macOS" section above.

### 4. Smoke-test the installer on a clean profile
- Run the installer
- Launch from Start Menu
- Drop an audio file → transcript appears in `transcripts/`
- Type something in TTS tab → hear it
- Change themes → persist across restart

### 5. Distribute
- Upload to GitHub Releases, a shared drive, your website, etc.
- Include a link to this doc so users know how to handle SmartScreen

---

## Known issues / tradeoffs

| Issue | Why | Fix |
|-------|-----|-----|
| SmartScreen "unknown publisher" (Windows) | Unsigned build | Windows EV code-signing cert (~$300/yr) |
| Gatekeeper "unidentified developer" (macOS) | Unsigned + un-notarised build | Apple Developer ID ($99/yr) + notarisation |
| ~200 MB installer | Bundles Electron + ffmpeg + ONNX runtime + Whisper tokenizer | Nature of Electron AI apps; could shave ~30 MB with aggressive pruning |
| First-run model download | Whisper weights are large; shipping them inside the installer would bloat it to ~450 MB | Current behavior is intentional |

---

## Roadmap for distribution

| Phase | Effort | Value |
|-------|--------|-------|
| **Code signing (Windows)** | 1–2 hrs once cert is purchased | Removes SmartScreen warning entirely |
| **macOS build** | ~2 hrs on a Mac, or set up GH Actions | Reach Mac audience |
| **Apple Developer ID signing** | $99/yr + 2 hrs | Mac Gatekeeper acceptance |
| **Auto-update (electron-updater)** | ~4 hrs | Ship patches without re-sending installer |
| **GitHub Releases + CI** | ~2 hrs | One `git push --tag` produces installers for all platforms |

---

## Support

- Bugs / feature requests: open an issue in the repo
- Questions: taylor@squarecirclelabs.com
