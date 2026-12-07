import { contrastRatio, hexLuminance, mixHex, pickReadableText } from './parser.mjs';

const GOOGLE_FONT_MAP = {
  'inter': 'Inter:wght@300;400;500;600;700',
  'geist': 'Geist:wght@300;400;500;600;700',
  'geist mono': 'Geist+Mono:wght@400;500;600',
  'jetbrains mono': 'JetBrains+Mono:wght@400;500;600',
  'ibm plex mono': 'IBM+Plex+Mono:wght@400;500;600',
  'ibm plex sans': 'IBM+Plex+Sans:wght@300;400;500;600;700',
  'dm sans': 'DM+Sans:wght@400;500;600;700',
  'dm serif display': 'DM+Serif+Display:ital@0;1',
  'dm mono': 'DM+Mono:wght@400;500',
  'sora': 'Sora:wght@300;400;500;600;700',
  'outfit': 'Outfit:wght@300;400;500;600;700',
  'poppins': 'Poppins:wght@400;500;600;700;800',
  'montserrat': 'Montserrat:wght@300;400;500;600;700',
  'open sans': 'Open+Sans:wght@400;500;600;700',
  'roboto': 'Roboto:wght@300;400;500;700',
  'roboto mono': 'Roboto+Mono:wght@400;500',
  'space grotesk': 'Space+Grotesk:wght@400;500;600;700',
  'plus jakarta sans': 'Plus+Jakarta+Sans:wght@400;500;600;700',
  'playfair display': 'Playfair+Display:wght@400;500;600;700',
  'merriweather': 'Merriweather:wght@400;700',
  'lora': 'Lora:wght@400;500;600',
  'fira code': 'Fira+Code:wght@400;500',
  'work sans': 'Work+Sans:wght@400;500;600;700',
  'manrope': 'Manrope:wght@400;500;600;700',
  'fraunces': 'Fraunces:wght@400;500;600',
  'newsreader': 'Newsreader:wght@400;500;600',
  'instrument serif': 'Instrument+Serif:ital@0;1',
  'titillium web': 'Titillium+Web:wght@400;600;700',
  'source serif 4': 'Source+Serif+4:wght@400;600',
  'source sans 3': 'Source+Sans+3:wght@400;600;700',
  'syne': 'Syne:wght@500;600;700',
};

