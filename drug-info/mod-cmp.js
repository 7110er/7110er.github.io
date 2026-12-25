/* 院內藥物資訊查詢系統｜cmp 模組 3.0.0；需由 app.js 載入 */
window.DIM = window.DIM || {};
window.DIM.cmp = window.DIM.cmp || function (X) {
  'use strict';
  if (window.DIM.cmp._x === X) return window.DIM.cmp._e;
  var $ = X.$, $$ = X.$$, ib = X.ib, ansBody = X.ansBody, api = X.api, badges = X.badges, ckAny = X.ckAny, ckCell = X.ckCell, ckGet = X.ckGet, ckKeys = X.ckKeys, ckStateText = X.ckStateText, closeModal = X.closeModal, cmpCustom = X.cmpCustom, cmpDefaultKeys = X.cmpDefaultKeys, cmpDeptSet = X.cmpDeptSet, cmpHref = X.cmpHref, cmpKeysSave = X.cmpKeysSave, cmpLoad = X.cmpLoad, cmpMax = X.cmpMax, cmpMember = X.cmpMember, cmpOk = X.cmpOk, cmpPresets = X.cmpPresets, cmpRoleKeys = X.cmpRoleKeys, cmpSave = X.cmpSave, cmpShared = X.cmpShared, cmpStore = X.cmpStore, cmpTitle = X.cmpTitle, codeTx = X.codeTx, copyText = X.copyText, directHit = X.directHit, errText = X.errText, feat = X.feat, ic = X.ic, modal = X.modal, needItems = X.needItems, nm = X.nm, norm = X.norm, openReport = X.openReport, openX = X.openX, route = X.route, routeChip = X.routeChip, routeNote = X.routeNote, search = X.search, secOf = X.secOf, setMain = X.setMain, toast = X.toast, track = X.track, ui = X.ui, viewHome = X.viewHome, wireAns = X.wireAns, xEntries = X.xEntries, CK = X.CK, CK_BY = X.CK_BY, CK_LENS = X.CK_LENS, CMP_MAX = X.CMP_MAX, F = X.F, FIELD_SEC = X.FIELD_SEC, LENSES = X.LENSES, MU_MAX = X.MU_MAX, S = X.S, SECTIONS = X.SECTIONS, esc = X.esc;
  var MU_K = ['renal', 'liver', 'preg', 'ddi', 'tube', 'compat', 'older', 'stop', 'dose', 'store'];
  /* 並排比較（整併後）：4 個以內可一次看多個主題；超過 4 個，或選「一次一個主題」，逐藥列出同一主題 */
  function viewSide(idStr, keyStr) {
    if (!feat('cmp')) return viewHome();
    cmpLoad();
    if (idStr) {
      var l = idStr.split(',').filter(function (x, i, a) { return cmpOk(S.byId[x]) && a.indexOf(x) === i; }).slice(0, MU_MAX);
      if (l.length > CMP_MAX) { S.cmpIds = l; cmpSave(); location.replace('#/cmp'); return; }
      S.cmpOne = false; return viewCmp(idStr, keyStr);
    }
    if (S.cmpOne || S.cmpIds.length > CMP_MAX) return viewMulti();
    viewCmp('', keyStr);
  }
  function sideTabs(one, n) {
    if (!feat('nav')) return '';
    var many = n > CMP_MAX;
    return '<div class="linkrow"><div class="views" role="group" aria-label="看法"><button type="button" data-side="0" class="' + (one ? '' : 'on') + '" aria-pressed="' + !one + '"' + (many ? ' disabled' : '') + '>一次看多個主題</button><button type="button" data-side="1" class="' + (one ? 'on' : '') + '" aria-pressed="' + !!one + '">一次看一個主題</button></div><span class="muted small">' + (many ? '超過 ' + CMP_MAX + ' 個品項時一次看一個主題' : '最多 ' + MU_MAX + ' 個品項；多個主題最多 ' + CMP_MAX + ' 個') + '</span></div>';
  }
  function wireSide() {
    $$('[data-side]').forEach(function (b) { b.onclick = function () {
      S.cmpOne = b.dataset.side === '1'; cmpSave();
      var to = !S.cmpOne && S.cmpIds.length ? cmpHref(S.cmpIds) : '#/cmp'; if (location.hash === to) route(); else location.hash = to;
    }; });
    var pb = $('#sidePaste'); if (pb) pb.onclick = pasteMany;
  }
  function pasteMany() {
    modal('一次貼上多個', '<form class="form"><label for="muT">每行一個，或用頓號、逗號分隔；可填院內代碼或藥名</label><textarea id="muT" required></textarea><p class="hint">請勿貼上病人姓名、病歷號或床號。</p><div class="actions"><button type="button" class="btn" data-close>取消</button><button class="btn primary" type="submit">加入</button></div></form>');
    $('#modalBody form').onsubmit = function (e) {
      e.preventDefault();
      var t = $('#muT').value.split(/[\n、,，;；\t]+/).map(function (x) { return x.trim(); }).filter(String).slice(0, 40), no = [], ok = []; t.forEach(function (x) { var it = muFind(x); if (it) ok.push(it); else no.push(x.slice(0, 24)); });
      closeModal(); if (ok.length && feat('nav')) S.cmpOne = true; var n = muAdd(ok);
      toast('加入 ' + n + ' 個' + (no.length ? '；對不到或有多個規格：' + no.slice(0, 5).join('、') : '') + (ok.length > n ? '；其餘重複或超過上限' : ''));
    };
  }
  function viewCmp(idStr, keyStr) {
    if (!feat('cmp')) return viewHome();
    cmpLoad();
    if (idStr) {
      var want = []; idStr.split(',').forEach(function (x) { if (cmpOk(S.byId[x]) && want.indexOf(x) < 0 && want.length < CMP_MAX) want.push(x); });
      if (want.join() !== S.cmpIds.join() || feat('nav')) { S.cmpIds = want; cmpSave(); }
    }
    var ids = S.cmpIds.slice(), its = ids.map(function (id) { return S.byId[id]; });
    var need = ids.filter(function (id) { return !S.items[id]; });
    if (need.length && !S._cmpTried) {
      S._cmpTried = true;
      if (!S._keep) setMain('<h1 class="page">' + cmpTitle() + '</h1><div class="loading" role="status"><span class="sr">載入中</span><i class="skel"></i><i class="skel"></i><i class="skel"></i></div>', cmpTitle());
      api('items', { ids: need }).then(function (r) { Object.keys(r.items || {}).forEach(function (id) { S.items[id] = r.items[id]; }); viewCmp(idStr, keyStr); })
        .catch(function (e) { setMain('<h1 class="page">' + cmpTitle() + '</h1><p class="msg">' + esc(errText(e)) + '</p>', cmpTitle()); S._cmpTried = false; });
      return;
    }
    S._cmpTried = false;
    var keys = keyStr ? keyStr.split(',').filter(function (k) { return !!ckGet(k); }) : (S.cmpKeys && S.cmpKeys.length ? S.cmpKeys.slice() : cmpDefaultKeys());
    if (!keys.length) keys = cmpDefaultKeys();
    var presets = cmpPresets().filter(function (p) { return p.role === '全部' && !(p.depts || []).length; }), ds = cmpDeptSet();
    var notes = ids.length >= 2 ? cmpCustom().filter(function (g) { return g.note && its.every(function (o) { return cmpMember(g, o); }); }) : [];

    var h = '<div class="cmpv' + (feat('read') && ids.length > 1 ? ' sw' : '') + '" style="--n:' + ids.length + '"><h1 class="page">' + cmpTitle() + '</h1>' +
      '<p class="notice" >以下文字照試算表原文並列，沒有排名或建議。列在一起不代表可以互換；開立、調劑或給藥前請核對病人狀況與最新仿單。' + routeNote(its) + '</p>' + sideTabs(false, ids.length);
    h += '<div class="cmpitems">' + its.map(function (o) {
      return '<div class="cmpitem"><a href="#/item/' + encodeURIComponent(o.id) + '">' + nm(esc(o.name)) + '</a><div class="rmeta">' + o.codes.map(function (c) { return '<span class="code">' + esc(c) + '</span>'; }).join('') + routeChip(o) + badges(o, true) + '</div>' +
        '<button type="button" class="cmpx" data-cmp="' + esc(o.id) + '" data-rm="1" aria-label="' + esc('移出比較：' + o.name) + '">移除</button></div>';
    }).join('') + '</div>';
    if (ids.length < cmpMax()) h += '<input class="filterin" id="cmpQ" placeholder="' + (ids.length ? '再加一個品項：輸入藥名或代碼' : '輸入藥名或代碼，加入要比較的品項') + '" aria-label="加入品項"><ul class="results" id="cmpRes"></ul>' + (feat('nav') ? '<p class="linkrow"><button type="button" class="btn small" id="sidePaste">一次貼上多個代碼或藥名</button></p>' : '');
    if (ids.length < 2) {
      setMain(h + '<div class="empty-state mt">請選至少 2 個品項。也可以在任一藥品頁的「院內品項」區，從同類清單挑選。</div></div>', cmpTitle());
      return wireCmp(ids, keys);
    }
    if (!cmpShared(ids)) h += '<p class="notice">這些品項不屬同一分類，適應症與用法可能完全不同。</p>';
    notes.forEach(function (g) { h += '<div class="field"><header><h3>比較重點｜' + esc(g.name) + '</h3><span class="chip">' + esc(g.type) + '，藥師撰寫</span></header><div class="body">' + codeTx(g.note, 'similar') + '</div></div>'; });
    h += '<div class="cmpkeys"><div class="linkrow"><button type="button" class="btn small" data-ckset="role">' + '常用項目' + (S.role ? '（' + esc(S.role) + '）' : '') + '</button>' + (ds ? '<button type="button" class="btn small" data-ckset="dept">' + esc(ds.label) + '</button>' : '') +
      presets.slice(0, 3).map(function (p, i) { return '<button type="button" class="btn small" data-ckset="p' + i + '" title="' + esc('顯示：' + ckNames(ckKeys(p.keys))) + '">' + esc(p.name) + '</button>'; }).join('') +
      '<select id="ckLens" class="btn small" aria-label="依情境選比較項目"><option value="">依情境選項目…</option>' + presets.slice(3).map(function (p, i) { return '<option value="p' + (i + 3) + '">' + esc(p.name + '：' + ckNames(ckKeys(p.keys))) + '</option>'; }).join('') + Object.keys(CK_LENS).map(function (k) { return '<option value="' + k + '">' + esc(LENSES[k].name + '：' + ckNames(CK_LENS[k])) + '</option>'; }).join('') + '</select></div>' +
      '<details id="ckPick"><summary>自選項目（已選 ' + keys.length + ' 項）</summary><div class="ckgrid">' + CK.map(function (c) { return '<label class="check"><input type="checkbox" name="ck" value="' + c.k + '"' + (keys.indexOf(c.k) >= 0 ? ' checked' : '') + '> ' + esc(c.n) + '</label>'; }).join('') +
      '</div><p class="muted small">自選的項目會記在這台裝置，只記項目名稱。按上方按鈕只套用這一次；按「常用項目」清除記住的選擇。</p></details></div>';

    var n = ids.length, same = 0;
    if (feat('read')) h += '<div class="cmphead" role="group" aria-label="比較中的品項">' + its.map(function (o) { return '<div><button type="button"><span>' + nm(esc(o.name)) + '</span></button><button type="button" class="pin" aria-pressed="false" aria-label="' + esc('釘選並排：' + o.name) + '">' + ic('pin') + '</button></div>'; }).join('') + '</div>';
    h += '<section class="ck" style="--n:' + n + '"><h2>標記</h2><div class="ckrow">' + its.map(function (o) {
      var b = S.items[o.id], pg = b && b.f && b.f.preg ? String(b.f.preg).split('\n')[0].slice(0, 40) : '';
      return '<div class="ckcell"><div class="ckname">' + esc(o.name) + '</div><div class="rmeta">' + ((routeChip(o) + badges(o, true) + (pg ? '<span class="chip">懷孕分級 ' + esc(pg) + '</span>' : '')) || '<span class="muted small">沒有特別標記</span>') + '</div></div>';
    }).join('') + '</div></section>';
    h += '<!--sd-->'; var shown = keys.slice(), none = [];
    if (shown.indexOf('similar') < 0 && its.some(function (o) { return ckCell(o, CK_BY.similar).state === 'ok'; })) shown.unshift('similar');
    shown.forEach(function (k) {
      var c = CK_BY[k], cells = its.map(function (o) { return ckCell(o, c); });
      if (cells.every(function (x) { return x.state === 'empty' || x.state === 'noseg' || x.state === 'na'; })) { none.push({ c: c, cells: cells }); return; }
      var allSame = cells.every(function (x) { return x.state === 'ok' && x.text === cells[0].text && x.parts.length === cells[0].parts.length; });
      var cellHtml = function (o, x, hideName) {
        var body = x.state === 'na' ? '<div class="ckbody empty">' + codeTx(x.text, c.src[0].f, o.id) + '</div>' : x.state !== 'ok' ? '<div class="ckbody empty">' + esc(ckStateText(x.state, c)) + '</div>' : x.parts.map(function (p) {
          var long = p.text.length > 110 || p.text.split('\n').length > 6;
          var segOnly = !p.whole && c.src.some(function (q) { return q.f === p.f && (q.a || q.tag); });
          return (x.parts.length > 1 || p.whole || segOnly ? '<div class="cksrc">' + esc(p.label) + (p.whole ? '｜原文未分段，以下為整欄' : segOnly ? '｜只列原文中標示「' + esc(c.n) + '」的段落' : '') + '</div>' : '') +
            '<div class="ckbody' + (long ? ' clip' : '') + '">' + codeTx(p.text, p.f, o.id) + '</div>' + (long ? '<button type="button" class="ckmore" data-more="1">顯示全文</button>' : '');
        }).join('');
        var fld = (x.parts[0] || c.src[0]).f;
        var tools = '<div class="cktools">' + (x.state === 'held' || x.state === 'sus' ? '' : '<a href="#/item/' + encodeURIComponent(o.id) + '/' + fld + '" class="ib" title="看整欄原文" aria-label="' + esc(o.name + '｜' + c.n + '：看整欄原文') + '">' + ic('raw') + '</a>') +
          (S.x && xEntries(o, fld).length ? ib('db', '查資料庫', 'data-cx="' + esc(o.id) + '|' + fld + '"', 'xi') : '') +
          ib('flag', '回報疑義', 'data-crep="' + esc(o.id) + '|' + fld + '"') + '</div>';
        return '<div class="ckcell">' + (hideName ? '' : '<div class="ckname">' + esc(o.name) + '</div>') + body + tools + '</div>';
      };
      if (allSame) { same++; h += '<section class="ck same" data-k="' + k + '"><details><summary><h2>' + esc(c.n) + '</h2><span class="chip ok">' + n + ' 個品項內容相同</span></summary><div class="ckrow one">' + cellHtml(its[0], cells[0], true) + '</div></details></section>'; }
      else h += '<section class="ck s-' + secOf(c.src[0].f) + '" data-k="' + k + '" style="--n:' + n + '"><h2>' + ic(secOf(c.src[0].f)) + ' ' + esc(c.n) + (k === 'similar' && keys.indexOf('similar') < 0 ? ' <span class="muted small">｜藥師撰寫的原文，互換限制與換算以這段為準</span>' : '') + '</h2><div class="ckrow">' + its.map(function (o, i) { return cellHtml(o, cells[i]); }).join('') + '</div></section>';
    });
    if (none.length) h += '<section class="ck none"><h2>所選品項皆無此項資料</h2><ul class="plain">' + none.map(function (x) {
      var tx = x.cells.map(function (y) { return y.state === 'na' ? y.text : ckStateText(y.state, x.c); }), one = tx.every(function (t) { return t === tx[0]; });
      var stop = x.c.k === 'periop' && keys.indexOf('stop') < 0 && its.some(function (o) { return ckCell(o, ckGet('stop')).state === 'ok'; });
      return '<li><div><b>' + esc(x.c.n) + '</b>：' + (one ? esc(tx[0]) : its.map(function (o, i) { return esc(o.name) + '－' + esc(tx[i]); }).join('；')) + (stop ? ' <button type="button" class="btn small" data-ckadd="stop">改看「停藥」</button>' : '') + '</div></li>';
    }).join('') + '</ul></section>';
    h = h.replace('<!--sd-->', same || none.length ? '<label class="check sd"><input type="checkbox" id="onlyDiff"' + (S.cmpDiff ? ' checked' : '') + '> 只看有差異的項目<span class="muted small">（另 ' + (same + none.length) + ' 項文字相同或都沒有資料）</span></label>' : '');
    h += '<div class="linkrow mt"><button type="button" class="btn" id="cmpCopy">複製比較結果</button><button type="button" class="btn" id="cmpShare">複製分享連結</button><button type="button" class="btn" id="cmpPrint">列印</button></div>' +
      '<p class="muted small">資料版本 ' + esc(S.version) + '。分享連結只含處置代碼與項目，對方須登入才看得到內容。</p></div>';
    setMain(h, cmpTitle());
    wireCmp(ids, keys); cmpSwipe();
    var od = $('#onlyDiff'), dv = function () { $('.cmpv').classList.toggle('od', !!S.cmpDiff); }; if (od) { dv(); od.onchange = function () { S.cmpDiff = od.checked; dv(); }; }
    var sig = ids.join() + '|' + keys.join();
    if (!S._keep && S._cmpSig !== sig) {
      S._cmpSig = sig;
      track(its[0].codes[0], 'cmpn');
      its.forEach(function (o, i) { track(o.codes[0], 'cmp'); its.slice(i + 1).forEach(function (p) { track(o.codes[0], 'cw:' + p.codes[0]); }); });
      keys.forEach(function (k) { track(its[0].codes[0], 'ck:' + k); });
      none.forEach(function (x) { track(its[0].codes[0], 'nil:' + x.c.k); });
    }
  }
  function ckNames(ks) { var n = ks.map(function (k) { var c = ckGet(k); return c ? c.n : ''; }).filter(String); return n.slice(0, 4).join('、') + (n.length > 4 ? '等 ' + n.length + ' 項' : ''); }
  function cmpText(ids, keys) {
    var its = ids.map(function (id) { return S.byId[id]; }), now = new Date().toLocaleString('zh-TW', { hour12: false, timeZone: 'Asia/Taipei' });
    var out = [cmpTitle() + '｜資料版本 ' + S.version + '｜' + now, '品項：' + its.map(function (o) { return o.name + '（' + o.codes.join('、') + '）'; }).join('；'), ''];
    keys.forEach(function (k) {
      var c = CK_BY[k]; out.push('【' + c.n + '】');
      its.forEach(function (o) { var x = ckCell(o, c); out.push('■ ' + o.name); out.push(x.state === 'ok' || x.state === 'na' ? x.parts.map(function (p) { return (x.parts.length > 1 || p.whole ? '〔' + p.label + (p.whole ? '，整欄' : '') + '〕' : '') + p.text; }).join('\n') : ckStateText(x.state, c)); });
      out.push('');
    });
    out.push('— 院內藥物資訊查詢。文字為試算表原文；列在一起不代表可以互換。');
    return out.join('\n');
  }
  function wireCmp(ids, keys) {
    wireSide();
    var go = function (k) { var t = cmpHref(ids, k); if (decodeURIComponent(location.hash) === decodeURIComponent(t)) route(); else location.hash = t; };
    var q = $('#cmpQ');
    if (q) q.oninput = function () {
      var v = norm(this.value);
      if (v.length < 2) { $('#cmpRes').innerHTML = ''; return; }
      $('#cmpRes').innerHTML = search(v).hits.filter(function (x) { return cmpOk(x.it) && ids.indexOf(x.it.id) < 0; }).slice(0, 8).map(function (x) {
        return '<li class="result"><a href="#" data-cadd="' + esc(x.it.id) + '"><div class="rname">' + esc(x.it.name) + '</div><div class="rmeta">' + x.it.codes.map(function (c) { return '<span class="code">' + esc(c) + '</span>'; }).join('') + badges(x.it, true) + '</div></a></li>';
      }).join('') || '<li class="muted small pad">找不到符合的品項</li>';
      $$('[data-cadd]').forEach(function (a) { a.onclick = function (e) { e.preventDefault(); var nx = ids.concat([a.dataset.cadd]); if (nx.length > CMP_MAX) { S.cmpIds = nx; cmpSave(); toast('超過 ' + CMP_MAX + ' 個品項，改為一次看一個主題'); } location.hash = cmpHref(nx, keys); }; });
    };
    $$('.cmpv [data-rm]').forEach(function (b) { b.onclick = function (e) { e.stopPropagation(); var rest = ids.filter(function (x) { return x !== b.dataset.cmp; }); S.cmpIds = rest; cmpSave(); location.hash = rest.length ? cmpHref(rest, keys) : '#/cmp'; if (!rest.length) route(); }; });
    $$('[data-ckset]').forEach(function (b) { b.onclick = function () {
      if (b.dataset.ckset === 'role') { S.cmpKeys = null; try { var st = cmpStore(); if (st) st.removeItem('di_ck2'); } catch (e) {} return go(cmpRoleKeys()); }
      if (b.dataset.ckset === 'dept') { var d = cmpDeptSet(); return d && go(d.keys); }
      var p = cmpPresets().filter(function (x) { return x.role === '全部' && !(x.depts || []).length; })[Number(b.dataset.ckset.slice(1))];
      if (p) go(ckKeys(p.keys));
    }; });
    $$('[data-ckadd]').forEach(function (b) { b.onclick = function () { go(keys.concat([b.dataset.ckadd])); }; });
    var ls = $('#ckLens'); if (ls) ls.onchange = function () { if (CK_LENS[ls.value]) return go(CK_LENS[ls.value]); var p = /^p\d+$/.test(ls.value) && cmpPresets().filter(function (x) { return x.role === '全部' && !(x.depts || []).length; })[Number(ls.value.slice(1))]; if (p) go(ckKeys(p.keys)); };
    $$('input[name=ck]').forEach(function (i) { i.onchange = function () {
      var k = $$('input[name=ck]:checked').map(function (x) { return x.value; });
      if (!k.length) { i.checked = true; return toast('至少保留一個項目'); }
      cmpKeysSave(k); S._ckOpen = true; go(k);
    }; });
    if (S._ckOpen && $('#ckPick')) { $('#ckPick').open = true; S._ckOpen = false; }
    $$('[data-more]').forEach(function (b) { var bx = b.previousElementSibling; if (bx && bx.scrollHeight <= bx.clientHeight + 2) { bx.classList.remove('clip'); b.hidden = true; } });
    $$('[data-more]').forEach(function (b) { b.onclick = function () { var box = b.previousElementSibling, on = box.classList.toggle('clip'); b.textContent = on ? '顯示全文' : '收合'; }; });
    $$('[data-cx]').forEach(function (b) { b.onclick = function () { var a = b.dataset.cx.split('|'); openX(S.byId[a[0]], a[1]); }; });
    $$('[data-crep]').forEach(function (b) { b.onclick = function () { var a = b.dataset.crep.split('|'), sec = SECTIONS.filter(function (x) { return x.id === FIELD_SEC[a[1]]; })[0]; openReport(S.byId[a[0]], (sec ? sec.name : '') + '｜' + (F[a[1]] || a[1]) + '（同類比較）'); }; });
    var cp = $('#cmpCopy'); if (cp) cp.onclick = function () { copyText(cmpText(ids, keys)).then(function () { toast('已複製（含品項與資料版本）'); track(S.byId[ids[0]].codes[0], 'cmpcopy'); }, function () { toast('無法複製，請手動選取'); }); };
    var sh = $('#cmpShare'); if (sh) sh.onclick = function () { copyText(location.origin + location.pathname + '?openExternalBrowser=1' + cmpHref(ids, keys)).then(function () { toast('已複製連結；對方須登入才看得到內容'); }, function () { toast('無法複製'); }); };
    var pr = $('#cmpPrint'); if (pr) pr.onclick = function () {
      var its = ids.map(function (id) { return S.byId[id]; }), now = new Date().toLocaleString('zh-TW', { hour12: false, timeZone: 'Asia/Taipei' });
      $('#printArea').innerHTML = '<style>@page{size:A4;margin:12mm}#printArea{font-size:11pt}</style><h1>' + cmpTitle() + '</h1><p>' + esc(its.map(function (o) { return o.name + '（' + o.codes.join('、') + '）'; }).join('；')) + '</p>' +
        keys.map(function (k) { var c = CK_BY[k]; return '<h2>' + esc(c.n) + '</h2>' + its.map(function (o) { var x = ckCell(o, c); return '<p><b>' + esc(o.name) + '</b>\n' + esc(x.state === 'ok' || x.state === 'na' ? x.parts.map(function (p) { return (x.parts.length > 1 || p.whole ? '〔' + p.label + (p.whole ? '，整欄' : '') + '〕' : '') + p.text; }).join('\n') : ckStateText(x.state, c)) + '</p>'; }).join(''); }).join('') +
        '<p style="margin-top:12pt;font-size:10pt">文字為試算表原文；列在一起不代表可以互換。開立、調劑或給藥前請核對病人狀況與最新仿單。桃園醫院藥劑科｜資料版本 ' + esc(S.version) + '｜列印時間 ' + esc(now) + '</p>';
      track(its[0].codes[0], 'cmpprint');
      setTimeout(function () { window.print(); }, 50);
    };
  }
  /* ---------- 比較：手機一次一項，左右滑動；可釘選一項並排 ---------- */
  function cmpSwipe() {
    var v = $('.cmpv.sw'); if (!v) return;
    var hd = $$('.cmphead>div', v), n = hd.length; if (!n) return;
    if (!(S.cmpCur >= 0 && S.cmpCur < n)) S.cmpCur = 0;
    if (!(S.cmpPin >= 0 && S.cmpPin < n)) S.cmpPin = -1;
    var draw = function () {
      if (S.cmpPin === S.cmpCur) S.cmpCur = (S.cmpPin + 1) % n;
      v.classList.toggle('haspin', S.cmpPin >= 0);
      hd.forEach(function (d, i) { d.classList.toggle('cur', i === S.cmpCur); $('button', d).setAttribute('aria-pressed', String(i === S.cmpCur)); $('.pin', d).setAttribute('aria-pressed', String(i === S.cmpPin)); });
      $$('.ckrow:not(.one)', v).forEach(function (r) { Array.prototype.forEach.call(r.children, function (c, i) { c.classList.toggle('cur', i === S.cmpCur); c.classList.toggle('pinned', i === S.cmpPin); }); });
      if (hd[S.cmpCur].scrollIntoView && window.innerWidth < 860) { var p = hd[S.cmpCur].parentNode; p.scrollLeft = hd[S.cmpCur].offsetLeft - p.offsetLeft - 16; }
    };
    var step = function (d) { var i = S.cmpCur; do { i += d; } while (i === S.cmpPin); if (i < 0 || i >= n) return; S.cmpCur = i; draw(); };
    hd.forEach(function (d, i) { $('button', d).onclick = function () { S.cmpCur = i; if (S.cmpPin === i) S.cmpPin = -1; draw(); }; $('.pin', d).onclick = function () { S.cmpPin = S.cmpPin === i ? -1 : i; draw(); }; });
    var x0 = null, y0 = 0;
    v.addEventListener('touchstart', function (e) { if (e.touches.length !== 1 || e.target.closest('.cmphead,input,select')) { x0 = null; return; } x0 = e.touches[0].clientX; y0 = e.touches[0].clientY; }, { passive: true });
    v.addEventListener('touchend', function (e) { if (x0 === null || window.innerWidth >= 860) return; var dx = e.changedTouches[0].clientX - x0, dy = e.changedTouches[0].clientY - y0; x0 = null; if (Math.abs(dx) > 60 && Math.abs(dx) > 2 * Math.abs(dy)) step(dx < 0 ? 1 : -1); }, { passive: true });
    draw();
  }
  function muFind(s) {
    s = s.trim(); if (!s) return null;
    var c = (S.byCode[norm(s)] || []).filter(cmpOk); if (c.length) return c[0];
    var p = { q: norm(s) }; return directHit(p) || (function (h) { h = h.filter(function (x) { return x.it.status !== '已停用' && x.s >= 200; }); return h.length === 1 ? h[0].it : null; })(search(p.q).hits);
  }
  function muIds() { return (feat('nav') ? S.cmpIds : S.multi) || []; }
  function muSet(l) { if (feat('nav')) { S.cmpIds = l; cmpSave(); } else S.multi = l; }
  function muAdd(list) { var ids = muIds().slice(), n = 0; list.forEach(function (it) { if (it && ids.indexOf(it.id) < 0 && ids.length < MU_MAX) { ids.push(it.id); n++; } }); muSet(ids); S._muT = 0; if (feat('nav') && location.hash !== '#/cmp') location.hash = '#/cmp'; else viewMulti(); return n; }
  function viewMulti() {
    var nav = feat('nav'); if (!nav && !feat('read')) return viewHome();
    var ids = muIds().filter(function (id) { return cmpOk(S.byId[id]); }); if (ids.length !== muIds().length) muSet(ids);
    var its = ids.map(function (id) { return S.byId[id]; }), k = S.multiK && ckAny(S.multiK) ? S.multiK : 'renal', c = ckAny(k), sec = secOf(c.src[0].f);
    if (ids.some(function (id) { return !S.items[id]; }) && !S._muT) { S._muT = 1; needItems(ids).then(function () { viewMulti(); }).catch(function (e) { toast(errText(e)); }); }
    else S._muT = 0;
    var mt = nav ? '並排比較' : '多藥同看', h = '<h1 class="page">' + mt + '</h1><p class="' + (nav ? 'notice' : 'muted') + '">選一個主題，逐藥列出手冊原文。只並列文字，不排名、不判斷藥物之間的關係；列在一起不代表可以互換，完整交互作用檢核以醫令系統為準。</p>' + sideTabs(true, ids.length) +
      '<label for="muQ" class="sr">加入品項</label>' + (ids.length < MU_MAX ? '<input class="filterin" id="muQ" placeholder="輸入藥名或代碼加入（最多 ' + MU_MAX + ' 個）"><ul class="results" id="muRes"></ul>' : '<p class="notice">已達 ' + MU_MAX + ' 個上限，請先移除再加入。</p>') +
      '<div class="linkrow"><button type="button" class="btn small" id="muPaste">一次貼上多個</button>' + (!S.shared && S.fav.length ? '<button type="button" class="btn small" id="muFav">帶入常用藥</button>' : '') + (ids.length ? '<button type="button" class="btn small" id="muClr">清空</button>' : '') + '</div>';
    if (!ids.length) h += '<div class="empty-state mt">尚未加入品項。清單只在這次瀏覽保留，不會儲存；請勿輸入病人姓名、病歷號或床號。</div>';
    else {
      h += '<div class="topics" role="group" aria-label="主題">' + MU_K.map(function (x) { var y = CK_BY[x], s = secOf(y.src[0].f); return '<button type="button" class="btn small s-' + s + (x === k ? ' on' : '') + '" aria-pressed="' + (x === k) + '" data-muk="' + x + '">' + esc(y.n) + '</button>'; }).join('') + '<select id="muSel" class="btn small" aria-label="其他主題"><option value="">其他主題…</option>' + CK.filter(function (x) { return MU_K.indexOf(x.k) < 0; }).map(function (x) { return '<option value="' + x.k + '"' + (x.k === k ? ' selected' : '') + '>' + esc(x.n) + '</option>'; }).join('') + '</select></div>';
      h += '<section class="section s-' + sec + '"><h2><span class="band">' + ic(sec) + esc(c.n) + '</span><span class="muted small">' + ids.length + ' 個品項</span></h2>' + its.map(function (o) {
        var b = ansBody(o, c), f = (b.x.parts[0] || c.src[0]).f;
        return '<div class="mrow"><div class="mname"><a href="#/item/' + encodeURIComponent(o.id) + '/' + f + '">' + esc(o.name) + '<div class="rmeta"><span class="code">' + esc(o.codes[0]) + '</span>' + routeChip(o) + (o.hi === 'Y' ? '<span class="chip hi">高警訊</span>' : '') + '</div></a><button type="button" class="icon" data-murm="' + esc(o.id) + '" aria-label="' + esc('移除 ' + o.name) + '">' + ic('x') + '</button></div><div>' + b.h.replace(/class="atext/g, 'class="') + '</div></div>';
      }).join('') + '</section><div class="linkrow mt"><button type="button" class="btn" id="muCopy">複製</button><button type="button" class="btn" id="muPrint">列印</button></div><p class="muted small">資料版本 ' + esc(S.version) + '。' + routeNote(its) + '</p>';
    }
    setMain(h, mt); wireSide();
    var add = muAdd;
    var q = $('#muQ'); if (q) q.oninput = function () { var v = norm(q.value); $('#muRes').innerHTML = v.length < 2 ? '' : search(v).hits.filter(function (x) { return cmpOk(x.it) && ids.indexOf(x.it.id) < 0; }).slice(0, 6).map(function (x) { return '<li class="result"><a href="#" data-muadd="' + esc(x.it.id) + '"><div class="rname">' + esc(x.it.name) + '</div><div class="rmeta"><span class="code">' + esc(x.it.codes[0]) + '</span>' + routeChip(x.it) + badges(x.it, true) + '</div></a></li>'; }).join('') || '<li class="muted small pad">找不到符合的品項</li>'; $$('[data-muadd]').forEach(function (a) { a.onclick = function (e) { e.preventDefault(); add([S.byId[a.dataset.muadd]]); var z = $('#muQ'); if (z) z.focus(); }; }); };
    var pb = $('#muPaste'); if (pb) pb.onclick = pasteMany;
    var fv = $('#muFav'); if (fv) fv.onclick = function () { add(S.fav.map(function (x) { return (S.byCode[norm(x)] || [])[0]; }).filter(cmpOk)); };
    var cl = $('#muClr'); if (cl) cl.onclick = function () { muSet([]); viewMulti(); };
    $$('[data-murm]').forEach(function (b) { b.onclick = function () { muSet(ids.filter(function (x) { return x !== b.dataset.murm; })); viewMulti(); }; });
    var setK = function (x) { S.multiK = x; S._keep = true; viewMulti(); S._keep = false; };
    $$('[data-muk]').forEach(function (b) { b.onclick = function () { setK(b.dataset.muk); }; });
    var se = $('#muSel'); if (se) se.onchange = function () { if (se.value) setK(se.value); };
    wireAns($('#main'), function () {});
    var txt = function (o) { var x = ckCell(o, c); return x.state === 'ok' || x.state === 'na' ? x.parts.map(function (p) { return (x.parts.length > 1 || p.whole ? '〔' + p.label + (p.whole ? '，整欄' : '') + '〕' : '') + p.text; }).join('\n') : ckStateText(x.state, c); };
    var cp = $('#muCopy'); if (cp) cp.onclick = function () { copyText(mt + '｜' + c.n + '｜資料版本 ' + S.version + '\n\n' + its.map(function (o) { return '■ ' + o.name + '（' + o.codes.join('、') + '）\n' + txt(o); }).join('\n\n') + '\n\n— 院內藥物資訊查詢。文字為手冊原文，未判斷藥物之間的關係。').then(function () { toast('已複製'); }, function () { toast('無法複製，請手動選取'); }); };
    var pt = $('#muPrint'); if (pt) pt.onclick = function () { $('#printArea').innerHTML = '<style>@page{size:A4;margin:12mm}#printArea{font-size:11pt}</style><h1>' + mt + '｜' + esc(c.n) + '</h1>' + its.map(function (o) { return '<h2>' + esc(o.name) + '（' + esc(o.codes.join('、')) + '）</h2><p>' + esc(txt(o)) + '</p>'; }).join('') + '<p>文字為手冊原文，未判斷藥物之間的關係。桃園醫院藥劑科｜資料版本 ' + esc(S.version) + '</p>'; setTimeout(function () { window.print(); }, 50); };
    if (ids.length > 1 && S._muSig !== ids.join() + k) { S._muSig = ids.join() + k; ui('multi'); its.forEach(function (o) { var st = ckCell(o, c).state; if (st === 'empty' || st === 'noseg') track(o.codes[0], 'nil:' + k); }); }
  }

  window.DIM.cmp._x = X;
  return (window.DIM.cmp._e = { viewSide: viewSide, viewCmp: viewCmp, viewMulti: viewMulti });
};
