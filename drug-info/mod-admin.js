/* 院內藥物資訊查詢系統｜admin 模組 2.1.0；需由 app.js 載入 */
window.DIM = window.DIM || {};
window.DIM.admin = window.DIM.admin || function (X) {
  'use strict';
  if (window.DIM.admin._x === X) return window.DIM.admin._e;
  var $ = X.$, $$ = X.$$, CK = X.CK, S = X.S, SECTIONS = X.SECTIONS, api = X.api, applyBoot = X.applyBoot, badges = X.badges, check = X.check, checksBlock = X.checksBlock, ckCell = X.ckCell, ckGet = X.ckGet, closeModal = X.closeModal, cmpGroups = X.cmpGroups, codeChips = X.codeChips, deptMatch = X.deptMatch, errText = X.errText, esc = X.esc, feat = X.feat, fmtTime = X.fmtTime, hasRange = X.hasRange, isLive = X.isLive, kwMatch = X.kwMatch, loadAll = X.loadAll, loadChanged = X.loadChanged, loadX = X.loadX, modal = X.modal, norm = X.norm, search = X.search, setMain = X.setMain, start = X.start, toast = X.toast, ui = X.ui, viewHome = X.viewHome, names = X.names, nmScan = X.nmScan, NM_FORM = X.NM_FORM, NM_SALT = X.NM_SALT, NM_SKIP = X.NM_SKIP, NM_STOP = X.NM_STOP, NM_SYN = X.NM_SYN;
  var OPS = {
    stop: { name: '停用', fields: [['date', '停用日（留空＝今天；可填未來日期，到日自動生效）', 'date'], ['replaceBy', '替代品項代碼（選填，必須是院內使用中代碼）', 'text'], ['notice', '公告文字（選填）', 'text']] },
    short: { name: '暫時缺藥', fields: [['notice', '公告文字（例：缺貨中，請改開 ○○）', 'text'], ['eta', '預計恢復日（選填，到期寄信提醒，不會自動恢復）', 'date'], ['replaceBy', '替代品項代碼（選填）', 'text']] },
    restore: { name: '恢復供應／取消停用', fields: [] },
    pending: { name: '設為待上架', fields: [['notice', '公告文字（選填）', 'text']] },
    swap: { name: '換廠', fields: [['newCode', '新品項代碼（先在來源表加新列並同步）', 'text'], ['date', '舊品停用日（新舊並存期間填未來日期）', 'date'], ['notice', '舊品頁公告（留空＝自動產生）', 'text']] },
    hold: { name: '撤下內容', fields: [['section', '範圍', 'section'], ['reason', '原因（會顯示在首頁）', 'text']] },
    unhold: { name: '恢復顯示', fields: [['section', '範圍', 'section']] }
  };

  /* 管理頁用：連結涵蓋與「像藥名但沒有連結」的字 */
  function nmReport() {
    var n = 0, c = 0, its = 0, miss = {}, N = names(), suf = /(amab|umab|imab|zumab|tinib|ciclib|parib|rafenib|metinib|vir|cillin|cef[a-z]+|mycin|micin|floxacin|cycline|azole|statin|sartan|prazole|dipine|olol|pril|gliptin|gliflozin|glutide|triptan|setron|caine|zepam|zolam|barbital|azine|apine|idone|triptyline|oxetine|platin|taxel|rubicin|tecan|trexate|parin|xaban|grel|thiazide|semide|lukast|terol|sone|solone|dronate|fibrate|profen|coxib|oxicam|curium|curonium|stigmine|phylline|racetam|gabalin|gabatrin|afil|osin|steride|amide|amine|idine|olone|ofen|itin|ozole|imus|citabine|trabine|poetin|grastim|penem|bactam)$/;
    S.index.forEach(function (it) {
      var b = S.items[it.id]; if (!b || !b.f || !isLive(it)) return; var got = 0;
      Object.keys(b.f).forEach(function (k) {
        if (NM_SKIP[k]) return; var t = String(b.f[k] || ''), r = nmScan(t, it.id), p = 0, rest = '';
        r.forEach(function (x) { if (x.c) c++; else n++; got = 1; rest += t.slice(p, x.s) + ' '; p = x.e; }); rest += t.slice(p);
        var seen = {}; (rest.match(/[A-Za-z][a-z]{5,}/g) || []).forEach(function (w) { w = w.toLowerCase(); if (!suf.test(w) || N.m.has(w) || NM_STOP.indexOf(w) >= 0 || NM_SALT.test(w) || NM_FORM.test(w) || seen[w]) return; seen[w] = 1; miss[w] = (miss[w] || 0) + 1; });
      });
      its += got;
    });
    return { n: n, c: c, items: its, names: N.m.size, miss: Object.keys(miss).filter(function (w) { return miss[w] >= 5; }).sort(function (a, b) { return miss[b] - miss[a] || (a < b ? -1 : 1); }).map(function (w) { return [w, miss[w], NM_SYN.some(function (g) { return g.indexOf(w) >= 0 && g.some(function (y) { return N.m.has(y); }); })]; }) };
  }
  function nmSyn() { var m = names().m; return NM_SYN.map(function (g) { var h = g.filter(function (x) { return m.has(x) && !names().syn[x]; }); return { g: g, have: h }; }).filter(function (x) { return x.have.length && x.have.length < x.g.length; }); }
  /* 藥名連結檢查：在這台裝置上計算，不寫試算表 */
  function wireNm() {
    var b = $('#nmChk'); if (!b) return;
    b.onclick = function () {
      if (!S.allLoaded) return toast('內容載入中，請稍候再按');
      var r = nmReport(), sy = nmSyn(), on = feat('syn'), chips = function (l) { return l.map(function (x) { return '<span class="chip">' + x + '</span>'; }).join(' '); };
      $('#nmBox').innerHTML = '<div class="kpi"><div><b>' + r.n + '</b>處藥名可點開</div><div><b>' + r.c + '</b>處代碼可點開</div><div><b>' + r.items + '</b>個品項含有連結</div><div><b>' + r.names + '</b>個可辨識的名稱</div></div>' +
        '<details class="atcg"><summary>像藥名但沒有連結<span class="muted small">｜' + r.miss.length + ' 個字</span></summary><p class="muted small">出現在 5 個以上欄位、字尾像藥名，但對不到院內品項。多數是院內沒有的藥；若其實有，請核對新手冊「名稱」欄的拼法。</p><p>' + chips(r.miss.slice(0, 200).map(function (x) { return esc(x[0]) + ' ' + x[1] + (x[2] ? '（可由別名對照連結）' : ''); })) + '</p></details>' +
        '<details class="atcg"><summary>別名對照<span class="muted small">｜' + sy.length + ' 組，' + (on ? '已啟用' : '未啟用') + '</span></summary><p class="muted small">同一成分的不同英文寫法，由程式草擬。請藥師逐組確認；都正確時，到下方「功能開關」把「藥名別名對照」改為「全部」。</p><ul class="plain">' + sy.map(function (x) { return '<li>' + esc(x.g.join('＝')) + '<span class="muted small">　院內用：' + esc(x.have.join('、')) + '</span></li>'; }).join('') + '</ul></details>' +
        '<details class="atcg"><summary>不連結的字<span class="muted small">｜' + NM_STOP.length + ' 個</span></summary><p class="muted small">會和一般英文字、檢驗項目或營養素混淆，單獨出現時不連結；少於 5 個字母的名稱也不連結。</p><p class="small">' + esc(NM_STOP.join('、')) + '</p></details>';
    };
  }
  function viewAdmin(sub) {
    if (!S.boot.user.isAdmin) return viewHome();
    setMain('<h1 class="page">管理</h1><div class="loading" role="status"><span class="sr">載入中</span><i class="skel"></i><i class="skel"></i><i class="skel"></i></div>', '管理');
    api('admin_todo').then(function (t) {
      var health = t.health.map(function (h) { return '<tr><td>' + (h.ok ? '<span class="chip ok">正常</span>' : '<span class="chip warn">需處理</span>') + '</td><td>' + esc(h.item) + '</td><td>' + esc(h.detail) + (h.ok ? '' : '<div class="muted small">' + esc(h.fix) + '</div>') + '</td></tr>'; }).join('');
      var list = function (arr, fn) { return arr.length ? '<ul class="plain">' + arr.map(fn).join('') + '</ul>' : '<p class="muted">沒有。</p>'; };
      var itemLink = function (x) { return '<a href="#/item/' + encodeURIComponent(x.id) + '">' + esc(x.name) + '</a> <span class="code">' + esc(x.code) + '</span>'; };
      setMain('<h1 class="page">管理</h1>' +
        (t.held ? '<div class="alertbox"><h3>同步未發布（網頁沿用上一版）</h3><p>' + esc(t.held.msg) + '</p><p><button class="btn primary" id="btnPublish">我已確認，發布這次同步</button></p></div>' : '') +
        (t.paused ? '<div class="alertbox warn"><h3>自動同步已暫停</h3><p>回復版本後暫停，避免被來源表的舊錯誤蓋回。來源已修正後按下方按鈕。</p><p><button class="btn primary" id="btnResume">恢復自動同步</button></p></div>' : '') +
        '<h2 class="sec">處理一個品項</h2><p class="muted small">停用、缺藥、恢復、換廠、撤下內容都在這裡做；新增與修改內容請改來源表「新手冊」。</p>' +
        '<input class="filterin" id="admQ" placeholder="輸入藥名或代碼"><ul class="results" id="admRes"></ul><div id="admOp"></div>' +
        '<p><button class="btn" id="btnSync">立即同步</button> <a class="btn" href="#/admin/versions">回復版本</a> <span class="muted small">資料版本 ' + esc(t.version) + '，同步於 ' + esc(fmtTime(t.syncedAt)) + (t.lastSync ? '；上次新增 ' + t.lastSync.added + '、內容修正 ' + t.lastSync.modified + '、狀態異動 ' + (t.lastSync.status || 0) + '、移除 ' + t.lastSync.removed : '') + '</span></p>' +
        '<h2 class="sec">系統檢查</h2><table class="t"><tbody>' + health + '</tbody></table>' +
        '<h2 class="sec">回報（' + t.reports.length + ' 件待處理）</h2>' + (t.reports.length ? t.reports.map(function (r) {
          return '<div class="field"><header><h3>' + (r.kind === '立即危害' ? '<span class="chip hi">立即危害</span> ' : '<span class="chip">' + esc(r.kind) + '</span> ') + esc(r.name || r.code) + '</h3><span class="muted small">' + esc(r.id) + '｜' + esc(r.time) + '｜' + esc(r.role || '') + ' ' + esc(r.by) + '</span></header>' +
            '<div class="body">' + esc(r.section ? '【' + r.section + '】' : '') + esc(r.text) + '</div>' +
            '<div class="form"><label>處理回覆（回報者看得到）</label><input data-reply="' + r.row + '" maxlength="500"><div class="actions">' +
            ['處理中', '不處理', '已處理'].map(function (st) { return '<button class="btn small' + (st === '已處理' ? ' primary' : '') + '" data-st="' + st + '" data-row="' + r.row + '" data-id="' + esc(r.id) + '">' + st + '</button>'; }).join('') + '</div></div></div>';
        }).join('') : '<p class="muted">沒有待處理回報。</p>') +
        '<h2 class="sec">來源已移除，待確認（' + t.orphans.length + '）</h2><p class="muted small">保留最後內容 ' + '14 天後自動轉為已停用；確定要移除可直接按「確認移除」。若是誤刪，把列補回來源表即可。</p>' +
        list(t.orphans, function (x) { return '<li>' + itemLink(x) + ' 自 ' + esc(x.since) + ' <button class="btn small" data-rm="' + esc(x.id) + '">確認移除</button></li>'; }) +
        '<h2 class="sec">管理資料提醒（' + t.alerts.length + '）</h2>' + list(t.alerts, function (a) { return '<li><span class="code">' + esc(a.code) + '</span> ' + esc(a.msg) + '</li>'; }) +
        '<h2 class="sec">預定停用（' + t.pending.length + '）・暫時缺藥（' + t.shortage.length + '）・新進品項（' + t.isNew.length + '）</h2>' +
        list(t.pending, function (x) { return '<li>' + itemLink(x) + '｜' + esc(x.date) + ' 生效</li>'; }) +
        list(t.shortage, function (x) { return '<li>' + itemLink(x) + '｜' + esc(x.eta ? '預計 ' + x.eta : '未填預計恢復日') + (x.notice ? '｜' + esc(x.notice) : '') + '</li>'; }) +
        '<details><summary>新進品項 ' + t.isNew.length + ' 項</summary>' + list(t.isNew, function (x) { return '<li>' + itemLink(x) + '</li>'; }) + '</details>' +
        '<h2 class="sec">院內品項總表比對</h2>' + (t.catalog && t.catalog.size ? '<p>主檔 ' + t.catalog.size + ' 個代碼；主檔有、手冊未建 ' + t.catalog.only + ' 個；手冊有、主檔沒有 ' + t.catalog.handbookOnly.length + ' 個' + (t.catalog.handbookOnly.length ? '（建議確認是否停用）：' + esc(t.catalog.handbookOnly.slice(0, 40).join('、')) : '') + '</p>' : '<p class="muted">「院內品項總表」分頁尚未載入（第一次需在試算表允許 IMPORTRANGE 存取）。</p>') +
        '<h2 class="sec">建檔需求（使用者按「我需要」）</h2>' + (t.needs.length ? '<p>' + t.needs.map(function (n) { return esc(n.q + (n.name ? ' ' + n.name : '')) + '（' + n.n + '）'; }).join('、') + '</p>' : '<p class="muted">沒有。</p>') +
        '<h2 class="sec">查無結果的字詞</h2>' + (function () {
          var open = t.miss.filter(function (m) { return !search(norm(m.q)).hits.length; }), done = t.miss.length - open.length;
          return (open.length ? '<p class="muted small">按「設成別名」後選一個品項，下次搜尋這個字就找得到。</p><ul class="plain">' + open.slice(0, 20).map(function (m) { return '<li>' + esc(m.q) + '（' + m.n + ' 次） <button class="btn small" data-alias="' + esc(m.q) + '">設成別名</button></li>'; }).join('') + '</ul>' : '<p class="muted">沒有待處理的字詞。</p>') + (done ? '<p class="muted small">另有 ' + done + ' 個字詞現在已查得到。</p>' : '');
        })() +
        (t.xdb ? '<h2 class="sec">外部資料庫連結（ⓘ）</h2><p>對照 ' + t.xdb.total + ' 列：已核對 ' + t.xdb.ok + '、藥師已確認 ' + t.xdb.sure + '；待對照 ' + t.xdb.missN + '。</p><p class="muted small">未經藥師確認的列，只有管理者看得到直達連結，其他人走搜尋。可在藥品頁 ⓘ 內逐一確認，或在控制台「外部資料庫對照」分頁的「藥師確認」欄整批填姓名。</p>' + t.xdb.src.map(function (x) {
          return '<div class="featrow"><div><b>' + esc(x.name) + '</b><div class="muted small">近 30 天點 ' + x.clicks + ' 次；近 7 天失效回報 ' + x.bad + ' 件' + (x.bad >= 3 ? '，<b>建議先改為只用搜尋</b>' : '') + '</div></div><div class="linkrow">' + ['直達', '只用搜尋', '隱藏'].map(function (v) { return '<button type="button" class="btn small' + (x.mode === v ? ' primary' : '') + '" aria-pressed="' + (x.mode === v) + '" data-xmode="' + x.k + '" data-val="' + v + '">' + v + '</button>'; }).join('') + '</div></div>';
        }).join('') + (t.xdb.missN ? '<details><summary>待對照（' + t.xdb.missN + '）</summary><p>' + t.xdb.miss.map(function (m) { return esc(m.key) + ' ' + esc(m.name); }).join('、') + '</p></details>' : '') : '') +
        deptCheckHtml(t.depts || []) + (t.cmp ? cmpAdminHtml(t.cmp) : '') +
        perfHtml(t.perf) + '<h2 class="sec">藥名連結</h2><p class="muted small">名單每次同步後自動更新，新增或停用品項不需要另外設定。</p><p><button type="button" class="btn" id="nmChk">檢查連結涵蓋</button> <a class="btn" href="#/checks">資料完整度</a></p><div id="nmBox"></div><h2 class="sec">功能開關</h2><p class="muted small">「管理者」＝只有管理者看得到，試用確認後再開放給全部人。</p>' + (t.features || []).map(function (f) {
          return '<div class="featrow"><div><b>' + esc(f.name) + '</b><div class="muted small">' + esc(f.note) + '</div></div><div class="linkrow">' + ['全部', '管理者', '關閉'].map(function (v) { return '<button type="button" class="btn small' + (f.value === v ? ' primary' : '') + '" aria-pressed="' + (f.value === v) + '" data-feat="' + f.key + '" data-val="' + v + '">' + v + '</button>'; }).join('') + '</div></div>';
        }).join('') +
        (t.aux ? '<h2 class="sec">輔助資料與寫法檢核</h2><p>有 ATC ' + t.aux.atc + '、中文商品名 ' + t.aux.cn + '、食藥署仿單 ' + t.aux.lic + '（共 ' + t.aux.total + ' 品項）。寫法問題 A 級 ' + t.aux.lint[0] + '、B 級 ' + t.aux.lint[1] + '、C 級 ' + t.aux.lint[2] + ' 筆，明細在控制台「撰寫檢核」分頁。</p>' : '') +
        '<h2 class="sec">名單</h2><p>有效帳號 ' + t.users.total + '；格式錯誤 ' + t.users.bad.length + '；重複 ' + t.users.dup.length + '；超過 180 天未登入 ' + t.users.inactive.length + '</p>' +
        (t.users.bad.length ? '<p class="small">格式錯誤：' + t.users.bad.map(function (b) { return '第 ' + b.row + ' 列 ' + esc(b.v); }).join('、') + '</p>' : '') +
        '<h2 class="sec">資料檢查提醒（' + t.checks.length + '）</h2><p class="muted small">修改來源表對應欄位，下次同步即消失。</p>' + checksBlock(t.checks) +
        '<h2 class="sec">暫停顯示中</h2>' + (t.suspended.length ? '<p>' + t.suspended.map(function (s) { return esc(s.code + '｜' + s.section + (s.reason ? '｜' + s.reason : '')); }).join('<br>') + '</p>' : '<p class="muted">沒有。</p>')
      , '管理');
      wireAdmin(t);
      if (sub === 'versions') adminVersions();
    }).catch(function (e) { setMain('<h1 class="page">管理</h1><p class="msg">' + esc(errText(e)) + '</p>', '管理'); });
  }

  /* 近 30 日量測：第 75 百分位以區間上限表示 */
  function perfHtml(p) {
    if (!p) return '';
    var N = { lcp: ['開啟到主要內容出現', 2500, ' 毫秒'], login: ['登入到首頁', 2500, ' 毫秒'], all: ['全部內容載入（背景）', 0, ' 毫秒'], nav: ['換頁', 200, ' 毫秒'], inp: ['每次使用最慢的點按回應', 200, ' 毫秒'], cls: ['版面位移', 100, '／1000'] };
    var U = { pal: '開啟快速查詢', ask: '看答案卡', code: '代碼預覽', smap: '段落地圖跳段', view: '切換視圖', multi: '多藥同看', map: '藥品地圖', unit: '單位月報', ladd: '加入複習', lrec: '回想卡作答', lflag: '標記題作答', lclz: '辨識題作答' };
    var k = Object.keys(N).filter(function (x) { return p.pf[x]; }), u = Object.keys(U).filter(function (x) { return p.ui[x]; }).sort(function (a, b) { return p.ui[b] - p.ui[a]; });
    return '<h2 class="sec">速度與新功能使用（近 30 日）</h2><p class="muted small">只記區間與功能名稱，不含帳號、品項或輸入內容。第 75 百分位以區間上限表示。</p>' +
      (k.length ? '<div class="tscroll"><table class="t"><thead><tr><th>項目</th><th>第 75 百分位</th><th>目標</th><th>樣本</th></tr></thead><tbody>' + k.map(function (x) { var v = p.pf[x], g = N[x][1]; return '<tr><td>' + N[x][0] + '</td><td>' + (v.p75 >= 99999 ? '超過 10000' : v.p75 + ' 以內') + N[x][2] + (g ? ' <span class="chip ' + (v.p75 <= g ? 'ok' : 'warn') + '">' + (v.p75 <= g ? '達標' : '未達') + '</span>' : '') + '</td><td>' + (g ? g + N[x][2] : '—') + '</td><td>' + v.n + '</td></tr>'; }).join('') + '</tbody></table></div>' : '<p class="muted">還沒有資料。</p>') +
      (u.length ? '<p class="small">' + u.map(function (x) { return U[x] + ' ' + p.ui[x] + ' 次'; }).join('、') + '</p>' : '') + '<p class="small"><a href="#/ui">元件與設計代碼表</a></p>';
  }

  function afterAdmin(r) {
    toast(r.message + (r.sync ? (r.sync.ok ? '，已同步' : '；同步未完成：' + (r.sync.message || r.sync.error)) : ''));
    return api('boot').then(function (b) { applyBoot(b); return loadChanged(); }).then(function () { viewAdmin(); });
  }

  function wireAdmin(t) {
    var q = $('#admQ');
    q.oninput = function () {
      var v = norm(this.value);
      if (v.length < 2) { $('#admRes').innerHTML = ''; return; }
      var r = search(v).hits.slice(0, 8);
      $('#admRes').innerHTML = r.map(function (h) { return '<li class="result"><a href="#" data-pick="' + esc(h.it.id) + '"><div class="rname">' + esc(h.it.name) + '</div><div class="rmeta">' + codeChips(h.it) + badges(h.it, true) + '</div></a></li>'; }).join('');
      $$('[data-pick]').forEach(function (a) { a.onclick = function (e) { e.preventDefault(); pickItem(S.byId[a.dataset.pick]); }; });
    };
    $$('[data-feat]').forEach(function (b) { b.onclick = function () {
      if (b.dataset.val === '全部' && !confirmBox('開放給全部使用者？')) return;
      b.disabled = true; api('admin_feature', { key: b.dataset.feat, value: b.dataset.val }).then(afterAdmin).catch(function (e) { b.disabled = false; toast(errText(e)); });
    }; });
    $$('[data-xmode]').forEach(function (b) { b.onclick = function () { b.disabled = true; api('admin_xdb', { op: 'mode', src: b.dataset.xmode, value: b.dataset.val }).then(function (r) { return loadX().then(function () { return afterAdmin(r); }); }).catch(function (e) { b.disabled = false; toast(errText(e)); }); }; });
    $$('[data-alias]').forEach(function (b) { b.onclick = function () { aliasModal(b.dataset.alias); }; });
    wireCmpAdmin(t);
      wireNm();
    $('#btnSync').onclick = function () {
      var b = this; b.disabled = true; b.textContent = '同步中…（約 30–60 秒）';
      api('admin_sync').then(function (r) { toast(r.ok ? '同步完成：' + r.items + ' 項' : '未發布：' + (r.message || r.error)); return api('boot').then(function (bt) { applyBoot(bt); S.items = {}; return loadAll(); }); })
        .then(function () { viewAdmin(); }).catch(function (e) { toast(errText(e)); viewAdmin(); });
    };
    var bp = $('#btnPublish'); if (bp) bp.onclick = function () { bp.disabled = true; bp.textContent = '發布中…'; api('admin_item', { op: 'publish' }).then(afterAdmin).catch(function (e) { toast(errText(e)); }); };
    var br = $('#btnResume'); if (br) br.onclick = function () { br.disabled = true; api('admin_item', { op: 'resume' }).then(afterAdmin).catch(function (e) { toast(errText(e)); }); };
    $$('[data-rm]').forEach(function (b) { b.onclick = function () { if (!confirmBox('確認移除？品項會轉為已停用，舊代碼仍查得到。')) return; b.disabled = true; api('admin_item', { op: 'confirm_remove', id: b.dataset.rm }).then(afterAdmin).catch(function (e) { toast(errText(e)); }); }; });
    $$('[data-split]').forEach(function (b) { b.onclick = function () { b.disabled = true; api('admin_item', { op: 'alias_split', key: b.dataset.split }).then(afterAdmin).catch(function (e) { toast(errText(e)); }); }; });
    $$('[data-st]').forEach(function (b) {
      b.onclick = function () {
        var row = b.dataset.row;
        api('admin_report', { row: row, id: b.dataset.id, status: b.dataset.st, reply: ($('[data-reply="' + row + '"]') || {}).value || '' })
          .then(function () { toast('已更新'); viewAdmin(); }).catch(function (e) { toast(errText(e)); });
      };
    });
  }
  function aliasModal(word) {
    modal('把「' + word + '」設成別名', '<label for="alQ">要指到哪個品項</label><input class="filterin" id="alQ" placeholder="輸入藥名或代碼"><ul class="results" id="alRes"></ul><div class="actions"><button type="button" class="btn" data-close>取消</button></div>');
    $('#alQ').oninput = function () {
      var v = norm(this.value);
      $('#alRes').innerHTML = v.length < 2 ? '' : search(v).hits.slice(0, 8).map(function (h) { return '<li class="result"><a href="#" data-to="' + esc(h.it.id) + '"><div class="rname">' + esc(h.it.name) + '</div><div class="rmeta">' + codeChips(h.it) + '</div></a></li>'; }).join('');
      $$('[data-to]').forEach(function (a) { a.onclick = function (e) {
        e.preventDefault(); var it = S.byId[a.dataset.to];
        if (!confirmBox('以後搜尋「' + word + '」會列出：' + it.name + '。確定？')) return;
        closeModal(); toast('處理中…'); api('admin_item', { op: 'alias_add', codes: [it.codes[0]], alias: word }).then(afterAdmin).catch(function (x) { toast(errText(x)); });
      }; });
    };
  }
  function confirmBox(msg) { return window.confirm ? window.confirm(msg) : true; }

  /* 選好品項 → 選動作 → 看影響範圍 → 送出 */
  function pickItem(it) {
    $('#admRes').innerHTML = '';
    var multi = it.codes.length > 1;
    var box = $('#admOp');
    box.innerHTML = '<div class="field"><header><h3>' + esc(it.name) + '</h3><span>' + badges(it, true) + '</span></header><div class="form">' +
      (multi ? '<p class="small">這一頁有 ' + it.codes.length + ' 個代碼。先勾選要處理的代碼（不預選全部）：</p>' + it.codes.map(function (c) { var st = (it.codeStatus || []).filter(function (x) { return x.c === c; })[0] || {}; return '<label class="check"><input type="checkbox" name="opc" value="' + esc(c) + '"> ' + esc(c) + ' <span class="muted small">' + esc(st.s || '') + '</span></label>'; }).join('') : '<input type="hidden" name="opc" value="' + esc(it.codes[0]) + '">') +
      '<label>要做什麼</label><div class="opbtns">' + Object.keys(OPS).map(function (k) { return '<button type="button" class="btn small" data-op="' + k + '">' + OPS[k].name + '</button>'; }).join('') + '</div><div id="opForm"></div></div></div>';
    $$('[data-op]', box).forEach(function (b) { b.onclick = function () { $$('[data-op]', box).forEach(function (x) { x.classList.toggle('primary', x === b); }); opForm(it, b.dataset.op); }; });
    box.scrollIntoView({ block: 'start' });
  }

  function opForm(it, op) {
    var o = OPS[op];
    var secOpts = '<option>全部</option>' + SECTIONS.slice(0, 5).map(function (s) { return '<option>' + s.name + '</option>'; }).join('');
    $('#opForm').innerHTML = o.fields.map(function (fd) {
      return '<label for="op_' + fd[0] + '">' + esc(fd[1]) + '</label>' + (fd[2] === 'section' ? '<select id="op_' + fd[0] + '">' + secOpts + '</select>' : '<input id="op_' + fd[0] + '" type="' + fd[2] + '" maxlength="200">');
    }).join('') + '<div id="opImpact" class="notice"></div><div class="actions"><button type="button" class="btn primary" id="opGo">確認' + esc(o.name) + '</button></div>';
    var impact = function () {
      var codes = op === 'swap' ? [it.codes[0]] : $$('input[name=opc]').filter(function (x) { return x.type === 'hidden' || x.checked; }).map(function (x) { return x.value; });
      var lines = [];
      if (!codes.length) lines.push('請先勾選代碼。');
      else {
        lines.push('影響代碼：' + codes.join('、') + (it.codes.length > codes.length ? '（同頁其他代碼 ' + it.codes.filter(function (c) { return codes.indexOf(c) < 0; }).join('、') + ' 不受影響）' : ''));
        if ((op === 'hold' || op === 'unhold') && it.codes.length > 1) lines.push('撤下內容以「頁」為單位：' + it.codes.join('、') + ' 共用同一頁，全部會一起撤下或恢復。');
        var refs = S.index.filter(function (x) { return x.id !== it.id && (String(x.replaceBy).split(/[、,，\s]+/).some(function (c) { return codes.indexOf(c) >= 0; }) || String(x.replaces).split(/[、,，\s]+/).some(function (c) { return codes.indexOf(c) >= 0; })); });
        if (refs.length) lines.push('以下品項把它列為替代或接續：' + refs.map(function (x) { return x.name; }).join('、'));
        if (op === 'stop' || op === 'swap') lines.push('停用後舊代碼仍查得到，頁面標示停用日與替代品項。');
        if (op === 'hold') lines.push('已開啟的頁面 1 分鐘內隱藏；複製、列印也會被擋。');
        if (['stop', 'short', 'restore', 'pending', 'swap'].indexOf(op) >= 0) lines.push('送出後會立即同步（約 30 秒）。');
      }
      $('#opImpact').innerHTML = lines.map(esc).join('<br>');
      return codes;
    };
    $$('input[name=opc]').forEach(function (x) { x.onchange = impact; });
    impact();
    $('#opGo').onclick = function () {
      var codes = impact(); if (!codes.length) return;
      var p = { op: op, codes: codes, id: it.id };
      o.fields.forEach(function (fd) { var el = $('#op_' + fd[0]); if (el) p[fd[0]] = el.value; });
      if (op === 'swap') { p.oldCode = it.codes[0]; if (!p.newCode) { toast('請填新品項代碼'); return; } if (!(S.byCode[norm(p.newCode)] || []).length) { toast('找不到新品項代碼 ' + p.newCode + '；請先在來源表加列並同步'); return; } }
      if (p.replaceBy && !(S.byCode[norm(p.replaceBy)] || []).length) { toast('找不到替代品項代碼 ' + p.replaceBy); return; }
      var b = this; b.disabled = true; b.textContent = '處理中…';
      api('admin_item', p).then(afterAdmin).catch(function (e) { b.disabled = false; b.textContent = '確認' + o.name; toast(errText(e)); });
    };
  }

  function adminVersions() {
    api('admin_versions').then(function (r) {
      modal('回復版本', '<p class="muted small">只回復藥品內容；停用、缺藥、撤下維持目前設定。回復後自動同步會暫停，待來源表修正後再按「恢復自動同步」。</p><p>目前：' + esc(r.current) + '</p><ul class="plain">' +
        r.versions.filter(function (v) { return v.v !== r.current; }).map(function (v) { return '<li>' + esc(v.v) + ' <button class="btn small" data-rb="' + esc(v.id) + '">回復到這一版</button></li>'; }).join('') + '</ul><div class="actions"><button type="button" class="btn" data-close>關閉</button></div>');
      $$('[data-rb]').forEach(function (b) {
        b.onclick = function () {
          if (!confirmBox('確定把內容回復到這一版？')) return;
          b.disabled = true; b.textContent = '回復中…';
          api('admin_rollback', { fileId: b.dataset.rb }).then(function (x) { closeModal(); afterAdmin({ message: '已回復到 ' + x.from + '（' + x.items + ' 項），自動同步已暫停' }); location.hash = '#/admin'; })
            .catch(function (e) { toast(errText(e)); });
        };
      });
    }).catch(function (e) { toast(errText(e)); });
  }

  /* =========================================================
   * 小工具
   * ========================================================= */
  /* ---------- 同類比較：管理頁（群組、預設、使用統計） ---------- */
  function cmpAdminHtml(c) {
    var link = function (x) { return (x.id ? '<a href="#/item/' + encodeURIComponent(x.id) + '">' + esc(x.name) + '</a> ' : '') + '<span class="code">' + esc(x.code) + '</span>（' + x.n + ' 次）' + (x.noSim ? ' <span class="chip warn">類似產品欄空白</span>' : ''); };
    var ul = function (arr, fn) { return '<ul class="plain">' + arr.map(function (x) { return '<li>' + fn(x) + '</li>'; }).join('') + '</ul>'; };
    return '<h2 class="sec">同類比較</h2><p>近 90 天比較 ' + c.total + ' 次。使用中品項有 ' + c.noSim + ' 個的類似產品欄空白，這些品項只會列出 ATC 自動分類的同類。</p>' +
      (c.write.length ? '<details open><summary>建議優先撰寫類似產品欄（常被比較但空白，' + c.write.length + ' 個）</summary>' + ul(c.write, link) + '</details>' : '') +
      (c.top.length ? '<details><summary>最常被比較的品項</summary>' + ul(c.top, link) + '</details>' : '') +
      (c.pairs.length ? '<details><summary>最常一起比的組合</summary>' + ul(c.pairs, function (x) { return esc(x.k) + '（' + x.n + ' 次）'; }) + '</details>' : '') +
      (c.keys.length ? '<p class="small">最常選的項目：' + c.keys.map(function (x) { return esc((ckGet(x.k) || { n: x.k }).n) + ' ' + x.n; }).join('、') + '</p>' : '') +
      '<h3>自訂群組（' + c.groups.length + '）</h3><p class="muted small">用在跨 ATC 分類、但臨床上會一起考慮的品項。比較重點由藥師撰寫，會顯示在比較畫面最上方。也可以直接編輯控制台「比較群組」分頁。</p>' +
      (c.groups.length ? c.groups.map(function (g) {
        return '<div class="featrow"><div><b>' + esc(g.name) + '</b> <span class="chip">' + esc(g.type) + '</span>' + (g.status === '停用' ? ' <span class="chip stop">停用</span>' : '') + '<div class="muted small">對到 ' + g.n + ' 個品項' + (g.hasNote ? '；有比較重點' : '；尚未寫比較重點') + (g.unknown.length ? '；<b>對不到：' + esc(g.unknown.join('、')) + '</b>' : '') + '</div></div>' +
          '<div class="linkrow"><button type="button" class="btn small" data-cgst="' + esc(g.name) + '" data-val="' + (g.status === '停用' ? '啟用' : '停用') + '">' + (g.status === '停用' ? '啟用' : '停用') + '</button></div></div>';
      }).join('') : '<p class="muted">尚未建立。</p>') +
      '<details class="cmpadm"><summary>新增群組</summary><form class="form" id="cgForm"><label for="cgName">群組名稱</label><input id="cgName" maxlength="40" required placeholder="例如：口服抗凝血劑">' +
      '<label for="cgType">類型</label><select id="cgType">' + c.types.map(function (t) { return '<option>' + esc(t) + '</option>'; }).join('') + '</select>' +
      '<p class="hint">「可替換」會顯示在畫面上，請確認這些品項在適當條件下確實可以互相替代。</p>' +
      '<label for="cgMem">成員（院內處置代碼或 ATC 前綴，以、分隔）</label><input id="cgMem" required placeholder="例如：ABC1、B01AF">' +
      '<label for="cgNote">比較重點（選填，藥師撰寫）</label><textarea id="cgNote" maxlength="800" placeholder="選擇這些藥品時最需要看的差異；請附依據"></textarea>' +
      '<div class="actions"><button class="btn primary" type="submit">新增</button></div></form></details>' +
      '<h3>項目預設（' + c.presets.length + '）</h3><p class="muted small">在控制台「比較項目」分頁編輯。可用的項目名稱：' + esc(c.keyNames.join('、')) + '；其他標籤寫「標籤：名稱」。</p>' +
      ul(c.presets, function (p) { return esc(p.name) + '｜' + esc(p.role) + (p.depts && p.depts.length ? '｜' + esc(p.depts.join('、')) : '') + '｜' + p.n + ' 項' + (p.on ? '' : ' <span class="chip stop">未啟用</span>') + (p.bad.length ? ' <span class="chip warn">不認得：' + esc(p.bad.join('、')) + '</span>' : ''); });
  }
  /* ---------- 管理頁：科別範圍檢查、ATC 待補、比較統計（在瀏覽器即時計算，不寫試算表） ---------- */
  function deptCheckHtml(rows) {
    var live = S.index.filter(isLive), by = {}, noAtc = live.filter(function (it) { return !it.atc; }), old = live.filter(function (it) { return /^L01X[CE]/.test(it.atc || ''); });
    rows.forEach(function (r) { by[r.name] = r; });
    var link = function (it) { return '<a href="#/item/' + encodeURIComponent(it.id) + '">' + esc(it.name) + '</a> <span class="code">' + esc(it.codes.join('、')) + '</span>'; };
    var issue = 0;
    var body = (S.boot.depts || []).map(function (d) {
      var r = by[d.name] || { bad: [] }, n = live.filter(function (it) { return deptMatch(d, it); }).length;
      var empty = hasRange(d) ? d.atc.filter(function (p) { return !live.some(function (it) { return it.atc && it.atc.indexOf(p) === 0; }); }) : [];
      var pinBad = (d.pin || []).filter(function (c) { return !(S.byCode[norm(c)] || []).length; });
      var mb = hasRange(d) ? noAtc.filter(function (it) { return kwMatch(d, it); }).length : 0;
      var diff = r.cur !== undefined && r.prev !== undefined && r.cur !== r.prev ? '；上次同步 ' + (r.cur > r.prev ? '＋' : '－') + Math.abs(r.cur - r.prev) : '';
      if (empty.length || r.bad.length || pinBad.length) issue++;
      return '<div class="dchk"><a href="#/dept/' + encodeURIComponent(d.name) + '"><b>' + esc(d.name) + '</b></a> ' + n + ' 項' + diff + '<div class="muted small">' + (d.via ? '沿用「' + esc(d.via) + '」；' : '') + (hasRange(d) ? 'ATC 範圍' : d.kw.indexOf('全部') >= 0 ? '全院品項' : d.kw.length ? '關鍵字' : '未設範圍') + (mb ? '；尚未編 ATC、可能屬於本科 ' + mb + ' 項' : '') + '</div>' +
        (r.bad.length ? '<div class="small"><b class="bad">看不懂的寫法：' + esc(r.bad.join('、')) + '</b></div>' : '') + (empty.length ? '<div class="small"><b class="bad">沒有品項的前綴：' + esc(empty.join('、')) + '</b></div>' : '') + (pinBad.length ? '<div class="small"><b class="bad">置頂代碼不在手冊：' + esc(pinBad.join('、')) + '</b></div>' : '') + '</div>';
    }).join('');
    return '<h2 class="sec">科別範圍檢查</h2><p>' + (S.boot.depts || []).length + ' 個科別與場域，' + issue + ' 個需要看；尚未編 ATC ' + noAtc.length + ' 項' + (old.length ? '；使用已廢止前綴（L01XC、L01XE）' + old.length + ' 項' : '') + '。</p>' +
      '<p class="muted small">範圍寫法（控制台〈科別與場域〉H 欄）：前綴 1–7 碼，以、分隔；「－M03A」排除；「條件：兒童劑量」列出有兒童劑量段落的品項；「沿用：骨科」與該科相同；「@組名」引用〈ATC 共用組〉分頁。</p>' +
      '<details id="deptChk"><summary>逐科檢查</summary>' + body + '</details>' +
      (noAtc.length ? '<details><summary>尚未編 ATC（' + noAtc.length + '）</summary><ul class="plain">' + noAtc.map(function (it) { return '<li>' + link(it) + '</li>'; }).join('') + '</ul></details>' : '') +
      (old.length ? '<details><summary>使用已廢止前綴（' + old.length + '）</summary><ul class="plain">' + old.map(function (it) { return '<li>' + link(it) + ' ' + esc(it.atc) + '</li>'; }).join('') + '</ul></details>' : '') +
      (feat('cmp') ? '<h3>比較資料的完整度</h3><p><button type="button" class="btn small" id="btnCmpStat">計算</button> <span class="muted small">各比較項目有資料的比率，以及各科品項的比較對象從哪裡來。</span></p><div id="cmpStat"></div>' : '');
  }
  function wireDeptCheck(t) {
    var b = $('#btnCmpStat'); if (!b) return;
    b.onclick = function () {
      b.disabled = true; b.textContent = '計算中…';
      setTimeout(function () { $('#cmpStat').innerHTML = cmpStatHtml((t.cmp && t.cmp.used) || {}); b.disabled = false; b.textContent = '重新計算'; }, 30);
    };
  }
  function cmpStatHtml(used) {
    var live = S.index.filter(function (it) { return isLive(it) && S.items[it.id]; }), pc = function (a, n) { return n ? Math.round(100 * a / n) + '%' : '—'; };
    var ut = Object.keys(used).reduce(function (a, k) { return a + (S.byId[k] ? used[k] : 0); }, 0);
    var rows = CK.map(function (c) {
      var n = 0, na = 0, un = 0;
      live.forEach(function (it) { var s = ckCell(it, c).state; if (s === 'ok') n++; else if (s === 'na') na++; if (used[it.id] && s !== 'ok' && s !== 'na') un += used[it.id]; });
      return { c: c, n: n, na: na, un: un };
    }).sort(function (a, b) { return a.n - b.n; });
    var src = {}; live.forEach(function (it) { var g = cmpGroups(it), k = g.some(function (x) { return x.src === 'sim' || x.src === 'grp'; }) ? 'ph' : g.some(function (x) { return x.src === 'atc'; }) ? 'atc' : g.length ? 'same' : 'none'; src[it.id] = k; });
    var ds = (S.boot.depts || []).filter(function (d) { return d.type === '科別' && hasRange(d); }).map(function (d) {
      var o = { n: 0, ph: 0, atc: 0, same: 0, none: 0 }; live.forEach(function (it) { if (deptMatch(d, it)) { o.n++; o[src[it.id]]++; } }); return { d: d.name, o: o };
    }).sort(function (a, b) { return a.o.ph / Math.max(a.o.n, 1) - b.o.ph / Math.max(b.o.n, 1); });
    return '<p class="muted small">分母為已載入的使用中品項 ' + live.length + ' 項；「被比較時空白」以近 90 天的比較次數加權（' + ut + ' 次）。</p><div class="tscroll"><table class="t"><thead><tr><th>比較項目</th><th>有資料</th><th>不適用</th><th>被比較時空白</th></tr></thead><tbody>' +
      rows.map(function (r) { return '<tr><td>' + esc(r.c.n) + '</td><td>' + r.n + '（' + pc(r.n, live.length) + '）</td><td>' + (r.na || '') + '</td><td>' + pc(r.un, ut) + '</td></tr>'; }).join('') + '</tbody></table></div>' +
      '<div class="tscroll"><table class="t"><thead><tr><th>科別</th><th>項數</th><th>藥師撰寫或指定</th><th>只靠 ATC</th><th>只有同成分</th><th>無</th></tr></thead><tbody>' +
      ds.map(function (x) { var o = x.o; return '<tr><td>' + esc(x.d) + '</td><td>' + o.n + '</td><td>' + pc(o.ph, o.n) + '</td><td>' + pc(o.atc, o.n) + '</td><td>' + pc(o.same, o.n) + '</td><td>' + pc(o.none, o.n) + '</td></tr>'; }).join('') + '</tbody></table></div>';
  }
  function wireCmpAdmin(t) {
    wireDeptCheck(t);
    if (!t.cmp) return;
    $$('[data-cgst]').forEach(function (b) { b.onclick = function () { b.disabled = true; api('admin_cmp', { op: 'status', name: b.dataset.cgst, value: b.dataset.val }).then(afterAdmin).catch(function (e) { b.disabled = false; toast(errText(e)); }); }; });
    var fm = $('#cgForm'); if (!fm) return;
    fm.onsubmit = function (e) {
      e.preventDefault();
      var mem = $('#cgMem').value.split(/[、,，;；\s]+/).filter(String);
      var bad = mem.filter(function (m) { return !S.index.some(function (o) { return o.codes.indexOf(m) >= 0 || (/^[A-Z]\d{2}([A-Z]([A-Z](\d{2})?)?)?$/.test(m) && !!o.atc && o.atc.indexOf(m) === 0); }); });
      if (bad.length) return toast('對不到品項：' + bad.join('、'));
      if ($('#cgType').value === '可替換' && !confirmBox('類型選「可替換」會顯示在比較畫面上。確定這些品項在適當條件下可以互相替代？')) return;
      var btn = $('button[type=submit]', fm); btn.disabled = true;
      api('admin_cmp', { op: 'add', name: $('#cgName').value, type: $('#cgType').value, members: mem.join('、'), note: $('#cgNote').value }).then(afterAdmin).catch(function (e2) { btn.disabled = false; toast(errText(e2)); });
    };
  }


  window.DIM.admin._x = X;
  return (window.DIM.admin._e = { viewAdmin: viewAdmin });
};
