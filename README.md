# OrcaScribe

![OrcaScribe](./OrcaScribe.JPG)

Local-first audio transcription and text-to-speech — in one Electron app.

- **Speech → Text:** Drag-and-drop audio/video, get a clean `.md` transcript via Whisper (runs locally on CPU).
- **Text → Speech:** Type or drop text, hear it in 13 neural voices, save as MP3.
- **Themes:** 8 wallpaper themes with live brightness / saturation / glass controls.

## Features

- **Whisper medium.en** by default — strong accuracy on natural speech, dictation, and meetings. First run downloads the model (~380 MB) into OrcaScribe's user-data dir (`%APPDATA%\OrcaScribe\models` on Windows, `~/Library/Application Support/OrcaScribe/models` on macOS) and caches it forever.
- **Batch drop** — drop a folder, every audio/video file inside gets transcribed.
- **Clean output** — each transcript is written as `<filename>.md` into a `transcripts/` folder next to the source.
- **Offline after first run** — no cloud, no API keys.
- **Supported inputs:** mp3, wav, m4a, flac, ogg, opus, aac, wma, mp4, mov, mkv, webm, avi, mpeg, mpg, 3gp.

## Install

### Windows

Download the latest `OrcaScribe-Setup-X.Y.Z.exe` from [Releases](https://github.com/24pfilms/OrcaScribe/releases) and run it. Per-user install, no admin required.

### macOS

Download the `.dmg` for your chip (`arm64` for Apple Silicon, `x64` for Intel) from Releases. Open the DMG and drag **OrcaScribe** to `Applications`.

On first launch, right-click the app and choose **Open** to bypass Gatekeeper (the build isn't notarised yet). After that, launches normally. Model cache and settings live in `~/Library/Application Support/OrcaScribe/`.

## Run from source

```bash
npm install
npm start
```

Requires Node 18+.

Build an installer:

```bash
npm run dist:win    # Windows NSIS installer
npm run dist:mac    # macOS DMG (arm64 + x64)
```

Output lands in `dist-installer/`.

## Under the hood

- **Transcription:** [`@huggingface/transformers`](https://github.com/huggingface/transformers.js) (ONNX, CPU) running `Xenova/whisper-medium.en` at q8 quantization. No native compilation — no Python, no CUDA.
- **Audio decoding:** bundled `ffmpeg-static` decodes anything ffmpeg understands to 16 kHz mono PCM.
- **Text-to-speech:** `msedge-tts` — free Microsoft neural voices, no key required.
- **Packaging:** `electron-builder` with NSIS (Windows) / DMG (macOS).

## Troubleshooting

- **TTS returns 403** on a fresh install: check your system clock — `msedge-tts` signs requests with the current time and rejects clock skew.
- **First transcription is slow:** the medium model is ~380 MB and downloads once. Subsequent runs use the cache and start instantly.

## License

MIT © 2026 SquareCircle Labs
