// Feature-detect Popover API before loading polyfill
if (!Object.hasOwn(HTMLElement.prototype, 'popover')) {
  import('https://unpkg.com/@oddbird/popover-polyfill@latest/dist/popover.min.js').catch(() => {});
}

const state = {
  brands: [],
  filtered: [],
  categories: [],
  workspaceDir: '',
  selectedId: null,
  viewMode: 'preview', // 'preview' | 'split' | 'markdown' | 'compare'
  previewTheme: 'light', // 'light' | 'dark'
  viewport: 'desktop', // 'desktop' | 'tablet' | 'mobile'
  search: '',
  category: 'all',
  polarity: 'all',
  mdCache: new Map(),
  compare: {
    leftId: null,
    rightId: null,
    leftTheme: 'light',
    rightTheme: 'light',
    leftUserPicked: false,
  },
  pendingOverwrite: false,
};

const els = {
  sidebar: document.getElementById('sidebar'),
  sidebarToggle: document.getElementById('sidebar-toggle'),
  brandCount: document.getElementById('brand-count'),
  brandList: document.getElementById('brand-list'),
  searchInput: document.getElementById('search-input'),
  categorySelect: document.getElementById('category-select'),
  polarityBtns: document.querySelectorAll('[data-polarity]'),
  refreshBtn: document.getElementById('refresh-btn'),
  chromeThemeBtn: document.getElementById('chrome-theme-btn'),

  activeBrandName: document.getElementById('active-brand-name'),
  activeBrandCategory: document.getElementById('active-brand-category'),
  activeBrandTagline: document.getElementById('active-brand-tagline'),
  previewSourceBadge: document.getElementById('preview-source-badge'),

  viewBtns: document.querySelectorAll('[data-view]'),
  previewThemeGroup: document.getElementById('preview-theme-group'),
  previewThemeBtns: document.querySelectorAll('[data-preview-theme]'),
  viewportGroup: document.getElementById('viewport-group'),
  viewportBtns: document.querySelectorAll('[data-viewport]'),

  copyMdBtn: document.getElementById('copy-md-btn'),
  copyMdLabel: document.getElementById('copy-md-label'),
  copyFolderBtn: document.getElementById('copy-folder-btn'),

  singleStage: document.getElementById('single-stage'),
  previewPane: document.getElementById('preview-pane'),
  iframeStage: document.getElementById('iframe-stage'),
  previewIframe: document.getElementById('preview-iframe'),
  splitter: document.getElementById('splitter'),
  mdPane: document.getElementById('md-pane'),
  mdFileLabel: document.getElementById('md-file-label'),
  mdLineCount: document.getElementById('md-line-count'),
  mdCode: document.getElementById('md-code'),
  getdesignLink: document.getElementById('getdesign-link'),
  downloadMdBtn: document.getElementById('download-md-btn'),

  compareStage: document.getElementById('compare-stage'),
  compareLeftSelect: document.getElementById('compare-left-select'),
  compareRightSelect: document.getElementById('compare-right-select'),
  compareLeftSwatches: document.getElementById('compare-left-swatches'),
  compareRightSwatches: document.getElementById('compare-right-swatches'),
  compareLeftIframe: document.getElementById('compare-left-iframe'),
  compareRightIframe: document.getElementById('compare-right-iframe'),
  compareLeftCopy: document.getElementById('compare-left-copy'),
  compareRightCopy: document.getElementById('compare-right-copy'),
  compareThemeBtns: document.querySelectorAll('[data-compare-side]'),

  folderDialog: document.getElementById('folder-dialog'),
  folderForm: document.getElementById('folder-form'),
  folderDialogBrand: document.getElementById('folder-dialog-brand'),
  targetDirInput: document.getElementById('target-dir-input'),
  targetFilenameInput: document.getElementById('target-filename-input'),
  folderDialogStatus: document.getElementById('folder-dialog-status'),
  folderDialogClose: document.getElementById('folder-dialog-close'),
  folderCancelBtn: document.getElementById('folder-cancel-btn'),
  folderSubmitBtn: document.getElementById('folder-submit-btn'),
  dialogDownloadBtn: document.getElementById('dialog-download-btn'),

  toast: document.getElementById('app-toast'),
  toastMessage: document.getElementById('toast-message'),
  srLive: document.getElementById('sr-live'),
};

