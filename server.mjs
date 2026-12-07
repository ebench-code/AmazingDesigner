import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseDesignMd, parseReadmeCatalog, prettySlug } from './lib/parser.mjs';
import { renderLivePreviewHtml } from './lib/preview-renderer.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PORT = Number(process.env.PORT || 4173);
const HOST = process.env.HOST || '127.0.0.1';

const SOURCES = [
  { id: 'custom', label: 'Custom', dir: path.join(__dirname, 'design-md') },
  { id: 'awesome', label: 'awesome-design-md', dir: path.join(__dirname, 'awesome-design-md', 'design-md') },
];

const PUBLIC_DIR = path.join(__dirname, 'public');
const README_PATH = path.join(__dirname, 'awesome-design-md', 'README.md');

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.md': 'text/markdown; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.gif': 'image/gif',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
  '.woff': 'font/woff',
  '.ttf': 'font/ttf',
};

let brandCache = null;

function scanBrands() {
  const readmeCatalog = parseReadmeCatalog(README_PATH);
  const brands = [];

  for (const source of SOURCES) {
    if (!fs.existsSync(source.dir)) continue;

    let entries;
    try {
      entries = fs.readdirSync(source.dir, { withFileTypes: true });
    } catch {
      continue;
    }

    for (const entry of entries) {
      if (!entry.isDirectory() || entry.name.startsWith('.')) continue;

      const folderPath = path.join(source.dir, entry.name);
      const designMdPath = path.join(folderPath, 'DESIGN.md');
      if (!fs.existsSync(designMdPath)) continue;

      const previewHtmlPath = path.join(folderPath, 'preview.html');
      const previewDarkHtmlPath = path.join(folderPath, 'preview-dark.html');
      const hasPreviewHtml = fs.existsSync(previewHtmlPath);
      const hasPreviewDarkHtml = fs.existsSync(previewDarkHtmlPath);

      const markdown = fs.readFileSync(designMdPath, 'utf8');
      const parsed = parseDesignMd(markdown, entry.name);
      const catalogInfo = readmeCatalog.get(entry.name.toLowerCase());

      const displayName = catalogInfo?.displayName || prettySlug(entry.name);
      const category = source.id === 'custom' ? 'Custom' : (catalogInfo?.category || 'Uncategorized');
      const tagline = catalogInfo?.tagline || parsed.description.slice(0, 140);
      const getdesignUrl = catalogInfo?.getdesignUrl || null;

      brands.push({
        id: `${source.id}:${entry.name}`,
        source: source.id,
        sourceLabel: source.label,
        slug: entry.name,
        displayName,
        category,
        tagline,
        getdesignUrl,
        folderPath,
        designMdPath,
        hasPreviewHtml,
        hasPreviewDarkHtml,
        version: parsed.version,
        description: parsed.description,
        nativePolarity: parsed.nativePolarity,
        swatches: parsed.swatches,
        tokens: parsed.tokens,
        colors: parsed.colors,
        typography: parsed.typography,
        fonts: parsed.fonts,
        rounded: parsed.rounded,
        spacing: parsed.spacing,
        components: parsed.components,
        highlights: parsed.highlights,
        lineCount: parsed.lineCount,
      });
    }
  }

  brands.sort((a, b) => {
    if (a.source !== b.source) return a.source === 'custom' ? -1 : 1;
    return a.displayName.localeCompare(b.displayName, undefined, { sensitivity: 'base' });
  });

  const byId = new Map(brands.map((b) => [b.id, b]));
  const categories = [...new Set(brands.map((b) => b.category))];

  brandCache = { brands, byId, categories, scannedAt: Date.now() };
  return brandCache;
}

function getCatalog() {
  if (!brandCache) return scanBrands();
  return brandCache;
}

function sendJson(res, status, data) {
  const body = JSON.stringify(data);
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
  });
  res.end(body);
}

function sendText(res, status, text, contentType = 'text/plain; charset=utf-8') {
  res.writeHead(status, {
    'Content-Type': contentType,
    'Cache-Control': 'no-store',
  });
  res.end(text);
}

function readJsonBody(req) {
  return new Promise((resolve, reject) => {
    let raw = '';
    req.on('data', (chunk) => {
      raw += chunk;
      if (raw.length > 1_000_000) {
        reject(new Error('Payload too large'));
        req.destroy();
      }
    });
    req.on('end', () => {
      try {
        resolve(raw ? JSON.parse(raw) : {});
      } catch {
        reject(new Error('Invalid JSON body'));
      }
    });
    req.on('error', reject);
  });
}

function isPathInside(parentDir, targetPath) {
  const rel = path.relative(path.resolve(parentDir), path.resolve(targetPath));
  return rel !== '' && !rel.startsWith('..') && !path.isAbsolute(rel);
}

