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
```bash
npm run dist:win
```

**Gotcha:** Kill any running Electron / OrcaScribe processes first. A running `.exe` holds files locked in `dist-installer/win-unpacked/` and the build will fail with `Access is denied`:

```bash
taskkill //F //IM OrcaScribe.exe
taskkill //F //IM electron.exe
```

Output: `dist-installer\OrcaScribe-Setup-X.X.X.exe`.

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
| SmartScreen "unknown publisher" | Unsigned build | Windows EV code-signing cert (~$300/yr) |
| 187 MB installer | Bundles Electron + ffmpeg + ONNX runtime + Whisper tokenizer | Nature of Electron AI apps; could shave ~30 MB with aggressive pruning |
| First-run model download | Whisper weights are large; shipping them inside the installer would bloat it to ~450 MB | Current behavior is intentional |
| No Mac build yet | `electron-builder --mac` requires a Mac or GitHub Actions `macos-latest` runner | Phase 6 in `electronplan.md` |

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
