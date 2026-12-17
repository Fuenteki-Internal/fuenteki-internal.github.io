/*
 * Enlarged view of an image or a map. Elements marked with DH.lightbox.mark open a large
 * copy of themselves on click, Enter or space: a fresh render when the element gives one (the
 * level maps are drawn again at the new size, with their legends and tooltips) or a copy of the
 * element otherwise (the section photos). Arrows move between the marked elements of the same
 * group (a grid of small multiples or a figure); Escape, the close button or a click outside
 * the content close it, and the focus returns to the element that opened it.
 */
(function (root) {
  'use strict';
  const DH = root.DH;
  const { h } = DH.dom;

  const GROUP = '.multiples, .viz-block, .slide';
  let current = null;

  function t(key) {
    return DH.i18n.t(key);
  }

  /** Makes el open in the enlarged view; render() returns the content to show, if given. */
  function mark(el, render) {
    el.classList.add('zoomable');
    el.setAttribute('tabindex', '0');
    el.setAttribute('role', 'button');
    el.setAttribute('aria-label', t('zoom.open'));
    if (render) el.zoomRender = render;
    return el;
  }

  /**
   * Title of an element: the heading of its small multiple, else the description of its
   * only image (an enemy portrait), else the title of its figure.
   */
  function captionOf(el) {
    const own = el.closest('.small-multiple');
    const heading = own && own.querySelector('h4');
    if (heading) return heading.textContent;
    const images = el.querySelectorAll('img[alt]');
    if (images.length === 1 && images[0].alt) return images[0].alt;
    const figure = el.closest('.viz-block');
    const strong = figure && figure.querySelector('figcaption strong');
    return strong ? strong.textContent : '';
  }

  function siblingsOf(el) {
    const group = el.closest(GROUP);
    const list = group ? [...group.querySelectorAll('.zoomable')].filter((x) => !x.closest('.lightbox')) : [];
    return list.length ? list : [el];
  }

  function content(el) {
    if (typeof el.zoomRender === 'function') return el.zoomRender();
    const copy = el.cloneNode(true);
    copy.classList.remove('zoomable');
    ['tabindex', 'role', 'aria-label'].forEach((a) => copy.removeAttribute(a));
    return copy;
  }

  function show(i) {
    const { items, stage, title, counter, prev, next } = current;
    current.index = (i + items.length) % items.length;
    const el = items[current.index];
    title.textContent = captionOf(el);
    counter.textContent = items.length > 1 ? current.index + 1 + ' / ' + items.length : '';
    prev.hidden = next.hidden = items.length < 2;
    stage.replaceChildren(content(el));
  }

  function close() {
    if (!current) return;
    const { overlay, opener } = current;
    current = null;
    root.removeEventListener('keydown', onKey, true);
    overlay.remove();
    root.document.documentElement.classList.remove('lightbox-open');
    if (opener && opener.isConnected) opener.focus({ preventScroll: true });
  }

  function onKey(e) {
    if (!current) return;
    const k = e.key;
    if (k === 'Escape') close();
    else if (k === 'ArrowRight' || k === 'PageDown') show(current.index + 1);
    else if (k === 'ArrowLeft' || k === 'PageUp') show(current.index - 1);
    else if (k === 'Tab') {
      // Keeps the focus on the controls of the view while it is open.
      const controls = [...current.overlay.querySelectorAll('button:not([hidden])')];
      const at = controls.indexOf(root.document.activeElement);
      controls[(at + (e.shiftKey ? -1 : 1) + controls.length) % controls.length].focus();
    } else return;
    e.preventDefault();
    e.stopPropagation();
  }

  function open(el) {
    close();
    const items = siblingsOf(el);
    const title = h('h2', { class: 'lightbox-title', id: 'lightbox-title' });
    const counter = h('span', { class: 'lightbox-counter', 'aria-live': 'polite' });
    const prev = h('button', { type: 'button', class: 'ghost lightbox-nav', 'aria-label': t('zoom.prev'), title: t('zoom.prev'), onclick: () => show(current.index - 1) }, '←');
    const next = h('button', { type: 'button', class: 'ghost lightbox-nav', 'aria-label': t('zoom.next'), title: t('zoom.next'), onclick: () => show(current.index + 1) }, '→');
    const shut = h('button', { type: 'button', class: 'ghost lightbox-close', 'aria-label': t('zoom.close'), title: t('zoom.close'), onclick: close }, '✕');
    const stage = h('div', { class: 'lightbox-stage' });
    const panel = h('div', { class: 'lightbox-panel' }, h('div', { class: 'lightbox-bar' }, title, counter, prev, next, shut), stage);
    const overlay = h('div', { class: 'lightbox', role: 'dialog', 'aria-modal': 'true', 'aria-labelledby': 'lightbox-title' }, panel);
    overlay.addEventListener('click', (e) => {
      if (e.target === overlay) close();
    });
    // Maps take their height from --map-max-h: most of the window, below the bar.
    overlay.style.setProperty('--map-max-h', Math.max(300, Math.round(root.innerHeight * 0.74)) + 'px');
    // In full screen only the full-screen element is drawn, so the view goes inside it.
    (root.document.fullscreenElement || root.document.body).appendChild(overlay);
    root.document.documentElement.classList.add('lightbox-open');
    current = { overlay, items, stage, title, counter, prev, next, opener: el, index: 0 };
    root.addEventListener('keydown', onKey, true);
    show(items.indexOf(el));
    shut.focus({ preventScroll: true });
  }

  function trigger(e) {
    const el = e.target.closest && e.target.closest('.zoomable');
    if (!el || el.closest('.lightbox')) return false;
    open(el);
    return true;
  }

  root.document.addEventListener('click', (e) => {
    if (trigger(e)) e.preventDefault();
  });
  root.document.addEventListener('keydown', (e) => {
    if ((e.key === 'Enter' || e.key === ' ') && e.target.classList && e.target.classList.contains('zoomable') && trigger(e)) {
      // The presentation also listens to space and Enter on the document.
      e.preventDefault();
      e.stopImmediatePropagation();
    }
  });
  root.document.addEventListener('fullscreenchange', close);

  DH.lightbox = { mark, open, close };
})(typeof window !== 'undefined' ? window : globalThis);
