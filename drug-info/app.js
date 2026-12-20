/* 院內藥物資訊查詢系統｜前端 1.0.0
 * 原則：前端不做授權判定，所有藥品內容經後端驗證登入與名單後才回傳；
 * 藥品內容只放在記憶體，不寫入瀏覽器儲存空間；文字照試算表原文顯示，不改寫、不翻譯、不計算。
 */
(function () {
  'use strict';

  var S = {
    cfg: null, token: null, tokenExp: 0, shared: false,
    boot: null, index: [], byId: {}, byCode: {}, items: {}, allLoaded: false,
    version: null, suspended: [], role: '', idleTimer: null, pingTimer: null
  };
  var $ = function (s, r) { return (r || document).querySelector(s); };
  var $$ = function (s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); };
  var esc = function (s) {
    return String(s === null || s === undefined ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  };

  /* ---------- 欄位、資訊區、鏡頭 ---------- */
  var F = {
    ind: '適應症', dose: '用法用量', adj: '劑量調整（腎、肝、高齡）', nhi: '健保規定',
    ci: '禁忌', ddi: '禁忌併用（交互作用）', warn: '警語', ae: '副作用', preg: '懷孕用藥分級', pregtxt: '懷孕用藥說明', lact: '哺乳安全性', note: '醫療提示（監測與注意事項）',
    nurse: '醫護用藥須知', store: '儲存條件', compat: '其他補充（輸注相容性等）', mark: '註記',
    pt_note: '用藥注意事項', pt_miss: '忘記用藥時', pt_ae: '可能的副作用', pt_aeact: '副作用怎麼處理、何時就醫',
    moa: '作用', ingr: '藥品成分', similar: '類似產品', route: '診療代碼', license: '藥品許可證字號', brand: '廠牌', appear: '藥品外觀', pi: '藥品仿單', link: '超連結'
  };
  var SECTIONS = [
    { id: 'dose', name: '用法用量', q: '什麼情況用、怎麼用', fields: ['ind', 'dose', 'adj', 'nhi'] },
    { id: 'safety', name: '用藥安全', q: '哪些情況要特別注意', fields: ['ci', 'ddi', 'warn', 'ae', 'preg', 'pregtxt', 'lact', 'note'] },
    { id: 'admin', name: '給藥與調配', q: '手上這個產品怎麼操作、怎麼保存', fields: ['nurse', 'store', 'compat', 'mark'] },
    { id: 'patient', name: '病人衛教', q: '怎麼向病人說清楚', fields: ['pt_note', 'pt_miss', 'pt_ae', 'pt_aeact'] },
    { id: 'info', name: '藥品資料與來源', q: '這是哪個產品、依據什麼', fields: ['moa', 'ingr', 'similar', 'route', 'license', 'brand', 'appear', 'pi', 'link'] },
    { id: 'items', name: '院內品項', q: '還有哪些規格、廠牌、途徑', fields: [] }
  ];
  var SEC_BY_NAME = {}; SECTIONS.forEach(function (s) { SEC_BY_NAME[s.name] = s; });
  var FIELD_SEC = {}; SECTIONS.forEach(function (s) { s.fields.forEach(function (f) { FIELD_SEC[f] = s.id; }); });
  var ROLE_ORDER = {
    '醫師': ['dose', 'safety', 'admin', 'patient', 'info', 'items'],
    '藥師': ['safety', 'dose', 'admin', 'items', 'patient', 'info'],
    '護理師': ['admin', 'safety', 'patient', 'dose', 'items', 'info']
  };
  var LENSES = {
    T01: { name: '腎功能與透析', q: '腎功能不全或透析時怎麼調整', field: 'adj', seg: '腎', test: function (it) { return it.flags.renal; } },
    T02: { name: '肝功能', q: '肝功能不全時怎麼調整', field: 'adj', seg: '肝', test: function (it) { return it.flags.hepatic; } },
    T03: { name: '懷孕與哺乳', q: '孕期與哺乳期的風險資訊', field: 'pregtxt', test: function (it) { return has(it, 'pregtxt') || has(it, 'lact') || has(it, 'preg'); } },
    T04: { name: '兒童', q: '兒童用法與限制', field: 'dose', seg: 'Child', test: function (it) { return it.flags.peds; } },
    T05: { name: '高齡與跌倒', q: '高齡者用法、應避免用藥、防跌', field: 'nurse', seg: '高齡', test: function (it) { return it.flags.older || it.flags.fall; } },
    T06: { name: '圍術期與停藥', q: '手術前後與停藥注意', field: 'nurse', seg: '圍術期', test: function (it) { return it.tags.indexOf('圍術期') >= 0 || it.tags.indexOf('停藥') >= 0; } },
    T07: { name: '注射給藥與相容性', q: '給藥途徑、輸注相容性', field: 'compat', test: function (it) { return has(it, 'compat') || it.tags.indexOf('給藥途徑') >= 0; } },
    T08: { name: '口服給藥與管灌', q: '可否磨粉、剝半、管灌', field: 'nurse', seg: '給藥途徑', test: function (it) { return it.flags.tube; } },
    T09: { name: '高警訊與危害藥品', q: '需額外防護或雙人核對', field: 'warn', test: function (it) { return it.hi === 'Y' || it.flags.hazard; } },
    T10: { name: '監測', q: '用藥期間要追蹤什麼', field: 'note', test: function (it) { return has(it, 'note') || it.tags.indexOf('監測') >= 0; } },
    T11: { name: '禁忌併用', q: '哪些藥不可併用', field: 'ddi', test: function (it) { return has(it, 'ddi') && !it.flags.ddiNone; } },
    T12: { name: '儲存與冷藏', q: '未開封、開封後、室溫暫存', field: 'store', test: function (it) { return has(it, 'store') || it.flags.cold; } },
    T13: { name: '病人衛教', q: '怎麼向病人說明', field: 'pt_note', test: function (it) { return has(it, 'pt_note'); } },
    T14: { name: '適應症與健保', q: '核准適應症與給付規定', field: 'ind', test: function (it) { return has(it, 'ind') || has(it, 'nhi'); } }
  };
  function has(it, k) { return it.have.indexOf(k) >= 0; }

  /* 空白時不顯示的次要欄位；其餘空白欄位顯示「尚未建置」，避免被讀成「沒有」 */
  var OPTIONAL = ['preg', 'nhi', 'compat', 'mark', 'similar', 'route', 'brand', 'appear', 'pi', 'link'];
  var CHECK_TEXT = { C3: '代碼重複', C4: '兩版內容待確認', C5: '高警訊標示待確認', C7: '病人版待整理', C8: '儲存條件待確認', C9: '換廠後待確認' };

  /* =========================================================
   * 啟動與登入
   * ========================================================= */
  function start() {
    try { if (localStorage.getItem('di_night') === '1') document.body.classList.add('night'); } catch (e) {}
    fetch('config.json', { cache: 'no-store' }).then(function (r) { return r.json(); }).then(function (cfg) {
      S.cfg = cfg;
      if (!cfg.apiUrl) { showLogin('系統尚未設定後端網址。'); return; }
      try { S.shared = sessionStorage.getItem('di_shared') === '1'; } catch (e) {}
      $('#sharedDevice').checked = S.shared;
      loadGsi();
    }).catch(function () { showLogin('無法載入系統設定，請重新整理。'); });
  }

  function loadGsi() {
    var sc = document.createElement('script');
    sc.src = 'https://accounts.google.com/gsi/client'; sc.async = true;
    sc.onload = function () {
      google.accounts.id.initialize({ client_id: S.cfg.clientId, callback: onCredential, auto_select: !S.shared, cancel_on_tap_outside: false, itp_support: true });
      showLogin('');
      google.accounts.id.renderButton($('#gsiBtn'), { theme: 'outline', size: 'large', text: 'signin_with', locale: 'zh-TW', width: 300 });
      if (!S.shared) google.accounts.id.prompt();
    };
    sc.onerror = function () { showLogin('無法連到 Google 登入服務。請確認網路，或此電腦是否封鎖 accounts.google.com。'); };
    document.head.appendChild(sc);
  }

  function showLogin(msg) {
    $('#login').hidden = false; $('#app').hidden = true;
    $('#loginMsg').textContent = msg || '';
  }

  function onCredential(resp) {
    S.shared = $('#sharedDevice').checked;
    try { sessionStorage.setItem('di_shared', S.shared ? '1' : '0'); } catch (e) {}
    setToken(resp.credential);
    if (S._tokenWaiter) { var w = S._tokenWaiter; S._tokenWaiter = null; w(); return; }
    $('#loginMsg').textContent = '登入中…';
    api('boot').then(function (b) {
      applyBoot(b);
      $('#login').hidden = true; $('#app').hidden = false;
      startIdle(); startPing();
      if (!b.user.profile || !b.user.profile.role) openProfile(true);
      route();
      loadAll();
    }).catch(function (e) { S.token = null; showLogin(errText(e)); });
  }

  function setToken(t) {
    S.token = t;
    try {
      var p = JSON.parse(decodeURIComponent(escape(atob(t.split('.')[1].replace(/-/g, '+').replace(/_/g, '/')))));
      S.tokenExp = (p.exp || 0) * 1000;
    } catch (e) { S.tokenExp = Date.now() + 50 * 60 * 1000; }
  }

  function freshToken() {
    if (S.token && Date.now() < S.tokenExp - 60000) return Promise.resolve();
    return new Promise(function (resolve, reject) {
      var done = false;
      S._tokenWaiter = function () { done = true; resolve(); };
      try { google.accounts.id.prompt(); } catch (e) {}
      setTimeout(function () { if (!done) { S._tokenWaiter = null; reject(new Error('AUTH_EXPIRED')); } }, 9000);
    });
  }

  function applyBoot(b) {
    S.boot = b; S.version = b.version; S.suspended = b.suspended || [];
    S.index = b.index || []; S.byId = {}; S.byCode = {};
    S.index.forEach(function (it) {
      S.byId[it.id] = it;
      it._n = norm(it.name + ' ' + it.aliases.join(' '));
      it.codes.forEach(function (c) { (S.byCode[norm(c)] = S.byCode[norm(c)] || []).push(it); });
    });
    S.role = (b.user.profile && b.user.profile.role) || '';
    $('#menuAdmin').hidden = !b.user.isAdmin;
    $('#footText').textContent = b.settings.footer || '';
    $('#verText').textContent = '資料版本 ' + b.version + '（同步於 ' + fmtTime(b.syncedAt) + '）｜系統 ' + b.appVersion + '｜' + b.user.email;
  }

  function loadAll() {
    return api('all').then(function (r) {
      S.items = r.items || {}; S.allLoaded = true;
      if (/^#\/item\//.test(location.hash)) {} // 已在藥品頁時不重繪，避免跳動
    }).catch(function () {});
  }

  /* ---------- 後端呼叫 ---------- */
  function api(action, payload) {
    return freshToken().then(function () {
      return fetch(S.cfg.apiUrl, {
        method: 'POST', redirect: 'follow',
        headers: { 'Content-Type': 'text/plain;charset=utf-8' },
        body: JSON.stringify({ action: action, idToken: S.token, payload: payload || {} })
      });
    }).then(function (r) {
      if (!r.ok) throw new Error('NETWORK');
      return r.json();
    }).then(function (j) {
      if (!j.ok) throw new Error(j.error || 'SERVER_ERROR');
      return j;
    }).catch(function (e) {
      var m = String(e && e.message || e);
      if (/^AUTH_/.test(m) && !$('#app').hidden) { logout('登入已過期，請重新登入。'); }
      throw e;
    });
  }

  function errText(e) {
    var m = String(e && e.message || e);
    if (/^NOT_ALLOWED/.test(m)) return '此帳號（' + (m.split(':')[1] || '') + '）尚未開通。請洽藥劑科管理者把你的 Gmail 加入名單。';
    if (/^AUTH_/.test(m)) return '登入驗證失敗，請重新登入。';
    if (m === 'NO_DATA') return '資料尚未完成第一次同步，請稍後再試。';
    if (m === 'NETWORK' || /Failed to fetch/i.test(m)) return '目前無法連線。這不代表沒有資料；請稍後再試，或洽藥劑科。';
    return '系統暫時無法回應（' + m + '），請稍後再試。';
  }

  function logout(msg) {
    S.token = null; S.items = {}; S.index = []; S.byId = {}; S.byCode = {}; S.boot = null; S.allLoaded = false;
    clearTimeout(S.idleTimer); clearInterval(S.pingTimer);
    try { google.accounts.id.disableAutoSelect(); } catch (e) {}
    if (S.shared) { try { sessionStorage.removeItem('di_recent'); } catch (e) {} }
    $('#main').innerHTML = '';
    location.hash = '#/';
    showLogin(msg || '已登出。');
  }

  /* ---------- 閒置登出、版本檢查 ---------- */
  function startIdle() {
    var mins = S.shared ? (S.boot.settings.idleShared || 10) : (S.boot.settings.idlePersonal || 60);
    var reset = function () {
      clearTimeout(S.idleTimer);
      S.idleTimer = setTimeout(function () { logout('閒置超過 ' + mins + ' 分鐘，已自動登出。'); }, mins * 60000);
    };
    ['click', 'keydown', 'touchstart', 'scroll'].forEach(function (ev) { window.addEventListener(ev, reset, { passive: true }); });
    reset();
  }

  function startPing() {
    clearInterval(S.pingTimer);
    S.pingTimer = setInterval(function () {
      if (document.hidden || !S.token) return;
      api('ping').then(function (r) {
        var changed = JSON.stringify(r.suspended || []) !== JSON.stringify(S.suspended);
        S.suspended = r.suspended || [];
        if (r.version && r.version !== S.version) {
          api('boot').then(function (b) { applyBoot(b); return loadAll(); }).then(function () { toast('資料已更新到最新版本'); route(); });
        } else if (changed) { route(); }
      }).catch(function () {});
    }, 120000);
  }

  /* =========================================================
   * 搜尋
   * ========================================================= */
  function norm(s) {
    return String(s || '').replace(/[\uFF01-\uFF5E]/g, function (c) { return String.fromCharCode(c.charCodeAt(0) - 0xFEE0); })
      .replace(/\u3000/g, ' ').toLowerCase().replace(/\s+/g, ' ').trim();
  }

  function parseQuery(raw) {
    var q = norm(raw), intent = null;
    var intents = (S.boot && S.boot.intents) || [];
    var words = [];
    intents.forEach(function (it) { it.words.forEach(function (w) { words.push({ w: w, it: it }); }); });
    words.sort(function (a, b) { return b.w.length - a.w.length; });
    for (var i = 0; i < words.length; i++) {
      var w = words[i].w;
      if (q === w) continue;
      if (q.slice(-w.length) === w && q.length > w.length) {
        intent = words[i].it; q = q.slice(0, -w.length).trim(); break;
      }
    }
    return { q: q, intent: intent };
  }

  function search(q) {
    if (!q) return { hits: [], fuzzy: [] };
    var exact = S.byCode[q] || [];
    var hits = [], seen = {};
    exact.forEach(function (it) { hits.push({ it: it, s: 1000 }); seen[it.id] = 1; });
    var qn = q.replace(/\s/g, '');
    S.index.forEach(function (it) {
      if (seen[it.id]) return;
      var s = 0;
      var nm = it._n, nmc = nm.replace(/\s/g, '');
      if (nm.indexOf(q) === 0) s = 300; else if (nmc.indexOf(qn) >= 0) s = 200;
      else if (it.codes.some(function (c) { return norm(c).indexOf(q) >= 0; })) s = 150;
      else if (norm(it.moa).indexOf(q) >= 0) s = 40;
      if (s) { if (it.status === '已停用') s -= 100; hits.push({ it: it, s: s }); seen[it.id] = 1; }
    });
    hits.sort(function (a, b) { return b.s - a.s || a.it.name.localeCompare(b.it.name); });
    var fuzzy = [];
    if (hits.length < 3 && qn.length >= 3) {
      S.index.forEach(function (it) {
        if (seen[it.id]) return;
        var best = 0;
        it._n.split(/[\s\/（）()、,]+/).forEach(function (tok) { if (tok.length >= 3) best = Math.max(best, dice(qn, tok)); });
        if (best >= 0.55) fuzzy.push({ it: it, s: best });
      });
      fuzzy.sort(function (a, b) { return b.s - a.s; });
      fuzzy = fuzzy.slice(0, 8);
    }
    return { hits: hits.slice(0, 80), fuzzy: fuzzy };
  }

  function dice(a, b) {
    var bg = function (s) { var o = {}; for (var i = 0; i < s.length - 1; i++) { var k = s.substr(i, 2); o[k] = (o[k] || 0) + 1; } return o; };
    var A = bg(a), B = bg(b), inter = 0, na = 0, nb = 0;
    Object.keys(A).forEach(function (k) { na += A[k]; if (B[k]) inter += Math.min(A[k], B[k]); });
    Object.keys(B).forEach(function (k) { nb += B[k]; });
    return na + nb ? 2 * inter / (na + nb) : 0;
  }

  function hl(text, q) {
    var t = esc(text);
    if (!q) return t;
    var i = t.toLowerCase().indexOf(esc(q).toLowerCase());
    if (i < 0) return t;
    return t.slice(0, i) + '<mark class="hl">' + t.slice(i, i + esc(q).length) + '</mark>' + t.slice(i + esc(q).length);
  }

  /* =========================================================
   * 畫面：路由
   * ========================================================= */
  function route() {
    if (!S.boot) return;
    var h = decodeURIComponent(location.hash.replace(/^#\/?/, ''));
    var parts = h.split('/');
    $('#menu').hidden = true; $('#btnMenu').setAttribute('aria-expanded', 'false');
    if (parts[0] === 'item' && parts[1]) return viewItem(parts[1], parts[2] || '', parts[3] || '');
    if (parts[0] === 's') return viewSearch(parts.slice(1).join('/'));
    if (parts[0] === 'lens' && parts[1]) return viewLens(parts[1], parts[2] || '');
    if (parts[0] === 'dept' && parts[1]) return viewDept(parts[1]);
    if (parts[0] === 'browse') return viewBrowse();
    if (parts[0] === 'changes') return viewChanges();
    if (parts[0] === 'admin') return viewAdmin();
    return viewHome();
  }

  function setMain(html, title) {
    var m = $('#main'); m.innerHTML = html;
    document.title = (title ? title + '｜' : '') + '藥物資訊查詢';
    window.scrollTo(0, 0);
  }

  function itemRow(it, q, lens) {
    var href = '#/item/' + encodeURIComponent(it.id) + (lens ? '/' + lens.field + '/' + encodeURIComponent(lens.seg || '') : '');
    return '<li class="result"><a href="' + href + '"><div class="rname">' + hl(it.name, q) + '</div><div class="rmeta">' +
      it.codes.map(function (c) { return '<span class="code">' + hl(c, q) + '</span>'; }).join('') + badges(it, true) +
      (it.aliases.length ? '<span class="muted small">' + hl(it.aliases.join('、'), q) + '</span>' : '') + '</div></a></li>';
  }

  function badges(it, compact) {
    var b = [];
    if (isSuspended(it, '全部')) b.push('<span class="chip hi">暫停顯示</span>');
    if (it.status === '已停用') b.push('<span class="chip stop">已停用' + (it.stopDate ? '（' + esc(it.stopDate) + '）' : '') + '</span>');
    if (it.status === '暫時缺藥') b.push('<span class="chip warn">暫時缺藥</span>');
    if (it.status === '待上架') b.push('<span class="chip">待上架</span>');
    if (it.hi === 'Y') b.push('<span class="chip hi">高警訊</span>');
    if (it.warn.some(function (w) { return w.c === 'C5'; })) b.push('<span class="chip warn">高警訊標示待確認</span>');
    if (it.flags.insulin) b.push('<span class="chip">胰島素</span>');
    if (it.flags.fall) b.push('<span class="chip">防跌</span>');
    if (it.flags.lvp) b.push('<span class="chip">大量點滴</span>');
    if (it.flags.cold) b.push('<span class="chip">需冷藏</span>');
    if (!compact && it.flags.hazard) b.push('<span class="chip">危害藥品</span>');
    return b.join('');
  }

  function isSuspended(it, sec) {
    return S.suspended.some(function (s) { return it.codes.indexOf(s.code) >= 0 && (sec ? s.section === sec : true); });
  }

  /* ---------- 首頁 ---------- */
  function viewHome() {
    var recent = [];
    if (!S.shared) { try { recent = JSON.parse(sessionStorage.getItem('di_recent') || '[]'); } catch (e) {} }
    var ch = (S.boot.changes || []).filter(function (c) { return daysAgo(c.date) <= 7; });
    var stops = S.index.filter(function (it) { return it.status === '暫時缺藥'; });
    var sus = S.suspended;
    var lensCards = Object.keys(LENSES).map(function (k) {
      var L = LENSES[k], n = S.index.filter(function (it) { return it.status !== '已停用' && L.test(it); }).length;
      return '<a class="card" href="#/lens/' + k + '"><h3>' + esc(L.name) + '</h3><p>' + esc(L.q) + '｜' + n + ' 項</p></a>';
    }).join('');
    setMain(
      '<h1 class="page">查藥品</h1>' +
      '<p class="muted">在上方輸入藥名、商品名或院內代碼。加上「腎」「儲存」「懷孕」「管灌」等字，會直接打開該段落，例如「xarelto 腎」。</p>' +
      (sus.length ? '<div class="alertbox"><h3>暫停顯示中</h3><p>' + sus.map(function (s) { return esc(s.code + (s.section && s.section !== '全部' ? '（' + s.section + '）' : '') + (s.reason ? '：' + s.reason : '')); }).join('\n') + '</p></div>' : '') +
      (stops.length ? '<div class="alertbox warn"><h3>暫時缺藥</h3><p>' + stops.map(function (it) { return esc(it.name + (it.notice ? '：' + it.notice : '') + (it.replaceBy ? '（替代：' + it.replaceBy + '）' : '')); }).join('\n') + '</p></div>' : '') +
      (recent.length ? '<h2 class="sec">最近查過</h2><ul class="results">' + recent.map(function (id) { return S.byId[id] ? itemRow(S.byId[id]) : ''; }).join('') + '</ul>' : '') +
      '<h2 class="sec">依照護問題查</h2><div class="grid cards">' + lensCards + '</div>' +
      '<h2 class="sec">依科別或場域</h2><p><a class="btn" href="#/browse">選擇科別或工作場域</a></p>' +
      '<h2 class="sec">近 7 日異動</h2>' + changesList(ch.slice(0, 15)) +
      (ch.length > 15 ? '<p><a href="#/changes">看全部異動</a></p>' : '')
    , '');
    $('#q').value = '';
  }

  function changesList(list) {
    if (!list.length) return '<p class="muted">沒有異動。</p>';
    return '<table class="t"><thead><tr><th>日期</th><th>品項</th><th>類型</th><th>異動欄位</th></tr></thead><tbody>' + list.map(function (c) {
      var it = (S.byCode[norm(String(c.code).split('、')[0])] || [])[0];
      var name = it ? '<a href="#/item/' + encodeURIComponent(it.id) + '">' + esc(c.name || it.name) + '</a>' : esc(c.name || c.code);
      return '<tr><td>' + esc(c.date) + '</td><td>' + name + '<div class="muted small">' + esc(c.code) + '</div></td><td>' + esc(c.type) + '</td><td>' + esc(c.fields) + '</td></tr>';
    }).join('') + '</tbody></table>';
  }

  function daysAgo(d) { return (Date.now() - new Date(d + 'T00:00:00+08:00').getTime()) / 86400000; }

  /* ---------- 搜尋結果 ---------- */
  function viewSearch(raw) {
    var p = parseQuery(raw);
    $('#q').value = raw;
    var r = search(p.q);
    var showStopped = false;
    var active = r.hits.filter(function (h) { return h.it.status !== '已停用'; });
    var stopped = r.hits.filter(function (h) { return h.it.status === '已停用'; });
    var lens = p.intent ? { field: p.intent.field, seg: p.intent.seg } : null;
    var intentNote = p.intent ? '<p class="notice" style="margin:0 0 8px">會直接打開「' + esc(F[p.intent.field] || p.intent.field) + '」段落</p>' : '';
    if (!r.hits.length && !r.fuzzy.length) {
      api('miss', { q: p.q }).catch(function () {});
      setMain('<h1 class="page">找不到符合的藥品</h1><p>請確認名稱、規格或院內代碼。也可試試只輸入藥名前幾個字。</p>' +
        '<p><button class="btn" id="btnMissReport">回報缺少的藥品</button></p>', '查無結果');
      $('#btnMissReport').onclick = function () { openReport({ codes: [''], name: p.q }, '院內品項', '找不到藥'); };
      return;
    }
    setMain('<h1 class="page">搜尋「' + esc(p.q) + '」</h1>' + intentNote +
      (active.length > 1 ? '<p class="muted small">有 ' + active.length + ' 個品項，請確認規格、劑型與代碼後再點選。</p>' : '') +
      '<ul class="results">' + active.map(function (h) { return itemRow(h.it, p.q, lens); }).join('') + '</ul>' +
      (r.fuzzy.length ? '<h2 class="sec">可能要找的藥</h2><ul class="results">' + r.fuzzy.map(function (h) { return itemRow(h.it, '', lens); }).join('') + '</ul>' : '') +
      (stopped.length ? '<h2 class="sec">已停用品項（' + stopped.length + '）</h2><ul class="results">' + stopped.map(function (h) { return itemRow(h.it, p.q, lens); }).join('') + '</ul>' : '')
    , '搜尋');
  }

  /* ---------- 鏡頭 ---------- */
  function viewLens(key, deptName) {
    var L = LENSES[key]; if (!L) return viewHome();
    var dept = deptName ? deptByName(deptName) : null;
    var list = S.index.filter(function (it) { return it.status !== '已停用' && L.test(it) && (!dept || deptMatch(dept, it)); });
    list.sort(function (a, b) { return a.name.localeCompare(b.name); });
    setMain('<h1 class="page">' + esc(L.name) + (dept ? '｜' + esc(dept.name) : '') + '</h1><p class="muted">' + esc(L.q) + '。共 ' + list.length + ' 項，點選直接打開該段落。</p>' +
      '<input class="filterin" style="margin:0 0 8px;width:100%" id="lensFilter" placeholder="在這個清單內篩選藥名或代碼">' +
      '<ul class="results" id="lensList">' + list.map(function (it) { return itemRow(it, '', L); }).join('') + '</ul>', L.name);
    $('#lensFilter').oninput = function () {
      var q = norm(this.value);
      $('#lensList').innerHTML = list.filter(function (it) { return !q || it._n.indexOf(q) >= 0 || it.codes.some(function (c) { return norm(c).indexOf(q) >= 0; }); })
        .map(function (it) { return itemRow(it, q, L); }).join('');
    };
  }

  /* ---------- 科別與場域 ---------- */
  function deptByName(n) { return (S.boot.depts || []).filter(function (d) { return d.name === n; })[0]; }
  function deptMatch(d, it) {
    if (!d.kw.length || d.kw.indexOf('全部') >= 0) return true;
    var hay = (it.moa + ' ' + it.name).toLowerCase();
    return d.kw.some(function (k) { return hay.indexOf(k.toLowerCase()) >= 0; });
  }

  function viewBrowse() {
    var depts = S.boot.depts || [];
    var places = depts.filter(function (d) { return d.type === '場域'; });
    var groups = {};
    depts.filter(function (d) { return d.type === '科別'; }).forEach(function (d) { (groups[d.group] = groups[d.group] || []).push(d); });
    var mine = S.boot.user.profile && S.boot.user.profile.unit;
    setMain('<h1 class="page">依照護問題、科別或場域</h1>' +
      '<p class="muted">入口只調整排序與捷徑，不是該科的用藥清單或用藥建議；任何科別都查得到全院品項。</p>' +
      '<h2 class="sec">工作場域</h2><div class="grid cards">' + places.map(deptCard).join('') + '</div>' +
      Object.keys(groups).map(function (g) { return '<h2 class="sec">' + esc(g) + '</h2><div class="grid cards">' + groups[g].map(deptCard).join('') + '</div>'; }).join('') +
      '<h2 class="sec">照護問題</h2><div class="grid cards">' + Object.keys(LENSES).map(function (k) { return '<a class="card" href="#/lens/' + k + '"><h3>' + esc(LENSES[k].name) + '</h3><p>' + esc(LENSES[k].q) + '</p></a>'; }).join('') + '</div>'
    , '科別與場域');
    function deptCard(d) {
      return '<a class="card" href="#/dept/' + encodeURIComponent(d.name) + '"><h3>' + esc(d.name) + (mine && mine === d.name ? '（我的單位）' : '') + '</h3><p>' + d.lenses.map(function (l) { return LENSES[l] ? LENSES[l].name : l; }).join('、') + '</p></a>';
    }
  }

  function viewDept(name) {
    var d = deptByName(name); if (!d) return viewBrowse();
    var list = S.index.filter(function (it) { return it.status !== '已停用' && deptMatch(d, it); });
    list.sort(function (a, b) { return a.name.localeCompare(b.name); });
    var firstSec = SEC_BY_NAME[d.first];
    var lensChips = d.lenses.filter(function (k) { return LENSES[k]; }).map(function (k) {
      var n = list.filter(function (it) { return LENSES[k].test(it); }).length;
      return '<a class="card" href="#/lens/' + k + '/' + encodeURIComponent(d.name) + '"><h3>' + esc(LENSES[k].name) + '</h3><p>' + esc(LENSES[k].q) + '｜' + n + ' 項</p></a>';
    }).join('');
    setMain('<h1 class="page">' + esc(d.name) + '</h1>' +
      '<p class="muted small">本頁為查詢捷徑，不是本科用藥清單或用藥建議。</p>' +
      '<div class="grid cards">' + lensChips + '</div>' +
      '<h2 class="sec">' + (d.kw.indexOf('全部') >= 0 ? '全院品項' : '相關藥理分類品項') + '（' + list.length + '）</h2>' +
      '<input class="filterin" style="margin:0 0 8px;width:100%" id="deptFilter" placeholder="在這個清單內篩選藥名或代碼">' +
      '<ul class="results" id="deptList"></ul>', d.name);
    var lensForFirst = firstSec ? { field: firstSec.fields[0], seg: '' } : null;
    var draw = function (q) {
      var l = list.filter(function (it) { return !q || it._n.indexOf(q) >= 0 || it.codes.some(function (c) { return norm(c).indexOf(q) >= 0; }); });
      $('#deptList').innerHTML = l.slice(0, 300).map(function (it) { return itemRow(it, q, lensForFirst); }).join('') + (l.length > 300 ? '<li class="muted small">僅列前 300 項，請用篩選縮小範圍。</li>' : '');
    };
    draw('');
    $('#deptFilter').oninput = function () { draw(norm(this.value)); };
  }

  /* ---------- 異動公告 ---------- */
  function viewChanges() {
    setMain('<h1 class="page">異動公告（近 30 日）</h1>' + changesList(S.boot.changes || []), '異動公告');
  }

  /* =========================================================
   * 藥品頁
   * ========================================================= */
  function viewItem(id, field, seg) {
    var it = S.byId[id];
    if (!it) { setMain('<h1 class="page">找不到這個品項</h1><p>可能已移除或代碼已變更，請重新搜尋。</p>', ''); return; }
    remember(id);
    var body = S.items[id];
    if (!body) {
      setMain('<p class="loading">載入中…</p>', it.name);
      api('item', { id: id }).then(function (r) { S.items[id] = r.item; viewItem(id, field, seg); })
        .catch(function (e) { setMain('<h1 class="page">' + esc(it.name) + '</h1><p class="msg">' + esc(errText(e)) + '</p>', it.name); });
      return;
    }
    var f = body.f || {};
    var susAll = isSuspended(it, '全部');
    var order = ROLE_ORDER[S.role] || ['dose', 'safety', 'admin', 'patient', 'info', 'items'];
    var secs = order.map(function (sid) { return SECTIONS.filter(function (s) { return s.id === sid; })[0]; });
    var warnTop = it.warn.filter(function (w) { return ['C3', 'C4', 'C5', 'C9'].indexOf(w.c) >= 0; });

    var html = '<article class="item">' +
      '<div class="fp"><h1>' + esc(it.name) + '</h1>' +
      (it.aliases.length ? '<div class="aliases">也稱：' + esc(it.aliases.join('、')) + '</div>' : '') +
      '<div class="row">' + it.codes.map(function (c) { return '<span class="code">' + esc(c) + '</span>'; }).join('') + badges(it, false) +
      '<span class="muted small">本頁更新於 ' + esc(it.updated || '') + '</span></div>' +
      (it.status === '暫時缺藥' || it.status === '已停用' ? '<div class="alertbox warn"><h3>' + esc(it.status) + '</h3><p>' + esc([it.notice, it.replaceBy ? '替代品項：' + it.replaceBy : '', it.stopDate ? '停用日：' + it.stopDate : ''].filter(String).join('\n') || '請洽藥劑科') + '</p></div>' : '') +
      (susAll ? '<div class="alertbox"><h3>此品項暫停顯示</h3><p>內容正在確認，暫不提供；請洽藥師。' + esc(contact()) + '</p></div>' : '') +
      (!susAll && f.warn ? '<div class="alertbox"><h3>警語</h3><p>' + esc(f.warn) + '</p></div>' : '') +
      (warnTop.length ? '<div class="alertbox warn"><h3>資料提醒</h3><p>' + warnTop.map(function (w) { return esc(w.m); }).join('\n') + '</p></div>' : '') +
      '</div>';

    if (!susAll) {
      html += '<nav class="secnav" aria-label="資訊區">' + secs.map(function (s, i) { return '<a href="#sec-' + s.id + '" data-sec="' + s.id + '"' + (i === 0 ? ' class="on"' : '') + '>' + esc(s.name) + '</a>'; }).join('') + '</nav>';
      secs.forEach(function (s) { html += renderSection(it, body, s); });
    }
    html += '</article><div id="printArea"></div>';
    setMain(html, it.name);
    wireItem(it, body);

    var target = field;
    if (target) {
      var el = $('#fld-' + target);
      if (el) {
        el.classList.add('target');
        if (seg) { var btn = $$('.segs button', el).filter(function (b) { return b.dataset.seg.toLowerCase().indexOf(seg.toLowerCase()) >= 0; })[0]; if (btn) btn.click(); }
        setTimeout(function () { el.scrollIntoView({ block: 'start' }); }, 30);
      } else {
        var secId = FIELD_SEC[target];
        var sec = secId && $('#sec-' + secId);
        if (sec) setTimeout(function () { sec.scrollIntoView({ block: 'start' }); }, 30);
        toast('此品項的「' + (F[target] || target) + '」尚未建置');
      }
    }
  }

  function renderSection(it, body, s) {
    var f = body.f || {};
    var susSec = isSuspended(it, s.name);
    var h = '<section class="section" id="sec-' + s.id + '"><h2><span>' + esc(s.name) + ' <span class="muted small">｜' + esc(s.q) + '</span></span>' +
      '<span class="tools"><button type="button" data-report="' + esc(s.name) + '">回報疑義</button>' +
      (s.id === 'patient' ? '<button type="button" data-print="1">列印衛教單</button>' : '') + '</span></h2>';
    if (susSec) return h + '<div class="alertbox"><h3>此資訊區暫停顯示</h3><p>內容正在確認，請洽藥師。' + esc(contact()) + '</p></div></section>';
    if (s.id === 'items') return h + renderItems(it) + '</section>';
    s.fields.forEach(function (k) {
      if (!f[k] && OPTIONAL.indexOf(k) >= 0) return;
      h += renderField(it, k, f[k]);
    });
    if (s.id === 'info') {
      (body.x || []).forEach(function (x, i) { h += renderField(it, 'x' + i, x.v, x.l); });
      h += crossLinks(it);
    }
    if (s.id === 'dose' && it.flags.renal) {
      var L = S.boot.settings.links || {};
      if (L.PSMDE) h += '<div class="linkrow"><a class="btn small" target="_blank" rel="noopener" href="' + esc(L.PSMDE) + '">到 PSMDE 計算肝腎劑量</a></div>';
    }
    return h + '</section>';
  }

  function renderField(it, k, text, label) {
    var name = label || F[k] || k;
    var id = 'fld-' + k;
    var empty = !text;
    var conflict = text && /筆不同內容/.test(text);
    var segs = (k === 'dose' || k === 'adj') && text ? splitSegs(text) : null;
    var tags = k === 'nurse' && text ? splitTags(text) : null;
    var parts = segs || tags;
    var h = '<div class="field" id="' + id + '"><header><h3>' + esc(name) + '</h3><span class="tools">' +
      (empty ? '' : '<button type="button" data-copy="' + esc(k) + '">複製</button>') +
      (parts ? '<button type="button" data-raw="' + esc(k) + '">看原文</button>' : '') + '</span></header>';
    if (conflict) h += '<div class="notice">此項有兩版內容，尚待確認；兩版都列在下方。</div>';
    if (it.noPrint.indexOf(k) >= 0) h += '<div class="notice">此項含查核註記，整理完成前不列入病人衛教單。</div>';
    if (empty) {
      h += '<div class="body empty">' + (k === 'ddi' ? '尚未建置（不代表沒有交互作用；完整檢核以醫令系統為準）' : '尚未建置，請洽藥師。' + esc(contact())) + '</div>';
    } else if (parts && parts.length > 1) {
      h += '<div class="segs">' + '<button type="button" class="on" data-seg="">全部</button>' + uniqHeads(parts).map(function (h) { return '<button type="button" data-seg="' + esc(h) + '">' + esc(zhSeg(h)) + '</button>'; }).join('') + '</div>' +
        '<div class="body" data-rendered="1">' + parts.map(function (p) { return '<span class="seg" data-h="' + esc(p.h || '') + '">' + (p.pre ? '<span class="seg-h">' + esc(p.pre) + '</span>' : '') + esc(p.t) + '</span>'; }).join('') + '</div>' +
        '<div class="body" data-rawbody="1" hidden>' + esc(text) + '</div>';
    } else {
      if (k === 'ddi') h += '<input class="filterin" data-ddi="1" placeholder="輸入藥名，查是否列在此清單內">';
      h += '<div class="body" data-text="1">' + esc(text) + '</div>';
      if (k === 'ddi') h += '<p class="muted small" style="padding:0 12px 8px;margin:0">此欄只列禁忌等級；完整交互作用檢核以醫令系統為準。</p>';
    }
    return h + '</div>';
  }

  function uniqHeads(parts) {
    var seen = {}, out = [];
    parts.forEach(function (p) { if (p.h && !/^[（(]?依據/.test(p.h) && !seen[p.h]) { seen[p.h] = 1; out.push(p.h); } });
    return out;
  }
  var SEG_ZH = [[/^older adult/i, '高齡'], [/^adult/i, '成人'], [/^child|^pediatric|^infant|^neonat|^adolescent/i, '兒童'], [/^renal|腎/i, '腎功能'], [/^hepatic|肝/i, '肝功能'], [/^max/i, '最大劑量'], [/^duration/i, '療程'], [/^missed/i, '漏服'], [/^administration/i, '給藥方式'], [/^product/i, '產品'], [/^dialysis|透析/i, '透析'], [/^obes/i, '肥胖']];
  function zhSeg(h) { for (var i = 0; i < SEG_ZH.length; i++) if (SEG_ZH[i][0].test(h)) return SEG_ZH[i][1] + '｜' + h; return h; }

  /* 依原文既有的「標頭：」切段；文字逐字保留，段落合併後與原文相同 */
  /* 每段 = pre（原文的標頭字樣）＋ t（其後原文）；所有段落的 pre+t 依序相接等於原文 */
  function splitSegs(text) {
    var lines = text.split('\n'), out = [], cur = null;
    var re = /^\s*([A-Za-z][A-Za-z0-9 ()\/,&+-]{1,40}|[\u4e00-\u9fff（）()A-Za-z0-9-]{2,16})\s*[:：]/;
    lines.forEach(function (ln, i) {
      var m = ln.match(re), nl = i < lines.length - 1 ? '\n' : '';
      if (m) { cur = { h: m[1].trim(), pre: m[0], t: ln.slice(m[0].length) + nl }; out.push(cur); }
      else if (cur) cur.t += ln + nl;
      else { cur = { h: '', pre: '', t: ln + nl }; out.push(cur); }
    });
    return out.length > 1 ? out : null;
  }

  function splitTags(text) {
    var re = /【([^】]{1,12})】/g, out = [], last = 0, m, cur = { h: '', pre: '', start: 0 };
    while ((m = re.exec(text))) {
      cur.t = text.slice(cur.start, m.index); out.push(cur);
      cur = { h: m[1], pre: m[0], start: re.lastIndex };
    }
    cur.t = text.slice(cur.start); out.push(cur);
    out = out.filter(function (p) { return p.pre || p.t; });
    return out.filter(function (p) { return p.h; }).length >= 2 ? out : null;
  }

  function renderItems(it) {
    var same = S.index.filter(function (o) { return o.id !== it.id && o.ingKey && o.ingKey === it.ingKey; });
    var rows = [it].concat(same);
    var h = '<p class="muted small">同成分其他院內品項（規格、途徑、劑型可能不同，不代表可互換）。</p>';
    h += '<table class="t"><thead><tr><th>品項</th><th>代碼</th><th>狀態</th><th>標示</th></tr></thead><tbody>' + rows.map(function (o) {
      return '<tr' + (o.id === it.id ? ' class="diff"' : '') + '><td>' + (o.id === it.id ? esc(o.name) + '（本頁）' : '<a href="#/item/' + encodeURIComponent(o.id) + '">' + esc(o.name) + '</a>') + '</td><td>' + esc(o.codes.join('、')) + '</td><td>' + esc(o.status) + '</td><td>' + badges(o, true) + '</td></tr>';
    }).join('') + '</tbody></table>';
    if (it.replaces) h += '<p>本品項取代：' + esc(it.replaces) + (it.swapOk ? '' : '（換廠後的產品資訊待確認）') + '</p>';
    if (it.replaceBy) h += '<p>替代品項：' + esc(it.replaceBy) + '</p>';
    return h;
  }

  function crossLinks(it) {
    var L = S.boot.settings.links || {}, a = [];
    if (L.ANSHIN && (it.flags.older || it.flags.fall)) a.push('<a class="btn small" target="_blank" rel="noopener" href="' + esc(L.ANSHIN) + '">安心桃選（高齡用藥）</a>');
    if (L.CARE) a.push('<a class="btn small" target="_blank" rel="noopener" href="' + esc(L.CARE) + '">疾病全人照護</a>');
    if (L.TEACH) a.push('<a class="btn small" target="_blank" rel="noopener" href="' + esc(L.TEACH) + '">桃e藥師教學歷程</a>');
    return a.length ? '<div class="linkrow">' + a.join('') + '</div>' : '';
  }

  function wireItem(it, body) {
    var nav = $('.secnav');
    if (nav) {
      $$('a', nav).forEach(function (a) {
        a.onclick = function (e) {
          e.preventDefault();
          var el = $('#sec-' + a.dataset.sec); if (el) el.scrollIntoView({ block: 'start' });
          $$('a', nav).forEach(function (x) { x.classList.toggle('on', x === a); });
        };
      });
    }
    $$('.segs').forEach(function (bar) {
      $$('button', bar).forEach(function (b) {
        b.onclick = function () {
          $$('button', bar).forEach(function (x) { x.classList.toggle('on', x === b); });
          var box = bar.nextElementSibling;
          $$('.seg', box).forEach(function (sg) { sg.classList.toggle('dim', !!b.dataset.seg && sg.dataset.h !== b.dataset.seg); });
        };
      });
    });
    $$('[data-raw]').forEach(function (b) {
      b.onclick = function () {
        var fld = b.closest('.field');
        var r = $('[data-rawbody]', fld), d = $('[data-rendered]', fld), sg = $('.segs', fld);
        var showRaw = r.hidden;
        r.hidden = !showRaw; d.hidden = showRaw; if (sg) sg.hidden = showRaw;
        b.textContent = showRaw ? '分段顯示' : '看原文';
      };
    });
    $$('[data-copy]').forEach(function (b) {
      b.onclick = function () {
        var k = b.dataset.copy;
        var text = k.charAt(0) === 'x' && /^x\d+$/.test(k) ? body.x[Number(k.slice(1))].v : body.f[k];
        var label = k.charAt(0) === 'x' && /^x\d+$/.test(k) ? body.x[Number(k.slice(1))].l : F[k];
        var out = it.name + '（' + it.codes.join('、') + '）｜' + label + '\n' + text + '\n— 院內藥物資訊查詢，資料版本 ' + S.version + '，本頁更新於 ' + it.updated;
        copyText(out).then(function () { toast('已複製（含品項與資料版本）'); }, function () { toast('無法複製，請手動選取'); });
      };
    });
    $$('[data-report]').forEach(function (b) { b.onclick = function () { openReport(it, b.dataset.report); }; });
    $$('[data-print]').forEach(function (b) { b.onclick = function () { printPatient(it, body); }; });
    $$('[data-ddi]').forEach(function (inp) {
      var box = inp.nextElementSibling, raw = box.textContent;
      inp.oninput = function () {
        var q = this.value.trim();
        if (!q) { box.innerHTML = esc(raw); return; }
        var re = new RegExp(q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'gi');
        var n = 0;
        box.innerHTML = esc(raw).replace(re, function (m) { n++; return '<mark class="hl">' + m + '</mark>'; });
        var tip = inp.parentNode.querySelector('.ddi-tip') || inp.insertAdjacentElement('afterend', Object.assign(document.createElement('p'), { className: 'muted small ddi-tip' }));
        tip.style.padding = '0 12px'; tip.style.margin = '4px 0 0';
        tip.textContent = n ? '清單內出現 ' + n + ' 次（只比對此欄文字，請閱讀上下文）' : '此欄文字未出現「' + q + '」；不代表可以併用，完整檢核以醫令系統為準。';
      };
    });
  }

  function remember(id) {
    if (S.shared) return;
    try {
      var r = JSON.parse(sessionStorage.getItem('di_recent') || '[]').filter(function (x) { return x !== id; });
      r.unshift(id); sessionStorage.setItem('di_recent', JSON.stringify(r.slice(0, 8)));
    } catch (e) {}
  }

  function contact() { var c = S.boot && S.boot.settings.contact; return c ? '（' + c + '）' : ''; }

  /* ---------- 病人衛教單 ---------- */
  function printPatient(it, body) {
    var f = body.f || {};
    var keys = ['pt_note', 'pt_miss', 'pt_ae', 'pt_aeact'];
    var titles = { pt_note: '怎麼用、要注意什麼', pt_miss: '忘記用藥時', pt_ae: '可能的副作用', pt_aeact: '出現副作用怎麼辦、何時要就醫' };
    var ok = keys.filter(function (k) { return f[k] && it.noPrint.indexOf(k) < 0; });
    var held = keys.filter(function (k) { return f[k] && it.noPrint.indexOf(k) >= 0; });
    if (!ok.length) { toast(held.length ? '衛教內容整理中，暫不提供列印' : '此品項尚未建置病人衛教內容'); return; }
    var area = $('#printArea');
    area.innerHTML = '<h1>' + esc(it.name) + '</h1>' + ok.map(function (k) { return '<h2>' + titles[k] + '</h2><p>' + esc(f[k]) + '</p>'; }).join('') +
      '<p style="margin-top:12pt;font-size:11pt">請依醫師處方與藥袋指示使用。有疑問請洽藥師。桃園醫院藥劑科｜資料版本 ' + esc(S.version) + '</p>';
    if (held.length) toast('有 ' + held.length + ' 項內容整理中，未列入衛教單');
    setTimeout(function () { window.print(); }, 50);
  }

  /* ---------- 回報 ---------- */
  function openReport(it, section, kind) {
    modal('回報疑義', '<form class="form" id="repForm">' +
      '<p class="muted small">品項：' + esc(it.name) + '（' + esc((it.codes || []).join('、')) + '）｜資訊區：' + esc(section) + '</p>' +
      '<label for="repKind">類別</label><select id="repKind"><option>一般疑義</option><option>立即危害</option><option>找不到藥</option></select>' +
      '<p class="hint">立即危害：錯藥、錯劑量、錯途徑、錯濃度、回收未撤，會同時通知負責藥師。</p>' +
      '<label for="repText">內容</label><textarea id="repText" maxlength="1000" required placeholder="哪一段有疑義、正確內容或依據是什麼"></textarea>' +
      '<p class="hint">請勿填寫病人姓名、病歷號或床號。</p>' +
      '<div class="actions"><button type="button" class="btn" data-close>取消</button><button class="btn primary" type="submit">送出</button></div></form>');
    if (kind) $('#repKind').value = kind;
    $('#repForm').onsubmit = function (e) {
      e.preventDefault();
      var btn = $('button[type=submit]', this); btn.disabled = true; btn.textContent = '送出中…';
      api('report', { code: (it.codes || []).join('、'), name: it.name, section: section, kind: $('#repKind').value, text: $('#repText').value })
        .then(function () { closeModal(); toast('已送出，負責藥師會處理'); })
        .catch(function (err) { btn.disabled = false; btn.textContent = '送出'; toast('送出失敗：' + errText(err)); });
    };
  }

  /* ---------- 我的資料 ---------- */
  function openProfile(first) {
    var p = (S.boot.user.profile) || {};
    var units = (S.boot.depts || []).map(function (d) { return d.name; });
    modal(first ? '第一次使用，請填寫基本資料' : '我的資料', '<form class="form" id="profForm">' +
      '<p class="muted small">職類決定藥品頁先顯示哪一區；單位用於預設入口。不影響可查看的內容。</p>' +
      '<label for="pfName">姓名</label><input id="pfName" maxlength="30" value="' + esc(p.name || '') + '">' +
      '<label for="pfRole">職類</label><select id="pfRole">' + ['醫師', '藥師', '護理師', '其他醫事人員'].map(function (r) { return '<option' + (p.role === r ? ' selected' : '') + '>' + r + '</option>'; }).join('') + '</select>' +
      '<label for="pfUnit">單位（科別或場域）</label><input id="pfUnit" list="unitList" maxlength="30" value="' + esc(p.unit || '') + '"><datalist id="unitList">' + units.map(function (u) { return '<option value="' + esc(u) + '">'; }).join('') + '</datalist>' +
      '<div class="actions">' + (first ? '' : '<button type="button" class="btn" data-close>取消</button>') + '<button class="btn primary" type="submit">儲存</button></div></form>');
    $('#profForm').onsubmit = function (e) {
      e.preventDefault();
      var data = { name: $('#pfName').value, role: $('#pfRole').value, unit: $('#pfUnit').value };
      api('profile', data).then(function (r) { S.boot.user.profile = r.profile; S.role = r.profile.role; closeModal(); toast('已儲存'); route(); })
        .catch(function (err) { toast('儲存失敗：' + errText(err)); });
    };
  }

  /* =========================================================
   * 管理待辦
   * ========================================================= */
  function viewAdmin() {
    if (!S.boot.user.isAdmin) return viewHome();
    setMain('<h1 class="page">管理待辦</h1><p class="loading">載入中…</p>', '管理待辦');
    api('admin_todo').then(function (t) {
      var byCheck = {};
      t.checks.forEach(function (c) { (byCheck[c.check] = byCheck[c.check] || []).push(c); });
      var health = t.health.map(function (h) { return '<tr><td>' + (h.ok ? '<span class="chip ok">正常</span>' : '<span class="chip hi">需處理</span>') + '</td><td>' + esc(h.item) + '</td><td>' + esc(h.detail) + (h.ok ? '' : '<div class="muted small">' + esc(h.fix) + '</div>') + '</td></tr>'; }).join('');
      setMain('<h1 class="page">管理待辦</h1>' +
        '<p><button class="btn primary" id="btnSync">立即同步</button> <span class="muted small">資料版本 ' + esc(t.version) + '，同步於 ' + esc(fmtTime(t.syncedAt)) + (t.lastSync ? '；上次新增 ' + t.lastSync.added + '、修正 ' + t.lastSync.modified + '、移除 ' + t.lastSync.removed : '') + '</span></p>' +
        '<h2 class="sec">系統檢查</h2><table class="t"><tbody>' + health + '</tbody></table>' +
        '<h2 class="sec">回報（' + t.reports.length + ' 件待處理）</h2>' + (t.reports.length ? t.reports.map(function (r) {
          return '<div class="field"><header><h3>' + (r.kind === '立即危害' ? '<span class="chip hi">立即危害</span> ' : '<span class="chip">' + esc(r.kind) + '</span> ') + esc(r.name || r.code) + '</h3><span class="muted small">' + esc(r.time) + '｜' + esc(r.role || '') + ' ' + esc(r.by) + '</span></header>' +
            '<div class="body">' + esc(r.section ? '【' + r.section + '】' : '') + esc(r.text) + '</div>' +
            '<div class="form" style="padding:0 12px 12px"><label>處理回覆</label><input data-reply="' + r.row + '" maxlength="500"><div class="actions">' +
            '<button class="btn small" data-st="處理中" data-row="' + r.row + '">處理中</button><button class="btn small" data-st="不處理" data-row="' + r.row + '">不處理</button><button class="btn small primary" data-st="已處理" data-row="' + r.row + '">已處理</button></div></div></div>';
        }).join('') : '<p class="muted">沒有待處理回報。</p>') +
        '<h2 class="sec">資料檢查提醒（' + t.checks.length + '）</h2><p class="muted small">修改來源表「新手冊」對應欄位，下次同步即消失。</p>' +
        Object.keys(byCheck).sort().map(function (c) {
          return '<details><summary>' + esc(c + ' ' + (CHECK_TEXT[c] || '')) + '（' + byCheck[c].length + '）</summary><table class="t"><tbody>' + byCheck[c].map(function (x) {
            return '<tr><td><a href="#/item/' + encodeURIComponent(x.id) + '">' + esc(x.name) + '</a><div class="muted small">' + esc(x.code) + '</div></td><td>' + esc(x.msg) + '</td></tr>';
          }).join('') + '</tbody></table></details>';
        }).join('') +
        '<h2 class="sec">內容覆蓋率</h2><p>全部 ' + t.coverage.total + ' 項；16 個主要欄位全部有內容 ' + t.coverage.full + ' 項；只填 4 欄以下 ' + t.coverage.low + ' 項。</p>' +
        '<h2 class="sec">查無結果的字詞（近 500 筆）</h2>' + (t.miss.length ? '<p>' + t.miss.map(function (m) { return esc(m.q) + '（' + m.n + '）'; }).join('、') + '</p><p class="muted small">常見字詞可加到品項管理的「別名」或意圖詞分頁。</p>' : '<p class="muted">沒有。</p>') +
        '<h2 class="sec">暫停顯示中</h2>' + (t.suspended.length ? '<p>' + t.suspended.map(function (s) { return esc(s.code + '｜' + s.section + (s.reason ? '｜' + s.reason : '')); }).join('<br>') + '</p>' : '<p class="muted">沒有。在控制台「暫停顯示」分頁勾選即可撤下品項或資訊區。</p>')
      , '管理待辦');
      $('#btnSync').onclick = function () {
        var b = this; b.disabled = true; b.textContent = '同步中…（約 30–60 秒）';
        api('admin_sync').then(function (r) {
          toast(r.ok ? '同步完成：' + r.items + ' 項' : '同步失敗，沿用上一版');
          return api('boot').then(function (bt) { applyBoot(bt); return loadAll(); });
        }).then(viewAdmin).catch(function (e) { toast(errText(e)); viewAdmin(); });
      };
      $$('[data-st]').forEach(function (b) {
        b.onclick = function () {
          var row = b.dataset.row;
          api('admin_report', { row: row, status: b.dataset.st, reply: ($('[data-reply="' + row + '"]') || {}).value || '' })
            .then(function () { toast('已更新'); viewAdmin(); }).catch(function (e) { toast(errText(e)); });
        };
      });
    }).catch(function (e) { setMain('<h1 class="page">管理待辦</h1><p class="msg">' + esc(errText(e)) + '</p>', '管理待辦'); });
  }

  /* =========================================================
   * 小工具
   * ========================================================= */
  function modal(title, html) {
    $('#modalTitle').textContent = title; $('#modalBody').innerHTML = html; $('#modal').hidden = false;
    $$('[data-close]', $('#modal')).forEach(function (b) { b.onclick = closeModal; });
    var first = $('input,select,textarea,button', $('#modalBody')); if (first) first.focus();
  }
  function closeModal() { $('#modal').hidden = true; $('#modalBody').innerHTML = ''; }
  function toast(t) { var el = $('#toast'); el.textContent = t; el.hidden = false; clearTimeout(el._t); el._t = setTimeout(function () { el.hidden = true; }, 3500); }
  function fmtTime(iso) { if (!iso) return ''; var d = new Date(iso); return d.toLocaleString('zh-TW', { hour12: false, timeZone: 'Asia/Taipei' }); }
  function copyText(t) {
    if (navigator.clipboard && window.isSecureContext) return navigator.clipboard.writeText(t);
    return new Promise(function (res, rej) {
      var ta = document.createElement('textarea'); ta.value = t; document.body.appendChild(ta); ta.select();
      try { document.execCommand('copy') ? res() : rej(); } catch (e) { rej(e); } finally { ta.remove(); }
    });
  }

  /* ---------- 事件 ---------- */
  $('#searchForm').addEventListener('submit', function (e) {
    e.preventDefault();
    var raw = $('#q').value.trim(); if (!raw) return;
    var p = parseQuery(raw), r = search(p.q);
    var active = r.hits.filter(function (h) { return h.it.status !== '已停用'; });
    if (active.length === 1 && r.hits.length === 1 && !r.fuzzy.length) {
      var it = active[0].it;
      location.hash = '#/item/' + encodeURIComponent(it.id) + (p.intent ? '/' + p.intent.field + '/' + encodeURIComponent(p.intent.seg || '') : '');
    } else {
      location.hash = '#/s/' + encodeURIComponent(raw);
    }
    $('#q').blur();
  });
  document.addEventListener('keydown', function (e) {
    if (e.key === '/' && !/input|textarea|select/i.test(document.activeElement.tagName) && !$('#app').hidden) { e.preventDefault(); $('#q').focus(); }
    if (e.key === 'Escape' && !$('#modal').hidden) closeModal();
  });
  $('#btnMenu').onclick = function () { var m = $('#menu'); m.hidden = !m.hidden; this.setAttribute('aria-expanded', String(!m.hidden)); };
  $('#btnNight').onclick = function () {
    var on = document.body.classList.toggle('night'); this.setAttribute('aria-pressed', String(on));
    try { localStorage.setItem('di_night', on ? '1' : '0'); } catch (e) {}
  };
  $('#btnLogout').onclick = function () { logout('已登出。'); };
  $('#btnProfile').onclick = function () { $('#menu').hidden = true; openProfile(false); };
  window.addEventListener('hashchange', route);
  document.addEventListener('click', function (e) { if (!$('#menu').hidden && !e.target.closest('#menu,#btnMenu')) $('#menu').hidden = true; });

  start();
})();