let toastTimer = null;

function showToast(message) {
  els.toastMessage.textContent = message;
  try {
    if (!els.toast.matches(':popover-open')) {
      els.toast.showPopover();
    }
  } catch {
    els.toast.classList.add(':popover-open');
  }

  // Announce via ariaNotify() with ARIA live-region fallback
  if (typeof document.ariaNotify === 'function') {
    document.ariaNotify(message);
  } else {
    els.srLive.textContent = '';
    requestAnimationFrame(() => {
      els.srLive.textContent = message;
    });
  }

  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => {
    if (els.toast.contains(document.activeElement)) return;
    try {
      els.toast.hidePopover();
    } catch {
      els.toast.classList.remove(':popover-open');
    }
  }, 3200);
}

function getBrandById(id) {
  return state.brands.find((b) => b.id === id) || null;
}

function getPreviewUrl(brand, mode) {
  if (!brand) return 'about:blank';
  const encSource = encodeURIComponent(brand.source);
  const encSlug = encodeURIComponent(brand.slug);
  if (brand.hasPreviewHtml) {
    if (mode === 'dark' && brand.hasPreviewDarkHtml) {
      return `/static-preview/${encSource}/${encSlug}/preview-dark.html`;
    }
    return `/static-preview/${encSource}/${encSlug}/preview.html`;
  }
  return `/live-preview/${encSource}/${encSlug}?theme=${encodeURIComponent(mode)}`;
}

async function fetchDesignMd(brand) {
  if (!brand) return '';
  if (state.mdCache.has(brand.id)) return state.mdCache.get(brand.id);
  const res = await fetch(
    `/api/brands/${encodeURIComponent(brand.source)}/${encodeURIComponent(brand.slug)}/design-md`
  );
  if (!res.ok) throw new Error('Could not load DESIGN.md');
  const text = await res.text();
  state.mdCache.set(brand.id, text);
  return text;
}

async function copyBrandMd(brand, buttonEl = null) {
  if (!brand) return;
  try {
    const md = await fetchDesignMd(brand);
    await navigator.clipboard.writeText(md);
    showToast(`Copied ${brand.displayName} DESIGN.md (${brand.lineCount} lines)`);
    if (buttonEl) {
      const prev = buttonEl.textContent;
      buttonEl.textContent = 'Copied!';
      setTimeout(() => {
        buttonEl.textContent = prev;
      }, 1500);
    }
  } catch {
    showToast('Clipboard blocked — use Download instead');
  }
}

