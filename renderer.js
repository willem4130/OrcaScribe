// ============================================================
// DropScribe — renderer (STT + TTS)
// ============================================================

const log = (window.__dsLog || function (m) { try { console.log(m); } catch (e) {} });
log('[renderer] script started');

try {
  const api = window.dropscribe;
  if (!api) {
    log('[renderer] FATAL: window.dropscribe is undefined — preload did not run.');
    throw new Error('preload bridge missing');
  }
  log('[renderer] preload API keys: ' + Object.keys(api).join(', '));

  // Display real app version (from package.json via main) so we always know
  // which build is actually running.
  if (api.getVersion) {
    api.getVersion().then((v) => {
      const el = document.getElementById('appVersion');
      if (el) el.textContent = 'v' + v;
      log('[renderer] app version: ' + v);
    }).catch((e) => log('[renderer] getVersion failed: ' + e));
  }

  // ── Active tab ───────────────────────────────────────────
  let activeTab = 'tts';
  const TEXT_EXTS = ['.txt', '.md', '.markdown', '.text'];

  const tabs = document.querySelectorAll('.tab');
  const panels = document.querySelectorAll('.panel');
  tabs.forEach((t) => {
    t.addEventListener('click', () => {
      const id = t.dataset.tab;
      activeTab = id;
      tabs.forEach((x) => {
        const on = x.dataset.tab === id;
        x.classList.toggle('active', on);
        x.setAttribute('aria-selected', on ? 'true' : 'false');
      });
      panels.forEach((p) => p.classList.toggle('active', p.id === 'panel-' + id));
      log('[tabs] switched to ' + id);
    });
  });

  // ── STT elements ─────────────────────────────────────────
  const dropzone    = document.getElementById('dropzone');
  const browseBtn   = document.getElementById('browseBtn');
  const statusEl    = document.getElementById('status');
  const statusLabel = document.getElementById('statusLabel');
  const statusCount = document.getElementById('statusCount');
  const barFill     = document.getElementById('barFill');
  const resultsEl   = document.getElementById('results');

  let rowsByIndex = new Map();
  let busy = false;

  // ── Global drag-drop (routes by active tab) ──────────────
  ['dragenter', 'dragover', 'dragleave', 'drop'].forEach((ev) => {
    window.addEventListener(ev, (e) => { e.preventDefault(); e.stopPropagation(); });
  });
  ['dragenter', 'dragover'].forEach((ev) => {
    dropzone.addEventListener(ev, (e) => {
      e.preventDefault(); e.stopPropagation();
      if (activeTab === 'stt') dropzone.classList.add('drag-over');
    });
  });
  dropzone.addEventListener('dragleave', () => dropzone.classList.remove('drag-over'));

  const ttsDrop = document.getElementById('ttsDrop');
  ['dragenter', 'dragover'].forEach((ev) => {
    ttsDrop.addEventListener(ev, (e) => {
      e.preventDefault(); e.stopPropagation();
      if (activeTab === 'tts') ttsDrop.classList.add('drag-over');
    });
  });
  ttsDrop.addEventListener('dragleave', () => ttsDrop.classList.remove('drag-over'));

  window.addEventListener('drop', async (e) => {
    e.preventDefault(); e.stopPropagation();
    dropzone.classList.remove('drag-over');
    ttsDrop.classList.remove('drag-over');
    const files = Array.from(e.dataTransfer?.files || []);
    log('[drop] tab=' + activeTab + ' files=' + files.length);
    if (files.length === 0) return;

    if (activeTab === 'stt') {
      if (busy) { log('[drop] ignored — busy'); return; }
      const paths = [];
      for (const f of files) {
        let p = '';
        try { p = api.getPathForFile(f); } catch {}
        if (!p && f.path) p = f.path;
        if (p) paths.push(p);
      }
      if (paths.length) startTranscription(paths);
    } else {
      // TTS — accept exactly one text file
      const f = files[0];
      let p = '';
      try { p = api.getPathForFile(f); } catch {}
      if (!p && f.path) p = f.path;
      const ext = (p.match(/\.[^.\\/]+$/) || [''])[0].toLowerCase();
      if (!TEXT_EXTS.includes(ext)) {
        ttsStatusEl.textContent = 'Unsupported file: ' + ext + ' (use .txt or .md)';
        return;
      }
      try {
        const text = await api.tts.readTextFile(p);
        ttsText.value = text;
        ttsStatusEl.textContent = 'Loaded ' + (p.split(/[\\/]/).pop()) + ' (' + text.length + ' chars)';
      } catch (err) {
        ttsStatusEl.textContent = 'Read failed: ' + (err.message || err);
      }
    }
  });

  // ── STT buttons ──────────────────────────────────────────
  dropzone.addEventListener('click', async (e) => {
    if (e.target === browseBtn || e.target.tagName === 'BUTTON') return;
    if (busy) return;
    const paths = await api.pickFiles();
    if (paths.length) startTranscription(paths);
  });
  browseBtn.addEventListener('click', async (e) => {
    e.stopPropagation();
    if (busy) return;
    const paths = await api.pickFiles();
    if (paths.length) startTranscription(paths);
  });

  // ── STT progress ─────────────────────────────────────────
  api.onProgress((ev) => {
    try { log('[progress] ' + JSON.stringify(ev)); } catch {}
    switch (ev.type) {
      case 'batch-start': {
        resultsEl.innerHTML = '';
        rowsByIndex = new Map();
        statusEl.classList.remove('hidden');
        statusLabel.textContent = 'Transcribing…';
        statusCount.textContent = `0 / ${ev.total}`;
        barFill.style.width = '0%';
        const hint = document.getElementById('modelHint');
        if (hint && ev.model) {
          const shortName = ev.model.split('/').pop();
          hint.textContent = shortName + ' · runs locally';
        }
        break;
      }
      case 'file-start': {
        const row = makeRow(ev.file, 'running');
        rowsByIndex.set(ev.index, row);
        resultsEl.appendChild(row.el);
        statusLabel.textContent = `Transcribing: ${ev.file}`;
        statusCount.textContent = `${ev.index} / ${ev.total}`;
        barFill.style.width = `${(ev.index / ev.total) * 100}%`;
        break;
      }
      case 'file-done': {
        const row = rowsByIndex.get(ev.index);
        if (row) {
          row.el.classList.remove('running');
          row.el.classList.add('done');
          row.meta.textContent = 'done';
          row.reveal.hidden = false;
          row.reveal.onclick = () => api.reveal(ev.outPath);
        }
        statusCount.textContent = `${ev.index + 1} / ${ev.total}`;
        barFill.style.width = `${((ev.index + 1) / ev.total) * 100}%`;
        break;
      }
      case 'file-error': {
        const row = rowsByIndex.get(ev.index);
        if (row) {
          row.el.classList.remove('running');
          row.el.classList.add('error');
          row.meta.textContent = ev.message.slice(0, 120);
        }
        break;
      }
      case 'done': {
        busy = false;
        barFill.style.width = '100%';
        if (ev.total === 0) {
          statusLabel.textContent = 'No audio or video files found.';
        } else {
          statusLabel.textContent = ev.failed === 0
            ? `Done — ${ev.succeeded} transcribed`
            : `Done — ${ev.succeeded} succeeded, ${ev.failed} failed`;
          statusCount.textContent = '';
          if (ev.outputDirs && ev.outputDirs.length) {
            const note = document.createElement('div');
            note.className = 'summary';
            const link = document.createElement('a');
            link.textContent = 'Open output folder';
            link.onclick = () => api.reveal(ev.outputDirs[0]);
            note.appendChild(link);
            resultsEl.appendChild(note);
          }
        }
        break;
      }
    }
  });

  function makeRow(name, state) {
    const el = document.createElement('div');
    el.className = `row ${state}`;
    const dot = document.createElement('span'); dot.className = 'status-dot';
    const nameEl = document.createElement('span'); nameEl.className = 'name'; nameEl.textContent = name;
    const meta = document.createElement('span'); meta.className = 'meta'; meta.textContent = state;
    const reveal = document.createElement('button'); reveal.className = 'reveal'; reveal.textContent = 'Show'; reveal.hidden = true;
    el.append(dot, nameEl, meta, reveal);
    return { el, meta, reveal };
  }

  function startTranscription(paths) {
    if (busy) return;
    busy = true;
    resultsEl.innerHTML = '';
    statusEl.classList.remove('hidden');
    statusLabel.textContent = 'Scanning…';
    statusCount.textContent = '';
    barFill.style.width = '0%';
    api.transcribe(paths).catch((err) => {
      log('[transcribe] rejected: ' + (err && err.message ? err.message : err));
      busy = false;
    });
  }

  // ── TTS elements ─────────────────────────────────────────
  const ttsText      = document.getElementById('ttsText');
  const ttsVoice     = document.getElementById('ttsVoice');
  const ttsRate      = document.getElementById('ttsRate');
  const ttsRateLabel = document.getElementById('ttsRateLabel');
  const ttsSpeakBtn  = document.getElementById('ttsSpeak');
  const ttsStopBtn   = document.getElementById('ttsStop');
  const ttsSaveBtn   = document.getElementById('ttsSave');
  const ttsPlayer    = document.getElementById('ttsPlayer');
  const ttsStatusEl  = document.getElementById('ttsStatus');

  let lastMp3Bytes = null; // ArrayBuffer of most recent synth
  let lastBlobUrl  = null;

  ttsRateLabel.textContent = Number(ttsRate.value).toFixed(2) + '×';

  // Persist voice + rate across sessions.
  function persist(patch) {
    api.settings.set(patch).catch((err) => log('[settings] save failed: ' + err));
  }

  ttsRate.addEventListener('input', () => {
    ttsRateLabel.textContent = Number(ttsRate.value).toFixed(2) + '×';
  });
  // Save only on release (not on every slider tick) to keep disk writes cheap.
  ttsRate.addEventListener('change', () => {
    persist({ ttsRate: Number(ttsRate.value) });
    log('[settings] saved ttsRate=' + ttsRate.value);
  });
  ttsVoice.addEventListener('change', () => {
    persist({ ttsVoice: ttsVoice.value });
    log('[settings] saved ttsVoice=' + ttsVoice.value);
  });

  // Populate voices, then restore saved settings.
  Promise.all([api.tts.voices(), api.settings.get()]).then(([voices, saved]) => {
    for (const v of voices) {
      const opt = document.createElement('option');
      opt.value = v.id;
      opt.textContent = v.label;
      ttsVoice.appendChild(opt);
    }
    log('[tts] loaded ' + voices.length + ' voices');

    if (saved && typeof saved === 'object') {
      if (saved.ttsVoice && Array.from(ttsVoice.options).some((o) => o.value === saved.ttsVoice)) {
        ttsVoice.value = saved.ttsVoice;
        log('[settings] restored voice=' + saved.ttsVoice);
      }
      if (typeof saved.ttsRate === 'number' && saved.ttsRate >= 0.5 && saved.ttsRate <= 2) {
        ttsRate.value = String(saved.ttsRate);
        ttsRateLabel.textContent = saved.ttsRate.toFixed(2) + '×';
        log('[settings] restored rate=' + saved.ttsRate);
      }
    }
  });

  ttsSpeakBtn.addEventListener('click', async () => {
    const text = ttsText.value.trim();
    if (!text) { ttsStatusEl.textContent = 'Type or paste some text first.'; return; }

    ttsSpeakBtn.disabled = true;
    ttsStopBtn.disabled = false;
    ttsSaveBtn.disabled = true;
    ttsStatusEl.textContent = 'Synthesizing…';
    ttsStatusEl.classList.add('busy');
    const t0 = Date.now();
    try {
      const { bytes } = await api.tts.synth(text, {
        voice: ttsVoice.value,
        rateMultiplier: Number(ttsRate.value),
      });
      const elapsed = ((Date.now() - t0) / 1000).toFixed(2);
      lastMp3Bytes = bytes;
      if (lastBlobUrl) URL.revokeObjectURL(lastBlobUrl);
      const blob = new Blob([bytes], { type: 'audio/mpeg' });
      lastBlobUrl = URL.createObjectURL(blob);
      ttsPlayer.src = lastBlobUrl;
      showCustomPlayer();
      ttsPlayer.play().catch(() => {});
      ttsSaveBtn.disabled = false;
      ttsStatusEl.textContent = `Synthesized ${bytes.byteLength} bytes in ${elapsed}s`;
      log('[tts] ✓ synth ' + bytes.byteLength + ' bytes in ' + elapsed + 's');
    } catch (err) {
      ttsStatusEl.textContent = 'Error: ' + (err.message || err);
      log('[tts] FAILED: ' + (err.message || err));
    } finally {
      ttsSpeakBtn.disabled = false;
      ttsStopBtn.disabled = true;
      ttsStatusEl.classList.remove('busy');
    }
  });

  ttsStopBtn.addEventListener('click', () => {
    try { ttsPlayer.pause(); ttsPlayer.currentTime = 0; } catch {}
  });

  ttsSaveBtn.addEventListener('click', async () => {
    if (!lastMp3Bytes) return;
    const snippet = (ttsText.value.trim().slice(0, 30) || 'speech').replace(/[^\w\-]+/g, '_');
    try {
      const saved = await api.tts.save(lastMp3Bytes, snippet + '.mp3');
      if (saved) {
        ttsStatusEl.textContent = 'Saved: ' + saved;
        log('[tts] saved → ' + saved);
      }
    } catch (err) {
      ttsStatusEl.textContent = 'Save failed: ' + (err.message || err);
    }
  });

  // ── Custom audio player wiring ───────────────────────────
  const customPlayer   = document.getElementById('ttsCustomPlayer');
  const pTogglBtn      = document.getElementById('dsPlayerToggle');
  const pIconPlay      = pTogglBtn.querySelector('.ds-icon-play');
  const pIconPause     = pTogglBtn.querySelector('.ds-icon-pause');
  const pTimeEl        = document.getElementById('dsPlayerTime');
  const pDurEl         = document.getElementById('dsPlayerDur');
  const pSeek          = document.getElementById('dsPlayerSeek');
  const pMuteBtn       = document.getElementById('dsPlayerMute');
  const pIconVol       = pMuteBtn.querySelector('.ds-icon-vol');
  const pIconMute      = pMuteBtn.querySelector('.ds-icon-mute');

  let seekDragging = false;

  function fmtTime(secs) {
    if (!isFinite(secs) || secs < 0) secs = 0;
    const m = Math.floor(secs / 60);
    const s = Math.floor(secs % 60);
    return m + ':' + String(s).padStart(2, '0');
  }
  function setPlayIcon(playing) {
    pIconPlay.hidden = playing;
    pIconPause.hidden = !playing;
    pTogglBtn.setAttribute('aria-label', playing ? 'Pause' : 'Play');
  }
  function setMuteIcon(muted) {
    pIconVol.hidden = muted;
    pIconMute.hidden = !muted;
    pMuteBtn.setAttribute('aria-label', muted ? 'Unmute' : 'Mute');
  }
  function setProgress(frac) {
    pSeek.style.setProperty('--progress', String(frac));
  }
  function showCustomPlayer() {
    customPlayer.hidden = false;
    setPlayIcon(false);
    setProgress(0);
    pSeek.value = 0;
    pTimeEl.textContent = '0:00';
    pDurEl.textContent = '0:00';
  }

  pTogglBtn.addEventListener('click', () => {
    if (ttsPlayer.paused) ttsPlayer.play().catch(() => {});
    else ttsPlayer.pause();
  });
  pMuteBtn.addEventListener('click', () => {
    ttsPlayer.muted = !ttsPlayer.muted;
    setMuteIcon(ttsPlayer.muted);
  });
  pSeek.addEventListener('input', () => {
    seekDragging = true;
    const frac = Number(pSeek.value) / 1000;
    setProgress(frac);
    if (isFinite(ttsPlayer.duration)) {
      pTimeEl.textContent = fmtTime(frac * ttsPlayer.duration);
    }
  });
  pSeek.addEventListener('change', () => {
    if (isFinite(ttsPlayer.duration)) {
      ttsPlayer.currentTime = (Number(pSeek.value) / 1000) * ttsPlayer.duration;
    }
    seekDragging = false;
  });

  ttsPlayer.addEventListener('play',  () => setPlayIcon(true));
  ttsPlayer.addEventListener('pause', () => setPlayIcon(false));
  ttsPlayer.addEventListener('ended', () => { setPlayIcon(false); setProgress(1); pSeek.value = 1000; });
  ttsPlayer.addEventListener('loadedmetadata', () => {
    pDurEl.textContent = fmtTime(ttsPlayer.duration);
  });
  ttsPlayer.addEventListener('timeupdate', () => {
    if (seekDragging || !isFinite(ttsPlayer.duration)) return;
    const frac = ttsPlayer.currentTime / ttsPlayer.duration;
    setProgress(frac);
    pSeek.value = Math.round(frac * 1000);
    pTimeEl.textContent = fmtTime(ttsPlayer.currentTime);
  });

  // Wire Stop button to reset the custom player too.
  ttsStopBtn.addEventListener('click', () => {
    setProgress(0);
    pSeek.value = 0;
    pTimeEl.textContent = '0:00';
  });

  log('[renderer] init complete — ready');
} catch (err) {
  log('[renderer] EXCEPTION at init: ' + (err && err.message ? err.message : err));
  if (err && err.stack) log(err.stack);
}
