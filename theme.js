// ============================================================
// DropScribe V2 — Theme Engine
// Ported verbatim from OrcaZeroViva's mc-theme.js (appearance
// panel portion only — no Brain widget sliders).
// Persists to DropScribe's settings.json via window.dropscribe.
// ============================================================

(function () {
  'use strict';

  const $ = (sel, ctx = document) => ctx.querySelector(sel);
  const log = window.__dsLog || function () {};

  // ── Theme definitions — 8 wallpaper palettes ─────────────
  const THEMES = {
    twilight: { wp: ['#0f0a1a','#1e1145','#4a1a6b','#8b2a5e','#c44b3f','#e87d4a','#f4a55a','#fcd49a'], accent: '#c4b5fd', accentBright: '#a78bfa', glassTint: '22,16,36' },
    ocean:    { wp: ['#040d1a','#0a1e3d','#0c3555','#1a6b8a','#2ca5a5','#45c4b0','#6ee7c8','#a7f3d0'], accent: '#67e8f9', accentBright: '#22d3ee', glassTint: '8,18,32' },
    ember:    { wp: ['#1a0800','#3b1106','#6b2410','#9a3412','#c2410c','#ea580c','#f59e0b','#fcd34d'], accent: '#fbbf24', accentBright: '#f59e0b', glassTint: '30,14,8' },
    forest:   { wp: ['#020f05','#052e16','#0a4a25','#15803d','#22994e','#34d399','#6ee7a8','#bbf7d0'], accent: '#86efac', accentBright: '#34d399', glassTint: '8,22,14' },
    arctic:   { wp: ['#050a18','#0c1929','#152e52','#1e40af','#3b82f6','#60a5fa','#93c5fd','#bfdbfe'], accent: '#93c5fd', accentBright: '#60a5fa', glassTint: '10,14,30' },
    solar:    { wp: ['#1a0f00','#422006','#6b3410','#92400e','#b45309','#ca8a04','#eab308','#fef08a'], accent: '#fde047', accentBright: '#eab308', glassTint: '30,22,8' },
    sakura:   { wp: ['#1a0510','#3b0626','#6b1048','#9d174d','#be185d','#db2777','#ec4899','#fbcfe8'], accent: '#f9a8d4', accentBright: '#ec4899', glassTint: '30,10,22' },
    obsidian: { wp: ['#09090b','#111113','#18181b','#27272a','#3f3f46','#52525b','#71717a','#a1a1aa'], accent: '#a1a1aa', accentBright: '#71717a', glassTint: '20,20,22' },
  };

  const THEME_NAMES = Object.keys(THEMES);

  // ── Defaults & state ──────────────────────────────────────
  const DEFAULTS = {
    theme: 'twilight',
    brightness: 60,    // 30..100 → CSS filter brightness()
    saturation: 115,   // 0..200  → CSS filter saturate()
    glass: 42,         // 15..80  → --glass rgba opacity
  };

  let state = { ...DEFAULTS };

  // ── Persistence — via DropScribe's settings.json ──────────
  const api = window.dropscribe;

  async function loadState() {
    if (!api || !api.settings) return;
    try {
      const saved = await api.settings.get();
      const a = saved && saved.appearance;
      if (!a) return;
      if (a.theme && THEMES[a.theme]) state.theme = a.theme;
      if (typeof a.brightness === 'number') state.brightness = clamp(a.brightness, 30, 100);
      if (typeof a.saturation === 'number') state.saturation = clamp(a.saturation, 0, 200);
      if (typeof a.glass === 'number') state.glass = clamp(a.glass, 15, 80);
      log('[theme] restored: ' + JSON.stringify(state));
    } catch (err) {
      log('[theme] load failed: ' + err);
    }
  }

  function saveState() {
    if (!api || !api.settings) return;
    api.settings.set({
      appearance: {
        theme: state.theme,
        brightness: state.brightness,
        saturation: state.saturation,
        glass: state.glass,
      },
    }).catch((err) => log('[theme] save failed: ' + err));
  }

  const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, Number(v)));

  // ── Apply functions (write CSS variables) ─────────────────
  function applyTheme(name) {
    const theme = THEMES[name];
    if (!theme) return;
    const root = document.documentElement;
    theme.wp.forEach((color, i) => root.style.setProperty(`--wp-${i + 1}`, color));
    root.style.setProperty('--accent', theme.accent);
    root.style.setProperty('--accent-hover', theme.accentBright);
    root.style.setProperty('--accent-dim', hexToRgba(theme.accent, 0.18));
    root.style.setProperty('--accent-glow', hexToRgba(theme.accent, 0.3));
    applyGlass(state.glass, theme.glassTint);
  }

  function applyBrightness(val) {
    document.documentElement.style.setProperty('--user-brightness', (val / 100).toFixed(2));
  }

  function applySaturation(val) {
    document.documentElement.style.setProperty('--user-saturation', (val / 100).toFixed(2));
  }

  function applyGlass(val, glassTintOverride) {
    const theme = THEMES[state.theme];
    if (!theme) return;
    const tint = glassTintOverride || theme.glassTint;
    const opacity = val / 100;
    const r = document.documentElement.style;
    r.setProperty('--glass',       `rgba(${tint}, ${opacity.toFixed(2)})`);
    r.setProperty('--glass-solid', `rgba(${tint}, ${Math.min(1, opacity + 0.3).toFixed(2)})`);
    r.setProperty('--glass-hover', `rgba(${tint}, ${Math.min(1, opacity + 0.1).toFixed(2)})`);
  }

  // #rrggbb → rgba(r,g,b,a)
  function hexToRgba(hex, alpha) {
    const h = hex.replace('#', '');
    const r = parseInt(h.slice(0, 2), 16);
    const g = parseInt(h.slice(2, 4), 16);
    const b = parseInt(h.slice(4, 6), 16);
    return `rgba(${r}, ${g}, ${b}, ${alpha})`;
  }

  // ── Public setters ────────────────────────────────────────
  function setTheme(name) {
    if (!THEMES[name]) return;
    state.theme = name;
    applyTheme(name);
    saveState();
    updateActiveDot();
  }

  function setBrightness(val) {
    state.brightness = clamp(val, 30, 100);
    applyBrightness(state.brightness);
    saveState();
    updateSliderDisplay('brightness', state.brightness);
  }

  function setSaturation(val) {
    state.saturation = clamp(val, 0, 200);
    applySaturation(state.saturation);
    saveState();
    updateSliderDisplay('saturation', state.saturation);
  }

  function setGlass(val) {
    state.glass = clamp(val, 15, 80);
    applyGlass(state.glass);
    saveState();
    updateSliderDisplay('glass', state.glass);
  }

  // ── UI helpers ────────────────────────────────────────────
  function updateActiveDot() {
    const container = $('#ds-theme-dots');
    if (!container) return;
    container.querySelectorAll('.ds-theme-dot').forEach((dot) => {
      dot.classList.toggle('active', dot.dataset.theme === state.theme);
    });
  }

  function updateSliderDisplay(name, val) {
    const span = $(`#ds-val-${name}`);
    if (span) span.textContent = String(val);
    const slider = $(`#ds-slider-${name}`);
    if (slider) slider.value = String(val);
  }

  // ── Build dropdown UI ─────────────────────────────────────
  function buildThemeDots() {
    const container = $('#ds-theme-dots');
    if (!container) return;
    container.innerHTML = '';
    THEME_NAMES.forEach((name) => {
      const theme = THEMES[name];
      const dot = document.createElement('button');
      dot.type = 'button';
      dot.className = 'ds-theme-dot';
      dot.dataset.theme = name;
      dot.title = name.charAt(0).toUpperCase() + name.slice(1);
      const gradient = theme.wp.map((c, i) => {
        const pct = Math.round((i / (theme.wp.length - 1)) * 100);
        return `${c} ${pct}%`;
      }).join(', ');
      dot.style.background = `linear-gradient(135deg, ${gradient})`;
      if (name === state.theme) dot.classList.add('active');
      dot.addEventListener('click', () => setTheme(name));
      container.appendChild(dot);
    });
  }

  function wireEvents() {
    const toggle = $('#appearanceBtn');
    const dropdown = $('#appearanceDropdown');
    if (toggle && dropdown) {
      toggle.addEventListener('click', (e) => {
        e.stopPropagation();
        dropdown.classList.toggle('active');
      });
      document.addEventListener('click', (e) => {
        if (!e.target.closest('.ds-appearance-group')) {
          dropdown.classList.remove('active');
        }
      });
    }

    const bindSlider = (id, setter) => {
      const el = $(id);
      if (el) el.addEventListener('input', (e) => setter(Number(e.target.value)));
    };
    bindSlider('#ds-slider-brightness', setBrightness);
    bindSlider('#ds-slider-saturation', setSaturation);
    bindSlider('#ds-slider-glass',       setGlass);
  }

  // ── Sync slider DOM values to current state ──────────────
  function syncSliderDoms() {
    updateSliderDisplay('brightness', state.brightness);
    updateSliderDisplay('saturation', state.saturation);
    updateSliderDisplay('glass',      state.glass);
  }

  // ── Init ──────────────────────────────────────────────────
  async function init() {
    await loadState();
    applyTheme(state.theme);
    applyBrightness(state.brightness);
    applySaturation(state.saturation);
    // applyGlass already called inside applyTheme.
    buildThemeDots();
    syncSliderDoms();
    wireEvents();
    log('[theme] ready — ' + state.theme);
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }

  // ── Expose for debugging ─────────────────────────────────
  window.dsTheme = { setTheme, setBrightness, setSaturation, setGlass, state: () => ({ ...state }) };
})();