function esc(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function collectGoogleFonts(fontsObj, typography) {
  const names = new Set();
  const inspect = (fam) => {
    if (!fam) return;
    for (const part of String(fam).split(',')) {
      const clean = part.trim().replace(/^['"]|['"]$/g, '').toLowerCase();
      if (GOOGLE_FONT_MAP[clean]) {
        names.add(GOOGLE_FONT_MAP[clean]);
      }
    }
  };
  Object.values(fontsObj || {}).forEach(inspect);
  Object.values(typography || {}).forEach((t) => inspect(t.fontFamily));
  return [...names];
}

function buildFontStack(rawFont, kind = 'sans') {
  const fallback =
    kind === 'serif'
      ? "Georgia, 'Times New Roman', serif"
      : kind === 'mono'
        ? "ui-monospace, 'SFMono-Regular', Menlo, monospace"
        : "system-ui, -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif";

  if (!rawFont) return fallback;
  const cleaned = String(rawFont).trim();
  const isSerif = /serif|georgia|garamond|times|editorial|reckless|exposure|fraunces|playfair/i.test(cleaned);
  const isMono = /mono|code|courier|console/i.test(cleaned);
  const chosenFallback = isMono
    ? "ui-monospace, 'SFMono-Regular', Menlo, monospace"
    : isSerif
      ? "Georgia, 'Iowan Old Style', serif"
      : fallback;

  if (cleaned.includes(',')) return cleaned;
  return `'${cleaned.replace(/'/g, '')}', ${chosenFallback}`;
}

/**
 * Derive either light or dark theme palette from the brand's parsed tokens.
 */
function resolveSurfaceTheme(brand, mode) {
  const { tokens, nativePolarity, colors } = brand;
  const target = mode === 'dark' ? 'dark' : 'light';

  if (target === nativePolarity) {
    return {
      mode: target,
      isNative: true,
      canvas: tokens.canvas,
      surface: tokens.surface,
      surfaceElevated: target === 'dark' ? mixHex(tokens.surface, '#ffffff', 0.05) : '#ffffff',
      ink: tokens.ink,
      inkMuted: tokens.inkMuted,
      primary: tokens.primary,
      onPrimary: tokens.onPrimary,
      hairline: tokens.hairline,
      accentSecondary: tokens.accentSecondary,
      buttonRadius: tokens.buttonRadius,
      cardRadius: tokens.cardRadius,
    };
  }

  // Synthesize opposite polarity faithfully while preserving the brand's hue & personality
  const allColorEntries = Object.entries(colors || {});
  if (target === 'dark') {
    // Look for an explicit dark surface token in the brand's own palette first
    const darkToken = allColorEntries.find(([k, v]) => /dark|night|obsidian|charcoal|void|black/i.test(k) && (hexLuminance(v) ?? 1) < 0.08);
    const canvas = darkToken ? darkToken[1] : mixHex('#0d0e11', tokens.primary, 0.04);
    const surface = mixHex(canvas, '#ffffff', 0.06);
    const surfaceElevated = mixHex(canvas, '#ffffff', 0.11);
    const ink = mixHex('#f6f6f7', tokens.canvas, 0.12);
    const inkMuted = mixHex(ink, canvas, 0.38);
    const hairline = mixHex(canvas, '#ffffff', 0.14);

    // Ensure primary is visible on dark canvas
    let primary = tokens.primary;
    if (contrastRatio(canvas, primary) < 3.0) {
      primary = mixHex(primary, '#ffffff', 0.72);
    }
    const onPrimary = pickReadableText(primary, '#ffffff', '#0d0e11');

    return {
      mode: 'dark',
      isNative: false,
      canvas,
      surface,
      surfaceElevated,
      ink,
      inkMuted,
      primary,
      onPrimary,
      hairline,
      accentSecondary: contrastRatio(canvas, tokens.accentSecondary) >= 3 ? tokens.accentSecondary : primary,
      buttonRadius: tokens.buttonRadius,
      cardRadius: tokens.cardRadius,
    };
  }

  // Synthesize Light mode for a natively dark brand
  const lightToken = allColorEntries.find(([k, v]) => /light|paper|ivory|cream|white/i.test(k) && (hexLuminance(v) ?? 0) > 0.85);
  const canvas = lightToken ? lightToken[1] : mixHex('#fafaf9', tokens.primary, 0.02);
  const surface = mixHex(canvas, '#000000', 0.035);
  const surfaceElevated = '#ffffff';
  const ink = mixHex('#141416', tokens.canvas, 0.18);
  const inkMuted = mixHex(ink, canvas, 0.42);
  const hairline = mixHex(canvas, '#000000', 0.11);

  let primary = tokens.primary;
  if (contrastRatio(canvas, primary) < 2.6) {
    primary = mixHex(primary, '#111111', 0.65);
  }
  const onPrimary = pickReadableText(primary, '#ffffff', '#111111');

  return {
    mode: 'light',
    isNative: false,
    canvas,
    surface,
    surfaceElevated,
    ink,
    inkMuted,
    primary,
    onPrimary,
    hairline,
    accentSecondary: contrastRatio(canvas, tokens.accentSecondary) >= 2.6 ? tokens.accentSecondary : primary,
    buttonRadius: tokens.buttonRadius,
    cardRadius: tokens.cardRadius,
  };
}

/**
 * Render a complete standalone HTML preview page for a brand directly from its DESIGN.md tokens.
 */
export function renderLivePreviewHtml(brand, requestedMode) {
  const mode = requestedMode === 'light' || requestedMode === 'dark' ? requestedMode : brand.nativePolarity;
  const t = resolveSurfaceTheme(brand, mode);

  const googleFonts = collectGoogleFonts(brand.fonts, brand.typography);
  const googleFontsLink = googleFonts.length
    ? `<link rel="preconnect" href="https://fonts.googleapis.com"><link rel="preconnect" href="https://fonts.gstatic.com" crossorigin><link href="https://fonts.googleapis.com/css2?${googleFonts.map((f) => `family=${f}`).join('&')}&display=swap" rel="stylesheet">`
    : '';

  const displayStack = buildFontStack(brand.fonts.display, 'sans');
  const headingStack = buildFontStack(brand.fonts.heading, 'sans');
  const bodyStack = buildFontStack(brand.fonts.body, 'sans');
  const monoStack = buildFontStack(brand.fonts.mono, 'mono');

  const displayEntry = Object.entries(brand.typography).find(([k]) => /display|hero/i.test(k))?.[1];
  const displayWeight = displayEntry?.fontWeight || '600';
  const displayTracking = displayEntry?.letterSpacing && displayEntry.letterSpacing !== '0' ? displayEntry.letterSpacing : '-0.025em';

  const colorEntries = Object.entries(brand.colors || {}).slice(0, 24);
  const typoEntries = Object.entries(brand.typography || {}).slice(0, 10);
  const roundedEntries = Object.entries(brand.rounded || {}).slice(0, 8);
  const spacingEntries = Object.entries(brand.spacing || {}).slice(0, 9);

  const primaryGlow = `color-mix(in srgb, ${t.primary} 14%, transparent)`;
  const subtleTint = `color-mix(in srgb, ${t.ink} 6%, transparent)`;
  const btnRadiusNum = parseInt(t.buttonRadius, 10);
  const pillLike = Number.isFinite(btnRadiusNum) && btnRadiusNum >= 99;
  const zeroRadius = Number.isFinite(btnRadiusNum) && btnRadiusNum === 0;

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <meta name="color-scheme" content="${t.mode}" />
  <title>${esc(brand.displayName)} — Design System Preview (${t.mode})</title>
  ${googleFontsLink}
  <style>
    :root {
      color-scheme: ${t.mode};
      --canvas: ${t.canvas};
      --surface: ${t.surface};
      --surface-elevated: ${t.surfaceElevated};
      --ink: ${t.ink};
      --ink-muted: ${t.inkMuted};
      --primary: ${t.primary};
      --on-primary: ${t.onPrimary};
      --accent-2: ${t.accentSecondary};
      --hairline: ${t.hairline};
      --primary-tint: ${primaryGlow};
      --subtle-tint: ${subtleTint};
      --btn-radius: ${t.buttonRadius};
      --card-radius: ${t.cardRadius};
      --font-display: ${displayStack};
      --font-heading: ${headingStack};
      --font-body: ${bodyStack};
      --font-mono: ${monoStack};
    }

    *, *::before, *::after { box-sizing: border-box; }
    html, body {
      margin: 0;
      padding: 0;
      background: var(--canvas);
      color: var(--ink);
      font-family: var(--font-body);
      -webkit-font-smoothing: antialiased;
      line-height: 1.5;
    }

    .specimen-nav {
      position: sticky;
      top: 0;
      z-index: 10;
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 16px;
      padding: 14px clamp(20px, 4vw, 48px);
      background: color-mix(in srgb, var(--canvas) 88%, transparent);
      backdrop-filter: blur(12px);
      border-bottom: 1px solid var(--hairline);
    }
    .nav-brand {
      display: flex;
      align-items: center;
      gap: 10px;
      font-family: var(--font-heading);
      font-weight: 600;
      font-size: 15px;
      letter-spacing: -0.01em;
    }
    .nav-dot {
      width: 10px;
      height: 10px;
      border-radius: ${zeroRadius ? '0px' : '9999px'};
      background: var(--primary);
      box-shadow: 0 0 0 3px var(--primary-tint);
    }
    .nav-links {
      display: flex;
      gap: 20px;
      font-size: 13px;
      color: var(--ink-muted);
    }
    .nav-links a {
      color: inherit;
      text-decoration: none;
    }
    .nav-links a:hover { color: var(--ink); }
    .nav-actions { display: flex; align-items: center; gap: 8px; }

    .btn {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      gap: 8px;
      font-family: var(--font-body);
      font-size: 14px;
      font-weight: 500;
      line-height: 1;
      padding: 10px 18px;
      border-radius: var(--btn-radius);
      border: 1px solid transparent;
      cursor: pointer;
      transition: transform 120ms ease, opacity 120ms ease, background-color 120ms ease;
    }
    .btn:active { transform: translateY(1px); }
    .btn-primary {
      background: var(--primary);
      color: var(--on-primary);
    }
    .btn-primary:hover { opacity: 0.9; }
    .btn-secondary {
      background: var(--surface);
      color: var(--ink);
      border-color: var(--hairline);
    }
    .btn-secondary:hover { background: var(--subtle-tint); }
    .btn-ghost {
      background: transparent;
      color: var(--ink);
      border-color: var(--hairline);
    }
    .btn-ghost:hover { background: var(--subtle-tint); }
    .btn-sm { padding: 7px 13px; font-size: 13px; }

    .container {
      max-width: 1120px;
      margin: 0 auto;
      padding: clamp(28px, 5vw, 56px) clamp(20px, 4vw, 48px) 80px;
    }

    .hero {
      padding: clamp(24px, 4vw, 48px) 0 clamp(32px, 5vw, 56px);
      border-bottom: 1px solid var(--hairline);
      position: relative;
    }
    .eyebrow {
      display: inline-flex;
      align-items: center;
      gap: 8px;
      font-family: var(--font-mono);
      font-size: 12px;
      letter-spacing: 0.04em;
      text-transform: uppercase;
      color: var(--ink-muted);
      background: var(--surface);
      border: 1px solid var(--hairline);
      padding: 5px 11px;
      border-radius: ${pillLike ? '9999px' : 'var(--btn-radius)'};
      margin-bottom: 20px;
    }
    .eyebrow-accent {
      width: 6px;
      height: 6px;
      border-radius: 50%;
      background: var(--primary);
    }
    .hero h1 {
      font-family: var(--font-display);
      font-size: clamp(36px, 5.5vw, 64px);
      font-weight: ${esc(displayWeight)};
      letter-spacing: ${esc(displayTracking)};
      line-height: 1.05;
      margin: 0 0 18px;
      max-width: 18ch;
      text-wrap: balance;
    }
    .hero p.lead {
      font-size: clamp(16px, 1.8vw, 19px);
      line-height: 1.6;
      color: var(--ink-muted);
      max-width: 68ch;
      margin: 0 0 28px;
    }
    .hero-cta-row {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 12px;
    }
    .polarity-note {
      margin-left: auto;
      font-family: var(--font-mono);
      font-size: 11.5px;
      color: var(--ink-muted);
      background: var(--surface);
      border: 1px solid var(--hairline);
      padding: 6px 10px;
      border-radius: 6px;
    }

    section.block {
      padding: 40px 0;
      border-bottom: 1px solid var(--hairline);
    }
    section.block:last-child { border-bottom: none; }
    .section-head {
      display: flex;
      align-items: baseline;
      justify-content: space-between;
      gap: 16px;
      margin-bottom: 22px;
      flex-wrap: wrap;
    }
    .section-head h2 {
      font-family: var(--font-heading);
      font-size: 22px;
      font-weight: 600;
      letter-spacing: -0.015em;
      margin: 0;
    }
    .section-head span {
      font-family: var(--font-mono);
      font-size: 12px;
      color: var(--ink-muted);
    }

    /* Color Swatches */
    .swatch-grid {
      display: grid;
      grid-template-columns: repeat(auto-fill, minmax(150px, 1fr));
      gap: 12px;
    }
    .swatch {
      background: var(--surface);
      border: 1px solid var(--hairline);
      border-radius: var(--card-radius);
      overflow: hidden;
      cursor: pointer;
      text-align: left;
      padding: 0;
      color: inherit;
      transition: transform 120ms ease, border-color 120ms ease;
    }
    .swatch:hover {
      transform: translateY(-2px);
      border-color: var(--primary);
    }
    .swatch-chip {
      height: 68px;
      width: 100%;
      position: relative;
      display: flex;
      align-items: flex-end;
      justify-content: flex-end;
      padding: 6px 8px;
      border-bottom: 1px solid var(--hairline);
    }
    .swatch-copied {
      font-family: var(--font-mono);
      font-size: 10px;
      padding: 2px 6px;
      border-radius: 4px;
      background: rgba(0,0,0,0.65);
      color: #fff;
      opacity: 0;
      transition: opacity 150ms ease;
    }
    .swatch.copied .swatch-copied { opacity: 1; }
    .swatch-meta {
      padding: 10px 12px;
    }
    .swatch-name {
      font-size: 12.5px;
      font-weight: 600;
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }
    .swatch-hex {
      font-family: var(--font-mono);
      font-size: 11.5px;
      color: var(--ink-muted);
      margin-top: 2px;
    }

    /* Typography */
    .type-list {
      display: flex;
      flex-direction: column;
      border: 1px solid var(--hairline);
      border-radius: var(--card-radius);
      overflow: hidden;
      background: var(--surface);
    }
    .type-row {
      display: grid;
      grid-template-columns: 180px 1fr;
      gap: 16px;
      align-items: baseline;
      padding: 16px 20px;
      border-bottom: 1px solid var(--hairline);
    }
    .type-row:last-child { border-bottom: none; }
    .type-meta {
      font-family: var(--font-mono);
      font-size: 11.5px;
      color: var(--ink-muted);
      line-height: 1.45;
    }
    .type-meta strong {
      display: block;
      color: var(--ink);
      font-size: 12px;
      margin-bottom: 2px;
    }
    .type-sample {
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }

    /* Components Showcase */
    .comp-grid {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(280px, 1fr));
      gap: 16px;
    }
    .card {
      background: var(--surface);
      border: 1px solid var(--hairline);
      border-radius: var(--card-radius);
      padding: 22px;
      display: flex;
      flex-direction: column;
      gap: 14px;
    }
    .card-label {
      font-family: var(--font-mono);
      font-size: 11px;
      text-transform: uppercase;
      letter-spacing: 0.06em;
      color: var(--ink-muted);
    }
    .btn-row {
      display: flex;
      flex-wrap: wrap;
      gap: 10px;
      align-items: center;
    }
    .input-demo {
      width: 100%;
      padding: 10px 13px;
      font-family: var(--font-body);
      font-size: 14px;
      color: var(--ink);
      background: var(--canvas);
      border: 1px solid var(--hairline);
      border-radius: var(--btn-radius);
      outline: none;
    }
    .input-demo:focus {
      border-color: var(--primary);
      box-shadow: 0 0 0 3px var(--primary-tint);
    }
    .badge-row {
      display: flex;
      flex-wrap: wrap;
      gap: 8px;
    }
    .badge {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      font-family: var(--font-mono);
      font-size: 12px;
      padding: 4px 10px;
      border-radius: ${zeroRadius ? '0px' : '9999px'};
      border: 1px solid var(--hairline);
      background: var(--canvas);
      color: var(--ink);
    }
    .badge-accent {
      background: var(--primary-tint);
      border-color: color-mix(in srgb, var(--primary) 35%, transparent);
      color: var(--ink);
    }
    .kpi-value {
      font-family: var(--font-display);
      font-size: 36px;
      font-weight: ${esc(displayWeight)};
      letter-spacing: -0.03em;
      line-height: 1.05;
      font-variant-numeric: tabular-nums;
    }
    .kpi-delta {
      display: inline-flex;
      align-items: center;
      font-family: var(--font-mono);
      font-size: 12px;
      color: var(--primary);
      font-weight: 600;
    }

    /* Radii & Spacing */
    .scale-row {
      display: flex;
      flex-wrap: wrap;
      gap: 14px;
      align-items: flex-end;
    }
    .radius-chip {
      display: flex;
      flex-direction: column;
      align-items: center;
      gap: 8px;
    }
    .radius-box {
      width: 54px;
      height: 54px;
      background: var(--surface);
      border: 2px solid var(--primary);
    }
    .scale-caption {
      font-family: var(--font-mono);
      font-size: 11px;
      color: var(--ink-muted);
      text-align: center;
    }

    .notes-grid {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(260px, 1fr));
      gap: 14px;
    }
    .note-item {
      background: var(--surface);
      border: 1px solid var(--hairline);
      border-radius: var(--card-radius);
      padding: 14px 16px;
      font-size: 13.5px;
      color: var(--ink-muted);
    }

    @media (max-width: 640px) {
      .nav-links { display: none; }
      .type-row { grid-template-columns: 1fr; gap: 6px; }
      .polarity-note { margin-left: 0; }
    }
  </style>
</head>
<body>
  <header class="specimen-nav">
    <div class="nav-brand">
      <span class="nav-dot"></span>
      <span>${esc(brand.displayName)}</span>
    </div>
    <nav class="nav-links" aria-label="Preview sections">
      <a href="#colors">Colors</a>
      <a href="#typography">Typography</a>
      <a href="#components">Components</a>
      <a href="#tokens">Scale</a>
    </nav>
    <div class="nav-actions">
      <button type="button" class="btn btn-ghost btn-sm">Docs</button>
      <button type="button" class="btn btn-primary btn-sm">Get Started</button>
    </div>
  </header>

  <main class="container">
    <section class="hero">
      <div class="eyebrow">
        <span class="eyebrow-accent"></span>
        <span>${esc(brand.category)} · ${esc(brand.version)}</span>
      </div>
      <h1>${esc(brand.displayName)} Design Language</h1>
      <p class="lead">${esc(brand.description || brand.tagline || `Live visual specimen generated from ${brand.displayName}'s DESIGN.md tokens.`)}</p>
      <div class="hero-cta-row">
        <button type="button" class="btn btn-primary">Primary Action</button>
        <button type="button" class="btn btn-secondary">Secondary Action</button>
        <button type="button" class="btn btn-ghost">Outline Button</button>
        <span class="polarity-note">${t.isNative ? `Native ${t.mode} canvas` : `Simulated ${t.mode} (native: ${brand.nativePolarity})`}</span>
      </div>
    </section>

    <section class="block" id="colors">
      <div class="section-head">
        <h2>Color Palette</h2>
        <span>${colorEntries.length} extracted tokens · click any swatch to copy hex</span>
      </div>
      <div class="swatch-grid">
        ${colorEntries
          .map(
            ([name, hex]) => `
        <button type="button" class="swatch" data-hex="${esc(hex)}" title="Copy ${esc(hex)}">
          <div class="swatch-chip" style="background:${esc(hex)}">
            <span class="swatch-copied">Copied</span>
          </div>
          <div class="swatch-meta">
            <div class="swatch-name">${esc(name)}</div>
            <div class="swatch-hex">${esc(hex)}</div>
          </div>
        </button>`
          )
          .join('')}
      </div>
    </section>

    <section class="block" id="typography">
      <div class="section-head">
        <h2>Typography Hierarchy</h2>
        <span>${esc(brand.fonts.display.split(',')[0])} · ${esc(brand.fonts.mono.split(',')[0])}</span>
      </div>
      <div class="type-list">
        ${typoEntries
          .map(([role, spec]) => {
            const rawSize = parseFloat(spec.fontSize) || 16;
            const cappedSize = Math.min(Math.max(rawSize, 11), 54);
            const fam = buildFontStack(spec.fontFamily, /mono/i.test(role) ? 'mono' : 'sans');
            return `
        <div class="type-row">
          <div class="type-meta">
            <strong>${esc(role)}</strong>
            ${esc(spec.fontSize || '16px')} / ${esc(spec.fontWeight || '400')} · ${esc(spec.letterSpacing || '0')}
          </div>
          <div class="type-sample" style="font-family:${fam};font-size:${cappedSize}px;font-weight:${esc(spec.fontWeight || '400')};letter-spacing:${esc(spec.letterSpacing || '0')};line-height:1.18;">
            ${esc(brand.displayName)} — The quick brown fox jumps over 0123456789
          </div>
        </div>`;
          })
          .join('')}
      </div>
    </section>

    <section class="block" id="components">
      <div class="section-head">
        <h2>Interactive Components</h2>
        <span>Radius ${esc(t.buttonRadius)} buttons · ${esc(t.cardRadius)} cards</span>
      </div>
      <div class="comp-grid">
        <div class="card">
          <span class="card-label">Actions &amp; Controls</span>
          <div class="btn-row">
            <button type="button" class="btn btn-primary">Deploy Now</button>
            <button type="button" class="btn btn-secondary">Preview</button>
            <button type="button" class="btn btn-ghost">Cancel</button>
          </div>
          <div class="badge-row">
            <span class="badge badge-accent">● Active Token</span>
            <span class="badge">v${esc(brand.version.replace(/[^0-9.a-z]/gi, '') || '1.0')}</span>
            <span class="badge">${esc(brand.nativePolarity)}-first</span>
          </div>
        </div>

        <div class="card">
          <span class="card-label">Form Input &amp; Focus Ring</span>
          <input class="input-demo" type="text" value="design-system@acme.dev" aria-label="Sample email input" />
          <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;">
            <span style="font-size:12.5px;color:var(--ink-muted)">Click input to inspect focus ring</span>
            <button type="button" class="btn btn-primary btn-sm">Subscribe</button>
          </div>
        </div>

        <div class="card">
          <span class="card-label">Metric Card Surface</span>
          <div class="kpi-value">99.98%</div>
          <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;">
            <span style="font-size:13px;color:var(--ink-muted)">Visual token consistency</span>
            <span class="kpi-delta">+14.2%</span>
          </div>
        </div>
      </div>
    </section>

    ${
      roundedEntries.length || spacingEntries.length
        ? `<section class="block" id="tokens">
      <div class="section-head">
        <h2>Border Radius &amp; Spacing</h2>
        <span>Extracted geometric scale</span>
      </div>
      <div class="scale-row">
        ${roundedEntries
          .map(
            ([name, val]) => `
        <div class="radius-chip">
          <div class="radius-box" style="border-radius:${esc(val)}"></div>
          <div class="scale-caption"><strong>${esc(name)}</strong><br>${esc(val)}</div>
        </div>`
          )
          .join('')}
      </div>
    </section>`
        : ''
    }

    ${
      brand.highlights?.characteristics?.length
        ? `<section class="block">
      <div class="section-head">
        <h2>Key Characteristics</h2>
        <span>From DESIGN.md</span>
      </div>
      <div class="notes-grid">
        ${brand.highlights.characteristics
          .map((item) => `<div class="note-item">${esc(item.replace(/\*\*/g, ''))}</div>`)
          .join('')}
      </div>
    </section>`
        : ''
    }
  </main>

  <script>
    document.querySelectorAll('.swatch').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const hex = btn.dataset.hex;
        try {
          await navigator.clipboard.writeText(hex);
          btn.classList.add('copied');
          setTimeout(() => btn.classList.remove('copied'), 1100);
        } catch {}
      });
    });
  </script>
</body>
</html>`;
}