async function downloadBrandMd(brand) {
  if (!brand) return;
  const md = await fetchDesignMd(brand);
  const blob = new Blob([md], { type: 'text/markdown;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `${brand.slug}-DESIGN.md`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
  showToast(`Downloaded ${brand.slug}-DESIGN.md`);
}

function escapeHtml(str) {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

function formatMarkdownHtml(raw) {
  let inFrontmatter = false;
  let fmSeen = 0;

  return raw
    .split(/\r?\n/)
    .map((line, idx) => {
      if (idx === 0 && line.trim() === '---') {
        inFrontmatter = true;
        fmSeen = 1;
        return `<span class="md-hl-fence">---</span>`;
      }
      if (inFrontmatter && line.trim() === '---') {
        inFrontmatter = false;
        fmSeen = 2;
        return `<span class="md-hl-fence">---</span>`;
      }

      let safe = escapeHtml(line);

      // Inject inline color swatch chips next to hex literals
      safe = safe.replace(/(#[0-9a-fA-F]{6})\b/g, (hex) => {
        return `<span class="inline-swatch" style="background:${hex}"></span>${hex}`;
      });

      if (inFrontmatter) {
        return safe.replace(/^(\s*[a-zA-Z0-9_.-]+)(:)/, '<span class="md-hl-key">$1</span>$2');
      }
      if (/^#{1,6}\s/.test(line)) {
        return `<span class="md-hl-heading">${safe}</span>`;
      }
      return safe;
    })
    .join('\n');
}

function renderSwatchesHtml(swatches = []) {
  return `<span class="swatch-dots">${swatches
    .slice(0, 4)
    .map((hex) => `<span class="swatch-dot" style="background:${hex}" title="${hex}"></span>`)
    .join('')}</span>`;
}

function applyFilters() {
  const q = state.search.trim().toLowerCase();
  state.filtered = state.brands.filter((b) => {
    if (state.category !== 'all' && b.category !== state.category) return false;
    if (state.polarity !== 'all' && b.nativePolarity !== state.polarity) return false;
    if (!q) return true;
    const haystack = `${b.displayName} ${b.slug} ${b.category} ${b.tagline} ${b.description} ${b.fonts?.display || ''}`.toLowerCase();
    return haystack.includes(q);
  });

  renderBrandList();
}

function renderBrandList() {
  const countText =
    state.filtered.length === state.brands.length
      ? `${state.brands.length} brands`
      : `${state.filtered.length} of ${state.brands.length} brands`;
  els.brandCount.textContent = countText;

  if (state.filtered.length === 0) {
    els.brandList.innerHTML = `<div class="empty-list">No matching brands. Try clearing search or filters.</div>`;
    return;
  }

  const fragment = document.createDocumentFragment();
  for (const brand of state.filtered) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = `brand-item${brand.id === state.selectedId ? ' active' : ''}`;
    btn.dataset.brandId = brand.id;
    btn.innerHTML = `
      <div class="brand-item-main">
        <div class="brand-item-name">
          <span>${escapeHtml(brand.displayName)}</span>
          ${brand.source === 'custom' ? '<span class="custom-tag">Custom</span>' : ''}
        </div>
        <div class="brand-item-sub">${escapeHtml(brand.category)}</div>
      </div>
      ${renderSwatchesHtml(brand.swatches)}
    `;
    btn.addEventListener('click', () => {
      selectBrand(brand.id);
      els.sidebar.classList.remove('open');
    });
    fragment.appendChild(btn);
  }

  els.brandList.innerHTML = '';
  els.brandList.appendChild(fragment);
}

async function selectBrand(brandId, opts = {}) {
  const brand = getBrandById(brandId);
  if (!brand) return;

  state.selectedId = brand.id;
  if (!opts.keepTheme) {
    state.previewTheme = brand.hasPreviewHtml ? 'light' : brand.nativePolarity;
  }

  // Persist selection in URL hash for easy bookmarking/refresh
  history.replaceState(null, '', `#${encodeURIComponent(brand.id)}`);

  // Update active highlight in sidebar
  els.brandList.querySelectorAll('.brand-item').forEach((el) => {
    const isActive = el.dataset.brandId === brand.id;
    el.classList.toggle('active', isActive);
    if (isActive && opts.scrollIntoView) {
      el.scrollIntoView({ block: 'nearest' });
    }
  });

  // Update toolbar header
  els.activeBrandName.textContent = brand.displayName;
  els.activeBrandCategory.textContent = brand.category;
  els.activeBrandTagline.textContent = brand.tagline || brand.description;
  els.previewSourceBadge.textContent = brand.hasPreviewHtml ? 'preview.html' : 'Live Tokens';
  els.mdFileLabel.textContent = `${brand.slug}/DESIGN.md`;
  els.mdLineCount.textContent = `${brand.lineCount} lines · ${brand.colorCount} colors`;

  if (brand.getdesignUrl) {
    els.getdesignLink.href = brand.getdesignUrl;
    els.getdesignLink.hidden = false;
  } else {
    els.getdesignLink.hidden = true;
  }

  // Update Light/Dark toggle state (disable Dark if static preview.html exists without preview-dark.html)
  const darkDisabled = brand.hasPreviewHtml && !brand.hasPreviewDarkHtml;
  els.previewThemeBtns.forEach((btn) => {
    const mode = btn.dataset.previewTheme;
    btn.disabled = mode === 'dark' && darkDisabled;
    btn.classList.toggle('active', mode === state.previewTheme);
  });

  // Update iframe
  els.previewIframe.src = getPreviewUrl(brand, state.previewTheme);

  // Load DESIGN.md if needed (or preload asynchronously)
  els.mdCode.textContent = 'Loading DESIGN.md…';
  try {
    const md = await fetchDesignMd(brand);
    if (state.selectedId === brand.id) {
      els.mdCode.innerHTML = formatMarkdownHtml(md);
    }
  } catch {
    els.mdCode.textContent = 'Failed to load DESIGN.md.';
  }
}

function setViewMode(mode) {
  state.viewMode = mode;

  els.viewBtns.forEach((btn) => {
    const active = btn.dataset.view === mode;
    btn.classList.toggle('active', active);
    btn.setAttribute('aria-selected', String(active));
  });

  const isCompare = mode === 'compare';
  els.singleStage.hidden = isCompare;
  els.compareStage.hidden = !isCompare;
  els.singleStage.dataset.mode = mode;

  els.previewThemeGroup.style.display = mode === 'markdown' || isCompare ? 'none' : '';
  els.viewportGroup.style.display = mode === 'preview' ? '' : 'none';

  if (isCompare) {
    renderCompare();
  }
}

function setPreviewTheme(mode) {
  const brand = getBrandById(state.selectedId);
  if (!brand) return;
  if (mode === 'dark' && brand.hasPreviewHtml && !brand.hasPreviewDarkHtml) return;

  state.previewTheme = mode;
  els.previewThemeBtns.forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.previewTheme === mode);
  });
  els.previewIframe.src = getPreviewUrl(brand, mode);
}

