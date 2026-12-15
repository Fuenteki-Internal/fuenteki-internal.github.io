/*
 * Export of one chart or summary as a PNG image, and of its data as CSV.
 *  - PNG: the element is copied with its computed styles into an SVG foreignObject, drawn
 *    on a canvas at twice its size and downloaded. Level captures and the Montserrat font
 *    are embedded as data URLs so the image looks like the page. When a capture cannot be
 *    read (for example, the page opened from disk), the image is exported without it.
 *  - CSV: the rows of the table attached to the chart, as shown on screen. Spanish uses
 *    ";" as separator, the convention of spreadsheets with decimal comma.
 */
(function (root) {
  'use strict';
  const DH = root.DH;

  const PROPS = [
    'display', 'position', 'top', 'right', 'bottom', 'left', 'z-index', 'box-sizing', 'width', 'height', 'min-width', 'min-height', 'max-width',
    'margin-top', 'margin-right', 'margin-bottom', 'margin-left', 'padding-top', 'padding-right', 'padding-bottom', 'padding-left',
    'border-top-width', 'border-right-width', 'border-bottom-width', 'border-left-width', 'border-top-style', 'border-right-style', 'border-bottom-style', 'border-left-style',
    'border-top-color', 'border-right-color', 'border-bottom-color', 'border-left-color', 'border-top-left-radius', 'border-top-right-radius', 'border-bottom-left-radius', 'border-bottom-right-radius',
    'background-color', 'background-image', 'color', 'opacity', 'visibility', 'overflow', 'transform', 'transform-origin', 'box-shadow',
    'font-family', 'font-size', 'font-weight', 'font-style', 'font-variant-numeric', 'line-height', 'letter-spacing', 'text-align', 'text-transform', 'text-decoration-line', 'white-space', 'text-overflow', 'word-break', 'overflow-wrap', 'vertical-align',
    'flex-direction', 'flex-wrap', 'flex-grow', 'flex-shrink', 'flex-basis', 'align-items', 'align-self', 'align-content', 'justify-content', 'justify-items', 'justify-self', 'gap', 'row-gap', 'column-gap', 'order',
    'grid-template-columns', 'grid-template-rows', 'grid-column', 'grid-row', 'grid-auto-flow',
    'fill', 'fill-opacity', 'stroke', 'stroke-width', 'stroke-opacity', 'stroke-dasharray', 'stroke-linecap', 'stroke-linejoin', 'text-anchor', 'dominant-baseline', 'paint-order', 'shape-rendering', 'image-rendering', 'mix-blend-mode', 'filter',
  ];

  // Inside an SVG drawing only paint and text are copied: geometry stays in the attributes.
  const SVG_PROPS = [
    'display', 'visibility', 'opacity', 'color', 'fill', 'fill-opacity', 'stroke', 'stroke-width', 'stroke-opacity', 'stroke-dasharray', 'stroke-linecap', 'stroke-linejoin',
    'font-family', 'font-size', 'font-weight', 'font-variant-numeric', 'letter-spacing', 'text-anchor', 'dominant-baseline', 'paint-order', 'shape-rendering', 'image-rendering', 'mix-blend-mode', 'filter',
  ];

  function slug(text) {
    const s = String(text || '')
      .normalize('NFD')
      .replace(/[̀-ͯ]/g, '')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 60);
    return 'duskheir-' + (s || 'grafico');
  }

  function toDataUrl(blob) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(reader.result);
      reader.onerror = () => reject(reader.error);
      reader.readAsDataURL(blob);
    });
  }

  // region CSV
  function cellText(v) {
    if (v === null || v === undefined) return '';
    return root.Node && v instanceof root.Node ? v.textContent : String(v);
  }

  /** Downloads headers and rows as a CSV file named after the chart. */
  function csv(name, headers, rows) {
    const sep = DH.i18n.lang === 'es' ? ';' : ',';
    const quote = (v) => {
      const s = cellText(v).replace(/ /g, ' ');
      return s.includes(sep) || /["\r\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
    };
    const text = [headers].concat(rows).map((r) => r.map(quote).join(sep)).join('\r\n');
    DH.dom.download(slug(name) + '.csv', '﻿' + text, 'text/csv;charset=utf-8');
  }
  // endregion

  // region PNG
  let fontCss = null;

  /** @font-face rules of the page fonts (latin subsets), with the files as data URLs. */
  function fonts() {
    if (fontCss) return fontCss;
    fontCss = (async () => {
      const link = root.document.querySelector('link[rel="stylesheet"][href*="fonts.googleapis.com"]');
      if (!link) return '';
      try {
        const css = await (await root.fetch(link.href)).text();
        const rules = css.split('@font-face').slice(1).map((r) => '@font-face' + r.slice(0, r.indexOf('}') + 1)).filter((r) => /U\+0000-00FF|U\+0100-/.test(r));
        const out = [];
        for (const rule of rules) {
          const m = /url\(([^)]+)\)/.exec(rule);
          if (!m) continue;
          const data = await toDataUrl(await (await root.fetch(m[1].replace(/['"]/g, ''))).blob());
          out.push(rule.replace(m[0], 'url(' + data + ')'));
        }
        return out.join('\n');
      } catch (e) {
        return '';
      }
    })();
    return fontCss;
  }

  function copyStyles(src, dst) {
    const cs = root.getComputedStyle(src);
    const inSvg = src.namespaceURI === 'http://www.w3.org/2000/svg' && src.tagName.toLowerCase() !== 'svg';
    let style = '';
    for (const p of inSvg ? SVG_PROPS : PROPS) {
      const v = cs.getPropertyValue(p);
      if (v) style += p + ':' + v + ';';
    }
    dst.setAttribute('style', style);
    dst.removeAttribute('class');
    const a = src.children;
    const b = dst.children;
    for (let i = 0; i < a.length && i < b.length; i++) copyStyles(a[i], b[i]);
  }

  async function inlineImages(clone) {
    for (const el of clone.querySelectorAll('img, image')) {
      const isImg = el.tagName.toLowerCase() === 'img';
      const href = isImg ? el.getAttribute('src') : el.getAttribute('href');
      if (!href || href.startsWith('data:')) continue;
      try {
        const data = await toDataUrl(await (await root.fetch(new URL(href, root.location.href))).blob());
        el.setAttribute(isImg ? 'src' : 'href', data);
      } catch (e) {
        el.remove();
      }
    }
  }

  function backgroundOf(el) {
    for (let n = el; n && n.nodeType === 1; n = n.parentElement) {
      const bg = root.getComputedStyle(n).backgroundColor;
      if (bg && bg !== 'transparent' && !/rgba\(.*,\s*0\)$/.test(bg)) return bg;
    }
    return root.getComputedStyle(root.document.body).backgroundColor || '#ffffff';
  }

  /** Downloads one element of the page as a PNG image. */
  async function png(el, name) {
    el.classList.add('exporting');
    const rect = el.getBoundingClientRect();
    const clone = el.cloneNode(true);
    copyStyles(el, clone);
    const bg = backgroundOf(el);
    el.classList.remove('exporting');
    const pad = 16;
    const w = Math.ceil(rect.width) + pad * 2;
    const hgt = Math.ceil(rect.height) + pad * 2;
    clone.style.margin = '0';
    await inlineImages(clone);
    const css = await fonts();
    const body = new XMLSerializer().serializeToString(clone);
    const svg =
      '<svg xmlns="http://www.w3.org/2000/svg" width="' + w + '" height="' + hgt + '">' +
      (css ? '<style>' + css + '</style>' : '') +
      '<foreignObject x="0" y="0" width="100%" height="100%"><div xmlns="http://www.w3.org/1999/xhtml" style="padding:' + pad + 'px;background:' + bg + ';box-sizing:border-box;width:' + w + 'px;height:' + hgt + 'px">' +
      body +
      '</div></foreignObject></svg>';
    const img = new Image();
    await new Promise((resolve, reject) => {
      img.onload = resolve;
      img.onerror = () => reject(new Error('svg'));
      img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
    });
    const scale = 2;
    const canvas = root.document.createElement('canvas');
    canvas.width = w * scale;
    canvas.height = hgt * scale;
    const ctx = canvas.getContext('2d');
    ctx.scale(scale, scale);
    ctx.drawImage(img, 0, 0);
    const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/png'));
    if (!blob) throw new Error('canvas');
    DH.dom.download(slug(name) + '.png', blob);
  }

  /** Small button that runs an export and reports a failure in its own label. */
  function button(label, title, run) {
    const b = DH.dom.h('button', {
      type: 'button',
      class: 'ghost small',
      title,
      onclick: async () => {
        b.disabled = true;
        try {
          await run();
        } catch (e) {
          b.title = DH.i18n.t('export.error');
          root.alert(DH.i18n.t('export.error'));
        }
        b.disabled = false;
      },
    }, label);
    return b;
  }
  // endregion

  DH.exporter = { png, csv, button, slug };
})(typeof window !== 'undefined' ? window : globalThis);
