import { deriveLinkLabel, httpUrlKey, normalizeHttpUrl } from '../services/validator.js';

/**
 * Render one self-contained, responsive HTML portfolio from cleaned resume data.
 * Every user-derived string passes through escapeHtml(). Unsafe link schemes are dropped.
 * The only script is a small inline helper that lets the user drag project cards to reorder them.
 */

const HTML_ESCAPES = {
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&#39;',
};

export function escapeHtml(value) {
  return String(value ?? '').replace(/[&<>"']/g, (character) => HTML_ESCAPES[character]);
}

function text(value) {
  return String(value ?? '').replace(/\s+/g, ' ').trim();
}

const EMAIL_RE = /^[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}$/;

function safeEmail(value) {
  const email = text(value);
  return EMAIL_RE.test(email) ? email : '';
}

function safePhone(value) {
  const phone = text(value);
  return phone.replace(/\D/g, '').length >= 7 ? phone : '';
}

function telHref(phone) {
  return `tel:${phone.replace(/[^\d+]/g, '')}`;
}

/** Short monogram from the name: first letters of the first and last word. */
function initialsOf(name) {
  const words = text(name).split(/\s+/).filter(Boolean);
  if (words.length === 0) return '';
  if (words.length === 1) return words[0].slice(0, 2).toUpperCase();
  return `${words[0][0]}${words[words.length - 1][0]}`.toUpperCase();
}

function prepareLinks(rawLinks) {
  const result = [];
  const seen = new Set();

  for (const link of Array.isArray(rawLinks) ? rawLinks : []) {
    const url = normalizeHttpUrl(link?.url);
    if (!url) continue;

    const key = httpUrlKey(url);
    if (seen.has(key)) continue;
    seen.add(key);

    result.push({ label: deriveLinkLabel(url, link?.label ?? ''), url });
  }

  return result;
}

function dateRange(startDate, endDate) {
  const start = text(startDate);
  const end = text(endDate);
  if (start && end) return `${start} \u2013 ${end}`;
  return start || end;
}

function externalLinkAttrs() {
  return 'target="_blank" rel="noopener noreferrer"';
}

function formatList(items) {
  const list = items.filter(Boolean);
  if (list.length <= 1) return list.join('');
  if (list.length === 2) return `${list[0]} and ${list[1]}`;
  return `${list.slice(0, -1).join(', ')} and ${list[list.length - 1]}`;
}

/** Short summary of the resume details for the About section. */
function buildSummary({ name, headline, about, experience, skills, projects, education }) {
  const parts = [];
  const cleanHeadline = text(headline).replace(/[.\s]+$/, '');
  if (name && cleanHeadline) parts.push(`${name} is ${cleanHeadline}.`);
  else if (cleanHeadline) parts.push(`${cleanHeadline}.`);

  if (experience.length > 0) {
    const first = experience[0];
    const role = first.role || first.company;
    const place = first.role && first.company ? ` at ${first.company}` : '';
    const more = experience.length > 1
      ? `, plus ${experience.length - 1} more ${experience.length === 2 ? 'role' : 'roles'}`
      : '';
    if (role) parts.push(`Experience includes ${role}${place}${more}.`);
  }

  if (projects.length > 0) {
    const titles = projects.map((project) => project.title).filter(Boolean);
    const names = titles.length ? `, including ${formatList(titles.slice(0, 2))}` : '';
    parts.push(`Built ${projects.length} project${projects.length === 1 ? '' : 's'}${names}.`);
  }

  const topSkills = [];
  for (const group of skills.slice(0, 2)) {
    for (const item of group.items.slice(0, 3)) {
      if (topSkills.length < 6 && !topSkills.includes(item)) topSkills.push(item);
    }
  }
  if (topSkills.length > 0) parts.push(`Core skills include ${formatList(topSkills)}.`);

  if (education.length > 0) {
    const first = education[0];
    const study = first.degree
      ? (first.field && !first.degree.toLowerCase().includes(first.field.toLowerCase())
          ? `${first.degree} in ${first.field}`
          : first.degree)
      : first.field;
    const at = first.institution ? ` at ${first.institution}` : '';
    if (study || at) parts.push(`${study || 'Education'}${at}.`);
  }

  if (parts.length === 0) {
    const plain = text(about);
    if (plain.length <= 260) return plain;
    const cut = plain.slice(0, 260);
    const stop = Math.max(cut.lastIndexOf('. '), cut.lastIndexOf('! '), cut.lastIndexOf('? '));
    return stop > 100 ? cut.slice(0, stop + 1) : `${cut.replace(/\s+\S*$/, '')}\u2026`;
  }
  return parts.join(' ');
}

const DRAG_SCRIPT = `
(function () {
  var lens = document.querySelector('.glass-lens');
  var stage = document.querySelector('.hero-stage');
  if (!lens || !stage) return;

  var reduceMotion = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  var reduceTransparency = window.matchMedia && window.matchMedia('(prefers-reduced-transparency: reduce)').matches;
  var ua = navigator.userAgent || '';
  var safariLike = /Safari/.test(ua) && !/Chrome|Chromium|Edg|OPR/.test(ua);
  var canUrl = typeof CSS !== 'undefined' && CSS.supports && (CSS.supports('backdrop-filter', 'url(#x)') || CSS.supports('-webkit-backdrop-filter', 'url(#x)'));
  var mode = reduceTransparency ? 'opaque' : (safariLike || !canUrl ? 'simple' : 'pending');
  var svgHost = null;
  var blobUrl = null;

  function setBackdrop(value) {
    lens.style.backdropFilter = value;
    lens.style.webkitBackdropFilter = value;
  }

  if (mode === 'opaque') {
    lens.setAttribute('data-mode', 'opaque');
    setBackdrop('none');
  } else if (mode === 'simple') {
    lens.setAttribute('data-mode', 'simple');
    setBackdrop('blur(20px) saturate(1.4)');
  } else {
    lens.setAttribute('data-mode', 'pending');
    lens.setAttribute('data-refract', 'false');
    setBackdrop('blur(10px) saturate(1.6) brightness(1.04)');
  }

  /* Displacement map: Snell's-law refraction, ported from LiquidGlass. */
  function sdRoundedBox(px, py, halfW, halfH, r) {
    var qx = Math.abs(px) - halfW + r;
    var qy = Math.abs(py) - halfH + r;
    var outside = Math.hypot(Math.max(qx, 0), Math.max(qy, 0));
    var inside = Math.min(Math.max(qx, qy), 0);
    return inside + outside - r;
  }

  function bendFromDepth(x) {
    var u = 1 - Math.min(1, Math.max(0, x));
    var denom = Math.pow(1 - Math.pow(u, 4), 0.75);
    if (denom < 1e-6) return 0;
    var thetaI = Math.atan(Math.min(Math.pow(u, 3) / denom, 8));
    var sinT = Math.sin(thetaI) / 1.5;
    if (sinT >= 1) return Math.sin(thetaI);
    return Math.sin(thetaI - Math.asin(sinT));
  }

  function buildPhiTable(bevelPx) {
    var n = Math.max(1, Math.ceil(bevelPx));
    var phi = new Float32Array(n + 1);
    for (var d = 1; d <= n; d++) phi[d] = phi[d - 1] + bendFromDepth(d / n);
    return phi;
  }

  function samplePhi(phi, depth) {
    var max = phi.length - 1;
    if (depth <= 0) return phi[0];
    if (depth >= max) return phi[max];
    var i = Math.floor(depth);
    var f = depth - i;
    return phi[i] * (1 - f) + phi[i + 1] * f;
  }

  function computeDisplacementData(opts) {
    var dpr = opts.dpr || 1;
    var gain = opts.gain || 1.35;
    var light = opts.light || { x: -0.55, y: -0.85 };
    var lightLen = Math.hypot(light.x, light.y) || 1;
    var lx = light.x / lightLen;
    var ly = light.y / lightLen;
    var W = Math.max(1, Math.round(opts.width * dpr));
    var H = Math.max(1, Math.round(opts.height * dpr));
    var halfW = W / 2;
    var halfH = H / 2;
    var r = Math.min(opts.radius * dpr, halfW, halfH);
    var bevel = Math.max(1, opts.bevelDepth * dpr);
    var phi = buildPhiTable(bevel);
    var field = new Float32Array(W * H);
    var x, y;
    for (y = 0; y < H; y++) {
      var py = y - halfH + 0.5;
      for (x = 0; x < W; x++) {
        var d0 = sdRoundedBox(x - halfW + 0.5, py, halfW, halfH, r);
        field[y * W + x] = d0 > 0 ? 0 : samplePhi(phi, Math.min(bevel, -d0));
      }
    }
    var data = new Uint8ClampedArray(W * H * 4);
    for (y = 0; y < H; y++) {
      var py2 = y - halfH + 0.5;
      for (x = 0; x < W; x++) {
        var px = x - halfW + 0.5;
        var i = (y * W + x) << 2;
        var d = sdRoundedBox(px, py2, halfW, halfH, r);
        if (d > 0) {
          data[i] = data[i + 1] = data[i + 2] = 128;
          data[i + 3] = 0;
          continue;
        }
        var x0 = Math.max(0, x - 1);
        var x1 = Math.min(W - 1, x + 1);
        var y0 = Math.max(0, y - 1);
        var y1 = Math.min(H - 1, y + 1);
        var dPhiX = (field[y * W + x1] - field[y * W + x0]) / (x1 - x0 || 1);
        var dPhiY = (field[y1 * W + x] - field[y0 * W + x]) / (y1 - y0 || 1);
        var dx = Math.max(-1, Math.min(1, dPhiX * gain));
        var dy = Math.max(-1, Math.min(1, dPhiY * gain));
        var specular = 0;
        if (d >= -bevel) {
          var gx = sdRoundedBox(px + 1, py2, halfW, halfH, r) - sdRoundedBox(px - 1, py2, halfW, halfH, r);
          var gy = sdRoundedBox(px, py2 + 1, halfW, halfH, r) - sdRoundedBox(px, py2 - 1, halfW, halfH, r);
          var len = Math.hypot(gx, gy) || 1;
          var dot = (gx / len) * lx + (gy / len) * ly;
          var rim = 1 - Math.min(1, -d / bevel);
          specular = (Math.max(0, dot) + Math.max(0, -dot) * 0.35) * rim;
        }
        data[i] = 128 + dx * 127;
        data[i + 1] = 128 + dy * 127;
        data[i + 2] = Math.round(specular * 255);
        data[i + 3] = 255;
      }
    }
    return { data: data, width: W, height: H };
  }

  function generateDisplacementBlobUrl(opts) {
    var result = computeDisplacementData(opts);
    var canvas = document.createElement('canvas');
    canvas.width = result.width;
    canvas.height = result.height;
    var ctx = canvas.getContext('2d');
    if (!ctx) return Promise.reject(new Error('2d context unavailable'));
    ctx.putImageData(new ImageData(result.data, result.width, result.height), 0, 0);
    return new Promise(function (resolve, reject) {
      canvas.toBlob(function (blob) {
        if (!blob) { reject(new Error('Failed to encode displacement map')); return; }
        resolve(URL.createObjectURL(blob));
      }, 'image/png');
    });
  }

  function buildFilterSvg(o) {
    var pad = Math.ceil(o.scale + o.aberration + 4);
    var px = (pad / Math.max(1, o.width)) * 100;
    var py = (pad / Math.max(1, o.height)) * 100;
    var region = 'x="-' + px.toFixed(3) + '%" y="-' + py.toFixed(3) + '%" width="' + (100 + 2 * px).toFixed(3) + '%" height="' + (100 + 2 * py).toFixed(3) + '%"';
    var map = '<feImage href="' + o.mapUrl + '" xlink:href="' + o.mapUrl + '" x="0" y="0" width="' + o.width + '" height="' + o.height + '" result="map" preserveAspectRatio="none"/>';
    function displace(s, result) {
      return '<feDisplacementMap in="SourceGraphic" in2="map" scale="' + s + '" xChannelSelector="R" yChannelSelector="G" result="' + result + '"/>';
    }
    var body = o.aberration <= 0
      ? displace(o.scale, 'rgb')
      : displace(o.scale + o.aberration, 'dispR') +
        '<feColorMatrix in="dispR" type="matrix" values="1 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0 0 0 1 0" result="red"/>' +
        displace(o.scale, 'dispG') +
        '<feColorMatrix in="dispG" type="matrix" values="0 0 0 0 0  0 1 0 0 0  0 0 0 0 0  0 0 0 1 0" result="green"/>' +
        displace(Math.max(0, o.scale - o.aberration), 'dispB') +
        '<feColorMatrix in="dispB" type="matrix" values="0 0 0 0 0  0 0 0 0 0  0 0 1 0 0  0 0 0 1 0" result="blue"/>' +
        '<feBlend in="red" in2="green" mode="screen" result="rg"/>' +
        '<feBlend in="rg" in2="blue" mode="screen" result="rgb"/>';
    return '<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="0" height="0" aria-hidden="true" style="position:absolute;width:0;height:0;overflow:hidden"><filter id="' + o.id + '" color-interpolation-filters="sRGB" ' + region + '>' + map + body + '<feGaussianBlur in="rgb" stdDeviation="' + o.frost + '"/></filter></svg>';
  }

  function rebuild(width, height) {
    if (mode !== 'pending') return;
    var boxW = Math.max(1, Math.round(width));
    var boxH = Math.max(1, Math.round(height));
    generateDisplacementBlobUrl({
      width: boxW,
      height: boxH,
      radius: Math.min(100, boxW / 2, boxH / 2),
      bevelDepth: Math.min(37, Math.min(boxW, boxH) / 2),
      dpr: Math.min(window.devicePixelRatio || 1, 2)
    }).then(function (mapUrl) {
      return new Promise(function (resolve) {
        var img = new Image();
        img.onload = img.onerror = function () { resolve(); };
        img.src = mapUrl;
      }).then(function () { return mapUrl; });
    }).then(function (mapUrl) {
      if (blobUrl) URL.revokeObjectURL(blobUrl);
      blobUrl = mapUrl;
      var id = 'lg-' + boxW + 'x' + boxH + '-' + Date.now().toString(36);
      var svg = buildFilterSvg({
        id: id,
        mapUrl: mapUrl,
        width: boxW,
        height: boxH,
        scale: 48,
        aberration: 14,
        frost: 0.4
      });
      if (svgHost && svgHost.parentNode) svgHost.parentNode.removeChild(svgHost);
      svgHost = document.createElement('span');
      svgHost.setAttribute('aria-hidden', 'true');
      svgHost.style.cssText = 'pointer-events:none;position:absolute;width:0;height:0;overflow:hidden';
      svgHost.innerHTML = svg;
      lens.appendChild(svgHost);
      lens.setAttribute('data-refract', 'true');
      setBackdrop('url(#' + id + ') blur(0.5px) saturate(1.85) brightness(1.02)');
    }).catch(function () {
      setBackdrop('blur(10px) saturate(1.6) brightness(1.04)');
    });
  }

  if (mode === 'pending' && typeof ResizeObserver !== 'undefined') {
    var ro = new ResizeObserver(function (entries) {
      var entry = entries[0];
      if (!entry) return;
      var box = entry.borderBoxSize && entry.borderBoxSize[0];
      var width = box ? box.inlineSize : entry.contentRect.width;
      var height = box ? box.blockSize : entry.contentRect.height;
      rebuild(width, height);
    });
    ro.observe(lens);
  }

  /* Drag inside the hero stage. */
  var lensPointer = null;
  var offsetX = 0;
  var offsetY = 0;

  lens.addEventListener('pointerdown', function (event) {
    if (event.pointerType === 'mouse' && event.button !== 0) return;
    var rect = lens.getBoundingClientRect();
    offsetX = event.clientX - rect.left;
    offsetY = event.clientY - rect.top;
    lensPointer = event.pointerId;
    if (!reduceMotion) lens.classList.add('is-dragging');
    try { lens.setPointerCapture(lensPointer); } catch (error) {}
    event.preventDefault();
  });

  lens.addEventListener('pointermove', function (event) {
    if (lensPointer === null || event.pointerId !== lensPointer) return;
    var stageRect = stage.getBoundingClientRect();
    var width = lens.offsetWidth;
    var height = lens.offsetHeight;
    var x = event.clientX - stageRect.left - offsetX;
    var y = event.clientY - stageRect.top - offsetY;
    x = Math.max(0, Math.min(stageRect.width - width, x));
    y = Math.max(0, Math.min(stageRect.height - height, y));
    lens.style.left = x + 'px';
    lens.style.top = y + 'px';
    lens.style.right = 'auto';
    lens.style.bottom = 'auto';
  });

  function stopLens() {
    if (lensPointer === null) return;
    lensPointer = null;
    lens.classList.remove('is-dragging');
  }
  lens.addEventListener('pointerup', stopLens);
  lens.addEventListener('pointercancel', stopLens);
})();

(function () {
  var track = document.querySelector('.work-track');
  if (!track || track.children.length < 2) return;

  function refresh() {
    Array.prototype.slice.call(track.children).forEach(function (item, index) {
      var no = item.querySelector('.work-no');
      if (no) no.textContent = 'Project ' + (index + 1 < 10 ? '0' : '') + (index + 1);
      var grip = item.querySelector('.work-grip');
      if (grip) grip.setAttribute('aria-label', 'Drag to reorder project ' + (index + 1) + '. Use left and right arrow keys to move it.');
    });
  }

  var dragging = null;
  var pointerId = null;

  track.addEventListener('pointerdown', function (event) {
    var grip = event.target.closest ? event.target.closest('.work-grip') : null;
    if (!grip) return;
    var item = grip.closest('.work-item');
    if (!item) return;
    dragging = item;
    pointerId = event.pointerId;
    item.classList.add('is-dragging');
    track.classList.add('is-sorting');
    try { grip.setPointerCapture(pointerId); } catch (error) {}
    event.preventDefault();
  });

  track.addEventListener('pointermove', function (event) {
    if (!dragging || event.pointerId !== pointerId) return;
    var under = document.elementFromPoint(event.clientX, event.clientY);
    var target = under && under.closest ? under.closest('.work-item') : null;
    if (!target || target === dragging || target.parentNode !== track) return;
    var rect = target.getBoundingClientRect();
    var insertAfter = event.clientX > rect.left + rect.width / 2;
    track.insertBefore(dragging, insertAfter ? target.nextSibling : target);
    refresh();
  });

  function stopDrag() {
    if (!dragging) return;
    dragging.classList.remove('is-dragging');
    track.classList.remove('is-sorting');
    dragging = null;
    pointerId = null;
  }
  track.addEventListener('pointerup', stopDrag);
  track.addEventListener('pointercancel', stopDrag);

  track.addEventListener('keydown', function (event) {
    var grip = event.target.closest ? event.target.closest('.work-grip') : null;
    if (!grip) return;
    var item = grip.closest('.work-item');
    if (!item) return;
    if (event.key === 'ArrowLeft' && item.previousElementSibling) {
      track.insertBefore(item, item.previousElementSibling);
      refresh();
      grip.focus();
      event.preventDefault();
    } else if (event.key === 'ArrowRight' && item.nextElementSibling) {
      track.insertBefore(item.nextElementSibling, item);
      refresh();
      grip.focus();
      event.preventDefault();
    }
  });
})();
`;

const STYLES = `
:root {
  --canvas: #f4f9f6;
  --bg: #ffffff;
  --bg-2: #eef7f1;
  --ink: #0a1410;
  --night: #08120e;
  --muted: #46594f;
  --line: rgba(10, 20, 16, 0.1);
  --line-strong: rgba(10, 20, 16, 0.18);
  --accent: #2fd575;
  --accent-deep: #23bf65;
  --accent-bright: #63f0a1;
  --accent-dark: #0b7a43;
  --accent-soft: #dbf5e6;
  --dash: #a5d2b6;
  --dot: rgba(10, 20, 16, 0.12);
  --font-display: "Anton", "Impact", "Haettenschweiler", "Arial Narrow Bold", "Arial Black", sans-serif;
  --font-mono: "IBM Plex Mono", "JetBrains Mono", Consolas, "Courier New", monospace;
  --font: var(--font-mono);
  --max: 1080px;
  --pad: 24px;
  --header-bg: rgba(255, 255, 255, 0.88);
  --card-hover: #f6fdf9;
  --on-ink: #63f0a1;
  --surface-grad: linear-gradient(180deg, #ffffff 0%, #f7fcf9 100%);
  --shadow-card: 0 16px 34px -26px rgba(10, 20, 16, 0.36);
  --shadow-lift: 0 22px 44px -26px rgba(10, 20, 16, 0.42);
}

/* Dark theme: enabled only by the portfolio's own theme switch. */
body:has(#theme-toggle:checked) {
  --canvas: #050c09;
  --bg: #0c1913;
  --bg-2: #10241b;
  --ink: #eef8f2;
  --night: #040b08;
  --muted: #a3c2b1;
  --line: rgba(234, 245, 238, 0.1);
  --line-strong: rgba(234, 245, 238, 0.2);
  --accent-soft: rgba(47, 213, 117, 0.16);
  --dash: rgba(120, 235, 170, 0.34);
  --accent-dark: #63f0a1;
  --dot: rgba(234, 245, 238, 0.1);
  --header-bg: rgba(6, 15, 11, 0.82);
  --card-hover: #11251b;
  --on-ink: #08120e;
  --surface-grad: linear-gradient(180deg, #11241b 0%, #0c1913 100%);
  --shadow-card: 0 22px 44px -28px rgba(0, 0, 0, 0.85);
  --shadow-lift: 0 26px 52px -26px rgba(0, 0, 0, 0.9);
}

*, *::before, *::after { box-sizing: border-box; }

html {
  scroll-behavior: smooth;
  scroll-padding-top: 76px;
  -webkit-text-size-adjust: 100%;
}

body {
  margin: 0;
  min-width: 320px;
  background: var(--canvas);
  color: var(--ink);
  font-family: var(--font);
  font-size: 14.5px;
  line-height: 1.7;
  -webkit-font-smoothing: antialiased;
  transition: background-color 0.3s ease, color 0.3s ease;
}

h1, h2, h3, p, ul, ol { margin-top: 0; }
a { color: inherit; }
::selection { background: var(--accent-soft); color: var(--ink); }

:focus-visible {
  outline: 2px solid var(--accent);
  outline-offset: 2px;
  border-radius: 3px;
}

.sr-only {
  position: absolute !important;
  width: 1px;
  height: 1px;
  padding: 0;
  margin: -1px;
  overflow: hidden;
  clip: rect(0, 0, 0, 0);
  white-space: nowrap;
  border: 0;
}

.skip-link {
  position: fixed;
  top: 10px;
  left: 10px;
  z-index: 100;
  padding: 8px 14px;
  border-radius: 6px;
  background: var(--ink);
  color: var(--bg);
  font-size: 0.82rem;
  text-decoration: none;
  transform: translateY(-180%);
  transition: transform 0.2s ease;
}
.skip-link:focus { transform: translateY(0); }

/* ---------- Header ---------- */
.site-header {
  position: sticky;
  top: 0;
  z-index: 60;
  background: var(--header-bg);
  -webkit-backdrop-filter: blur(12px) saturate(1.3);
  backdrop-filter: blur(12px) saturate(1.3);
  border-bottom: 1px solid var(--line);
  transition: background-color 0.3s ease, border-color 0.3s ease;
}

.nav {
  position: relative;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 20px;
  max-width: var(--max);
  min-height: 64px;
  margin: 0 auto;
  padding: 0 var(--pad);
}

.brand {
  display: inline-flex;
  align-items: baseline;
  min-width: 0;
  color: var(--ink);
  font-family: var(--font-display);
  font-size: 1.25rem;
  font-weight: 400;
  letter-spacing: 0.02em;
  line-height: 1;
  text-transform: uppercase;
  text-decoration: none;
  transition: color 0.2s ease;
}
.brand:hover { color: var(--accent-dark); }
.brand-name {
  max-width: min(40vw, 260px);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.nav-links {
  position: absolute;
  left: 50%;
  top: 50%;
  transform: translate(-50%, -50%);
  display: flex;
  align-items: center;
  gap: 2px;
  margin: 0;
  padding: 0;
  list-style: none;
}
.nav-links a {
  display: inline-block;
  padding: 7px 12px;
  border-radius: 999px;
  color: var(--muted);
  font-size: 0.7rem;
  font-weight: 600;
  letter-spacing: 0.09em;
  text-transform: uppercase;
  text-decoration: none;
  transition: color 0.2s ease, background-color 0.2s ease;
}
.nav-links a:hover,
.nav-links a:focus-visible {
  color: var(--ink);
  background: var(--accent-soft);
}

.nav-cta {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-height: 38px;
  padding: 0 18px;
  border: 1.5px solid var(--ink);
  border-radius: 999px;
  background: var(--accent);
  color: #0a1410;
  font-family: var(--font-mono);
  font-size: 0.68rem;
  font-weight: 700;
  letter-spacing: 0.09em;
  text-transform: uppercase;
  text-decoration: none;
  white-space: nowrap;
  transition: background-color 0.2s ease, border-color 0.2s ease, color 0.2s ease;
}
.nav-cta:hover { background: var(--ink); border-color: var(--ink); color: var(--on-ink); }

.nav-tools {
  display: flex;
  align-items: center;
  gap: 8px;
  flex: 0 0 auto;
}

.theme-toggle {
  position: absolute;
  width: 1px;
  height: 1px;
  opacity: 0;
}
.theme-toggle-label {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 40px;
  height: 40px;
  border: 1.5px solid var(--line-strong);
  border-radius: 50%;
  background: var(--bg);
  color: var(--ink);
  cursor: pointer;
  transition: border-color 0.2s ease, color 0.2s ease, background-color 0.2s ease;
}
.theme-toggle-label:hover {
  border-color: var(--accent-dark);
  background: var(--accent-soft);
  color: var(--accent-dark);
}
.theme-toggle:focus-visible + .theme-toggle-label { outline: 2px solid var(--accent); outline-offset: 2px; }
.theme-icon { width: 17px; height: 17px; display: block; }
.theme-icon-sun { display: none; }
.theme-toggle:checked + .theme-toggle-label .theme-icon-sun { display: block; }
.theme-toggle:checked + .theme-toggle-label .theme-icon-moon { display: none; }

.nav-toggle,
.nav-toggle-label { display: none; }

/* ---------- Hero ---------- */
.hero {
  border-bottom: 1px solid var(--line);
}
.hero-stage {
  position: relative;
  overflow: hidden;
  isolation: isolate;
}
.hero-aurora {
  position: absolute;
  inset: 0;
  z-index: -1;
  pointer-events: none;
  background:
    radial-gradient(40% 58% at 84% 16%, rgba(47, 213, 117, 0.4), transparent 70%),
    radial-gradient(32% 48% at 6% 88%, rgba(99, 240, 161, 0.3), transparent 72%),
    radial-gradient(28% 42% at 52% 108%, rgba(23, 169, 138, 0.24), transparent 72%),
    linear-gradient(180deg, var(--bg), var(--bg-2));
}
.hero-aurora::after {
  content: "";
  position: absolute;
  inset: 0;
  background-image: radial-gradient(var(--dot) 1px, transparent 1.5px);
  background-size: 18px 18px;
  opacity: 0.55;
  -webkit-mask-image: linear-gradient(180deg, transparent, #000 28%, #000 72%, transparent);
  mask-image: linear-gradient(180deg, transparent, #000 28%, #000 72%, transparent);
}
body:has(#theme-toggle:checked) .hero-aurora {
  background:
    radial-gradient(44% 62% at 82% 14%, rgba(47, 213, 117, 0.26), transparent 70%),
    radial-gradient(34% 50% at 4% 92%, rgba(23, 169, 138, 0.2), transparent 72%),
    radial-gradient(30% 44% at 56% 108%, rgba(99, 240, 161, 0.12), transparent 72%),
    linear-gradient(180deg, #0f2219, #0a1611);
}
body:has(#theme-toggle:checked) .hero-aurora::after { opacity: 0.75; }

.glass-lens {
  position: absolute;
  right: clamp(18px, 7vw, 84px);
  bottom: clamp(22px, 6vw, 56px);
  z-index: 3;
  width: 200px;
  height: 200px;
  border-radius: 100px;
  overflow: hidden;
  border: 1px solid rgba(255, 255, 255, 0.45);
  background-color: rgb(255 255 255 / 0.12);
  box-shadow:
    0 18px 44px rgb(0 0 0 / 0.22),
    inset 0 1px 0 rgb(255 255 255 / 0.65),
    inset 0 -1px 0 rgb(255 255 255 / 0.18);
  cursor: grab;
  touch-action: none;
  user-select: none;
  transition: transform 0.18s ease, box-shadow 0.2s ease, border-color 0.2s ease;
}
.glass-lens[data-mode="simple"] { background-color: rgba(255, 255, 255, 0.74); }
.glass-lens[data-mode="opaque"] { background-color: #f7fbf9; }
body:has(#theme-toggle:checked) .glass-lens {
  border-color: rgba(234, 245, 238, 0.22);
  background-color: rgba(234, 245, 238, 0.08);
  box-shadow:
    0 18px 46px rgba(0, 0, 0, 0.5),
    inset 0 1px 0 rgba(255, 255, 255, 0.28),
    0 0 0 1px rgba(99, 240, 161, 0.08);
}
body:has(#theme-toggle:checked) .glass-lens[data-mode="simple"] { background-color: rgba(18, 38, 29, 0.66); }
body:has(#theme-toggle:checked) .glass-lens[data-mode="opaque"] { background-color: #0c1a13; }
.glass-lens.is-dragging {
  cursor: grabbing;
  transform: scale(1.04);
}

.hero-inner {
  max-width: var(--max);
  margin: 0 auto;
  padding: clamp(48px, 7vw, 84px) var(--pad) clamp(40px, 5vw, 60px);
}

.hero-meta {
  display: flex;
  align-items: center;
  gap: 8px;
  margin: 0 0 16px;
  color: var(--accent-dark);
  font-size: 0.7rem;
  font-weight: 600;
  letter-spacing: 0.1em;
  text-transform: uppercase;
}
.hero-meta::before {
  content: "";
  flex: 0 0 auto;
  width: 8px;
  height: 8px;
  border-radius: 50%;
  background: var(--accent);
}

.hero-names { margin: 0; }
.hero-id {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: clamp(16px, 3vw, 36px);
  min-width: 0;
}
.hero-mark {
  display: grid;
  place-items: center;
  flex: 0 0 auto;
  width: clamp(92px, 13vw, 160px);
  height: clamp(92px, 13vw, 160px);
  border: 1.5px solid var(--ink);
  border-radius: 50%;
  background: var(--accent);
  color: #0a1410;
  font-family: var(--font-display);
  font-size: clamp(2.4rem, 5.6vw, 4.5rem);
  line-height: 1;
  letter-spacing: 0.02em;
  box-shadow: 0 0 0 6px var(--accent-soft), 0 20px 42px -20px rgba(47, 213, 117, 0.55);
}
.hero-name {
  flex: 1 1 auto;
  min-width: 0;
  margin: 0;
  color: var(--ink);
  font-family: var(--font-display);
  font-size: clamp(3.4rem, 9vw, 6.8rem);
  font-weight: 400;
  line-height: 0.92;
  letter-spacing: 0.012em;
  text-transform: uppercase;
  overflow-wrap: anywhere;
}
.hero-name span { display: block; }
.hero-name .hero-line-2 { color: var(--accent-dark); }

.hero-headline {
  max-width: 58ch;
  margin: 18px 0 0;
  color: var(--muted);
  font-size: clamp(0.82rem, 1.2vw, 0.9rem);
  line-height: 1.8;
}

.hero-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 10px;
  margin-top: 26px;
}

.btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 8px;
  min-height: 46px;
  padding: 0 22px;
  border: 1.5px solid var(--ink);
  border-radius: 999px;
  font-family: var(--font-mono);
  font-size: 0.72rem;
  font-weight: 700;
  letter-spacing: 0.09em;
  text-transform: uppercase;
  text-decoration: none;
  transition: background-color 0.2s ease, color 0.2s ease, border-color 0.2s ease;
}
.btn-primary { border-color: var(--ink); background: var(--accent); color: #0a1410; }
.btn-primary:hover { background: var(--accent-deep); border-color: var(--ink); }
.btn-secondary { background: var(--bg); color: var(--ink); border-color: var(--ink); }
.btn-secondary:hover { background: var(--ink); border-color: var(--ink); color: var(--on-ink); }
.btn-arrow { font-size: 0.95em; line-height: 1; }

/* ---------- Sections ---------- */
.section {
  max-width: var(--max);
  margin: 0 auto;
  padding: clamp(40px, 5.5vw, 60px) var(--pad);
}

.section--about {
  max-width: none;
  background:
    radial-gradient(46% 120% at 92% 0%, rgba(47, 213, 117, 0.12), transparent 70%),
    var(--bg-2);
  border-bottom: 1px solid var(--line);
}
body:has(#theme-toggle:checked) .section--about {
  background:
    radial-gradient(46% 120% at 92% 0%, rgba(47, 213, 117, 0.14), transparent 70%),
    var(--bg-2);
}
.section--about .section-inner {
  max-width: var(--max);
  margin: 0 auto;
}

.sec-head {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 8px 20px;
  margin-bottom: 20px;
  padding-bottom: 12px;
  border-bottom: 1px solid var(--line);
}
.sec-title-row {
  display: flex;
  align-items: baseline;
  gap: 12px;
}
.sec-no {
  color: var(--accent-dark);
  font-size: 0.74rem;
  font-weight: 600;
  letter-spacing: 0.08em;
  font-variant-numeric: tabular-nums;
}
.sec-head h2 {
  margin: 0;
  font-family: var(--font-display);
  font-size: clamp(1.75rem, 3vw, 2.35rem);
  font-weight: 400;
  line-height: 1;
  letter-spacing: 0.015em;
  text-transform: uppercase;
}
.sec-note {
  color: var(--muted);
  font-size: 0.66rem;
  font-weight: 500;
  letter-spacing: 0.08em;
  text-transform: uppercase;
}
.about-body {
  max-width: 76ch;
  margin: 0;
  padding-left: 20px;
  border-left: 3px solid var(--accent);
  color: var(--ink);
  font-size: 1.04rem;
  line-height: 1.8;
}

/* ---------- Rows (skills, experience, education) ---------- */
.rows {
  margin: 0;
  padding: 0;
  list-style: none;
  border-top: 1px solid var(--line);
}
.row {
  display: grid;
  grid-template-columns: 34px minmax(0, 0.95fr) minmax(0, 1.05fr);
  gap: 6px 20px;
  align-items: start;
  padding: 20px 10px;
  border-bottom: 1px solid var(--line);
  border-radius: 8px;
  transition: background-color 0.2s ease;
}
.row:hover { background: rgba(47, 213, 117, 0.07); }
.row-no {
  padding-top: 2px;
  color: var(--accent-dark);
  font-size: 0.72rem;
  font-weight: 600;
  letter-spacing: 0.06em;
  font-variant-numeric: tabular-nums;
}
.row-main { min-width: 0; }
.row-title {
  margin: 0;
  font-size: 0.96rem;
  font-weight: 600;
  line-height: 1.45;
  overflow-wrap: anywhere;
  transition: color 0.2s ease;
}
.row:hover .row-title { color: var(--accent-dark); }
.row-sub {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 4px 10px;
  margin: 5px 0 0;
  color: var(--muted);
  font-size: 0.88rem;
  line-height: 1.5;
}
.row-dates {
  display: inline-block;
  padding: 2px 10px;
  border: 1px solid var(--line-strong);
  border-radius: 999px;
  color: var(--muted);
  font-size: 0.74rem;
  letter-spacing: 0.03em;
  white-space: nowrap;
}
.row-note {
  margin: 8px 0 0;
  color: var(--muted);
  font-size: 0.9rem;
  line-height: 1.65;
}
.row-side { justify-self: end; max-width: 100%; }

/* ---------- Skills stack ---------- */
.skill-stack {
  margin: 0;
  padding: 0 0 8px;
  list-style: none;
}
.skill-card {
  position: sticky;
  top: min(calc(84px + var(--i) * 16px), 46vh);
  z-index: calc(var(--i) + 1);
  margin: 0 0 18px;
  padding: 24px 26px;
  border: 1px solid var(--line-strong);
  border-top: 3px solid var(--accent);
  border-radius: 16px;
  background: var(--surface-grad);
  box-shadow: var(--shadow-card), inset 0 1px 0 rgba(255, 255, 255, 0.5);
  transition: border-color 0.2s ease, background-color 0.2s ease, box-shadow 0.2s ease;
}
body:has(#theme-toggle:checked) .skill-card { box-shadow: var(--shadow-card), inset 0 1px 0 rgba(255, 255, 255, 0.06); }
.skill-card:last-child { margin-bottom: 0; }
.skill-card:hover {
  border-color: var(--accent-dark);
  border-top-color: var(--accent-dark);
  background: var(--card-hover);
  box-shadow: var(--shadow-lift), inset 0 1px 0 rgba(255, 255, 255, 0.28);
}
.skill-head {
  display: flex;
  align-items: baseline;
  gap: 12px;
  margin-bottom: 14px;
}
.skill-no {
  display: inline-grid;
  place-items: center;
  flex: 0 0 auto;
  min-width: 30px;
  height: 24px;
  padding: 0 8px;
  border-radius: 999px;
  background: var(--accent-soft);
  color: var(--accent-dark);
  font-size: 0.68rem;
  font-weight: 700;
  letter-spacing: 0.06em;
  font-variant-numeric: tabular-nums;
}
.skill-title {
  margin: 0;
  font-family: var(--font-display);
  font-size: clamp(1.4rem, 2.6vw, 1.9rem);
  font-weight: 400;
  line-height: 1.05;
  letter-spacing: 0.015em;
  text-transform: uppercase;
  overflow-wrap: anywhere;
}

.chips {
  display: flex;
  flex-wrap: wrap;
  justify-content: flex-start;
  gap: 6px;
  margin: 0;
  padding: 0;
  list-style: none;
}
.chips li {
  flex: 0 0 auto;
  white-space: nowrap;
  padding: 5px 11px;
  border: 1px solid var(--dash);
  border-radius: 999px;
  background: var(--bg);
  color: var(--ink);
  font-size: 0.7rem;
  line-height: 1.4;
  transition: border-color 0.2s ease, background-color 0.2s ease, color 0.2s ease;
}
body:has(#theme-toggle:checked) .chips li {
  background: rgba(47, 213, 117, 0.08);
  border-color: rgba(120, 235, 170, 0.3);
  color: #d9efe3;
}
.chips li:hover { border-color: var(--accent-dark); background: var(--accent-soft); }
body:has(#theme-toggle:checked) .chips li:hover { color: var(--ink); }

.row-bullets-wrap { margin-top: 10px; }
.row-bullets {
  display: grid;
  gap: 6px;
  margin: 0;
  padding: 0;
  list-style: none;
  color: var(--muted);
  font-size: 0.88rem;
  line-height: 1.6;
}
.row-bullets li { position: relative; padding-left: 14px; }
.row-bullets li::before {
  content: "";
  position: absolute;
  top: 0.62em;
  left: 0;
  width: 4px;
  height: 4px;
  border-radius: 50%;
  background: var(--accent-dark);
}

/* ---------- Projects: swipe card deck ---------- */
.work-track {
  display: flex;
  align-items: stretch;
  gap: 0;
  margin: 0 -6px;
  padding: 8px 6px 26px;
  list-style: none;
  overflow-x: auto;
  overflow-y: hidden;
  scroll-snap-type: x mandatory;
  scroll-padding-inline: 12px;
  -webkit-overflow-scrolling: touch;
  scrollbar-width: thin;
  scrollbar-color: var(--accent) var(--accent-soft);
}
.work-track::-webkit-scrollbar { height: 6px; }
.work-track::-webkit-scrollbar-track { border-radius: 999px; background: var(--accent-soft); }
.work-track::-webkit-scrollbar-thumb { border-radius: 999px; background: var(--accent); }

.work-item {
  display: flex;
  flex: 0 0 auto;
  width: min(80vw, 340px);
  padding: 0 8px;
  scroll-snap-align: center;
}
.work-item:nth-child(4n+1) { --card-bg: linear-gradient(160deg, #e9f9f0 0%, #dff5e8 100%); --card-accent: #1fb862; --card-solid: #e6f8ee; }
.work-item:nth-child(4n+2) { --card-bg: linear-gradient(160deg, #f3f9e0 0%, #ebf6d2 100%); --card-accent: #74ad2a; --card-solid: #f1f8dc; }
.work-item:nth-child(4n+3) { --card-bg: linear-gradient(160deg, #e4f6f2 0%, #d7f1eb 100%); --card-accent: #12a385; --card-solid: #e0f5f0; }
.work-item:nth-child(4n+4) { --card-bg: linear-gradient(160deg, #edf5ea 0%, #e2f0e0 100%); --card-accent: #4f9c58; --card-solid: #eaf3e6; }

body:has(#theme-toggle:checked) .work-item:nth-child(4n+1) { --card-bg: linear-gradient(160deg, #12331f 0%, #0d2417 100%); --card-accent: #4be592; --card-solid: #0f2a1b; }
body:has(#theme-toggle:checked) .work-item:nth-child(4n+2) { --card-bg: linear-gradient(160deg, #202f13 0%, #18240f 100%); --card-accent: #a9ea5f; --card-solid: #1b2911; }
body:has(#theme-toggle:checked) .work-item:nth-child(4n+3) { --card-bg: linear-gradient(160deg, #0d2f2a 0%, #09231f 100%); --card-accent: #48e2c0; --card-solid: #0b2723; }
body:has(#theme-toggle:checked) .work-item:nth-child(4n+4) { --card-bg: linear-gradient(160deg, #163023 0%, #10251a 100%); --card-accent: #7cd08f; --card-solid: #12291d; }

.work-card {
  display: flex;
  flex-direction: column;
  width: 100%;
  padding: 24px 22px;
  border: 1px solid var(--line-strong);
  border-top: 3px solid var(--card-accent, var(--accent));
  border-radius: 18px;
  background: var(--card-bg, var(--bg));
  box-shadow:
    0 6px 0 -2px var(--card-solid, var(--bg)),
    0 7px 0 -2px var(--line-strong),
    0 12px 0 -5px var(--line),
    0 24px 34px -22px rgba(10, 20, 16, 0.42);
  transform: rotate(-1.1deg);
  transition: transform 0.22s ease, box-shadow 0.22s ease, border-color 0.22s ease;
}
body:has(#theme-toggle:checked) .work-card {
  border-color: rgba(234, 245, 238, 0.14);
  box-shadow:
    0 6px 0 -2px var(--card-solid, var(--bg)),
    0 7px 0 -2px var(--line-strong),
    0 12px 0 -5px var(--line),
    0 24px 38px -20px rgba(0, 0, 0, 0.85),
    inset 0 1px 0 rgba(255, 255, 255, 0.06);
}
.work-item:nth-child(4n+2) .work-card { transform: rotate(0.9deg); }
.work-item:nth-child(4n+3) .work-card { transform: rotate(-0.6deg); }
.work-item:nth-child(4n+4) .work-card { transform: rotate(1.1deg); }
.work-card:hover,
.work-card:focus-within {
  border-color: var(--card-accent, var(--accent));
  transform: translateY(-5px) rotate(0deg);
  box-shadow:
    0 7px 0 -2px var(--card-solid, var(--bg)),
    0 8px 0 -2px var(--line-strong),
    0 13px 0 -5px var(--line),
    0 28px 40px -22px rgba(10, 20, 16, 0.48);
}
body:has(#theme-toggle:checked) .work-card:hover,
body:has(#theme-toggle:checked) .work-card:focus-within {
  box-shadow:
    0 7px 0 -2px var(--card-solid, var(--bg)),
    0 8px 0 -2px var(--line-strong),
    0 13px 0 -5px var(--line),
    0 30px 46px -20px rgba(0, 0, 0, 0.9),
    0 0 36px -14px var(--card-accent, var(--accent)),
    inset 0 1px 0 rgba(255, 255, 255, 0.08);
}

.work-top {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
}
.work-no {
  margin: 0;
  color: var(--card-accent, var(--accent-dark));
  font-size: 0.66rem;
  font-weight: 600;
  letter-spacing: 0.1em;
  text-transform: uppercase;
}
.work-grip {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  flex: 0 0 auto;
  width: 36px;
  height: 36px;
  padding: 0;
  border: 1px solid var(--line-strong);
  border-radius: 10px;
  background: rgba(255, 255, 255, 0.62);
  color: var(--ink);
  cursor: grab;
  touch-action: none;
  transition: border-color 0.18s ease, color 0.18s ease, background-color 0.18s ease;
}
.work-grip:hover {
  border-color: var(--card-accent, var(--accent));
  background: var(--bg);
  color: var(--card-accent, var(--accent-dark));
}
.work-grip:active { cursor: grabbing; }
body:has(#theme-toggle:checked) .work-grip { background: rgba(255, 255, 255, 0.07); border-color: rgba(234, 245, 238, 0.24); }
.work-track.is-sorting { scroll-snap-type: none; cursor: grabbing; }
.work-item.is-dragging { position: relative; z-index: 5; }
.work-item.is-dragging .work-card {
  border-color: var(--card-accent, var(--accent));
  transform: translateY(-6px) scale(1.03) rotate(0deg);
  box-shadow:
    0 7px 0 -2px var(--card-solid, var(--bg)),
    0 8px 0 -2px var(--line-strong),
    0 14px 0 -5px var(--line),
    0 30px 44px -20px rgba(10, 20, 16, 0.52);
}
.work-title {
  margin: 10px 0 0;
  font-family: var(--font-display);
  font-size: 1.45rem;
  font-weight: 400;
  line-height: 1.05;
  letter-spacing: 0.015em;
  text-transform: uppercase;
  overflow-wrap: anywhere;
}
.work-desc {
  margin: 10px 0 0;
  color: var(--muted);
  font-size: 0.82rem;
  line-height: 1.72;
}
.work-foot {
  margin-top: auto;
  padding-top: 16px;
}
.work-tech {
  display: flex;
  flex-wrap: wrap;
  gap: 4px 0;
  margin: 0;
  padding: 0;
  list-style: none;
  color: var(--muted);
  font-size: 0.72rem;
}
.work-tech li:not(:last-child)::after {
  content: " \\00b7 ";
  margin: 0 6px;
}
.work-links {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  margin: 14px 0 0;
  padding: 0;
  list-style: none;
}
.work-links a {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 6px;
  min-height: 36px;
  padding: 8px 15px;
  border: 1.5px solid var(--ink);
  border-radius: 999px;
  background: var(--bg);
  color: var(--ink);
  font-size: 0.68rem;
  font-weight: 700;
  letter-spacing: 0.06em;
  line-height: 1.2;
  text-transform: uppercase;
  text-decoration: none;
  transition: background-color 0.2s ease, border-color 0.2s ease, color 0.2s ease;
}
.work-links a:hover { background: var(--accent); border-color: var(--ink); color: #0a1410; }
.link-arrow { font-size: 0.9em; line-height: 1; }

/* ---------- Certifications and achievements ---------- */
.cert-grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(min(100%, 280px), 1fr));
  gap: 16px;
  margin: 0;
  padding: 0;
  list-style: none;
}
.cert-card {
  display: flex;
  flex-direction: column;
  height: 100%;
  padding: 20px;
  border: 1px solid var(--line-strong);
  border-top: 3px solid var(--accent);
  border-radius: 14px;
  background: var(--surface-grad);
  box-shadow: 0 10px 26px -22px rgba(10, 20, 16, 0.34), inset 0 1px 0 rgba(255, 255, 255, 0.5);
  transition: border-color 0.2s ease, box-shadow 0.2s ease, background-color 0.2s ease;
}
body:has(#theme-toggle:checked) .cert-card {
  box-shadow: 0 16px 34px -26px rgba(0, 0, 0, 0.8), inset 0 1px 0 rgba(255, 255, 255, 0.06);
}
.cert-card:hover {
  border-color: var(--accent-dark);
  border-top-color: var(--accent-dark);
  background: var(--card-hover);
  box-shadow: var(--shadow-card), inset 0 1px 0 rgba(255, 255, 255, 0.3);
}
body:has(#theme-toggle:checked) .cert-card:hover {
  box-shadow: var(--shadow-card), 0 0 32px -14px var(--accent), inset 0 1px 0 rgba(255, 255, 255, 0.08);
}
.cert-top {
  display: flex;
  justify-content: space-between;
  gap: 10px;
  margin-bottom: 10px;
  color: var(--accent-dark);
  font-size: 0.66rem;
  font-weight: 600;
  letter-spacing: 0.08em;
  text-transform: uppercase;
}
.cert-card h3 {
  margin: 0;
  font-size: 0.9rem;
  font-weight: 600;
  line-height: 1.45;
  overflow-wrap: anywhere;
}
.cert-meta { margin: 6px 0 0; color: var(--muted); font-size: 0.76rem; line-height: 1.55; }

.achievement-list {
  margin: 0;
  padding: 0;
  list-style: none;
  border-top: 1px solid var(--line);
}
.achievement-list li {
  position: relative;
  padding: 14px 8px 14px 22px;
  border-bottom: 1px solid var(--line);
  color: var(--ink);
  font-size: 0.94rem;
  line-height: 1.65;
  transition: background-color 0.2s ease;
}
.achievement-list li:hover { background: rgba(47, 213, 117, 0.07); }
.achievement-list li::before {
  content: "";
  position: absolute;
  top: 1.32em;
  left: 8px;
  width: 5px;
  height: 5px;
  border-radius: 50%;
  background: var(--accent);
}

/* ---------- Contact footer ---------- */
.contact {
  position: relative;
  overflow: hidden;
  background: var(--night);
  color: #eaf5ee;
  border-top: 1px solid var(--line);
}
.contact::before {
  content: "";
  position: absolute;
  inset: 0;
  pointer-events: none;
  background:
    radial-gradient(42% 90% at 88% 0%, rgba(47, 213, 117, 0.24), transparent 70%),
    radial-gradient(34% 70% at 4% 100%, rgba(23, 169, 138, 0.16), transparent 72%);
}
body:has(#theme-toggle:checked) .contact {
  border-top-color: rgba(99, 240, 161, 0.18);
}
body:has(#theme-toggle:checked) .contact::before {
  background:
    radial-gradient(46% 95% at 88% 0%, rgba(47, 213, 117, 0.22), transparent 70%),
    radial-gradient(36% 72% at 4% 100%, rgba(23, 169, 138, 0.18), transparent 72%);
}
.contact-inner {
  position: relative;
  z-index: 1;
  max-width: var(--max);
  margin: 0 auto;
  padding: clamp(40px, 5.5vw, 60px) var(--pad) clamp(28px, 4vw, 40px);
}
.contact-label {
  margin: 0 0 10px;
  color: var(--accent-bright);
  font-size: 0.66rem;
  font-weight: 600;
  letter-spacing: 0.13em;
  text-transform: uppercase;
}
.contact-title {
  margin: 0;
  color: #ffffff;
  font-family: var(--font-display);
  font-size: clamp(1.9rem, 4vw, 2.8rem);
  font-weight: 400;
  line-height: 1;
  letter-spacing: 0.015em;
  text-transform: uppercase;
}

.contact-email {
  display: inline-block;
  margin-top: 14px;
  color: var(--accent-bright);
  font-size: clamp(0.92rem, 1.7vw, 1.08rem);
  font-weight: 600;
  text-decoration: underline;
  text-underline-offset: 4px;
  overflow-wrap: anywhere;
  transition: color 0.2s ease;
}
.contact-email:hover { color: #ffffff; }

.contact-details {
  display: flex;
  flex-wrap: wrap;
  align-items: flex-start;
  justify-content: space-between;
  gap: 20px 40px;
  margin-top: 26px;
  padding-top: 22px;
  border-top: 1px solid rgba(234, 245, 238, 0.14);
}
.contact-facts {
  display: flex;
  flex-wrap: wrap;
  gap: 10px 36px;
  margin: 0;
  padding: 0;
  list-style: none;
}
.contact-facts li { display: grid; gap: 2px; }
.contact-fact-label {
  color: rgba(234, 245, 238, 0.62);
  font-size: 0.64rem;
  font-weight: 600;
  letter-spacing: 0.1em;
  text-transform: uppercase;
}
.contact-fact-value { color: #eaf5ee; font-size: 0.8rem; overflow-wrap: anywhere; }
.contact-fact-value a { color: #eaf5ee; text-decoration: none; transition: color 0.2s ease; }
.contact-fact-value a:hover { color: var(--accent-bright); text-decoration: underline; }

.contact-links { display: flex; flex-wrap: wrap; gap: 8px; margin: 0; padding: 0; list-style: none; }
.contact-link {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 6px;
  min-height: 38px;
  padding: 9px 15px;
  border: 1px solid rgba(234, 245, 238, 0.28);
  border-radius: 999px;
  background: transparent;
  color: #eaf5ee;
  font-size: 0.68rem;
  font-weight: 700;
  letter-spacing: 0.06em;
  text-transform: uppercase;
  text-decoration: none;
  transition: border-color 0.2s ease, background-color 0.2s ease, color 0.2s ease;
}
.contact-link:hover {
  border-color: var(--accent-bright);
  background: rgba(99, 240, 161, 0.12);
  color: var(--accent-bright);
}

.footer-bar {
  position: relative;
  z-index: 1;
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 8px 20px;
  max-width: var(--max);
  margin: 0 auto;
  padding: 16px var(--pad) 20px;
  border-top: 1px solid rgba(234, 245, 238, 0.12);
  color: rgba(234, 245, 238, 0.62);
  font-size: 0.68rem;
}
.footer-bar p { margin: 0; }
.footer-bar a { color: rgba(234, 245, 238, 0.62); text-decoration: none; transition: color 0.2s ease; }
.footer-bar a:hover { color: var(--accent-bright); text-decoration: underline; text-underline-offset: 2px; }

/* ---------- Responsive ---------- */
@media (max-width: 820px) {
  html { scroll-padding-top: 68px; }

  .nav {
    min-height: 60px;
    padding: 0 64px 0 20px;
    flex-wrap: wrap;
  }
  .brand { font-size: 0.98rem; }
  .nav-cta { min-height: 34px; padding: 0 13px; font-size: 0.76rem; }
  .theme-toggle-label { width: 38px; height: 38px; }

  .nav-toggle {
    display: block;
    position: absolute;
    top: 16px;
    right: 14px;
    width: 1px;
    height: 1px;
    opacity: 0;
  }
  .nav-toggle-label {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    position: absolute;
    top: 11px;
    right: 14px;
    width: 38px;
    height: 38px;
    border: 1px solid var(--line-strong);
    border-radius: 10px;
    background: var(--bg);
    cursor: pointer;
    transition: background-color 0.2s ease, border-color 0.2s ease;
  }
  .nav-toggle-label:hover { background: var(--bg-2); border-color: var(--accent-dark); }
  .nav-bars { display: flex; flex-direction: column; gap: 4px; width: 15px; }
  .nav-bars span { display: block; height: 1.5px; border-radius: 2px; background: var(--ink); transition: transform 0.25s ease, opacity 0.2s ease; }
  .nav-toggle:focus-visible + .nav-toggle-label { outline: 2px solid var(--accent); outline-offset: 2px; }
  .nav-toggle:checked + .nav-toggle-label .nav-bars span:nth-child(1) { transform: translateY(5.5px) rotate(45deg); }
  .nav-toggle:checked + .nav-toggle-label .nav-bars span:nth-child(2) { opacity: 0; }
  .nav-toggle:checked + .nav-toggle-label .nav-bars span:nth-child(3) { transform: translateY(-5.5px) rotate(-45deg); }

  .nav-links {
    position: absolute;
    left: 0;
    right: 0;
    top: 100%;
    transform: none;
    flex-direction: column;
    align-items: stretch;
    gap: 0;
    max-height: 0;
    margin: 0;
    padding: 0 20px;
    overflow: hidden;
    background: var(--bg);
    border-bottom: 1px solid transparent;
    opacity: 0;
    pointer-events: none;
    transition: max-height 0.3s ease, opacity 0.2s ease, padding 0.3s ease, border-color 0.3s ease;
  }
  .nav-toggle:checked ~ .nav-links {
    max-height: 420px;
    padding: 4px 20px 14px;
    border-bottom-color: var(--line);
    opacity: 1;
    pointer-events: auto;
    box-shadow: 0 22px 34px -24px rgba(0, 0, 0, 0.5);
  }
  body:has(#theme-toggle:checked) .nav-toggle:checked ~ .nav-links {
    box-shadow: 0 22px 36px -18px rgba(0, 0, 0, 0.85);
  }
  .nav-links li { border-top: 1px solid var(--line); }
  .nav-links a {
    display: flex;
    align-items: center;
    min-height: 44px;
    padding: 10px 8px;
    border-radius: 8px;
    font-size: 0.9rem;
  }
  .nav-links a:hover, .nav-links a:focus-visible { background: var(--accent-soft); color: var(--ink); }

  .row { grid-template-columns: 28px minmax(0, 1fr); }
  .row-side { grid-column: 2; justify-self: start; margin-top: 8px; }
  .row-side > .row-sub { margin-top: 0; }

  .skill-card {
    top: min(calc(72px + var(--i) * 12px), 42vh);
    margin-bottom: 14px;
    padding: 20px;
    border-radius: 14px;
  }
}

@media (max-width: 640px) {
  :root { --pad: 18px; }
  body { font-size: 14px; }

  .hero-inner { padding-top: 32px; padding-bottom: 190px; }
  .glass-lens { right: 18px; bottom: 16px; width: 150px; height: 150px; border-radius: 75px; }
  .hero-id { gap: 12px; }
  .hero-name { font-size: clamp(2.7rem, 12.5vw, 3.8rem); }
  .hero-headline { margin-top: 14px; font-size: 0.86rem; }
  .hero-actions { margin-top: 20px; }
  .hero-mark {
    width: 84px;
    height: 84px;
    font-size: 2.15rem;
    box-shadow: 0 0 0 4px var(--accent-soft), 0 16px 32px -18px rgba(47, 213, 117, 0.5);
  }
  .hero-actions .btn { flex: 1 1 auto; }

  .section { padding: 34px var(--pad); }
  .sec-head { flex-direction: column; gap: 2px; margin-bottom: 16px; padding-bottom: 10px; }
  .about-body { padding-left: 14px; font-size: 0.98rem; line-height: 1.75; }

  .row { gap: 4px 14px; padding: 16px 2px; }
  .row-title { font-size: 0.93rem; }
  .row-bullets { font-size: 0.85rem; }

  .skill-stack { padding-bottom: 0; }
  .skill-card {
    position: relative;
    top: auto;
    margin-bottom: 12px;
    padding: 18px 16px;
    border-radius: 12px;
  }
  .skill-head { margin-bottom: 12px; }
  .skill-title { font-size: 1.35rem; }

  .work-track {
    margin: 0 calc(var(--pad) * -1);
    padding: 8px var(--pad) 20px;
    scroll-padding-inline: var(--pad);
  }
  .work-item { width: min(82vw, 320px); padding: 0 6px; }
  .work-title { font-size: 1.3rem; }
  .work-links a, .contact-link { min-height: 40px; }

  .achievement-list li { padding-left: 18px; font-size: 0.9rem; }
  .achievement-list li::before { left: 4px; }

  .contact-details { gap: 18px; }
  .footer-bar { padding-bottom: 22px; }
}

@media (max-width: 420px) {
  .nav { padding-right: 60px; padding-left: 16px; }
  .nav-cta { display: none; }
  .hero-mark { width: 74px; height: 74px; font-size: 1.9rem; }
  .hero-name { font-size: clamp(2.35rem, 12.6vw, 3.3rem); }
  .skill-card { padding: 16px 14px; }
  .work-card { padding: 18px 16px; }
  .cert-card { padding: 18px 16px; }
  .contact-facts { gap: 10px 24px; }
}

@media (max-width: 360px) {
  .hero-inner { padding-bottom: 170px; }
  .glass-lens { width: 128px; height: 128px; border-radius: 64px; }
  .hero-name { font-size: 2.25rem; }
  .hero-mark { width: 64px; height: 64px; font-size: 1.6rem; }
  .hero-meta { font-size: 0.64rem; }
}

@media (prefers-reduced-motion: reduce) {
  html { scroll-behavior: auto; }
  *, *::before, *::after {
    scroll-behavior: auto !important;
    transition-duration: 0.01ms !important;
    animation-duration: 0.01ms !important;
    animation-iteration-count: 1 !important;
  }
}
`;

function sectionHead(title, id, number, note) {
  return `<div class="sec-head">
        <div class="sec-title-row">
          <span class="sec-no" aria-hidden="true">${number}</span>
          <h2 id="${id}-title">${escapeHtml(title)}</h2>
        </div>
        ${note ? `<span class="sec-note">${escapeHtml(note)}</span>` : ''}
      </div>`;
}

/**
 * Build the HTML document.
 * @param {object} data Cleaned resume data.
 * @param {{ year?: number }} [options]
 */
export function renderPortfolio(data, options = {}) {
  const source = data ?? {};
  const name = text(source.name);
  const headline = text(source.headline);
  const about = text(source.about);
  const currentYear = options.year ?? new Date().getFullYear();

  const contactSource = source.contact ?? {};
  const email = safeEmail(contactSource.email);
  const phone = safePhone(contactSource.phone);
  const location = text(contactSource.location);
  const contactLinks = prepareLinks(contactSource.links);

  const education = (Array.isArray(source.education) ? source.education : [])
    .map((item) => ({
      institution: text(item?.institution),
      degree: text(item?.degree),
      field: text(item?.field),
      dates: dateRange(item?.startDate, item?.endDate),
      grade: text(item?.grade),
    }))
    .filter((item) => item.institution || item.degree || item.field);

  const experience = (Array.isArray(source.experience) ? source.experience : [])
    .map((item) => ({
      company: text(item?.company),
      role: text(item?.role),
      dates: dateRange(item?.startDate, item?.endDate),
      location: text(item?.location),
      bullets: (Array.isArray(item?.bullets) ? item.bullets : []).map(text).filter(Boolean),
    }))
    .filter((item) => item.role || item.company || item.bullets.length > 0);

  const skills = Object.entries(source.skills ?? {})
    .map(([category, items]) => ({
      category: text(category),
      items: (Array.isArray(items) ? items : []).map(text).filter(Boolean),
    }))
    .filter((group) => group.category && group.items.length > 0);

  const projects = (Array.isArray(source.projects) ? source.projects : [])
    .map((item) => ({
      title: text(item?.title),
      description: text(item?.description),
      techStack: (Array.isArray(item?.techStack) ? item.techStack : []).map(text).filter(Boolean),
      links: prepareLinks(item?.links),
    }))
    .filter(
      (item) =>
        item.title || item.description || item.techStack.length > 0 || item.links.length > 0
    );

  const certifications = (Array.isArray(source.certifications) ? source.certifications : [])
    .map((item) => ({
      title: text(item?.title),
      issuer: text(item?.issuer),
      date: text(item?.date),
    }))
    .filter((item) => item.title);

  const achievements = (Array.isArray(source.achievements) ? source.achievements : [])
    .map(text)
    .filter(Boolean);

  const summary = buildSummary({ name, headline, about, experience, skills, projects, education });

  const hasContact = Boolean(email || phone || location || contactLinks.length > 0);
  const hasHero = Boolean(name || headline);
  const brandName = name || 'Portfolio';
  const documentTitle = name ? `${name}${headline ? ` \u2014 ${headline}` : ''}` : headline || 'Portfolio';
  const description = about || headline || (name ? `Portfolio of ${name}` : 'Resume portfolio');

  const navItems = [];
  if (summary) navItems.push({ id: 'about', label: 'About' });
  if (skills.length > 0) navItems.push({ id: 'skills', label: 'Skills' });
  if (experience.length > 0) navItems.push({ id: 'experience', label: 'Experience' });
  if (projects.length > 0) navItems.push({ id: 'projects', label: 'Projects' });
  if (hasContact) navItems.push({ id: 'contact', label: 'Contact' });

  let sectionCounter = 0;
  const nextNumber = () => String((sectionCounter += 1)).padStart(2, '0');
  const sections = [];

  if (skills.length > 0) {
    const cards = skills
      .map(
        (group, index) => `<li class="skill-card" style="--i: ${index}">
          <div class="skill-head">
            <span class="skill-no" aria-hidden="true">${String(index + 1).padStart(2, '0')}</span>
            <h3 class="skill-title">${escapeHtml(group.category)}</h3>
          </div>
          <ul class="chips" aria-label="${escapeHtml(group.category)} skills">
            ${group.items.map((item) => `<li>${escapeHtml(item)}</li>`).join('\n')}
          </ul>
        </li>`
      )
      .join('\n');

    sections.push(`<section class="section section--skills" id="skills" aria-labelledby="skills-title">
      ${sectionHead('Skills', 'skills', nextNumber())}
      <ol class="skill-stack">
        ${cards}
      </ol>
    </section>`);
  }

  if (experience.length > 0) {
    const rows = experience
      .map((item, index) => {
        const heading = item.role || item.company;
        const company = item.role && item.company ? item.company : '';
        const subParts = [];
        if (company) subParts.push(`<span>${escapeHtml(company)}</span>`);
        if (item.location) subParts.push(`<span>${escapeHtml(item.location)}</span>`);
        const subHtml = subParts.length ? `<p class="row-sub">${subParts.join('')}</p>` : '';
        const bullets = item.bullets.length
          ? `<ul class="row-bullets">
              ${item.bullets.map((bullet) => `<li>${escapeHtml(bullet)}</li>`).join('\n')}
            </ul>`
          : '';

        return `<li class="row">
          <span class="row-no" aria-hidden="true">${String(index + 1).padStart(2, '0')}</span>
          <div class="row-main">
            <h3 class="row-title">${escapeHtml(heading)}</h3>
            ${subHtml}
          </div>
          <div class="row-side">
            ${item.dates ? `<p class="row-sub"><span class="row-dates">${escapeHtml(item.dates)}</span></p>` : ''}
            ${bullets ? `<div class="row-bullets-wrap">${bullets}</div>` : ''}
          </div>
        </li>`;
      })
      .join('\n');

    sections.push(`<section class="section" id="experience" aria-labelledby="experience-title">
      ${sectionHead('Experience', 'experience', nextNumber())}
      <ol class="rows">
        ${rows}
      </ol>
    </section>`);
  }

  if (projects.length > 0) {
    const cards = projects
      .map((item, index) => {
        const tech = item.techStack.length
          ? `<ul class="work-tech" aria-label="Technologies">
              ${item.techStack.map((techItem) => `<li>${escapeHtml(techItem)}</li>`).join('\n')}
            </ul>`
          : '';
        const links = item.links.length
          ? `<ul class="work-links" aria-label="Project links">
              ${item.links
                .map(
                  (link) => `<li><a href="${escapeHtml(link.url)}" ${externalLinkAttrs()}>${escapeHtml(link.label)}<span class="link-arrow" aria-hidden="true">\u2197</span><span class="sr-only"> for ${escapeHtml(item.title || 'project')} (opens in a new tab)</span></a></li>`
                )
                .join('\n')}
            </ul>`
          : '';

        const grip = projects.length > 1
          ? `<button type="button" class="work-grip" aria-label="Drag to reorder project ${String(index + 1).padStart(2, '0')}. Use left and right arrow keys to move it." title="Drag to reorder">
              <svg viewBox="0 0 12 16" width="10" height="14" fill="currentColor" aria-hidden="true"><circle cx="3" cy="3" r="1.5"/><circle cx="9" cy="3" r="1.5"/><circle cx="3" cy="8" r="1.5"/><circle cx="9" cy="8" r="1.5"/><circle cx="3" cy="13" r="1.5"/><circle cx="9" cy="13" r="1.5"/></svg>
            </button>`
          : '';

        return `<li class="work-item">
          <article class="work-card">
            <div class="work-top">
              <p class="work-no">Project ${String(index + 1).padStart(2, '0')}</p>
              ${grip}
            </div>
            ${item.title ? `<h3 class="work-title">${escapeHtml(item.title)}</h3>` : ''}
            ${item.description ? `<p class="work-desc">${escapeHtml(item.description)}</p>` : ''}
            ${tech || links ? `<div class="work-foot">${tech}${links}</div>` : ''}
          </article>
        </li>`;
      })
      .join('\n');

    sections.push(`<section class="section" id="projects" aria-labelledby="projects-title">
      ${sectionHead('Projects', 'projects', nextNumber(), projects.length > 1 ? 'Drag grip to reorder \u00b7 Swipe' : '')}
      <ul class="work-track" tabindex="0" aria-label="Projects">
        ${cards}
      </ul>
    </section>`);
  }

  if (education.length > 0) {
    const rows = education
      .map((item, index) => {
        const heading = item.institution || [item.degree, item.field].filter(Boolean).join(', ');
        const program = item.institution ? [item.degree, item.field].filter(Boolean).join(', ') : '';
        const subParts = [];
        if (program) subParts.push(`<span>${escapeHtml(program)}</span>`);
        if (item.grade) subParts.push(`<span>${escapeHtml(item.grade)}</span>`);

        return `<li class="row">
          <span class="row-no" aria-hidden="true">${String(index + 1).padStart(2, '0')}</span>
          <div class="row-main">
            <h3 class="row-title">${escapeHtml(heading)}</h3>
            ${subParts.length ? `<p class="row-sub">${subParts.join('')}</p>` : ''}
          </div>
          <div class="row-side">
            ${item.dates ? `<p class="row-sub"><span class="row-dates">${escapeHtml(item.dates)}</span></p>` : ''}
          </div>
        </li>`;
      })
      .join('\n');

    sections.push(`<section class="section" id="education" aria-labelledby="education-title">
      ${sectionHead('Education', 'education', nextNumber())}
      <ol class="rows">
        ${rows}
      </ol>
    </section>`);
  }

  if (certifications.length > 0) {
    const cards = certifications
      .map((item, index) => {
        const meta = [item.issuer, item.date].filter(Boolean).map(escapeHtml).join(' \u00b7 ');
        return `<li>
          <article class="cert-card">
            <p class="cert-top"><span>Certification ${String(index + 1).padStart(2, '0')}</span>${item.date ? `<span>${escapeHtml(item.date)}</span>` : ''}</p>
            <h3>${escapeHtml(item.title)}</h3>
            ${meta ? `<p class="cert-meta">${meta}</p>` : ''}
          </article>
        </li>`;
      })
      .join('\n');

    sections.push(`<section class="section" id="certifications" aria-labelledby="certifications-title">
      ${sectionHead('Certifications', 'certifications', nextNumber())}
      <ul class="cert-grid">
        ${cards}
      </ul>
    </section>`);
  }

  if (achievements.length > 0) {
    sections.push(`<section class="section" id="achievements" aria-labelledby="achievements-title">
      ${sectionHead('Achievements', 'achievements', nextNumber())}
      <ul class="achievement-list">
        ${achievements.map((item) => `<li>${escapeHtml(item)}</li>`).join('\n')}
      </ul>
    </section>`);
  }

  // Hero actions only point to sections that exist.
  const heroActions = [];
  if (hasContact) {
    heroActions.push('<a class="btn btn-primary" href="#contact">Contact me</a>');
  }
  if (projects.length > 0) {
    heroActions.push('<a class="btn btn-secondary" href="#projects">View projects</a>');
  } else if (experience.length > 0) {
    heroActions.push('<a class="btn btn-secondary" href="#experience">View experience</a>');
  }

  let heroHtml = '';
  if (hasHero) {
    let nameHtml = escapeHtml(headline);
    if (name) {
      const words = name.split(/\s+/);
      if (words.length === 1) {
        nameHtml = `<span class="hero-line-1">${escapeHtml(words[0])}</span>`;
      } else {
        // Split the name into two lines. Use the first word on line one, the rest on line two.
        nameHtml = `<span class="hero-line-1">${escapeHtml(words[0])}</span><span class="hero-line-2">${escapeHtml(words.slice(1).join(' '))}</span>`;
      }
    }
    const actionsHtml = heroActions.length
      ? `<div class="hero-actions">${heroActions.join('')}</div>`
      : '';
    const headlineHtml = name && headline ? `<p class="hero-headline">${escapeHtml(headline)}</p>` : '';
    const metaHtml = location ? `<p class="hero-meta">${escapeHtml(location)}</p>` : '';
    const initials = initialsOf(name);
    const markHtml = initials
      ? `<span class="hero-mark" aria-hidden="true">${escapeHtml(initials)}</span>`
      : '';

    heroHtml = `<section class="hero" aria-labelledby="hero-title">
      <div class="hero-stage">
        <div class="hero-aurora" aria-hidden="true"></div>
        <div class="hero-inner">
          ${metaHtml}
          <div class="hero-names">
            <div class="hero-id">
              <h1 id="hero-title" class="hero-name">${nameHtml}</h1>
              ${markHtml}
            </div>
          </div>
          ${headlineHtml}
          ${actionsHtml}
        </div>
        <div class="glass-lens" aria-hidden="true" title="Drag the liquid glass"></div>
      </div>
    </section>`;
  } else {
    heroHtml = `<h1 class="sr-only">${escapeHtml(documentTitle)}</h1>`;
  }

  let aboutHtml = '';
  if (summary) {
    aboutHtml = `<section class="section section--about" id="about" aria-labelledby="about-title">
      <div class="section-inner">
        ${sectionHead('About', 'about', nextNumber(), 'Summary')}
        <p class="about-body">${escapeHtml(summary)}</p>
      </div>
    </section>`;
  }

  let contactHtml = '';
  if (hasContact) {
    const facts = [];
    if (phone) {
      facts.push(`<li><span class="contact-fact-label">Phone</span><span class="contact-fact-value"><a href="${escapeHtml(telHref(phone))}">${escapeHtml(phone)}</a></span></li>`);
    }
    if (location) {
      facts.push(`<li><span class="contact-fact-label">Location</span><span class="contact-fact-value">${escapeHtml(location)}</span></li>`);
    }
    const factsHtml = facts.length ? `<ul class="contact-facts">${facts.join('')}</ul>` : '';
    const linksHtml = contactLinks.length
      ? `<ul class="contact-links" aria-label="Online profiles">
          ${contactLinks
            .map(
              (link) => `<li><a class="contact-link" href="${escapeHtml(link.url)}" ${externalLinkAttrs()}>${escapeHtml(link.label)}<span class="link-arrow" aria-hidden="true">\u2197</span><span class="sr-only"> (opens in a new tab)</span></a></li>`
            )
            .join('\n')}
        </ul>`
      : '';
    const detailsHtml = factsHtml || linksHtml
      ? `<div class="contact-details">${factsHtml}${linksHtml}</div>`
      : '';

    contactHtml = `<footer class="contact" id="contact" aria-labelledby="contact-title">
      <div class="contact-inner">
        <p class="contact-label">Contact</p>
        <h2 id="contact-title" class="contact-title">Get in touch</h2>
        ${email ? `<a class="contact-email" href="${escapeHtml(`mailto:${email}`)}">${escapeHtml(email)}</a>` : ''}
        ${detailsHtml}
      </div>
      <div class="footer-bar">
        <p>\u00a9 ${currentYear} ${escapeHtml(brandName)}</p>
        <a href="#top">Back to top <span aria-hidden="true">\u2191</span></a>
      </div>
    </footer>`;
  } else {
    contactHtml = `<footer class="contact">
      <div class="footer-bar">
        <p>\u00a9 ${currentYear} ${escapeHtml(brandName)}</p>
        <a href="#top">Back to top <span aria-hidden="true">\u2191</span></a>
      </div>
    </footer>`;
  }

  const navHtml = navItems.length
    ? `<input type="checkbox" id="nav-toggle" class="nav-toggle" aria-label="Toggle navigation menu">
      <label for="nav-toggle" class="nav-toggle-label" aria-hidden="true">
        <span class="nav-bars"><span></span><span></span><span></span></span>
      </label>
      <ul class="nav-links">
        ${navItems.map((item) => `<li><a href="#${item.id}">${escapeHtml(item.label)}</a></li>`).join('\n')}
      </ul>`
    : '';

  const headerCta = hasContact
    ? `<a class="nav-cta" href="#contact">Contact</a>`
    : projects.length > 0
      ? `<a class="nav-cta" href="#projects">Projects</a>`
      : '';

  const dragScript = hasHero || projects.length > 1 ? `<script>${DRAG_SCRIPT}</script>` : '';

  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <meta name="description" content="${escapeHtml(description)}">
  <meta name="theme-color" content="#f2f6f3">
  <meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data: blob:; base-uri 'none'; form-action 'none'">
  <title>${escapeHtml(documentTitle)}</title>
  <style>${STYLES}</style>
</head>
<body id="top">
  <a class="skip-link" href="#main">Skip to content</a>
  <header class="site-header">
    <nav class="nav" aria-label="Primary">
      <a class="brand" href="#top" aria-label="${escapeHtml(brandName)} \u2014 back to top">
        <span class="brand-name">${escapeHtml(brandName)}</span>
      </a>
      <div class="nav-tools">
        <input type="checkbox" id="theme-toggle" class="theme-toggle" aria-label="Use dark theme">
        <label for="theme-toggle" class="theme-toggle-label" title="Switch light or dark theme">
          <span class="sr-only">Switch light or dark theme</span>
          <svg class="theme-icon theme-icon-moon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z"/></svg>
          <svg class="theme-icon theme-icon-sun" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M2 12h2M20 12h2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M19.1 4.9l-1.4 1.4M6.3 17.7l-1.4 1.4"/></svg>
        </label>
        ${headerCta}
      </div>
      ${navHtml}
    </nav>
  </header>
  <main id="main">
    ${heroHtml}
    ${aboutHtml}
    ${sections.join('\n    ')}
  </main>
  ${contactHtml}
  ${dragScript}
</body>
</html>
`;
}

export default renderPortfolio;