function serveStaticFile(res, rootDir, relPath) {
  const safePath = path.resolve(rootDir, relPath);
  if (safePath !== path.resolve(rootDir) && !isPathInside(rootDir, safePath)) {
    sendText(res, 403, 'Forbidden');
    return;
  }
  if (!fs.existsSync(safePath) || !fs.statSync(safePath).isFile()) {
    sendText(res, 404, 'Not found');
    return;
  }
  const ext = path.extname(safePath).toLowerCase();
  const mime = MIME_TYPES[ext] || 'application/octet-stream';
  res.writeHead(200, {
    'Content-Type': mime,
    'Cache-Control': 'no-cache',
  });
  fs.createReadStream(safePath).pipe(res);
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url || '/', `http://${req.headers.host || 'localhost'}`);
  const pathname = decodeURIComponent(url.pathname);

  // API: list brands
  if (req.method === 'GET' && pathname === '/api/brands') {
    const { brands, categories, scannedAt } = getCatalog();
    const summary = brands.map((b) => ({
      id: b.id,
      source: b.source,
      sourceLabel: b.sourceLabel,
      slug: b.slug,
      displayName: b.displayName,
      category: b.category,
      tagline: b.tagline,
      getdesignUrl: b.getdesignUrl,
      hasPreviewHtml: b.hasPreviewHtml,
      hasPreviewDarkHtml: b.hasPreviewDarkHtml,
      version: b.version,
      description: b.description,
      nativePolarity: b.nativePolarity,
      swatches: b.swatches,
      tokens: b.tokens,
      fonts: b.fonts,
      colorCount: Object.keys(b.colors).length,
      typeCount: Object.keys(b.typography).length,
      lineCount: b.lineCount,
    }));
    return sendJson(res, 200, {
      total: summary.length,
      categories,
      scannedAt,
      workspaceDir: __dirname,
      brands: summary,
    });
  }

  // API: rescan folders
  if (req.method === 'POST' && pathname === '/api/refresh') {
    const { brands, categories, scannedAt } = scanBrands();
    return sendJson(res, 200, { ok: true, total: brands.length, categories, scannedAt });
  }

  // API: raw DESIGN.md
  const designMdMatch = pathname.match(/^\/api\/brands\/([^/]+)\/([^/]+)\/design-md$/);
  if (req.method === 'GET' && designMdMatch) {
    const [, source, slug] = designMdMatch;
    const brand = getCatalog().byId.get(`${source}:${slug}`);
    if (!brand) return sendText(res, 404, 'Brand not found');
    const raw = fs.readFileSync(brand.designMdPath, 'utf8');
    return sendText(res, 200, raw, 'text/markdown; charset=utf-8');
  }

  // API: copy DESIGN.md into another local project folder
  if (req.method === 'POST' && pathname === '/api/copy-to-folder') {
    try {
      const body = await readJsonBody(req);
      const { brandId, targetDir, filename = 'DESIGN.md', overwrite = false } = body;
      const brand = getCatalog().byId.get(brandId);
      if (!brand) return sendJson(res, 404, { error: 'Brand not found.' });
      if (!targetDir || typeof targetDir !== 'string') {
        return sendJson(res, 400, { error: 'Please provide a target folder path.' });
      }

      const expandedDir = targetDir.trim().startsWith('~')
        ? path.join(os.homedir(), targetDir.trim().slice(1))
        : targetDir.trim();
      const resolvedDir = path.resolve(expandedDir);

      if (!fs.existsSync(resolvedDir) || !fs.statSync(resolvedDir).isDirectory()) {
        return sendJson(res, 400, { error: `Folder does not exist: ${resolvedDir}` });
      }

      const safeFilename = path.basename(String(filename || 'DESIGN.md').trim()) || 'DESIGN.md';
      const destPath = path.join(resolvedDir, safeFilename);

      if (fs.existsSync(destPath) && !overwrite) {
        return sendJson(res, 409, {
          exists: true,
          destPath,
          error: `${safeFilename} already exists in ${resolvedDir}. Confirm to overwrite.`,
        });
      }

      fs.copyFileSync(brand.designMdPath, destPath);
      return sendJson(res, 200, { ok: true, destPath, brand: brand.displayName });
    } catch (err) {
      return sendJson(res, 500, { error: err.message || 'Failed to copy file.' });
    }
  }

  // Static preview.html / preview-dark.html from a brand folder
  const staticPrevMatch = pathname.match(/^\/static-preview\/([^/]+)\/([^/]+)\/(.+)$/);
  if (req.method === 'GET' && staticPrevMatch) {
    const [, source, slug, fileRel] = staticPrevMatch;
    const brand = getCatalog().byId.get(`${source}:${slug}`);
    if (!brand) return sendText(res, 404, 'Brand not found');
    return serveStaticFile(res, brand.folderPath, fileRel);
  }

  // Synthesized live HTML preview from DESIGN.md tokens
  const livePrevMatch = pathname.match(/^\/live-preview\/([^/]+)\/([^/]+)$/);
  if (req.method === 'GET' && livePrevMatch) {
    const [, source, slug] = livePrevMatch;
    const brand = getCatalog().byId.get(`${source}:${slug}`);
    if (!brand) return sendText(res, 404, 'Brand not found');
    const mode = url.searchParams.get('theme') || brand.nativePolarity;
    const html = renderLivePreviewHtml(brand, mode);
    return sendText(res, 200, html, 'text/html; charset=utf-8');
  }

  // Serve UI static assets
  if (req.method === 'GET') {
    const rel = pathname === '/' ? 'index.html' : pathname.replace(/^\/+/, '');
    return serveStaticFile(res, PUBLIC_DIR, rel);
  }

  sendText(res, 405, 'Method Not Allowed');
});

server.listen(PORT, HOST, () => {
  const { brands } = getCatalog();
  console.log(`\n  AmazingDesigner — Local DESIGN.md Picker`);
  console.log(`  URL:    http://${HOST}:${PORT}`);
  console.log(`  Brands: ${brands.length} loaded from design-md/ & awesome-design-md/design-md/`);
  if (brands.length === 0) {
    console.log(`  Tip:    Run "npm run setup" to clone VoltAgent/awesome-design-md.`);
  }
  console.log('');
});