function setViewport(vp) {
  state.viewport = vp;
  els.iframeStage.dataset.viewport = vp;
  els.viewportBtns.forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.viewport === vp);
  });
}

/* Side-by-Side Compare */
function populateCompareSelects() {
  const optionsHtml = state.brands
    .map((b) => `<option value="${escapeHtml(b.id)}">${escapeHtml(b.displayName)} (${escapeHtml(b.category)})</option>`)
    .join('');
  els.compareLeftSelect.innerHTML = optionsHtml;
  els.compareRightSelect.innerHTML = optionsHtml;

  if (!state.compare.leftId || !getBrandById(state.compare.leftId)) {
    const left = getBrandById(state.selectedId) || state.brands[0];
    state.compare.leftId = left?.id || null;
    state.compare.leftTheme = left?.nativePolarity || 'light';
  }
  if (!state.compare.rightId || !getBrandById(state.compare.rightId)) {
    const right = state.brands.find((b) => b.id !== state.compare.leftId) || state.brands[0];
    state.compare.rightId = right?.id || null;
    state.compare.rightTheme = right?.nativePolarity || 'light';
  }

  els.compareLeftSelect.value = state.compare.leftId || '';
  els.compareRightSelect.value = state.compare.rightId || '';
}

function renderCompareSide(side) {
  const id = side === 'left' ? state.compare.leftId : state.compare.rightId;
  const theme = side === 'left' ? state.compare.leftTheme : state.compare.rightTheme;
  const brand = getBrandById(id);
  const iframe = side === 'left' ? els.compareLeftIframe : els.compareRightIframe;
  const swatchEl = side === 'left' ? els.compareLeftSwatches : els.compareRightSwatches;

  if (!brand) return;
  swatchEl.innerHTML = renderSwatchesHtml(brand.swatches);
  iframe.src = getPreviewUrl(brand, theme);

  const darkDisabled = brand.hasPreviewHtml && !brand.hasPreviewDarkHtml;
  els.compareThemeBtns.forEach((btn) => {
    if (btn.dataset.compareSide !== side) return;
    const m = btn.dataset.compareTheme;
    btn.disabled = m === 'dark' && darkDisabled;
    btn.classList.toggle('active', m === theme);
  });
}

