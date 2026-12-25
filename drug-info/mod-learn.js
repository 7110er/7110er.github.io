/* 院內藥物資訊查詢系統｜learn 模組 3.0.0；需由 app.js 載入 */
window.DIM = window.DIM || {};
window.DIM.learn = window.DIM.learn || function (X) {
  'use strict';
  if (window.DIM.learn._x === X) return window.DIM.learn._e;
  var $ = X.$, $$ = X.$$, api = X.api, codeTx = X.codeTx, ingLabel = X.ingLabel, ATC2 = X.ATC2, ATC3 = X.ATC3, F = X.F, S = X.S, ckAny = X.ckAny, ckCell = X.ckCell, closeModal = X.closeModal, cmpDepts = X.cmpDepts, cmpReps = X.cmpReps, deptByName = X.deptByName, deptMatch = X.deptMatch, drawBottom = X.drawBottom, dueL = X.dueL, errText = X.errText, esc = X.esc, feat = X.feat, fuText = X.fuText, h32 = X.h32, has = X.has, hasRange = X.hasRange, classHref = X.classHref, myUnit = X.myUnit, ic = X.ic, isCombo = X.isCombo, isLive = X.isLive, lAdd = X.lAdd, lGet = X.lGet, lPut = X.lPut, lText = X.lText, modal = X.modal, needItems = X.needItems, norm = X.norm, openReport = X.openReport, routeChip = X.routeChip, secOf = X.secOf, setMain = X.setMain, tday = X.tday, toast = X.toast, ui = X.ui;
  /* =========================================================
   * 複習與學習路徑：卡片背面是手冊原文；不產生新文字
   * 排程：記得 → 1、3、7、21、60 天；忘了 → 回到第一個間隔
   * ========================================================= */
  var IV = [1, 3, 7, 21, 60], MAXN = 5;
  function sched(i, ok, today) {
    var add = function (n) { var d = new Date(today + 'T00:00:00Z'); return new Date(d.getTime() + n * 864e5).toISOString().slice(0, 10); };
    if (!ok) return { i: 1, d: add(IV[0]) };
    return { i: Math.min(i + 1, IV.length), d: add(IV[Math.min(i, IV.length - 1)]) };
  }
  function log(o, ok) { var t = tday(), l = o.log || (o.log = {}); l[t] = l[t] || [0, 0]; l[t][0]++; if (ok) l[t][1]++; var cut = tday(-90); Object.keys(l).forEach(function (d) { if (d < cut) delete l[d]; }); }
  function viewLearn(sub, arg) {
    if (sub === 'go') return session(arg === 'new' ? changed() : null);
    if (sub === 'drill') return S.drills || !feat('drill') ? drills(arg) : api('drills').then(function (r) { S.drills = r.list || []; drills(arg); }).catch(function (e) { toast(errText(e)); });
    if (sub === 'flag') return quiz(flagQ, '高警訊與冷藏小測驗', 'lflag');
    if (sub === 'cloze' && feat('cloze')) return quiz(clozeQ, '看原文猜藥名（試用）', 'lclz');
    if (sub === 'path') return path(arg);
    if (sub === 'list') return cards();
    home();
  }
  function steps(n, at) { var h = ''; for (var i = 0; i < n; i++) h += '<i' + (i < at ? ' class="d"' : '') + '></i>'; return '<div class="steps" role="img" aria-label="第 ' + Math.min(at + 1, n) + ' 題，共 ' + n + ' 題">' + h + '</div>'; }
  /* 原文在加入後改過的卡片 */
  function changed() { var o = lGet(); return Object.keys(o.c).filter(function (k) { var t = lText(k.split('|')[0], k.split('|').slice(1).join('|')); return t && t.x.state === 'ok' && o.c[k].h && o.c[k].h !== h32(t.x.text); }); }
  function home() {
    var o = lGet(), ids = Object.keys(o.c), due = dueL().length, ok = ids.filter(function (k) { return o.c[k].i >= 3; }).length, l = o.log || {}, wk = Object.keys(l).filter(function (d) { return d > tday(-7); }), a = wk.reduce(function (x, d) { return x + l[d][0]; }, 0);
    var ds = cmpDepts().filter(function (n) { var d = deptByName(n); return d && hasRange(d); }), all = (S.boot.depts || []).filter(function (d) { return d.type === '科別' && hasRange(d); });
    setMain('<h1 class="page">' + (feat('nav') ? '複習' : '複習與學習路徑') + '</h1><p class="muted">正面是藥名與主題，先回想，再看手冊原文，由你自己判斷記得與否。' + (S.shared ? '這是共用電腦，登出後不保留紀錄。' : '紀錄只存在這台裝置，換裝置不會同步，也不作為考核依據。') + '</p>' +
      '<div class="today"><p>' + (due ? '<strong>' + due + '</strong> 張到期，這次練 ' + Math.min(MAXN, due) + ' 張' : ids.length ? '今天沒有到期的卡片' : '還沒有卡片。可以從下面開始，或在藥品頁把段落加入複習。') + '</p>' + (due ? '<a class="btn primary" href="#/learn/go">開始複習</a>' : '') + '<a class="btn" href="#/learn/flag">高警訊與冷藏小測驗 5 題</a>' + (feat('cloze') ? '<a class="btn" href="#/learn/cloze">看原文猜藥名（試用）</a>' : '') + '</div>' +
      (S.allLoaded && changed().length ? '<div class="today warn"><p><strong>' + changed().length + '</strong> 張卡片的原文已改版，先看改了什麼再複習</p><a class="btn primary" href="#/learn/go/new">重新複習</a></div>' : '') +
      (feat('drill') ? '<div class="today"><p>查證練習：看情境，找出答案在哪個藥、哪一段</p><a class="btn" href="#/learn/drill">看題目</a></div>' : '') +
      (ids.length ? '<div class="kpi"><div><b>' + ids.length + '</b>張卡片</div><div><b>' + ok + '</b>張已記得 3 次以上</div><div><b>' + a + '</b>題，近 7 天作答</div></div><p class="small"><a href="#/learn/list">看全部卡片</a></p>' : '') +
      (feat('nav') ? '<h2 class="sec">依類別練習</h2><p class="muted small">在「藥品分類」選「我的複習進度」，可以看各類記得多少，並把一整類加入複習。</p><p><a class="btn" id="lCls" href="' + classHref(myUnit() || 'all') + '">看我的複習進度</a></p>' : '<h2 class="sec">學習路徑</h2><p class="muted small">依科別的藥理分類，逐群練習該科常用藥的用法用量與本科重點。</p><div class="linkrow">' + ds.map(function (n) { return '<a class="btn primary" href="#/learn/path/' + encodeURIComponent(n) + '">' + esc(n) + '</a>'; }).join('') + '<label for="lpSel" class="sr">選擇科別</label><select id="lpSel" class="btn"><option value="">選擇其他科別…</option>' + all.map(function (d) { return '<option>' + esc(d.name) + '</option>'; }).join('') + '</select></div>'), '複習');
    var lc = $('#lCls'); if (lc) lc.onclick = function () { S._lay = 'learn'; };
    if ($('#lpSel')) $('#lpSel').onchange = function () { if (this.value) location.hash = '#/learn/path/' + encodeURIComponent(this.value); };
  }
  function cards() {
    var o = lGet(), ids = Object.keys(o.c).sort(function (a, b) { return o.c[a].d < o.c[b].d ? -1 : 1; });
    setMain('<h1 class="page">我的卡片（' + ids.length + '）</h1><p><a href="#/learn">回複習首頁</a></p>' + (ids.length ? '<ul class="plain">' + ids.map(function (k) { var t = lText(k.split('|')[0], k.split('|')[1]); return '<li><span>' + (t ? esc(t.it.name) + '｜' + esc(t.c.n) : esc(k.split('|')[0]) + '｜已不在手冊') + '</span><span class="muted small">下次 ' + esc(o.c[k].d) + '</span><button type="button" class="btn small" data-ldel="' + esc(k) + '">移除</button></li>'; }).join('') + '</ul><p><button type="button" class="btn" id="lWipe">刪除這台裝置的全部複習紀錄</button></p>' : '<div class="empty-state">還沒有卡片。</div>'), '我的卡片');
    $$('[data-ldel]').forEach(function (b) { b.onclick = function () { var x = lGet(); delete x.c[b.dataset.ldel]; lPut(x); drawBottom(); cards(); }; });
    var w = $('#lWipe'); if (w) w.onclick = function () { modal('刪除全部複習紀錄', '<p>卡片與進度會從這台裝置移除，無法復原。</p><div class="actions"><button type="button" class="btn" data-close>取消</button><button type="button" class="btn primary" id="lWipe2">刪除</button></div>'); $('#lWipe2').onclick = function () { lPut({ v: 1, c: {}, s: {}, log: {} }); closeModal(); drawBottom(); home(); }; };
  }

  /* ---------- 回想卡 ---------- */
  function session(list) {
    var q = (list || dueL()).slice(0, MAXN), at = 0, good = 0;
    if (!q.length) { toast('今天沒有到期的卡片'); location.replace('#/learn'); return; }
    var here = location.hash, ids = q.map(function (k) { return (S.byCode[norm(k.split('|')[0])] || [])[0]; }).filter(Boolean).map(function (i) { return i.id; });
    setMain('<div class="loading"><i class="skel"></i><i class="skel"></i></div>', '今日複習');
    needItems(ids).then(function () { if (location.hash === here) show(false); }).catch(function (e) { setMain('<h1 class="page">今日複習</h1><p class="msg">' + esc(errText(e)) + '</p>', '今日複習'); });
    function next(ok) {
      var o = lGet(), c = o.c[q[at]], t = lText(q[at].split('|')[0], q[at].split('|')[1]);
      if (c) { var ch = t && c.h !== h32(t.x.text), n = sched(ch ? 0 : c.i, ok, tday()); /* 改版過的卡片重新排間隔 */ c.i = n.i; c.d = n.d; if (t) c.h = h32(t.x.text); log(o, ok); lPut(o); }
      if (ok) good++; ui('lrec'); at++; show(false);
    }
    function show(open) {
      if (at >= q.length) {
        var left = dueL().length; drawBottom();
        setMain('<h1 class="page">今日複習</h1>' + steps(q.length, q.length) + '<div class="lcard s-dose"><h2>完成 ' + q.length + ' 張，記得 ' + good + ' 張</h2><p class="muted">忘了的卡片明天再出現；記得的依間隔延後。</p><div class="acts">' + (left ? '<button type="button" class="btn primary" id="lMore">再練 ' + Math.min(MAXN, left) + ' 張</button>' : '') + '<a class="btn" href="#/learn">回複習首頁</a></div></div>', '今日複習');
        var m = $('#lMore'); if (m) m.onclick = function () { session(); }; return;
      }
      var id = q[at], t = lText(id.split('|')[0], id.split('|')[1]), o = lGet();
      if (!t || t.x.state !== 'ok') { /* 段落已移除、暫停顯示或未建置：本次略過，不改排程 */
        q.splice(at, 1); if (!q.length) { setMain('<h1 class="page">今日複習</h1><div class="empty-state">到期卡片的原文目前無法顯示（可能暫停顯示或已移除）。</div><p><a class="btn" href="#/learn/list">看全部卡片</a></p>', '今日複習'); return; } return show(false);
      }
      var sec = secOf(t.c.src[0].f), chg = o.c[id] && o.c[id].h !== h32(t.x.text), f = t.x.parts[0].f;
      setMain('<h1 class="page">今日複習</h1>' + steps(q.length, at) + '<section class="lcard s-' + sec + '" aria-live="polite"><div><span class="band">' + ic(sec) + esc(t.c.n) + '</span>' + (chg ? ' <span class="chip warn">原文已改版</span>' : '') + '</div><h2>' + esc(t.it.name) + '</h2><div class="rmeta"><span class="code">' + esc(t.it.codes[0]) + '</span>' + routeChip(t.it) + '</div>' +
        (open ? '<div class="a">' + t.x.parts.map(function (p) { return (t.x.parts.length > 1 || p.whole ? '<div class="cksrc">' + esc(p.label) + '</div>' : '') + '<div class="ckbody">' + codeTx(p.text, p.f, t.it.id) + '</div>'; }).join('') + '<p class="small"><a href="#/item/' + encodeURIComponent(t.it.id) + '/' + f + '">看整欄原文</a>' + (fuText(t.it, f) ? ' <span class="muted">' + esc(fuText(t.it, f)) + '</span>' : '') + '</p></div><div class="acts"><button type="button" class="btn" id="lNo">忘了</button><button type="button" class="btn primary" id="lOk">記得</button></div>'
          : '<p class="q">先在心裡說出這一段的重點，再看原文。</p><div class="acts">' + (chg && feat('diff') && ((S.items[t.it.id] || {}).df || []).indexOf(f) >= 0 ? '<button type="button" class="btn" data-diff="' + esc(t.it.id + '|' + f) + '">看改了什麼</button>' : '') + '<button type="button" class="btn primary" id="lShow">看原文</button></div>') + '</section>', '今日複習');
      var a = $('#lShow'); if (a) { a.onclick = function () { show(true); }; a.focus({ preventScroll: true }); }
      if (open) { $('#lOk').onclick = function () { next(true); }; $('#lNo').onclick = function () { next(false); }; $('#lOk').focus({ preventScroll: true }); }
    }
  }

  /* ---------- 選擇題：標記題、辨識題 ---------- */
  function pick(l) { return l[Math.floor(Math.random() * l.length)]; }
  function shuffle(l) { l = l.slice(); for (var i = l.length - 1; i > 0; i--) { var j = Math.floor(Math.random() * (i + 1)), t = l[i]; l[i] = l[j]; l[j] = t; } return l; }
  function pool() {
    var live = S.index.filter(function (it) { return isLive(it) && it.status !== '待上架' && !S.suspended.some(function (s) { return it.codes.indexOf(s.code) >= 0; }); }), n = cmpDepts().filter(function (x) { var d = deptByName(x); return d && hasRange(d); })[0], d = n && deptByName(n), l = d ? live.filter(function (it) { return deptMatch(d, it); }) : live;
    return { l: l.length >= 40 ? l : live, d: l.length >= 40 && d ? d.name : '全院品項' };
  }
  /* 只用已裁定的高警訊與已填註記的冷藏；待確認、空白不出題 */
  function flagQ() {
    var p = pool().l, K = [{ q: '這個品項是高警訊藥品嗎？', y: function (it) { return it.hi === 'Y'; }, n: function (it) { return it.hi === 'N'; }, s: '手冊「高警訊藥品」標記' }, { q: '這個品項需要冷藏嗎？', y: function (it) { return it.flags.cold; }, n: function (it) { return !it.flags.cold && !it.flags.coldTbd && has(it, 'mark'); }, s: '手冊「註記」欄的冷藏標記', f: 'store' }];
    var k = pick(K), want = Math.random() < 0.5, l = p.filter(want ? k.y : k.n); if (!l.length) return null;
    var it = pick(l); return { it: it, sec: k.f ? 'admin' : 'safety', tag: k.f ? '儲存' : '高警訊', q: k.q, name: true, o: [{ t: '是', ok: want }, { t: '不是', ok: !want }], src: k.s, f: k.f || 'warn' };
  }
  function words(it) { return (it.name + ' ' + it.aliases.join(' ') + ' ' + (it.cn || []).join(' ') + ' ' + (it.ingr || '')).split(/[^A-Za-z\u4e00-\u9fff]+/).filter(function (w) { return /^[A-Za-z]{4,}$/.test(w) || /^[\u4e00-\u9fff]{2,}$/.test(w); }).filter(function (w) { return !/^(tablet|tablets|capsule|capsules|injection|solution|suspension|powder|film|coated|oral|sodium|potassium|calcium|hydrochloride|acid|with|release|extended|mesylate|sulfate|acetate|maleate|膜衣錠|注射劑|注射液|膠囊|錠)$/i.test(w); }); }
  function mask(t, it) { words(it).sort(function (a, b) { return b.length - a.length; }).forEach(function (w) { t = t.replace(new RegExp(w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'gi'), '＿＿'); }); it.codes.forEach(function (c) { t = t.split(c).join('＿＿'); }); return t; }
  function clozeQ() {
    var p = pool().l.filter(function (it) { return it.atc && !isCombo(it) && S.items[it.id]; });
    for (var n = 0; n < 40; n++) {
      var it = pick(p); if (!it) return null;
      var c = ckAny(pick(['ind', 'moa', 'renal', 'ci'])), x = ckCell(it, c); if (x.state !== 'ok' || x.text.length < 20 || x.text.length > 420) continue;
      var sib = p.filter(function (o) { return o.atc.slice(0, 4) === it.atc.slice(0, 4) && o.ingKey && o.ingKey !== it.ingKey; }), seen = {}, op = []; shuffle(sib).forEach(function (o) { if (!seen[o.ingKey] && op.length < 3) { seen[o.ingKey] = 1; op.push(o); } });
      if (op.length < 3) continue;
      var m = mask(x.text, it), left = [it].concat(op).some(function (o) { return words(o).some(function (w) { return m.toLowerCase().indexOf(w.toLowerCase()) >= 0; }); }), dup = op.some(function (o) { var y = ckCell(o, c); return y.state !== 'ok' || y.text.replace(/\s/g, '') === x.text.replace(/\s/g, '') || mask(y.text, o) === m; });
      if (left || dup) continue;
      return { it: it, sec: secOf(c.src[0].f), tag: c.n, q: '這一段是哪個藥的原文？', text: m, o: shuffle([it].concat(op)).map(function (o) { return { t: o.name, ok: o === it }; }), src: '手冊「' + (F[x.parts[0].f] || '') + '」欄原文，已遮去藥名', f: x.parts[0].f };
    }
    return null;
  }
  function quiz(gen, title, ev) {
    var N = 5, at = 0, good = 0, used = {}, pd = pool().d;
    var next = function () {
      if (at >= N) { setMain('<h1 class="page">' + title + '</h1>' + steps(N, N) + '<div class="lcard s-safety"><h2>答對 ' + good + '／' + N + '</h2><p class="muted">題目範圍：' + esc(pd) + '。結果不儲存。</p><div class="acts"><button type="button" class="btn primary" id="qAgain">再 5 題</button><a class="btn" href="#/learn">回複習首頁</a></div></div>', title); $('#qAgain').onclick = function () { quiz(gen, title, ev); }; return; }
      var q = null; for (var i = 0; i < 12 && (!q || used[q.it.id + q.tag]); i++) q = gen();
      if (!q) { setMain('<h1 class="page">' + title + '</h1><div class="empty-state">' + (S.allLoaded ? '目前資料不足以出題。' : '內容載入中，請稍候再試。') + '</div><p><a class="btn" href="#/learn">回複習首頁</a></p>', title); return; }
      used[q.it.id + q.tag] = 1;
      setMain('<h1 class="page">' + title + '</h1>' + steps(N, at) + '<section class="lcard s-' + q.sec + '"><span class="band">' + ic(q.sec) + esc(q.tag) + '</span>' + (q.name ? '<h2>' + esc(q.it.name) + '</h2><div class="rmeta"><span class="code">' + esc(q.it.codes[0]) + '</span>' + routeChip(q.it) + '</div>' : '') + '<p class="q">' + esc(q.q) + '</p>' + (q.text ? '<div class="a ckbody">' + esc(q.text) + '</div>' : '') + '<div class="acts">' + q.o.map(function (o, j) { return '<button type="button" class="btn' + (q.name ? '' : ' opt') + '" data-o="' + j + '">' + esc(o.t) + '</button>'; }).join('') + '</div><div id="qRes" aria-live="polite"></div></section>', title);
      $$('[data-o]').forEach(function (b) { b.onclick = function () {
        var ok = q.o[Number(b.dataset.o)].ok; if (ok) good++; ui(ev); at++;
        $$('[data-o]').forEach(function (x) { x.disabled = true; var r = q.o[Number(x.dataset.o)].ok; if (r) { x.classList.add('right'); x.textContent = '✓ ' + x.textContent; } else if (x === b) { x.classList.add('wrong'); x.textContent = '✗ ' + x.textContent; } });
        $('#qRes').innerHTML = '<p><b>' + (ok ? '答對' : '答錯') + '</b>　<span class="muted small">依據：' + esc(q.src) + '</span></p><div class="linkrow"><button type="button" class="btn primary" id="qNext">' + (at >= N ? '看結果' : '下一題') + '</button><a class="btn small" href="#/item/' + encodeURIComponent(q.it.id) + '/' + q.f + '">看原文</a><button type="button" class="btn small" id="qRep">回報這題</button></div>';
        $('#qNext').onclick = next; $('#qNext').focus({ preventScroll: true });
        $('#qRep').onclick = function () { openReport(q.it, title + '｜' + q.tag); $('#repText').value = '題目：' + q.q + '\n選項：' + q.o.map(function (o) { return (o.ok ? '（系統答案）' : '') + o.t; }).join('／') + '\n問題：'; };
      }; });
    };
    if (gen === clozeQ && !S.allLoaded) { setMain('<h1 class="page">' + title + '</h1><div class="empty-state">內容載入中，請稍候再試。</div>', title); return; }
    next();
  }

  /* ---------- 學習路徑 ---------- */
  var ROLE_K = { '醫師': ['dose', 'renal'], '藥師': ['dose', 'renal'], '護理師': ['admin', 'store'], '': ['dose'] };
  function path(name) {
    var d = deptByName(name); if (!d || !hasRange(d)) return home();
    var o = lGet(), l = S.index.filter(function (it) { return isLive(it) && deptMatch(d, it); }), g = {}, order = [];
    l.forEach(function (it) { var k = it.atc.slice(0, 4); if (!g[k]) { g[k] = []; order.push(k); } g[k].push(it); });
    var pos = function (k) { for (var i = 0; i < d.atc.length; i++) if (k.indexOf(d.atc[i].slice(0, 4)) === 0) return i; return 999; };
    order.sort(function (a, b) { return pos(a) - pos(b) || (a < b ? -1 : 1); });
    var st = {}; Object.keys(o.c).forEach(function (k) { var c = k.split('|')[0]; st[c] = Math.max(st[c] || 0, o.c[k].i >= 3 ? 2 : 1); });
    setMain('<h1 class="page">學習路徑｜' + esc(name) + '</h1><p class="muted">每群先取各成分一個規格出卡，每次最多加入 5 張。進度＝已記得 3 次以上的成分數。範圍取自〈科別與場域〉，不是本科用藥清單。</p><p><a href="#/learn">回複習首頁</a></p><ul class="path">' + order.map(function (k) {
      var r = cmpReps(g[k]), done = r.filter(function (it) { return it.codes.some(function (c) { return st[c] === 2; }); }).length, had = r.filter(function (it) { return it.codes.some(function (c) { return st[c]; }); }).length;
      return '<li><div><b>' + esc(ATC3[k] || ATC2[k.slice(0, 3)] || '其他') + '</b> <span class="gcode">' + k + '</span></div><span class="muted small">記得 ' + done + '／' + r.length + ' 個成分' + (had > done ? '，練習中 ' + (had - done) : '') + '</span><span class="bar" style="--w:' + Math.round(100 * done / r.length) + ';--lay:var(--s-dose)"><i></i></span>' + (had < r.length ? '<button type="button" class="btn small" data-lg="' + k + '">' + (had ? '再加 ' : '加入 ') + Math.min(5, r.length - had) + ' 個成分</button>' : '<span class="chip ok">已全部加入</span>') + '</li>';
    }).join('') + '</ul>', '學習路徑');
    $$('[data-lg]').forEach(function (b) { b.onclick = function () { b.disabled = true; addGroup(g[b.dataset.lg], function () { path(name); }); }; });
  }
  /* 一群每次最多加入 5 個成分，各取一個規格 */
  function addGroup(list, done) {
    var x = lGet(), has1 = {}; Object.keys(x.c).forEach(function (k) { has1[k.split('|')[0]] = 1; });
    var r = cmpReps(list).filter(function (it) { return !it.codes.some(function (c) { return has1[c]; }); }).slice(0, 5), ks = ROLE_K[S.role] || ROLE_K[''];
    if (!r.length) { toast('這一類都已加入複習'); return done(); }
    needItems(r.map(function (it) { return it.id; })).then(function () { var n = 0; r.forEach(function (it) { for (var i = 0; i < ks.length; i++) if (lAdd(it.codes[0], ks[i], true)) { n++; return; } }); toast(n ? '已加入 ' + n + ' 張卡片' : '這些品項還沒有可複習的段落'); drawBottom(); done(); }).catch(function (e) { toast(errText(e)); done(); });
  }

  /* ---------- 查證練習：題目由教師寫在〈查證練習〉分頁；系統只比對品項與段落，不判斷臨床對錯 ---------- */
  function drillText(t, d) { return String(t).replace(/\{藥名\}/g, d.nm || ''); }
  function drillPick(d) { /* 題目有 {藥名} 且填多個代碼時，每次換一個品項 */
    var its = d.c.map(function (c) { return (S.byCode[norm(c)] || [])[0]; }).filter(Boolean); if (!its.length) return null;
    if (!/\{藥名\}/.test(d.s + d.q)) return { d: d, ids: its.map(function (i) { return i.id; }), nm: '' };
    var it = pick(its.length > 1 && S._dLast ? its.filter(function (i) { return i.id !== S._dLast; }) : its); S._dLast = it.id; return { d: d, ids: [it.id], nm: ingLabel(it) };
  }
  function drills(id) {
    var l = S.drills || [], d = id && l.filter(function (x) { return x.id === id; })[0];
    if (!d) {
      setMain('<h1 class="page">查證練習</h1><p class="muted">看情境，自己在平台上找出答案在哪個藥、哪一段。只比對位置，不評分、不儲存。</p>' + (l.length ? '<ul class="plain">' + l.map(function (x) { return '<li><a href="#/learn/drill/' + encodeURIComponent(x.id) + '"><b>' + esc(x.id) + '</b>　' + esc(drillText(x.q, { nm: '（藥名）' })) + '</a>' + (x.who ? ' <span class="chip">' + esc(x.who) + '</span>' : '') + '</li>'; }).join('') + '</ul>' : '<div class="empty-state">還沒有題目。教師可在控制台新增〈查證練習〉分頁出題。</div>') + '<p><a href="#/learn">回複習首頁</a></p>', '查證練習'); return;
    }
    var p = drillPick(d); if (!p) { toast('這一題的代碼不在手冊'); location.replace('#/learn/drill'); return; }
    setMain('<h1 class="page">查證練習 ' + esc(d.id) + '</h1><section class="lcard s-info">' + (d.s ? '<p>' + esc(drillText(d.s, p)) + '</p>' : '') + '<p class="q">' + esc(drillText(d.q, p)) + '</p><div class="acts"><button type="button" class="btn primary" id="dGo">開始找</button><a class="btn" href="#/learn/drill">換一題</a></div></section><p class="muted small">找到後，在那一段按 ' + ic('target') + '。' + (d.by ? '出題：' + esc(d.by) : '') + '</p>', '查證練習');
    $('#dGo').onclick = function () { S.drill = { d: d, ids: p.ids, nm: p.nm, n: 0 }; bar(); location.hash = '#/'; ui('drill'); };
  }
  function bar() {
    var b = $('#drillBar'); if (!S.drill) { if (b) b.remove(); document.body.classList.remove('drilling'); return; }
    if (!b) { b = document.createElement('div'); b.id = 'drillBar'; b.setAttribute('role', 'region'); b.setAttribute('aria-label', '查證練習'); $('.top').insertAdjacentElement('afterend', b); }
    document.body.classList.add('drilling');
    b.innerHTML = ic('target') + '<span>' + esc(drillText(S.drill.d.q, S.drill)) + '</span><button type="button" class="btn small" id="dStop">結束</button>';
    $('#dStop').onclick = function () { S.drill = null; bar(); X.route(true); };
  }
  function answer(id, k) {
    var s = S.drill; if (!s) return; s.n++;
    var a = s.ids.indexOf(id) >= 0, b = s.d.k === k, it = S.byId[a ? id : s.ids[0]];
    if (!a || !b) {
      modal('還不是', '<p>' + (a ? '藥找對了，段落還不是這一段。' : b ? '段落類型對了，但不是這個藥。' : '藥與段落都不是，再找找看。') + '</p><div class="actions"><button type="button" class="btn" id="dShow">看答案</button><button type="button" class="btn primary" data-close>繼續找</button></div>');
      $('#dShow').onclick = function () { S.drill = null; bar(); closeModal(); location.hash = '#/item/' + encodeURIComponent(it.id) + '/' + s.d.k; }; return;
    }
    var t = ((S.items[id] || {}).f || {})[k] || ''; S.drill = null; bar();
    modal('找到了', '<p>' + esc(drillText(s.d.q, s)) + '</p><p class="muted small">' + esc(it.name) + '｜' + esc(F[k] || k) + '</p><div class="dbody ckbody">' + codeTx(t, k, id) + '</div><p class="muted small">找了 ' + s.n + ' 次。系統只確認位置；臨床判斷請與教師討論。</p><div class="actions">' + (S.drills.length > 1 ? '<a class="btn" href="#/learn/drill" data-close>下一題</a>' : '') + '<button type="button" class="btn primary" id="dAdd">加入複習並關閉</button></div>');
    $('#dAdd').onclick = function () { lAdd(it.codes[0], X.ckOf(k, '').k); closeModal(); X.route(true); };
  }

  window.DIM.learn._x = X;
  return (window.DIM.learn._e = { answer: answer, addGroup: addGroup, view: viewLearn, sched: sched });
};
