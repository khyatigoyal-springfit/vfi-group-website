/* Image field control: thumbnail, path input, Choose from media library, Upload new, Clear. */
(function () {
  'use strict';
  var VFI = window.VFI, h = VFI.h;

  var BLOB_RE = /^https:\/\/[a-z0-9-]+\.public\.blob\.vercel-storage\.com\//i;
  function previewable(v) { return /^\/assets\//.test(v) || BLOB_RE.test(v); }

  var POS_RE = /^(100|[1-9]?\d)% (100|[1-9]?\d)%$/;
  function parsePos(v) {
    var m = typeof v === 'string' ? POS_RE.exec(v) : null;
    return m ? { x: +m[1], y: +m[2] } : null;
  }
  function fmtPos(p) { return p.x + '% ' + p.y + '%'; }
  function clamp(n) { return Math.max(0, Math.min(100, Math.round(n))); }
  function cssUrl(u) { return 'url("' + String(u).replace(/["\\\n\r()]/g, function (c) { return encodeURIComponent(c); }) + '")'; }

  /**
   * Position (focal point) editor for one image.
   * opts: {label, getImage(device) -> url (device 'desktop'|'mobile'; mobile falls back to desktop when no phone picture), hasMobilePic() -> bool, desktop:{get,set}, mobile:{get,set}|null} -> {node, refresh(), setError(device,msg)}
   */
  function focusPanel(opts) {
    var devs = opts.mobile ? ['desktop', 'mobile'] : ['desktop'];
    var api = { desktop: opts.desktop, mobile: opts.mobile };
    var active = 'desktop';
    var id = VFI.nextId('pos');
    var errors = { desktop: '', mobile: '' };

    var tabs = {};
    var tabBar = h('div', { class: 'pos-tabs', role: 'group', 'aria-label': 'Which screen to position' });
    devs.forEach(function (d) {
      tabs[d] = h('button', { type: 'button', class: 'pos-tab', 'aria-pressed': 'false', on: { click: function () { active = d; paint(); } } });
      tabBar.appendChild(tabs[d]);
    });

    var img = h('img', { class: 'pos-img', alt: '', draggable: 'false' });
    var dot = h('div', { class: 'pos-dot', tabindex: '0', role: 'slider', 'aria-valuemin': '0', 'aria-valuemax': '100', 'aria-orientation': 'horizontal' }, h('span', { class: 'pos-dot-mark', 'aria-hidden': 'true' }));
    var box = h('div', { class: 'pos-box' }, [img, dot]);
    var stage = h('div', { class: 'pos-stage' }, box);
    var empty = h('p', { class: 'pos-empty muted', text: 'Choose an image first' });

    var frameD = h('div', { class: 'pos-frame pos-frame-d', role: 'img' });
    var frameM = h('div', { class: 'pos-frame pos-frame-m', role: 'img' });
    var capD = h('span', { class: 'pos-cap', text: 'Desktop banner' });
    var capM = h('span', { class: 'pos-cap', text: 'Phone' });
    var frames = h('div', { class: 'pos-frames' }, [
      h('div', { class: 'pos-fwrap pos-fwrap-d' }, [capD, frameD]),
      opts.mobile ? h('div', { class: 'pos-fwrap pos-fwrap-m' }, [capM, frameM]) : null
    ]);

    var readout = h('span', { class: 'pos-readout', 'aria-live': 'polite' });
    var resetBtn = VFI.btn('Reset', 'btn-sm pos-reset', function () {
      api[active].set('');
      paint();
      VFI.announce('Position reset to default.');
      dot.focus();
    });
    var note = h('p', { class: 'help pos-note', hidden: true, text: 'Phone uses the desktop picture \u2014 upload a phone picture above for a better fit' });
    var hint = h('p', { class: 'help muted pos-hint', id: id + '-h', text: 'Tap or drag on the picture to choose the part that must stay visible. Arrow keys nudge by 1% (Shift: 10%).' });
    var errEl = h('p', { class: 'ferr', hidden: true, role: 'alert' });
    var body = h('div', { class: 'pos-body' }, [
      h('div', { class: 'pos-edit' }, [stage, h('div', { class: 'pos-row' }, [readout, resetBtn])]),
      frames
    ]);
    var node = h('div', { class: 'pos-panel' }, [
      h('div', { class: 'pos-head' }, [h('span', { class: 'pos-title', text: 'Position' }), tabBar]),
      hint, note, empty, body, errEl
    ]);
    dot.setAttribute('aria-describedby', id + '-h');

    function value(d) { return api[d] ? parsePos(api[d].get()) : null; }
    function effective(d) { return value(d) || (d === 'mobile' ? value('desktop') : null) || { x: 50, y: 50 }; }
    function label(p) { return 'X ' + p.x + '% · Y ' + p.y + '%'; }

    function paint() {
      var url = opts.getImage(active);
      var ok = !!url && previewable(url);
      note.hidden = !(active === 'mobile' && opts.mobile && opts.hasMobilePic && !opts.hasMobilePic() && !!url);
      empty.hidden = ok || !!url;
      body.hidden = !ok;
      hint.hidden = !ok;
      if (!ok && url) { empty.hidden = false; empty.textContent = 'No preview available for this image address'; }
      else if (!url) empty.textContent = 'Choose an image first';
      var cur = effective(active), own = value(active);
      devs.forEach(function (d) {
        var v = value(d), t = tabs[d];
        var nm = d === 'desktop' ? 'Desktop' : 'Phone';
        var st = v ? label(v) : (d === 'mobile' ? 'using desktop position' : 'default');
        t.textContent = '';
        t.appendChild(h('span', { class: 'pos-tab-name', text: nm }));
        t.appendChild(h('span', { class: 'pos-tab-state', text: v ? 'set' : (d === 'mobile' ? 'same as desktop' : 'default') }));
        t.setAttribute('aria-pressed', d === active ? 'true' : 'false');
        t.setAttribute('aria-label', nm + ': ' + st);
        t.classList.toggle('on', d === active);
      });
      if (ok) {
        if (img.getAttribute('src') !== url) { img.setAttribute('src', url); }
        dot.style.left = cur.x + '%';
        dot.style.top = cur.y + '%';
        dot.setAttribute('aria-label', 'Focal point for ' + (active === 'desktop' ? 'desktop' : 'phone') + (opts.label ? ', ' + opts.label : ''));
        dot.setAttribute('aria-valuenow', String(cur.x));
        dot.setAttribute('aria-valuetext', label(cur));
        dot.classList.toggle('unset', !own);
        [[frameD, effective('desktop'), opts.getImage('desktop')], [frameM, effective('mobile'), opts.getImage('mobile')]].forEach(function (a) {
          a[0].style.backgroundImage = a[2] && previewable(a[2]) ? cssUrl(a[2]) : 'none';
          a[0].style.backgroundPosition = a[1].x + '% ' + a[1].y + '%';
          a[0].setAttribute('aria-label', (a[0] === frameD ? 'Desktop' : 'Phone') + ' crop preview, ' + label(a[1]));
        });
      }
      frameD.classList.toggle('on', active === 'desktop');
      frameM.classList.toggle('on', active === 'mobile');
      readout.textContent = own ? label(own) : (active === 'mobile' ? 'Using desktop position (' + label(cur) + ')' : 'Not set · default (' + label(cur) + ')');
      resetBtn.disabled = !own;
      var msgs = devs.map(function (d) { return errors[d] ? (d === 'mobile' ? 'Phone position: ' : 'Desktop position: ') + errors[d] : ''; }).filter(Boolean);
      errEl.textContent = msgs.join(' ');
      errEl.hidden = !msgs.length;
      node.classList.toggle('has-error', !!msgs.length);
    }

    function setXY(x, y) {
      var p = { x: clamp(x), y: clamp(y) };
      var cur = value(active);
      if (cur && cur.x === p.x && cur.y === p.y) return;
      api[active].set(fmtPos(p));
      paint();
    }
    function fromEvent(e) {
      var r = img.getBoundingClientRect();
      if (!r.width || !r.height) return;
      setXY((e.clientX - r.left) / r.width * 100, (e.clientY - r.top) / r.height * 100);
    }
    var dragging = false;
    box.addEventListener('pointerdown', function (e) {
      if (e.button !== undefined && e.button > 0) return;
      dragging = true;
      try { box.setPointerCapture(e.pointerId); } catch (x) { /* ignore */ }
      e.preventDefault();
      fromEvent(e);
      dot.focus({ preventScroll: true });
    });
    box.addEventListener('pointermove', function (e) { if (dragging) { e.preventDefault(); fromEvent(e); } });
    function end(e) { dragging = false; try { box.releasePointerCapture(e.pointerId); } catch (x) { /* ignore */ } }
    box.addEventListener('pointerup', end);
    box.addEventListener('pointercancel', end);
    box.addEventListener('lostpointercapture', function () { dragging = false; });
    dot.addEventListener('keydown', function (e) {
      var step = e.shiftKey ? 10 : 1, c = effective(active), dx = 0, dy = 0;
      switch (e.key) {
        case 'ArrowLeft': dx = -step; break;
        case 'ArrowRight': dx = step; break;
        case 'ArrowUp': dy = -step; break;
        case 'ArrowDown': dy = step; break;
        case 'Home': setXY(0, c.y); e.preventDefault(); return;
        case 'End': setXY(100, c.y); e.preventDefault(); return;
        default: return;
      }
      e.preventDefault();
      var own = value(active);
      if (!own) { setXY(c.x + dx, c.y + dy); if (!value(active)) { api[active].set(fmtPos({ x: clamp(c.x + dx), y: clamp(c.y + dy) })); paint(); } }
      else setXY(c.x + dx, c.y + dy);
    });
    img.addEventListener('error', function () { empty.hidden = false; empty.textContent = 'Image not found'; body.hidden = true; });
    img.addEventListener('load', function () { if (opts.getImage(active)) { empty.hidden = true; body.hidden = false; } });

    paint();
    return { node: node, refresh: paint, setError: function (d, m) { errors[d] = m || ''; paint(); } };
  }

  /**
   * One picture slot: thumbnail, path input, Choose / Upload / Clear.
   * o: {id, field, get, set, describedBy, kind:'desktop'|'mobile', onChange}
   */
  function slot(o) {
    var f = o.field;
    var thumb = h('div', { class: 'img-thumb' + (o.kind === 'mobile' ? ' img-thumb-m' : '') + (f.key === 'logoDark' ? ' img-thumb-dark' : '') });
    var input = h('input', { type: 'text', id: o.id, class: 'img-path', autocomplete: 'off', autocapitalize: 'off', autocorrect: 'off', spellcheck: 'false', inputmode: 'url', placeholder: '/assets/… or choose an uploaded image', 'aria-describedby': o.describedBy });
    input.value = o.get();
    var what = o.kind === 'mobile' ? 'phone picture' : 'image';
    var clearBtn = f.required ? null : VFI.btn('Clear', 'btn-sm btn-text', function () { setValue(''); input.focus(); }, { 'aria-label': 'Clear ' + what + ' for ' + (o.title || f.label || 'this field') });
    var chooseBtn = VFI.btn('Choose from media library', 'btn-sm img-choose', function () {
      VFI.media.openPicker({ current: o.get(), onPick: function (m) { setValue(m.url); input.focus(); VFI.announce((o.kind === 'mobile' ? 'Phone picture' : 'Image') + ' selected: ' + (m.alt || 'uploaded image')); } });
    });
    var upBtn = VFI.btn(VFI.isTouch() ? 'Upload photo' : 'Upload new', 'btn-sm', function () {
      VFI.media.openUpload({ single: true, onDone: function (rows) { if (rows[0]) { setValue(rows[0].url); VFI.announce((o.kind === 'mobile' ? 'Phone picture' : 'Image') + ' uploaded and selected.'); } } });
    });
    var actions = h('div', { class: 'img-actions' }, [chooseBtn, upBtn, clearBtn]);
    var node = h('div', { class: 'imgctl' }, [thumb, h('div', { class: 'img-side' }, [input, actions])]);
    function paint() {
      var v = o.get();
      VFI.clear(thumb);
      thumb.classList.remove('broken');
      if (v && previewable(v)) {
        var img = h('img', { src: v, alt: '' });
        img.addEventListener('error', function () { thumb.classList.add('broken'); VFI.clear(thumb); thumb.appendChild(h('span', { class: 'img-empty', text: 'Not found' })); });
        thumb.appendChild(img);
      } else {
        thumb.appendChild(h('span', { class: 'img-empty', text: v ? 'No preview' : 'No image' }));
      }
      if (clearBtn) clearBtn.hidden = !v;
      if (o.onChange) o.onChange();
    }
    function setValue(v) { input.value = v; o.set(v); paint(); }
    input.addEventListener('input', function () { o.set(input.value); if (o.onChange) o.onChange(); });
    input.addEventListener('change', paint);
    paint();
    return { node: node, input: input, paint: paint };
  }

  /**
   * opts: {id, field, get, set, describedBy,
   *        focus?: {desktop:{get,set}, mobile?:{get,set}},
   *        mobile?: {id, field, get, set, describedBy}}   // separate phone picture (field.mobileFor)
   * -> {node, focusEl, mobileEl, setFocusError(device,msg), setMobileError(msg)}
   */
  VFI.imageControl = function (opts) {
    var mo = opts.mobile || null;
    var panel = null;
    function refresh() { if (panel) panel.refresh(); }
    var d = slot({ id: opts.id, field: opts.field, get: opts.get, set: opts.set, describedBy: opts.describedBy, kind: 'desktop', title: opts.field.label, onChange: refresh });
    var m = null, mErr = null, group = null;
    if (mo) {
      var mHelp = mo.id + '-h';
      mErr = h('p', { class: 'ferr', id: mo.id + '-e', hidden: true });
      var mSet = function (v) {
        var had = !!mo.get();
        mo.set(v);
        if (had && !v && opts.focus && opts.focus.mobile) {
          // Phone picture removed: phones fall back to the desktop picture, so drop the phone position too.
          var hadPos = !!opts.focus.mobile.get();
          if (hadPos) opts.focus.mobile.set('');
          refresh();
          VFI.announce('Phone picture removed; phones now use the desktop picture and position.');
        }
      };
      m = slot({ id: mo.id, field: mo.field, get: mo.get, set: mSet, describedBy: mHelp + ' ' + mo.id + '-e', kind: 'mobile', title: opts.field.label, onChange: refresh });
      var dLabel = h('label', { for: opts.id, class: 'pic-title', text: 'Desktop picture' });
      var mLabel = h('label', { for: mo.id, class: 'pic-title', text: 'Phone picture (optional)' });
      var mHint = h('p', { class: 'help muted pic-hint', id: mHelp, text: 'Best size: 1080 × 1920 (portrait) or 1080 × 1350. Leave empty to use the desktop picture.' });
      group = h('div', { class: 'pics' }, [
        h('div', { class: 'pics-head', text: 'Pictures' }),
        h('div', { class: 'pics-slots' }, [
          h('div', { class: 'pic pic-d' }, [dLabel, d.node]),
          h('div', { class: 'pic pic-m' }, [mLabel, mHint, m.node, mErr])
        ])
      ]);
    }
    var hasFocus = opts.focus && opts.focus.desktop;
    if (hasFocus) {
      panel = focusPanel({
        label: opts.field.label || '',
        getImage: function (dev) { var dv = opts.get(); return dev === 'mobile' ? ((mo && mo.get()) || dv) : dv; },
        hasMobilePic: function () { return !!(mo && mo.get()); },
        desktop: opts.focus.desktop, mobile: opts.focus.mobile || null
      });
    }
    var node = (group || panel) ? h('div', { class: 'imgwrap' }, [group || d.node, panel ? panel.node : null]) : d.node;
    return {
      node: node, focusEl: d.input, mobileEl: m ? m.input : null,
      setFocusError: function (dev, msg) { if (panel) panel.setError(dev, msg); },
      setMobileError: function (msg) { if (!mErr) return; mErr.textContent = msg || ''; mErr.hidden = !msg; if (msg) m.input.setAttribute('aria-invalid', 'true'); else m.input.removeAttribute('aria-invalid'); }
    };
  };
})();
