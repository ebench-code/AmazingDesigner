import fs from 'node:fs';
import path from 'node:path';

/**
 * Compute relative luminance (0..1) of a hex color.
 */
export function hexLuminance(hex) {
  const rgb = parseHex(hex);
  if (!rgb) return null;
  const toLinear = (c) => {
    const s = c / 255;
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  };
  return 0.2126 * toLinear(rgb.r) + 0.7152 * toLinear(rgb.g) + 0.0722 * toLinear(rgb.b);
}

export function parseHex(val) {
  if (typeof val !== 'string') return null;
  const m = val.trim().match(/^#([0-9a-fA-F]{3}|[0-9a-fA-F]{6}|[0-9a-fA-F]{8})$/);
  if (!m) return null;
  let h = m[1];
  if (h.length === 3) {
    h = h[0] + h[0] + h[1] + h[1] + h[2] + h[2];
  }
  return {
    r: parseInt(h.slice(0, 2), 16),
    g: parseInt(h.slice(2, 4), 16),
    b: parseInt(h.slice(4, 6), 16),
  };
}

export function contrastRatio(hex1, hex2) {
  const l1 = hexLuminance(hex1);
  const l2 = hexLuminance(hex2);
  if (l1 === null || l2 === null) return 1;
  const hi = Math.max(l1, l2);
  const lo = Math.min(l1, l2);
  return (hi + 0.05) / (lo + 0.05);
}

export function pickReadableText(bgHex, lightCandidate = '#ffffff', darkCandidate = '#111111') {
  const cLight = contrastRatio(bgHex, lightCandidate);
  const cDark = contrastRatio(bgHex, darkCandidate);
  return cLight >= cDark ? lightCandidate : darkCandidate;
}

export function normalizeHex(val) {
  const rgb = parseHex(val);
  if (!rgb) return null;
  const toHex = (n) => n.toString(16).padStart(2, '0');
  return `#${toHex(rgb.r)}${toHex(rgb.g)}${toHex(rgb.b)}`;
}

export function mixHex(hexA, hexB, weightB = 0.5) {
  const a = parseHex(hexA);
  const b = parseHex(hexB);
  if (!a || !b) return hexA || hexB || '#888888';
  const r = Math.round(a.r * (1 - weightB) + b.r * weightB);
  const g = Math.round(a.g * (1 - weightB) + b.g * weightB);
  const bl = Math.round(a.b * (1 - weightB) + b.b * weightB);
  const toHex = (n) => Math.max(0, Math.min(255, n)).toString(16).padStart(2, '0');
  return `#${toHex(r)}${toHex(g)}${toHex(bl)}`;
}

function unquote(str) {
  const s = str.trim();
  if ((s.startsWith('"') && s.endsWith('"')) || (s.startsWith("'") && s.endsWith("'"))) {
    return s.slice(1, -1).replace(/\\"/g, '"').replace(/\\'/g, "'");
  }
  return s;
}

/**
 * Lightweight parser for the YAML frontmatter structure used in DESIGN.md files.
 * Supports top-level scalars, 1-level maps (colors, rounded, spacing), and 2-level maps (typography, components).
 */
function parseFrontmatterYaml(yamlText) {
  const result = {
    meta: {},
    colors: {},
    typography: {},
    rounded: {},
    spacing: {},
    components: {},
  };

  const lines = yamlText.split(/\r?\n/);
  let currentSection = null;
  let currentSubKey = null;

  for (const rawLine of lines) {
    if (!rawLine.trim() || rawLine.trim().startsWith('#')) continue;

    const indent = rawLine.match(/^(\s*)/)[1].length;
    const trimmed = rawLine.trim();

    if (indent === 0) {
      const m = trimmed.match(/^([a-zA-Z0-9_-]+):\s*(.*)$/);
      if (!m) continue;
      const [, key, rest] = m;
      currentSubKey = null;
      if (['colors', 'typography', 'rounded', 'spacing', 'components'].includes(key)) {
        currentSection = key;
      } else {
        currentSection = null;
        result.meta[key] = unquote(rest);
      }
      continue;
    }

    if (!currentSection) continue;

    if (indent <= 2) {
      const m = trimmed.match(/^([a-zA-Z0-9_.-]+):\s*(.*)$/);
      if (!m) continue;
      const [, key, rest] = m;
      if (currentSection === 'typography' || currentSection === 'components') {
        currentSubKey = key;
        result[currentSection][key] = {};
        if (rest) {
          result[currentSection][key]._value = unquote(rest);
        }
      } else {
        result[currentSection][key] = unquote(rest);
      }
      continue;
    }

    if (indent >= 3 && currentSubKey && (currentSection === 'typography' || currentSection === 'components')) {
      const m = trimmed.match(/^([a-zA-Z0-9_.-]+):\s*(.*)$/);
      if (!m) continue;
      const [, key, rest] = m;
      result[currentSection][currentSubKey][key] = unquote(rest);
    }
  }

  return result;
}

/**
 * Fallback extractor for Stitch-style markdown DESIGN.md files without YAML frontmatter.
 */
function parseMarkdownFallback(markdown) {
  const colors = {};
  const typography = {};
  const rounded = {};
  const spacing = {};
  const components = {};

  // Extract title & intro paragraph
  const titleMatch = markdown.match(/^#\s+(.+)/m);
  const title = titleMatch ? titleMatch[1].trim() : '';

  const introMatch = markdown.match(/##\s+1\.\s+[^\n]+\n+([^\n#]+)/);
  const description = introMatch ? introMatch[1].trim() : '';

  // Extract named colors from bullet lines like: - **Cream** (`#f7f4ed`): Page background...
  const colorBulletRegex = /^[-*]\s+\*\*([^*]+)\*\*\s*\(`?(#[0-9a-fA-F]{3,8})`?[^)]*\)\s*:?\s*(.*)$/gm;
  let match;
  while ((match = colorBulletRegex.exec(markdown)) !== null) {
    const rawName = match[1].trim();
    const hex = normalizeHex(match[2]);
    const note = (match[3] || '').trim();
    if (!hex) continue;
    const key = rawName.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
    if (key && !colors[key]) {
      colors[key] = hex;
    }
    // Map semantic hints from notes
    const lowerNote = `${rawName} ${note}`.toLowerCase();
    if (!colors.canvas && /(page background|canvas|primary background|main background)/.test(lowerNote)) {
      colors.canvas = hex;
    }
    if (!colors.ink && /(primary text|headings|main text|body text)/.test(lowerNote)) {
      colors.ink = hex;
    }
    if (!colors.primary && /(brand|accent|primary cta|action|signature|highlight)/.test(lowerNote)) {
      colors.primary = hex;
    }
    if (!colors.hairline && /(border|divider|hairline|outline)/.test(lowerNote)) {
      colors.hairline = hex;
    }
    if (!colors['surface-card'] && /(card surface|card background|elevated|surface)/.test(lowerNote)) {
      colors['surface-card'] = hex;
    }
    if (!colors['ink-muted'] && /(muted|secondary text|caption|subtle)/.test(lowerNote)) {
      colors['ink-muted'] = hex;
    }
  }

  // Fallback hex scan if few named bullets matched
  if (Object.keys(colors).length < 3) {
    const hexes = [...new Set((markdown.match(/#[0-9a-fA-F]{6}\b/g) || []).map((h) => h.toLowerCase()))];
    hexes.slice(0, 12).forEach((hex, idx) => {
      colors[`swatch-${idx + 1}`] = hex;
    });
  }

  // Extract typography table rows: | Role | Font | Size | Weight | Line Height | Letter Spacing | ...
  const tableRowRegex = /^\|\s*([^|]+)\|\s*([^|]+)\|\s*(\d+(?:\.\d+)?px[^|]*)\|\s*(\d{3}[^|]*)\|\s*([^|]+)\|\s*([^|]+)\|/gm;
  while ((match = tableRowRegex.exec(markdown)) !== null) {
    const role = match[1].trim();
    if (/^role$/i.test(role) || /^-+$/.test(role)) continue;
    const key = role.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
    const sizeMatch = match[3].match(/(\d+(?:\.\d+)?px)/);
    const weightMatch = match[4].match(/(\d{3})/);
    const lhMatch = match[5].match(/(\d+(?:\.\d+)?(?:px)?)/);
    const lsRaw = match[6].trim();
    typography[key] = {
      fontFamily: match[2].trim().replace(/`/g, ''),
      fontSize: sizeMatch ? sizeMatch[1] : '16px',
      fontWeight: weightMatch ? weightMatch[1] : '400',
      lineHeight: lhMatch ? lhMatch[1] : '1.4',
      letterSpacing: lsRaw === 'normal' || lsRaw === '—' || lsRaw === '-' ? '0' : lsRaw.split(/\s+/)[0],
    };
  }

  // Extract primary font family from prose if table missing
  if (Object.keys(typography).length === 0) {
    const fontMatch = markdown.match(/\*\*Primary\*\*:\s*`?([^`\n,]+)`?/i);
    const fam = fontMatch ? fontMatch[1].trim() : 'system-ui, sans-serif';
    typography['display'] = { fontFamily: fam, fontSize: '48px', fontWeight: '700', lineHeight: '1.08', letterSpacing: '-0.02em' };
    typography['heading'] = { fontFamily: fam, fontSize: '28px', fontWeight: '600', lineHeight: '1.2', letterSpacing: '-0.01em' };
    typography['body'] = { fontFamily: fam, fontSize: '16px', fontWeight: '400', lineHeight: '1.5', letterSpacing: '0' };
    typography['caption'] = { fontFamily: fam, fontSize: '13px', fontWeight: '400', lineHeight: '1.4', letterSpacing: '0' };
  }

  // Extract radii mentions
  const radiusMatches = [...markdown.matchAll(/(?:radius|rounded)[^0-9\n]{0,16}(\d+px)/gi)].map((m) => parseInt(m[1], 10));
  const uniqueRadii = [...new Set(radiusMatches)].sort((a, b) => a - b);
  if (uniqueRadii.length > 0) {
    rounded.sm = `${uniqueRadii[0]}px`;
    rounded.md = `${uniqueRadii[Math.min(1, uniqueRadii.length - 1)]}px`;
    rounded.lg = `${uniqueRadii[Math.min(2, uniqueRadii.length - 1)]}px`;
    rounded.full = '9999px';
  } else {
    rounded.sm = '6px';
    rounded.md = '10px';
    rounded.lg = '16px';
    rounded.full = '9999px';
  }

  return {
    meta: { name: title, description },
    colors,
    typography,
    rounded,
    spacing,
    components,
  };
}

function findColor(colors, candidates) {
  for (const key of candidates) {
    if (colors[key] && parseHex(colors[key])) {
      return normalizeHex(colors[key]);
    }
  }
  // partial key match
  const entries = Object.entries(colors).filter(([, v]) => parseHex(v));
  for (const cand of candidates) {
    const found = entries.find(([k]) => k.toLowerCase().includes(cand));
    if (found) return normalizeHex(found[1]);
  }
  return null;
}

/**
 * Extract clean bullet sections (e.g. Key Characteristics, Do's/Don'ts) from markdown body.
 */
function extractMarkdownHighlights(body) {
  const bullets = [];
  const keyCharMatch = body.match(/\*\*Key Characteristics:\*\*\s*\n((?:[-*]\s+.+\n?)+)/i);
  if (keyCharMatch) {
    for (const line of keyCharMatch[1].split('\n')) {
      const m = line.match(/^[-*]\s+(.+)/);
      if (m) bullets.push(m[1].trim());
    }
  }

  const dos = [];
  const donts = [];
  const dosMatch = body.match(/###\s*Do'?s?\s*\n((?:[-*]\s+.+\n?)+)/i);
  if (dosMatch) {
    for (const line of dosMatch[1].split('\n')) {
      const m = line.match(/^[-*]\s+(.+)/);
      if (m) dos.push(m[1].trim());
    }
  }
  const dontsMatch = body.match(/###\s*Don'?t'?s?\s*\n((?:[-*]\s+.+\n?)+)/i);
  if (dontsMatch) {
    for (const line of dontsMatch[1].split('\n')) {
      const m = line.match(/^[-*]\s+(.+)/);
      if (m) donts.push(m[1].trim());
    }
  }

  return {
    characteristics: bullets.slice(0, 6),
    dos: dos.slice(0, 4),
    donts: donts.slice(0, 4),
  };
}

/**
 * Parse any DESIGN.md file into normalized, render-ready design tokens.
 */
export function parseDesignMd(markdown, slug) {
  let parsed;
  let body = markdown;

  if (markdown.startsWith('---\n') || markdown.startsWith('---\r\n')) {
    const endIdx = markdown.indexOf('\n---', 3);
    if (endIdx !== -1) {
      const fm = markdown.slice(4, endIdx);
      body = markdown.slice(endIdx + 4).trim();
      parsed = parseFrontmatterYaml(fm);
    }
  }
  if (!parsed) {
    parsed = parseMarkdownFallback(markdown);
  }

  // Clean colors map (only valid hex colors for swatches)
  const hexColors = {};
  for (const [k, v] of Object.entries(parsed.colors || {})) {
    const h = normalizeHex(v);
    if (h) hexColors[k] = h;
  }

  const allHexes = Object.values(hexColors);
  const byLum = [...new Set(allHexes)]
    .map((hex) => ({ hex, lum: hexLuminance(hex) ?? 0.5 }))
    .sort((a, b) => a.lum - b.lum);

  // Resolve primary roles
  let canvas = findColor(hexColors, ['canvas', 'background', 'bg', 'surface-canvas', 'page', 'paper', 'cream']);
  if (!canvas && byLum.length > 0) {
    // Check description for dark-mode clues
    const desc = `${parsed.meta.description || ''} ${body.slice(0, 600)}`.toLowerCase();
    const hintsDark = /\b(dark-first|dark theme|dark canvas|void-black|true black|near-black canvas|cinema-black|midnight|obsidian|dark interface|dark dashboard)\b/.test(desc);
    canvas = hintsDark ? byLum[0].hex : byLum[byLum.length - 1].hex;
  }
  canvas = canvas || '#ffffff';

  const canvasLum = hexLuminance(canvas) ?? 0.9;
  const nativePolarity = canvasLum < 0.35 ? 'dark' : 'light';

  let ink = findColor(hexColors, ['ink', 'text', 'foreground', 'charcoal', 'on-surface']);
  if (!ink || contrastRatio(canvas, ink) < 3.0) {
    ink = nativePolarity === 'dark'
      ? (findColor(hexColors, ['on-dark', 'white', 'off-white', 'ivory']) || '#f5f5f5')
      : (findColor(hexColors, ['ink', 'ink-deep', 'charcoal', 'black']) || '#141414');
    if (contrastRatio(canvas, ink) < 3.5) {
      ink = nativePolarity === 'dark' ? '#f4f4f5' : '#141414';
    }
  }

  let primary = findColor(hexColors, ['primary', 'brand', 'accent', 'cta', 'action']);
  if (!primary) {
    // Pick most saturated non-canvas color
    primary = pickMostSaturated(allHexes, canvas) || (nativePolarity === 'dark' ? '#ffffff' : '#111111');
  }

  let onPrimary = findColor(hexColors, ['on-primary', 'button-text']);
  if (!onPrimary || contrastRatio(primary, onPrimary) < 3.0) {
    onPrimary = pickReadableText(primary, '#ffffff', '#111111');
  }

  let surface = findColor(hexColors, ['surface-card', 'surface-soft', 'surface', 'canvas-soft', 'surface-strong', 'card']);
  if (!surface || surface === canvas) {
    surface = nativePolarity === 'dark'
      ? mixHex(canvas, '#ffffff', 0.06)
      : mixHex(canvas, '#000000', 0.035);
  }
  // Make sure surface isn't the opposite polarity of canvas unless intentionally subtle
  const surfaceLum = hexLuminance(surface) ?? canvasLum;
  if (Math.abs(surfaceLum - canvasLum) > 0.45) {
    surface = nativePolarity === 'dark'
      ? mixHex(canvas, '#ffffff', 0.07)
      : mixHex(canvas, '#000000', 0.035);
  }

  let hairline = findColor(hexColors, ['hairline', 'hairline-soft', 'border', 'divider', 'hairline-strong']);
  if (!hairline || contrastRatio(canvas, hairline) > 6) {
    hairline = nativePolarity === 'dark'
      ? mixHex(canvas, '#ffffff', 0.14)
      : mixHex(canvas, '#000000', 0.11);
  }

  let inkMuted = findColor(hexColors, ['ink-muted', 'ink-secondary', 'muted', 'mute', 'ink-subtle', 'ink-soft', 'body']);
  if (!inkMuted || contrastRatio(canvas, inkMuted) < 2.6 || inkMuted === ink) {
    inkMuted = mixHex(ink, canvas, 0.36);
  }

  // Build 4-swatch preview strip for sidebar (canvas, surface, primary, ink / accent)
  const swatches = [];
  const pushUnique = (hex) => {
    if (hex && !swatches.includes(hex)) swatches.push(hex);
  };
  pushUnique(canvas);
  pushUnique(primary);
  const accent2 = pickMostSaturated(allHexes.filter((h) => h !== primary && h !== canvas && h !== ink), canvas);
  if (accent2) pushUnique(accent2);
  pushUnique(ink);
  if (swatches.length < 3) pushUnique(surface);

  // Extract primary fonts
  const typoEntries = Object.entries(parsed.typography || {});
  const displayTypo = findTypography(typoEntries, ['display', 'hero', 'heading-xl', 'h1', 'title']);
  const headingTypo = findTypography(typoEntries, ['heading-lg', 'heading-md', 'heading', 'h2', 'section', 'title']);
  const bodyTypo = findTypography(typoEntries, ['body', 'paragraph', 'text', 'default']);
  const monoTypo = findTypography(typoEntries, ['mono', 'code', 'label-mono', 'tabular']);

  // Extract button radius from components or rounded scale
  const buttonRadius = resolveButtonRadius(parsed.components, parsed.rounded);
  const cardRadius = resolveCardRadius(parsed.components, parsed.rounded);

  const highlights = extractMarkdownHighlights(body);

  return {
    slug,
    version: parsed.meta.version || 'DESIGN.md',
    title: parsed.meta.name || slug,
    description: parsed.meta.description || '',
    nativePolarity,
    tokens: {
      canvas,
      surface,
      ink,
      inkMuted,
      primary,
      onPrimary,
      hairline,
      accentSecondary: accent2 || primary,
      buttonRadius,
      cardRadius,
    },
    swatches: swatches.slice(0, 4),
    colors: hexColors,
    typography: parsed.typography || {},
    fonts: {
      display: displayTypo?.fontFamily || bodyTypo?.fontFamily || 'system-ui, -apple-system, sans-serif',
      heading: headingTypo?.fontFamily || displayTypo?.fontFamily || 'system-ui, -apple-system, sans-serif',
      body: bodyTypo?.fontFamily || displayTypo?.fontFamily || 'system-ui, -apple-system, sans-serif',
      mono: monoTypo?.fontFamily || "'JetBrains Mono', ui-monospace, SFMono-Regular, monospace",
    },
    rounded: parsed.rounded || {},
    spacing: parsed.spacing || {},
    components: parsed.components || {},
    highlights,
    lineCount: markdown.split(/\r?\n/).length,
  };
}

function colorSaturation(hex) {
  const rgb = parseHex(hex);
  if (!rgb) return 0;
  const max = Math.max(rgb.r, rgb.g, rgb.b) / 255;
  const min = Math.min(rgb.r, rgb.g, rgb.b) / 255;
  if (max === 0) return 0;
  return (max - min) / max;
}

function pickMostSaturated(hexes, excludeHex) {
  let best = null;
  let bestScore = 0.18;
  for (const hex of hexes) {
    if (hex === excludeHex) continue;
    const sat = colorSaturation(hex);
    if (sat > bestScore) {
      bestScore = sat;
      best = hex;
    }
  }
  return best;
}

function findTypography(entries, patterns) {
  for (const pat of patterns) {
    const found = entries.find(([k]) => k.toLowerCase().includes(pat));
    if (found) return found[1];
  }
  return entries[0]?.[1] || null;
}

function resolveRef(val, map) {
  if (typeof val !== 'string') return null;
  const m = val.match(/^\{[a-z]+\.([^}]+)\}$/);
  if (m && map && map[m[1]]) return map[m[1]];
  if (/^\d+(?:\.\d+)?px$/.test(val.trim())) return val.trim();
  return null;
}

function resolveButtonRadius(components = {}, rounded = {}) {
  for (const [k, comp] of Object.entries(components)) {
    if (/button|btn|cta/i.test(k) && comp.rounded) {
      const r = resolveRef(comp.rounded, rounded);
      if (r) return r;
    }
  }
  return rounded.md || rounded.sm || rounded.full || '8px';
}

function resolveCardRadius(components = {}, rounded = {}) {
  for (const [k, comp] of Object.entries(components)) {
    if (/card|panel|tile|box/i.test(k) && comp.rounded) {
      const r = resolveRef(comp.rounded, rounded);
      if (r) return r;
    }
  }
  return rounded.lg || rounded.xl || rounded.md || '12px';
}

/**
 * Parse awesome-design-md/README.md to map folder slug -> { displayName, category, tagline, getdesignUrl }.
 */
export function parseReadmeCatalog(readmePath) {
  const catalog = new Map();
  if (!fs.existsSync(readmePath)) return catalog;

  const content = fs.readFileSync(readmePath, 'utf8');
  const lines = content.split(/\r?\n/);
  let currentCategory = 'General';

  for (const line of lines) {
    const catMatch = line.match(/^###\s+(.+)/);
    if (catMatch) {
      const heading = catMatch[1].trim();
      if (!/how to use/i.test(heading)) {
        currentCategory = heading;
      }
      continue;
    }

    const itemMatch = line.match(/^-\s+\[\*\*([^*]+)\*\*\]\((https:\/\/getdesign\.md\/([^/)]+)\/design-md)\)\s*-\s*(.+)$/);
    if (itemMatch) {
      const [, displayName, url, slug, tagline] = itemMatch;
      catalog.set(slug.toLowerCase(), {
        displayName: displayName.trim(),
        category: currentCategory,
        tagline: tagline.trim(),
        getdesignUrl: url.trim(),
      });
    }
  }

  return catalog;
}

export function prettySlug(slug) {
  return slug
    .replace(/\.ai$|\.app$/i, (m) => m.toLowerCase())
    .split(/[-_]/)
    .map((w) => (w ? w[0].toUpperCase() + w.slice(1) : ''))
    .join(' ');
}
