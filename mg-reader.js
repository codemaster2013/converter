/* ============================================================================
   MediaGrabber Pro – PDF Reader: open more than PDFs.
   Opens: PDF · Word (.docx) · Excel (.xlsx, .csv, .tsv) · PowerPoint (.pptx) · images · plain text.
   Each file is turned into a PDF inside the browser and shown by the normal reader. Nothing is uploaded.
   Rejected with "not a valid format": HTML and programming / markup / script files, executables, anything unknown.
   Old binary Office files (.doc .xls .ppt) and OpenDocument/RTF are recognised, with a short how-to instead.
   ========================================================================== */
(function (W, D) {
  'use strict';
  if (W.MGReader) return;

  /* ---------- phone layout for the All-in-One PDF Reader (opaque full screen, tidy header, usable zoom) ---------- */
  (function () {
    if (D.getElementById('mgPrMobile')) return;
    var st = D.createElement('style'); st.id = 'mgPrMobile';
    st.textContent = [
      '@media (max-width:768px){',
      '#pdfReaderView{padding:0!important;align-items:stretch!important;background:#07050f!important;-webkit-backdrop-filter:none!important;backdrop-filter:none!important}',
      'body.light-mode #pdfReaderView{background:#f4f2fb!important}',
      '#pdfReaderView::before,#pdfReaderView::after{display:none!important}',
      '#pdfReaderView .pr-glass-panel{width:100%!important;max-width:none!important;height:100%!important;height:100dvh!important;border-radius:0!important;border:0!important;background:#0b0818!important;-webkit-backdrop-filter:none!important;backdrop-filter:none!important;animation:none!important;box-shadow:none!important}',
      'body.light-mode #pdfReaderView .pr-glass-panel{background:#faf9ff!important}',
      '#pdfReaderView .pr-header{display:grid!important;grid-template-columns:1fr auto;align-items:center;gap:8px 10px;padding:calc(env(safe-area-inset-top,0px) + 10px) 12px 10px!important}',
      '#pdfReaderView .pr-header-title{font-size:15px!important;min-width:0}',
      '#pdfReaderView .pr-header-user{justify-self:end;max-width:42vw;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}',
      '#pdfReaderView .pr-header-btns{grid-column:1/-1;display:grid!important;grid-template-columns:repeat(auto-fit,minmax(96px,1fr));gap:8px!important}',
      '#pdfReaderView .pr-icon-btn{min-height:44px;padding:8px 6px!important;font-size:13px!important;white-space:nowrap;display:inline-flex;align-items:center;justify-content:center;gap:6px}',
      '#pdfReaderView .pr-body{flex-direction:column!important;min-height:0}',
      '#pdfReaderView .pr-sidebar{width:100%!important;min-width:0!important;max-height:42vh!important;flex-direction:column!important;flex-wrap:nowrap!important;overflow-x:hidden!important;overflow-y:auto!important;border-right:0!important;border-bottom:1px solid rgba(167,139,250,.18)!important;padding:12px!important;gap:8px!important}',
      '#pdfReaderView .pr-sidebar-section{min-width:0!important;flex-shrink:0}',
      '#pdfReaderView .pr-sidebar>div[style*="flex:1"]{display:none}',
      '#pdfReaderView:has(#prClosePdfBtn:not([style*="display:none"]):not([style*="display: none"])) .pr-sidebar{display:none!important}',
      '#pdfReaderView .pr-canvas-area{padding:10px 6px!important;align-items:flex-start!important;-webkit-overflow-scrolling:touch;overscroll-behavior:contain}',
      '#pdfReaderView #pdfPagesContainer{width:max-content!important;min-width:100%}',
      '#pdfReaderView .pr-placeholder{padding:20px 10px}',
      '#pdfReaderView .pr-nav-bar{padding:8px 10px calc(env(safe-area-inset-bottom,0px) + 8px)!important;gap:6px!important;justify-content:space-between!important}',
      '#pdfReaderView .pr-nav-bar .pr-icon-btn{min-height:42px;padding:8px 10px!important}',
      '#pdfReaderView .pr-zoom{margin-left:0!important}',
      'body:has(#pdfReaderView.open) #mg-fab{display:none!important}',
      '#pdfReaderView .pr-nav-input{width:52px;min-height:38px;font-size:16px}',
      '}'
    ].join('\n');
    (D.head || D.documentElement).appendChild(st);
  })();

  var BLOCK = /^(html?|xhtml|shtml|css|scss|sass|less|js|mjs|cjs|jsx|ts|tsx|py|pyw|java|class|jar|c|h|cc|cpp|cxx|hpp|cs|php|rb|go|rs|swift|kt|kts|dart|lua|pl|r|sh|bash|zsh|bat|cmd|ps1|vb|vbs|sql|json|xml|yml|yaml|toml|ini|cfg|conf|svg|exe|dll|apk|msi|bin|dmg|iso)$/i;
  var IMG = /^(jpg|jpeg|png|webp|gif|bmp|avif|heic|heif)$/i;
  var TXT = /^(txt|text|md|log)$/i;
  var LEGACY = /^(doc|xls|ppt|pps|rtf|odt|ods|odp|numbers|pages|key|xlsb)$/i;
  var ACCEPT = '.pdf,.docx,.xlsx,.xlsm,.csv,.tsv,.pptx,.txt,.md,.log,.jpg,.jpeg,.png,.webp,.gif,.bmp,.avif,.heic,.heif,.doc,.xls,.ppt,application/pdf,image/*';

  function ext(n) { var m = /\.([a-z0-9]+)$/i.exec(n || ''); return m ? m[1].toLowerCase() : ''; }
  function base(n) { return String(n || 'file'); }

  /* ---------- decide what a file is ---------- */
  function classify(f) {
    var e = ext(f.name), t = (f.type || '').toLowerCase();
    if (t === 'text/html' || t === 'application/xhtml+xml') return 'bad';
    if (BLOCK.test(e)) return 'bad';
    if (e === 'pdf' || t === 'application/pdf') return 'pdf';
    if (/^(docx|docm|dotx)$/.test(e)) return 'docx';
    if (/^(pptx|pptm|ppsx)$/.test(e)) return 'pptx';
    if (/^(xlsx|xlsm|xltx)$/.test(e)) return 'xlsx';
    if (/^(csv|tsv)$/.test(e)) return 'csv';
    if (IMG.test(e)) return 'image';
    if (TXT.test(e)) return 'text';
    if (LEGACY.test(e)) return 'legacy';
    return 'bad';
  }
  function sniffHtml(f) {
    return f.slice(0, 600).text().then(function (s) { return /^\s*(<!doctype\s+html|<html|<head|<body|<\?php|<script|<\?xml)/i.test(s); }).catch(function () { return false; });
  }

  /* ---------- friendly dialog ---------- */
  function dialog(title, msg) {
    var old = D.getElementById('mgrDlg'); if (old) old.remove();
    var vip = !!D.querySelector('.vip-content,.vip-stats'), A = vip ? '#ffd700' : '#7c3aed', AT = vip ? '#1a0f00' : '#fff';
    var o = D.createElement('div'); o.id = 'mgrDlg'; o.setAttribute('role', 'alertdialog'); o.setAttribute('aria-modal', 'true');
    o.style.cssText = 'position:fixed;inset:0;z-index:2147483150;display:flex;align-items:center;justify-content:center;padding:20px;background:rgba(0,0,0,.62);font-family:Inter,system-ui,sans-serif';
    var c = D.createElement('div'); c.style.cssText = 'max-width:380px;width:100%;background:#0f0f17;color:#fff;border:1px solid ' + A + ';border-radius:20px;padding:22px;box-shadow:0 20px 60px rgba(0,0,0,.6)';
    var h = D.createElement('div'); h.style.cssText = 'font-size:18px;font-weight:800;margin-bottom:8px'; h.textContent = title;
    var p = D.createElement('div'); p.style.cssText = 'font-size:14px;line-height:1.55;color:#cbd5e1;word-break:break-word'; p.textContent = msg;
    var b = D.createElement('button'); b.type = 'button'; b.textContent = 'OK'; b.style.cssText = 'margin-top:16px;width:100%;border:0;border-radius:999px;padding:13px;font-size:15px;font-weight:700;cursor:pointer;color:' + AT + ';background:' + A;
    b.onclick = function () { o.remove(); };
    o.onclick = function (e) { if (e.target === o) o.remove(); };
    c.appendChild(h); c.appendChild(p); c.appendChild(b); o.appendChild(c); D.body.appendChild(o); try { b.focus(); } catch (e) {}
  }
  function busy(on, text) {
    var id = 'mgrBusy', el = D.getElementById(id);
    if (!on) { if (el) el.remove(); return; }
    if (!el) { el = D.createElement('div'); el.id = id; el.style.cssText = 'position:fixed;left:50%;bottom:calc(env(safe-area-inset-bottom,0px) + 24px);transform:translateX(-50%);z-index:2147483150;padding:12px 20px;border-radius:999px;background:#0f0f17;color:#fff;border:1px solid rgba(255,255,255,.15);font:600 14px Inter,system-ui,sans-serif;box-shadow:0 10px 30px rgba(0,0,0,.5)'; D.body.appendChild(el); }
    el.textContent = text || 'Opening\u2026';
  }

  /* ---------- spreadsheets -> PDF ---------- */
  function colIndex(ref) { var m = /^([A-Z]+)/i.exec(ref || ''); if (!m) return 0; var s = m[1].toUpperCase(), n = 0; for (var i = 0; i < s.length; i++) n = n * 26 + (s.charCodeAt(i) - 64); return n - 1; }
  function colName(i) { var s = ''; i++; while (i > 0) { var r = (i - 1) % 26; s = String.fromCharCode(65 + r) + s; i = Math.floor((i - 1) / 26); } return s; }
  function txtOf(node) { var out = '', ts = node.getElementsByTagName('t'); for (var i = 0; i < ts.length; i++) { if (ts[i].parentNode && ts[i].parentNode.nodeName === 'rPh') continue; out += ts[i].textContent; } return out; }

  async function parseXlsx(file) {
    var zip = await W.JSZip.loadAsync(await file.arrayBuffer());
    var P = new DOMParser(), get = async function (p) { var f = zip.file(p); return f ? P.parseFromString(await f.async('string'), 'application/xml') : null; };
    var wb = await get('xl/workbook.xml'), rels = await get('xl/_rels/workbook.xml.rels');
    if (!wb) throw new Error('not a spreadsheet');
    var relMap = {}; if (rels) [].forEach.call(rels.getElementsByTagName('Relationship'), function (r) { relMap[r.getAttribute('Id')] = r.getAttribute('Target'); });
    var sst = []; var ss = await get('xl/sharedStrings.xml'); if (ss) [].forEach.call(ss.getElementsByTagName('si'), function (si) { sst.push(txtOf(si)); });
    var sheets = [], list = wb.getElementsByTagName('sheet');
    for (var i = 0; i < list.length; i++) {
      var sh = list[i], rid = sh.getAttribute('r:id') || sh.getAttributeNS('http://schemas.openxmlformats.org/officeDocument/2006/relationships', 'id');
      var target = relMap[rid] || ('worksheets/sheet' + (i + 1) + '.xml'); target = target.replace(/^\//, ''); var path = target.indexOf('xl/') === 0 ? target : 'xl/' + target;
      var doc = await get(path); if (!doc) continue;
      var rows = [], rs = doc.getElementsByTagName('row');
      for (var r = 0; r < rs.length && rows.length < 3000; r++) {
        var cells = rs[r].getElementsByTagName('c'), row = [];
        for (var k = 0; k < cells.length && k < 80; k++) {
          var c = cells[k], idx = colIndex(c.getAttribute('r')), t = c.getAttribute('t'), v = c.getElementsByTagName('v')[0], val = '';
          if (t === 's' && v) val = sst[+v.textContent] || '';
          else if (t === 'inlineStr') val = txtOf(c);
          else if (t === 'b' && v) val = v.textContent === '1' ? 'TRUE' : 'FALSE';
          else if (v) val = v.textContent;
          row[idx] = val;
        }
        var rn = +rs[r].getAttribute('r') || (rows.length + 1); while (rows.length < rn - 1 && rows.length < 3000) rows.push([]);
        rows[rn - 1] = row;
      }
      sheets.push({ name: sh.getAttribute('name') || ('Sheet ' + (i + 1)), rows: rows });
    }
    return sheets;
  }
  async function parseCsv(file) {
    var text = (await file.text()).replace(/^\uFEFF/, ''), first = text.slice(0, 2000).split(/\r?\n/)[0] || '';
    var d = ext(file.name) === 'tsv' ? '\t' : ((first.split(';').length > first.split(',').length) ? ';' : ',');
    var rows = [], row = [], cur = '', q = false;
    for (var i = 0; i < text.length && rows.length < 3000; i++) {
      var ch = text[i];
      if (q) { if (ch === '"') { if (text[i + 1] === '"') { cur += '"'; i++; } else q = false; } else cur += ch; }
      else if (ch === '"') q = true;
      else if (ch === d) { row.push(cur); cur = ''; }
      else if (ch === '\n' || ch === '\r') { if (ch === '\r' && text[i + 1] === '\n') i++; row.push(cur); rows.push(row); row = []; cur = ''; }
      else cur += ch;
    }
    if (cur !== '' || row.length) { row.push(cur); rows.push(row); }
    return [{ name: base(file.name), rows: rows }];
  }
  function gridToPdf(sheets, title) {
    var J = W.jspdf && W.jspdf.jsPDF; if (!J) throw new Error('PDF engine not loaded');
    var doc = new J({ orientation: 'landscape', unit: 'pt', format: 'a4' }), PW = 842, PH = 595, M = 28, RH = 18, FS = 10, first = true, pages = 0;
    doc.setFont('helvetica', 'normal'); doc.setFontSize(FS);
    function fit(s, w) { s = String(s == null ? '' : s).replace(/\s+/g, ' '); if (doc.getTextWidth(s) <= w) return s; while (s.length > 1 && doc.getTextWidth(s + '\u2026') > w) s = s.slice(0, -1); return s + '\u2026'; }
    sheets.forEach(function (sh) {
      var rows = sh.rows, ncol = 0; rows.forEach(function (r) { if (r && r.length > ncol) ncol = r.length; });
      if (!rows.length || !ncol) return;
      var widths = []; for (var c = 0; c < ncol; c++) { var mx = 24; for (var r = 0; r < Math.min(rows.length, 200); r++) { var v = rows[r] && rows[r][c]; if (v != null && v !== '') mx = Math.max(mx, doc.getTextWidth(String(v).slice(0, 40)) + 10); } widths.push(Math.min(mx, 170)); }
      var chunks = [], cur = [], w = 28;
      for (var c2 = 0; c2 < ncol; c2++) { if (cur.length && w + widths[c2] > PW - 2 * M) { chunks.push(cur); cur = []; w = 28; } cur.push(c2); w += widths[c2]; }
      if (cur.length) chunks.push(cur);
      var perPage = Math.floor((PH - 2 * M - 22) / RH) - 1;
      chunks.forEach(function (cols, ci) {
        for (var start = 0; start < rows.length && pages < 400; start += perPage) {
          if (!first) doc.addPage(); first = false; pages++;
          doc.setFont('helvetica', 'bold'); doc.setFontSize(10); doc.setTextColor(40);
          doc.text(fit(sh.name, 400) + (chunks.length > 1 ? '  (columns ' + colName(cols[0]) + '\u2013' + colName(cols[cols.length - 1]) + ')' : ''), M, M - 6);
          doc.setFontSize(FS);
          var y = M + 6, x0 = M;
          // header row (column letters + row-number gutter)
          doc.setFillColor(238, 238, 245); doc.rect(x0, y - 11, 28 + cols.reduce(function (a, c) { return a + widths[c]; }, 0), RH, 'F');
          var x = x0 + 28; cols.forEach(function (c) { doc.setTextColor(90); doc.text(colName(c), x + 3, y); x += widths[c]; });
          y += RH;
          for (var r2 = start; r2 < Math.min(rows.length, start + perPage); r2++) {
            if ((r2 - start) % 2) { doc.setFillColor(248, 248, 252); doc.rect(x0, y - 11, 28 + cols.reduce(function (a, c) { return a + widths[c]; }, 0), RH, 'F'); }
            doc.setFont('helvetica', 'normal'); doc.setTextColor(130); doc.text(String(r2 + 1), x0 + 24, y, { align: 'right' });
            doc.setTextColor(25); var xx = x0 + 28;
            cols.forEach(function (c) { var v = rows[r2] && rows[r2][c]; if (v != null && v !== '') doc.text(fit(v, widths[c] - 6), xx + 3, y); xx += widths[c]; });
            y += RH;
          }
        }
      });
    });
    if (first) throw new Error('This spreadsheet has no data to show.');
    return doc.output('blob');
  }

  function loadScript(src) {
    return new Promise(function (res) {
      var t = D.createElement('script'); t.src = src; t.onload = function () { res(true); }; t.onerror = function () { res(false); };
      (D.head || D.documentElement).appendChild(t);
    });
  }

  /* ---------- turn any accepted file into a PDF File ---------- */
  async function toPdf(f, kind) {
    var name = base(f.name) + '.pdf', blob;
    if (kind === 'xlsx') blob = gridToPdf(await parseXlsx(f));
    else if (kind === 'csv') blob = gridToPdf(await parseCsv(f));
    else {
      if (!W.MGDocConv) await loadScript('lib-docconv.js');
      if (!W.MGDocConv) throw new Error('The converter could not be loaded. Check your connection and try again.');
      var out = await W.MGDocConv.convert([f], 'pdf'); if (!out || !out[0]) throw new Error('Could not convert this file.'); blob = out[0].blob;
    }
    return new File([blob], name, { type: 'application/pdf' });
  }

  var BADMSG = function (n) { return '\u201C' + n + '\u201D is not a valid format. PDF Reader opens PDF, Word, Excel, PowerPoint, image (including HEIC / HEIF) and plain-text files \u2014 not HTML or programming-language files.'; };

  async function handle(input, orig) {
    var f = input.files && input.files[0]; if (!f) return;
    var kind = classify(f);
    if (kind === 'bad') { input.value = ''; return dialog('Not a valid format', BADMSG(f.name)); }
    if (kind === 'legacy') { input.value = ''; return dialog('Please save in a newer format', '\u201C' + f.name + '\u201D is an old-style file. Open it in Word, Excel or PowerPoint, choose Save As \u2192 .docx / .xlsx / .pptx (or PDF), then open that file here.'); }
    if (kind !== 'image' && await sniffHtml(f)) { input.value = ''; return dialog('Not a valid format', BADMSG(f.name)); }
    if (kind === 'pdf') return orig(input);
    busy(true, 'Opening ' + (f.name.length > 28 ? f.name.slice(0, 27) + '\u2026' : f.name) + '\u2026');
    try {
      var pdf = await toPdf(f, kind), fake = { files: [pdf], value: '' };
      busy(false); input.value = ''; orig(fake);
    } catch (e) {
      busy(false); input.value = '';
      dialog('Could not open this file', (e && e.message && e.message.length < 160 ? e.message : 'The file may be damaged or password-protected.') + ' Make sure it is a real ' + kind.toUpperCase() + ' file.');
    }
  }

  function install() {
    var inp = D.getElementById('prFileInput'); if (!inp) return false;
    inp.setAttribute('accept', ACCEPT);
    var orig = W._loadPDFFile || W.loadPDFFile; if (typeof orig !== 'function') return false;
    if (orig.__mgr) return true;
    var wrapped = function (input) { handle(input, orig); }; wrapped.__mgr = true;
    W._loadPDFFile = W.loadPDFFile = wrapped;
    [].forEach.call(D.querySelectorAll('#prPlaceholder p'), function (p) {
      var T = 'Open a document to start reading \u2014 PDF, Word, Excel, PowerPoint or image', busyFix = false;
      p.textContent = T;
      try { new MutationObserver(function () { if (!busyFix && p.textContent === 'Open a PDF to start reading') { busyFix = true; p.textContent = T; busyFix = false; } }).observe(p, { childList: true, characterData: true, subtree: true }); } catch (e) {}
    });
    return true;
  }
  function boot() { if (!install()) { var n = 0, t = setInterval(function () { if (install() || ++n > 40) clearInterval(t); }, 250); } }
  if (D.readyState === 'loading') D.addEventListener('DOMContentLoaded', boot); else boot();

  W.MGReader = { classify: classify, accept: ACCEPT };
})(window, document);