function renderCompare() {
  if (!state.compare.leftUserPicked && state.selectedId) {
    const cur = getBrandById(state.selectedId);
    if (cur) {
      state.compare.leftId = cur.id;
      state.compare.leftTheme = state.previewTheme;
      els.compareLeftSelect.value = cur.id;
      if (state.compare.rightId === cur.id) {
        const alt = state.brands.find((b) => b.id !== cur.id);
        if (alt) {
          state.compare.rightId = alt.id;
          state.compare.rightTheme = alt.hasPreviewHtml ? 'light' : alt.nativePolarity;
          els.compareRightSelect.value = alt.id;
        }
      }
    }
  }
  renderCompareSide('left');
  renderCompareSide('right');
}

/* Split-view draggable resizer */
function initSplitter() {
  let dragging = false;

  els.splitter.addEventListener('pointerdown', (e) => {
    dragging = true;
    els.splitter.classList.add('dragging');
    els.splitter.setPointerCapture(e.pointerId);
    els.previewIframe.style.pointerEvents = 'none';
  });

  els.splitter.addEventListener('pointermove', (e) => {
    if (!dragging) return;
    const rect = els.singleStage.getBoundingClientRect();
    const rightWidth = Math.max(280, Math.min(rect.width - 280, rect.right - e.clientX));
    els.mdPane.style.flexBasis = `${rightWidth}px`;
  });

  const stopDrag = () => {
    if (!dragging) return;
    dragging = false;
    els.splitter.classList.remove('dragging');
    els.previewIframe.style.pointerEvents = '';
  };

  els.splitter.addEventListener('pointerup', stopDrag);
  els.splitter.addEventListener('pointercancel', stopDrag);
}

/* App Chrome Theme Toggle (Modern Web Guidance two-state override) */
function initChromeThemeToggle() {
  const meta = document.querySelector('meta[name="color-scheme"]');
  const mql = window.matchMedia('(prefers-color-scheme: dark)');

  function applyStoredScheme() {
    let stored = null;
    try {
      stored = localStorage.getItem('color-scheme');
    } catch {}
    meta.content = stored === 'light' || stored === 'dark' ? stored : 'light dark';
  }

  els.chromeThemeBtn.addEventListener('click', () => {
    const sysScheme = mql.matches ? 'dark' : 'light';
    const rendered = meta.content === 'light' || meta.content === 'dark' ? meta.content : sysScheme;
    const target = rendered === 'dark' ? 'light' : 'dark';

    if (target === sysScheme) {
      meta.content = 'light dark';
      try {
        localStorage.removeItem('color-scheme');
      } catch {}
    } else {
      meta.content = target;
      try {
        localStorage.setItem('color-scheme', target);
      } catch {}
    }
  });

  window.addEventListener('storage', (e) => {
    if (e.key === 'color-scheme') applyStoredScheme();
  });
}

