/* 院內藥物資訊查詢系統｜explore 模組 2.1.0；需由 app.js 載入 */
window.DIM = window.DIM || {};
window.DIM.explore = window.DIM.explore || function (X) {
  'use strict';
  if (window.DIM.explore._x === X) return window.DIM.explore._e;
  var $ = X.$, $$ = X.$$, ATC1 = X.ATC1, ATC2 = X.ATC2, ATC3 = X.ATC3, CORE = X.CORE, HUE = X.HUE, IC = X.IC, S = X.S, SECTIONS = X.SECTIONS, api = X.api, ckAny = X.ckAny, cmpDepts = X.cmpDepts, cmpReps = X.cmpReps, deptByName = X.deptByName, deptMatch = X.deptMatch, errText = X.errText, esc = X.esc, feat = X.feat, has = X.has, hasRange = X.hasRange, ic = X.ic, isLive = X.isLive, mod = X.mod, deptData = X.deptData, deptListHtml = X.deptListHtml, deptListWire = X.deptListWire, classHref = X.classHref, myUnit = X.myUnit, cmpLinks5 = X.cmpLinks5, grpTitle = X.grpTitle, itemRow = X.itemRow, lGet = X.lGet, norm = X.norm, routeChip = X.routeChip, setMain = X.setMain, ui = X.ui;
  /* ---------- 藥品地圖：依 ATC 的矩形圖；窄畫面與圖下方都有同一份清單 ---------- */
  var mu = '#/map/';
  function liveAtc() { return S.index.filter(isLive); }
  function nameOf(k) { return k.length === 1 ? ATC1[k] : k.length === 3 ? ATC2[k] : ATC3[k]; }
  var LAY = [
    { k: 'cat', n: '藥理大類', v: '' },
    { k: 'hi', n: '高警訊', v: 'var(--danger)', f: function (l) { return l.filter(function (it) { return it.hi === 'Y'; }).length / l.length; }, t: '高警訊品項占比' },
    { k: 'dept', n: '本科範圍', v: 'var(--brand2)', f: function (l) { var d = mapDept(); return d ? l.filter(function (it) { return deptMatch(d, it); }).length / l.length : 0; }, t: '屬於本科範圍的占比' },
    { k: 'learn', n: '我的複習進度', v: 'var(--s-dose)', f: function (l) { var c = mastered(); return l.filter(function (it) { return it.codes.some(function (x) { return c[x]; }); }).length / l.length; }, t: '已記得 3 次以上的品項占比' },
    { k: 'full', n: '資料完整度', v: 'var(--ok)', f: function (l) { return l.reduce(function (a, it) { return a + CORE.filter(function (k) { return has(it, k); }).length / CORE.length; }, 0) / l.length; }, t: '核心 9 欄已建置的平均比率' }
  ];
  function mapDept() { var n = cmpDepts().filter(function (x) { var d = deptByName(x); return d && hasRange(d); })[0]; return n ? deptByName(n) : null; }
  function mastered() { var o = lGet(), r = {}; Object.keys(o.c).forEach(function (k) { if (o.c[k].i >= 3) r[k.split('|')[0]] = 1; }); return r; }
  function layers() { return LAY.filter(function (l) { return l.k === 'dept' ? !feat('nav') && !!mapDept() : l.k === 'learn' ? feat('learn') : l.k === 'full' ? S.role === '藥師' || S.boot.user.isAdmin : true; }); }
  /* 方正化矩形圖（squarified）：輸入由大到小的數值，輸出各塊座標 */
  function squarify(list, x, y, w, h) {
    var out = [], tot = list.reduce(function (a, b) { return a + b.n; }, 0), k = w * h / (tot || 1), i = 0;
    while (i < list.length) {
      var side = Math.min(w, h), row = [], sum = 0, best = Infinity;
      while (i < list.length) {
        var a = list[i].n * k, s2 = sum + a, mx = Math.max.apply(null, row.map(function (r) { return r.a; }).concat(a)), mn = Math.min.apply(null, row.map(function (r) { return r.a; }).concat(a)), r = Math.max(side * side * mx / (s2 * s2), s2 * s2 / (side * side * mn));
        if (r > best) break;
        best = r; sum = s2; row.push({ a: a, o: list[i] }); i++;
      }
      var th = sum / side, p = 0;
      row.forEach(function (q) { var len = q.a / th; out.push(w >= h ? { o: q.o, x: x, y: y + p, w: th, h: len } : { o: q.o, x: x + p, y: y, w: len, h: th }); p += len; });
      if (w >= h) { x += th; w -= th; } else { y += th; h -= th; }
    }
    return out;
  }
  function groups(list, len) { var g = {}; list.forEach(function (it) { var k = it.atc.slice(0, len); (g[k] = g[k] || []).push(it); }); return Object.keys(g).map(function (k) { return { k: k, n: g[k].length, l: g[k] }; }).sort(function (a, b) { return b.n - a.n || (a.k < b.k ? -1 : 1); }); }
  function cell(g, b, lay) {
    var v = lay.f ? lay.f(g.l) : 0, p = lay.f ? Math.round(v * 44) : 24, pc = Math.round(v * 100) + '%', col = lay.f ? lay.v : 'hsl(' + HUE[g.k.charAt(0)] + ' 60% 50%)', big = b.w > 88 && b.h > 56, mid = b.w > 40 && b.h > 24;
    return '<a class="tc" href="' + mu + g.k + '" style="left:' + b.x.toFixed(1) + 'px;top:' + b.y.toFixed(1) + 'px;width:' + Math.max(0, b.w - 2).toFixed(1) + 'px;height:' + Math.max(0, b.h - 2).toFixed(1) + 'px;--p:' + p + ';--lay:' + col + '" aria-label="' + esc(g.k + ' ' + (nameOf(g.k) || '') + '，' + g.n + ' 項' + (lay.f ? '，' + lay.t + ' ' + pc : '')) + '" title="' + esc(g.k + ' ' + (nameOf(g.k) || '') + '｜' + g.n + ' 項' + (lay.f ? '｜' + pc : '')) + '">' + (big ? '<b>' + esc(nameOf(g.k) || '其他') + '</b>' : mid ? '<b>' + esc(nameOf(g.k) || '其他') + '</b>' : '') + (big ? '' + (lay.f ? pc + '｜' : '') + g.n + ' 項' : '') + '</a>';
  }
  /* 藥品分類（整併後）：範圍＝全院或某科別；標示＝高警訊、複習進度、資料完整度 */
  function scopeBar(scope) {
    var me = myUnit(), ds = (S.boot.depts || []).filter(function (d) { return hasRange(d) || d.kw.length; }), meOk = ds.some(function (d) { return d.name === me; });
    return '<div class="linkrow scope" role="group" aria-label="範圍"><a class="btn small' + (scope === 'all' ? ' on' : '') + '"' + (scope === 'all' ? ' aria-current="true"' : '') + ' href="' + classHref('all') + '">全院</a>' + (meOk ? '<a class="btn small' + (scope === me ? ' on' : '') + '"' + (scope === me ? ' aria-current="true"' : '') + ' href="' + classHref(me) + '">本單位（' + esc(me) + '）</a>' : '') +
      '<label class="sr" for="scSel">其他科別</label><select id="scSel" class="btn small"><option value="">其他科別或場域…</option>' + ds.filter(function (d) { return d.name !== me; }).map(function (d) { return '<option' + (d.name === scope ? ' selected' : '') + '>' + esc(d.name) + '</option>'; }).join('') + '</select></div>';
  }
  function layBar(ls, lay) { return '<div class="seg3" role="group" aria-label="標示"><span class="vlabel">標示</span>' + ls.map(function (l) { return '<button type="button" class="btn small' + (l === lay ? ' on' : '') + '" aria-pressed="' + (l === lay) + '" data-lay="' + l.k + '">' + esc(l.k === 'cat' ? '無' : l.n) + '</button>'; }).join('') + '</div>'; }
  function wireScope() { var s = $('#scSel'); if (s) s.onchange = function () { location.hash = classHref(s.value || 'all'); }; }
  function wireLay(redo) { $$('[data-lay]').forEach(function (b) { b.onclick = function () { S._lay = b.dataset.lay; var y = window.scrollY; redo(); window.scrollTo(0, y); var f = $('[data-lay="' + S._lay + '"]'); if (f) f.focus({ preventScroll: true }); }; }); }
  function viewClass(scope, pre) {
    var d = scope !== 'all' && deptByName(scope);
    if (!d) { mu = classHref('all') + '/'; return viewMap(pre, true); }
    if (d.type === '科別') S.cmpDept = d.name;
    var D = deptData(d), ls = layers(), lay = ls.filter(function (l) { return l.k === S._lay; })[0] || ls[0];
    setMain('<h1 class="page">藥品分類</h1><p class="muted">不知道藥名時，從類別找藥。範圍取自科別設定，不是用藥清單或用藥建議。</p>' + scopeBar(d.name) + (/草案|待確認/.test(d.state || '') ? '<p class="notice">範圍尚待本科確認。</p>' : '') + (D.ranged ? layBar(ls, lay) : '') + layNote(lay) + deptListHtml(d, D), '藥品分類｜' + d.name);
    ui('map'); wireScope(); wireLay(function () { viewClass(scope, pre); });
    deptListWire(d, D, lay.f ? function (k, l) { var pc = Math.round(lay.f(l) * 100); return { head: '<span class="lay" style="--w:' + pc + ';--lay:' + lay.v + '"><i></i></span><span class="muted small">' + pc + '%</span>', body: lay.k === 'learn' ? '<p class="linkrow"><button type="button" class="btn small" data-ladg="' + k + '">把這一類加入複習（每次最多 5 個成分）</button></p>' : '' }; } : null);
    wireAddG(function (k) { return D.list.filter(function (it) { return it.atc && it.atc.slice(0, 4) === k; }); }, function () { viewClass(scope, pre); });
  }
  function layNote(lay) { return lay.f ? '<p class="muted small">百分比＝' + esc(lay.t) + '。' + (lay.k === 'full' ? ' <a href="#/checks">看缺漏最多的品項</a>' : '') + '</p>' : ''; }
  function wireAddG(get, redo) { document.querySelector('#main').onclick = function (e) { var b = e.target.closest && e.target.closest('[data-ladg]'); if (!b) return; b.disabled = true; mod('learn', 'addGroup', [get(b.dataset.ladg), redo], true); }; }
  function viewMap(pre, cls) {
    if (!cls) mu = '#/map/';
    pre = /^[A-Z](\d\d([A-Z])?)?$/.test(pre) ? pre : '';
    var all = liveAtc(), withA = all.filter(function (it) { return it.atc; }), none = all.filter(function (it) { return !it.atc; }), list = withA.filter(function (it) { return it.atc.indexOf(pre) === 0; });
    var ls = layers(), lay = ls.filter(function (l) { return l.k === S._lay; })[0] || ls[0], next = pre.length === 0 ? 1 : pre.length === 1 ? 3 : 4, leaf = pre.length === 4;
    var ttl = cls ? '藥品分類' : '藥品地圖', crumb = '<nav class="crumb" aria-label="目前位置"><a href="' + mu.slice(0, -1) + '">全院</a>' + [1, 3, 4].filter(function (n) { return pre.length >= n && !(n === 3 && pre.length === 4 && nameOf(pre.slice(0, 3)) === nameOf(pre)); }).map(function (n) { var k = pre.slice(0, n); return '<span aria-hidden="true">›</span>' + (n === pre.length ? '<b>' + esc(nameOf(k) || '') + ' <span class="gcode">' + k + '</span></b>' : '<a href="' + mu + k + '">' + esc(nameOf(k) || '') + '</a>'); }).join('') + '</nav>';
    var h = '<h1 class="page">' + ttl + '</h1>' + (cls ? '<p class="muted">不知道藥名時，從類別找藥；點類別往下看，最後一層列出品項與比較。</p>' + scopeBar('all') : '') + '<p class="muted' + (cls ? ' small' : '') + '">方塊大小是使用中品項數，依藥理分類；共 ' + list.length + ' 項' + (pre ? '' : '，另有 ' + none.length + ' 項尚未分類，列在最下方') + '。</p>' + (pre ? crumb : '');
    if (leaf) {
      h = h.replace(/方塊大小是使用中品項數，依藥理分類；共 (\d+) 項。/, '這一類有 $1 個使用中品項。');
      list.sort(function (a, b) { return a.name.localeCompare(b.name); });
      setMain(h + (cls && lay.k === 'learn' ? '<p class="linkrow"><button type="button" class="btn small" data-ladg="' + pre + '">把這一類加入複習（每次最多 5 個成分）</button></p>' : '') + cmpLinks5(list) + '<ul class="results">' + list.map(function (it) { return itemRow(it, '', null, '', routeChip(it)); }).join('') + '</ul>', ttl); ui('map'); wireScope(); if (cls) wireAddG(function () { return list; }, function () { viewMap(pre, true); }); return;
    }
    h += cls ? layBar(ls, lay) + layNote(lay) : '<div class="seg3" role="group" aria-label="圖層">' + ls.map(function (l) { return '<button type="button" class="btn small' + (l === lay ? ' on' : '') + '" aria-pressed="' + (l === lay) + '" data-lay="' + l.k + '">' + esc(l.n) + (l.k === 'dept' ? '（' + esc(mapDept().name) + '）' : '') + '</button>'; }).join('') + '</div>' + (lay.f ? '<p class="muted small">顏色越深，' + esc(lay.t) + '越高；數字寫在方塊與清單上。</p>' : '');
    if (pre && !leaf && groups(list, next).length === 1) { location.replace(mu + groups(list, next)[0].k); return; }
    var gs = groups(list, next), w0 = $('#main').clientWidth - 48, wide = w0 >= 700;
    h += '<div id="tmapBox"></div><h2 class="sec">' + (wide ? '清單' : pre ? '分類' : '大類') + '</h2><ul class="tlist">' + gs.map(function (g) { var v = lay.f ? lay.f(g.l) : g.n / gs[0].n; return '<li><a href="' + mu + g.k + '"><b class="gcode">' + g.k + '</b><span>' + esc(nameOf(g.k) || '') + '</span><span class="muted small">' + (lay.f ? Math.round(v * 100) + '%｜' : '') + g.n + ' 項</span><span class="bar" style="--w:' + Math.round(v * 100) + ';--lay:' + (lay.f ? lay.v : 'hsl(' + HUE[g.k.charAt(0)] + ' 45% 48%)') + '"><i></i></span></a></li>'; }).join('') + '</ul>' +
      (!pre && none.length ? '<details class="atcg"><summary>尚未分類<span class="muted small">｜' + none.length + ' 個品項</span></summary><ul class="results">' + none.sort(function (a, b) { return a.name.localeCompare(b.name); }).map(function (it) { return itemRow(it); }).join('') + '</ul></details>' : '');
    setMain(h, ttl); ui('map'); wireScope();
    wireLay(function () { viewMap(pre, cls); });
    var draw = function () {
      var box = $('#tmapBox'); if (!box) return;
      var w = box.clientWidth, H = 640; if (w < 700) { box.innerHTML = ''; return; }
      var t = '<div class="tmap" role="group" aria-label="' + (pre || '全院') + ' 的矩形圖；下方清單內容相同">';
      if (pre) t += squarify(gs, 0, 0, w, H).map(function (b) { return cell(b.o, b, lay); }).join('');
      else squarify(gs, 0, 0, w, H).sort(function (a, b) { return a.o.k < b.o.k ? -1 : 1; }).forEach(function (b) {
        var lab = b.h > 72 && b.w > 48, top = lab ? 24 : 0;
        t += '<div class="tg" style="left:' + b.x.toFixed(1) + 'px;top:' + b.y.toFixed(1) + 'px;width:' + Math.max(0, b.w - 6).toFixed(1) + 'px;height:' + Math.max(0, b.h - 6).toFixed(1) + 'px">' + (lab ? '<a class="gl" href="' + mu + b.o.k + '">' + esc(ATC1[b.o.k]) + '</a>' : '') + squarify(groups(b.o.l, 3), 0, top, b.w - 6, b.h - 6 - top).map(function (c) { return cell(c.o, c, lay); }).join('') + '</div>';
      });
      box.innerHTML = t + '</div>';
    };
    draw();
    if (S._mapR) window.removeEventListener('resize', S._mapR);
    S._mapR = function () { clearTimeout(S._mapT); S._mapT = setTimeout(draw, 150); }; window.addEventListener('resize', S._mapR);
  }

  /* ---------- 單位月報 ---------- */
  function unitBody(r) {
    var it = function (c) { return (S.byCode[norm(c)] || [])[0]; }, nm = function (x) { var o = it(x.k); return o ? '<a href="#/item/' + encodeURIComponent(o.id) + '">' + esc(o.name) + '</a>' : esc(x.k); }, ck = function (x) { var c = ckAny(x.k); return esc(c ? c.n : x.k); };
    var rank = function (t, l, fn, note) { return l.length ? '<section><h2 class="sec">' + t + '</h2>' + (note ? '<p class="muted small">' + note + '</p>' : '') + '<ol class="rank">' + l.map(function (x) { return '<li><span>' + fn(x) + '</span><span class="muted small">' + x.n + ' 次</span><span class="bar" style="--w:' + Math.round(100 * x.n / l[0].n) + '"><i></i></span></li>'; }).join('') + '</ol></section>' : ''; };
    return !r.unit ? '<div class="empty-state">尚未設定單位。請在選單「我的資料」填寫單位（科別或場域）。</div>' : r.few ? '<div class="empty-state">' + esc(r.unit) + '近 30 日查詢 ' + r.total + ' 次，未滿 30 次不顯示內容。</div>' :
        '<div class="kpi"><div><b>' + r.total + '</b>近 30 日查詢次數</div></div><div class="two">' + rank('最常查的品項', r.items, nm) + rank('最常比較的品項', r.cmp, nm) + rank('最常看的比較項目', r.keys, ck) + rank('最常遇到空白的項目', r.nil, ck, '查到但手冊尚未建置該段，可作為補寫順序的參考。') + '</div>';
  }
  function unitBox(name) {
    var h = location.hash, b = $('#unitBox'); if (!b) return;
    b.innerHTML = '<h2 class="sec">近 30 日查詢彙總</h2><p class="loading">載入中…</p>';
    api('unit_report', { unit: name }).then(function (r) { if (location.hash !== h || !$('#unitBox')) return; ui('unit'); $('#unitBox').innerHTML = '<h2 class="sec">近 30 日查詢彙總</h2><p class="muted small">只有次數，不含個人資料。</p>' + unitBody(r); })
      .catch(function (e) { var x = $('#unitBox'); if (x) x.innerHTML = '<h2 class="sec">近 30 日查詢彙總</h2><p class="msg">' + esc(errText(e)) + '</p>'; });
  }
  function viewUnit(unit) {
    setMain('<h1 class="page">單位月報</h1><p class="loading">載入中…</p>', '單位月報');
    api('unit_report', unit ? { unit: unit } : {}).then(function (r) {
      if (!/^#\/unit/.test(location.hash)) return;
      ui('unit');
      var sel = S.boot.user.isAdmin ? '<label for="urSel" class="sr">選擇單位</label><select id="urSel" class="btn small"><option value="">選擇單位…</option>' + (S.boot.depts || []).map(function (d) { return '<option' + (d.name === r.unit ? ' selected' : '') + '>' + esc(d.name) + '</option>'; }).join('') + '</select>' : '';
      var body = unitBody(r);
      setMain('<h1 class="page">單位月報' + (r.unit ? '｜' + esc(r.unit) : '') + '</h1><p class="muted">近 30 日的彙總次數，不含任何個人資料。</p>' + sel + body, '單位月報');
      var s = $('#urSel'); if (s) s.onchange = function () { if (s.value) location.hash = '#/unit/' + encodeURIComponent(s.value); };
    }).catch(function (e) { setMain('<h1 class="page">單位月報</h1><p class="msg">' + esc(errText(e)) + '</p>', '單位月報'); });
  }

  /* ---------- 元件與設計代碼表（管理者；示範內容為虛構品項） ---------- */
  function viewKit() {
    var C = ['n0', 'n1', 'n2', 'n3', 'n4', 'n5', 'n6', 'n7', 'n8', 'n9', 'brand', 'brand2', 'brandbg', 'danger', 'dangerbg', 'warn', 'warnbg', 'ok', 'okbg', 'link', 's-dose', 's-safety', 's-admin', 's-patient', 's-info', 's-items'];
    var T = [['t6', 32], ['t5', 24], ['t4', 20], ['t3', 17], ['t2', 15], ['t1', 13]], SE = SECTIONS;
    setMain('<h1 class="page">元件與設計代碼表</h1><p class="muted">畫面審查的基準。示範品項皆為虛構，不是院內資料。</p><h2 class="sec">顏色</h2><div class="swatches">' + C.map(function (c) { return '<div><i style="background:var(--' + c + ')"></i>' + c + '</div>'; }).join('') + '</div>' +
      '<h2 class="sec">字級</h2>' + T.map(function (t) { return '<p style="font-size:var(--' + t[0] + ')">虛構藥 Examplinib 25 mg／膠囊　0123456789 Il1O0　' + t[1] + '</p>'; }).join('') +
      '<h2 class="sec">段落色帶</h2><div class="topics">' + SE.map(function (s) { return '<span class="band s-' + s.id + '">' + ic(s.id) + esc(s.name) + '</span>'; }).join('') + '</div>' +
      '<h2 class="sec">按鈕與標記</h2><div class="linkrow"><button class="btn primary" type="button">主要</button><button class="btn" type="button">一般</button><button class="btn on" type="button">已選</button><button class="btn" type="button" disabled>停用</button><button class="btn small" type="button">小型</button></div><div class="linkrow"><span class="chip">一般</span><span class="chip hi">高警訊</span><span class="chip warn">提醒</span><span class="chip ok">完成</span><span class="chip stop">已停用</span><span class="code">EXMP1</span></div>' +
      '<div class="alertbox"><h3>立即危害或暫停顯示</h3><p>虛構內容</p></div><div class="alertbox boxed"><h3>警語</h3><p>虛構內容</p></div><div class="alertbox warn"><h3>提醒</h3><p>虛構內容</p></div>' +
      '<h2 class="sec">答案卡</h2><section class="ans s-dose"><header><span class="band">' + ic('dose') + '腎功能</span><h2>Examplinib 25 mg capsule（虛構）</h2><div class="rmeta"><span class="code">EXMP1</span><span class="chip">口服</span></div></header><div class="atext">腎功能：虛構原文，僅供版面審查。</div><footer><a href="#/ui">看整欄原文</a><span>手冊「劑量調整」欄原文｜修正 2026-01-01</span></footer></section>' +
      '<h2 class="sec">圖示</h2><div class="linkrow">' + Object.keys(IC).map(function (k) { return '<span class="chip">' + ic(k) + k + '</span>'; }).join('') + '</div>', '元件');
  }

  window.DIM.explore._x = X;
  return (window.DIM.explore._e = { map: function (p) { viewMap(p); }, cls: viewClass, unitBox: unitBox, unit: viewUnit, kit: viewKit });
};