/* Copy to Local Project Folder Dialog */
function initFolderDialog() {
  const openDialog = () => {
    const brand = getBrandById(state.selectedId);
    if (!brand) return;
    state.pendingOverwrite = false;
    els.folderDialogBrand.textContent = `Brand: ${brand.displayName} (${brand.slug}/DESIGN.md)`;
    els.folderDialogStatus.hidden = true;
    els.folderDialogStatus.className = 'dialog-status';
    els.folderSubmitBtn.textContent = 'Copy File';

    try {
      const lastDir = localStorage.getItem('last-target-dir');
      if (lastDir && !els.targetDirInput.value) {
        els.targetDirInput.value = lastDir;
      }
    } catch {}

    els.folderDialog.showModal();
    els.targetDirInput.focus();
  };

  els.copyFolderBtn.addEventListener('click', openDialog);
  els.folderDialogClose.addEventListener('click', () => els.folderDialog.close());
  els.folderCancelBtn.addEventListener('click', () => els.folderDialog.close());

  // Backdrop click fallback for browsers without closedby="any"
  els.folderDialog.addEventListener('click', (e) => {
    if (e.target === els.folderDialog) els.folderDialog.close();
  });

  els.targetDirInput.addEventListener('input', () => {
    state.pendingOverwrite = false;
    els.folderSubmitBtn.textContent = 'Copy File';
    els.folderDialogStatus.hidden = true;
  });

  els.dialogDownloadBtn.addEventListener('click', () => {
    downloadBrandMd(getBrandById(state.selectedId));
    els.folderDialog.close();
  });

  els.folderForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    const brand = getBrandById(state.selectedId);
    if (!brand) return;

    const targetDir = els.targetDirInput.value.trim();
    const filename = els.targetFilenameInput.value.trim() || 'DESIGN.md';
    if (!targetDir) return;

    els.folderSubmitBtn.disabled = true;
    try {
      const res = await fetch('/api/copy-to-folder', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          brandId: brand.id,
          targetDir,
          filename,
          overwrite: state.pendingOverwrite,
        }),
      });
      const data = await res.json();

      if (res.status === 409 && data.exists) {
        state.pendingOverwrite = true;
        els.folderDialogStatus.textContent = data.error;
        els.folderDialogStatus.className = 'dialog-status warn';
        els.folderDialogStatus.hidden = false;
        els.folderSubmitBtn.textContent = 'Overwrite File';
        return;
      }

      if (!res.ok) {
        els.folderDialogStatus.textContent = data.error || 'Could not copy file.';
        els.folderDialogStatus.className = 'dialog-status error';
        els.folderDialogStatus.hidden = false;
        return;
      }

      try {
        localStorage.setItem('last-target-dir', targetDir);
      } catch {}

      els.folderDialog.close();
      showToast(`Saved ${brand.displayName} DESIGN.md → ${data.destPath}`);
    } catch {
      els.folderDialogStatus.textContent = 'Network error talking to local server.';
      els.folderDialogStatus.className = 'dialog-status error';
      els.folderDialogStatus.hidden = false;
    } finally {
      els.folderSubmitBtn.disabled = false;
    }
  });
}

/* Keyboard shortcuts */
function initKeyboardShortcuts() {
  window.addEventListener('keydown', (e) => {
    const tag = document.activeElement?.tagName;
    const isTyping = tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT';

    if (e.key === '/' && !isTyping && !els.folderDialog.open) {
      e.preventDefault();
      els.searchInput.focus();
      els.searchInput.select();
      return;
    }

    if (isTyping || els.folderDialog.open || e.metaKey || e.ctrlKey || e.altKey) return;

    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      if (state.filtered.length === 0) return;
      e.preventDefault();
      const idx = state.filtered.findIndex((b) => b.id === state.selectedId);
      const nextIdx =
        e.key === 'ArrowDown'
          ? (idx + 1) % state.filtered.length
          : (idx - 1 + state.filtered.length) % state.filtered.length;
      selectBrand(state.filtered[nextIdx].id, { scrollIntoView: true });
    } else if (e.key === 'd' || e.key === 'D') {
      setPreviewTheme(state.previewTheme === 'dark' ? 'light' : 'dark');
    } else if (e.key === 's' || e.key === 'S') {
      setViewMode(state.viewMode === 'split' ? 'preview' : 'split');
    } else if (e.key === 'c' || e.key === 'C') {
      copyBrandMd(getBrandById(state.selectedId), els.copyMdLabel);
    }
  });
}

async function loadBrands(rescan = false) {
  if (rescan) {
    await fetch('/api/refresh', { method: 'POST' });
    state.mdCache.clear();
  }

  const res = await fetch('/api/brands');
  const data = await res.json();
  state.brands = data.brands || [];
  state.categories = data.categories || [];
  state.workspaceDir = data.workspaceDir || '';

  // Populate category filter
  const prevCat = state.category;
  els.categorySelect.innerHTML =
    `<option value="all">All categories (${state.brands.length})</option>` +
    state.categories
      .map((cat) => `<option value="${escapeHtml(cat)}">${escapeHtml(cat)}</option>`)
      .join('');
  els.categorySelect.value = state.categories.includes(prevCat) ? prevCat : 'all';

  populateCompareSelects();
  applyFilters();

  // Select initial brand from hash or first item
  const hashId = decodeURIComponent(location.hash.replace(/^#/, ''));
  const target =
    getBrandById(hashId) ||
    getBrandById(state.selectedId) ||
    state.brands.find((b) => b.slug === 'anthropic') ||
    state.brands[0];

  if (target) {
    await selectBrand(target.id, { scrollIntoView: true });
  }

  if (rescan) {
    showToast(`Rescanned folders — ${state.brands.length} brands available`);
  }
}

/* Wire up events */
els.searchInput.addEventListener('input', (e) => {
  state.search = e.target.value;
  applyFilters();
});

els.categorySelect.addEventListener('change', (e) => {
  state.category = e.target.value;
  applyFilters();
});

els.polarityBtns.forEach((btn) => {
  btn.addEventListener('click', () => {
    state.polarity = btn.dataset.polarity;
    els.polarityBtns.forEach((b) => b.classList.toggle('active', b === btn));
    applyFilters();
  });
});

els.viewBtns.forEach((btn) => {
  btn.addEventListener('click', () => setViewMode(btn.dataset.view));
});

els.previewThemeBtns.forEach((btn) => {
  btn.addEventListener('click', () => setPreviewTheme(btn.dataset.previewTheme));
});

els.viewportBtns.forEach((btn) => {
  btn.addEventListener('click', () => setViewport(btn.dataset.viewport));
});

els.copyMdBtn.addEventListener('click', () => {
  copyBrandMd(getBrandById(state.selectedId), els.copyMdLabel);
});

els.downloadMdBtn.addEventListener('click', () => {
  downloadBrandMd(getBrandById(state.selectedId));
});

els.refreshBtn.addEventListener('click', () => {
  loadBrands(true);
});

els.sidebarToggle.addEventListener('click', () => {
  els.sidebar.classList.toggle('open');
});

els.compareLeftSelect.addEventListener('change', (e) => {
  state.compare.leftUserPicked = true;
  state.compare.leftId = e.target.value;
  const b = getBrandById(e.target.value);
  if (b) state.compare.leftTheme = b.hasPreviewHtml ? 'light' : b.nativePolarity;
  renderCompareSide('left');
});

els.compareRightSelect.addEventListener('change', (e) => {
  state.compare.rightId = e.target.value;
  const b = getBrandById(e.target.value);
  if (b) state.compare.rightTheme = b.hasPreviewHtml ? 'light' : b.nativePolarity;
  renderCompareSide('right');
});

els.compareThemeBtns.forEach((btn) => {
  btn.addEventListener('click', () => {
    const side = btn.dataset.compareSide;
    const theme = btn.dataset.compareTheme;
    if (side === 'left') state.compare.leftTheme = theme;
    else state.compare.rightTheme = theme;
    renderCompareSide(side);
  });
});

els.compareLeftCopy.addEventListener('click', () => {
  copyBrandMd(getBrandById(state.compare.leftId), els.compareLeftCopy);
});

els.compareRightCopy.addEventListener('click', () => {
  copyBrandMd(getBrandById(state.compare.rightId), els.compareRightCopy);
});

initSplitter();
initChromeThemeToggle();
initFolderDialog();
initKeyboardShortcuts();
setViewMode('preview');
loadBrands();
