/* 院內藥物資訊查詢系統｜前端 2.0.0
 * 原則：前端不做授權判定，所有藥品內容經後端驗證登入與名單後才回傳；
 * 藥品內容只放在記憶體，不寫入瀏覽器儲存空間；文字照試算表原文顯示，不改寫、不翻譯、不計算。
 * 複製與列印前一律向伺服器重新取得內容，撤下或離線時不輸出。
 */
(function () {
  'use strict';

  var S = {
    cfg: null, session: null, shared: false,
    boot: null, index: [], byId: {}, byCode: {}, items: {}, allLoaded: false,
    version: null, suspended: [], role: '', idleTimer: null, pingTimer: null,
    events: [], fav: [], recent: [], scroll: {}, place: ''
  };
  var $ = function (s, r) { return (r || document).querySelector(s); };
  var $$ = function (s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); };
  var esc = function (s) {
    return String(s === null || s === undefined ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  };

  /* ---------- 欄位、資訊區、常用問題 ---------- */
  var F = {
    ind: '適應症', dose: '用法用量', adj: '劑量調整（腎、肝、高齡）', nhi: '健保規定',
    ci: '禁忌', ddi: '禁忌併用（交互作用）', warn: '警語', ae: '副作用', preg: '懷孕用藥分級', pregtxt: '懷孕用藥說明', lact: '哺乳安全性', note: '醫療提示（監測與注意事項）',
    nurse: '醫護用藥須知', tube: '磨粉、剝半、管灌', store: '儲存條件', compat: '其他補充（輸注相容性等）', mark: '註記',
    pt_note: '用藥注意事項', pt_miss: '忘記用藥時', pt_ae: '可能的副作用', pt_aeact: '副作用怎麼處理、何時就醫',
    moa: '作用', ingr: '藥品成分', similar: '類似產品', route: '診療代碼', license: '藥品許可證字號', brand: '廠牌', appear: '藥品外觀', pi: '藥品仿單', link: '超連結'
  };
  var SECTIONS = [
    { id: 'dose', name: '用法用量', q: '什麼情況用、怎麼用', fields: ['ind', 'dose', 'adj', 'nhi'] },
    { id: 'safety', name: '用藥安全', q: '哪些情況要特別注意', fields: ['ci', 'ddi', 'warn', 'ae', 'preg', 'pregtxt', 'lact', 'note'] },
    { id: 'admin', name: '給藥與調配', q: '手上這個產品怎麼操作、怎麼保存', fields: ['nurse', 'tube', 'store', 'compat', 'mark'] },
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
  var CORE = ['ind', 'dose', 'adj', 'ci', 'ddi', 'warn', 'ae', 'pregtxt', 'nurse'];
  var RISK_LABELS = ['用法用量', '劑量調整（腎、肝、高齡）', '禁忌', '禁忌併用（交互作用）', '警語', '高警訊藥品'];
  var LENSES = {
    T01: { name: '腎功能與透析', q: '腎功能不全或透析時怎麼調整？', field: 'adj', seg: '腎', test: function (it) { return it.flags.renal; } },
    T02: { name: '肝功能', q: '肝功能不全時怎麼調整？', field: 'adj', seg: '肝', test: function (it) { return it.flags.hepatic; } },
    T03: { name: '懷孕與哺乳', q: '懷孕或哺乳可以用嗎？', field: 'pregtxt', test: function (it) { return has(it, 'pregtxt') || has(it, 'lact') || has(it, 'preg'); } },
    T04: { name: '兒童', q: '兒童怎麼用、有什麼限制？', field: 'dose', seg: 'Child', test: function (it) { return it.flags.peds; } },
    T05: { name: '高齡與跌倒', q: '高齡者要注意什麼？會增加跌倒嗎？', field: 'nurse', seg: '高齡', test: function (it) { return it.flags.older || it.flags.fall; } },
    T06: { name: '手術前後與停藥', q: '手術前要停嗎？何時恢復？', field: 'nurse', seg: '圍術期', test: function (it) { return it.tags.indexOf('圍術期') >= 0 || it.tags.indexOf('停藥') >= 0; } },
    T07: { name: '注射給藥與相容性', q: '怎麼給？可以和哪些藥同管路？', field: 'compat', test: function (it) { return has(it, 'compat') || it.tags.indexOf('給藥途徑') >= 0; } },
    T08: { name: '磨粉與管灌', q: '可以磨粉、剝半或管灌嗎？', field: 'tube', alt: { field: 'nurse', seg: '給藥途徑' }, test: function (it) { return it.flags.tube; } },
    T09: { name: '高警訊與危害藥品', q: '需要雙人核對或額外防護嗎？', field: 'warn', test: function (it) { return it.hi === 'Y' || it.hi === '?' || it.flags.hazard; } },
    T10: { name: '監測', q: '用藥期間要追蹤什麼？', field: 'note', test: function (it) { return has(it, 'note') || it.tags.indexOf('監測') >= 0; } },
    T11: { name: '禁忌併用', q: '哪些藥不可以一起用？', field: 'ddi', test: function (it) { return has(it, 'ddi') && !it.flags.ddiNone; } },
    T12: { name: '儲存與冷藏', q: '開封後怎麼保存？放多久？', field: 'store', test: function (it) { return has(it, 'store') || it.flags.cold; } },
    T13: { name: '病人衛教', q: '怎麼向病人說明？', field: 'pt_note', test: function (it) { return has(it, 'pt_note'); } },
    T14: { name: '適應症與健保', q: '核准用在哪裡？健保怎麼給付？', field: 'ind', test: function (it) { return has(it, 'ind') || has(it, 'nhi'); } }
  };
  function has(it, k) { return it.have.indexOf(k) >= 0; }

  var OPTIONAL = ['preg', 'nhi', 'compat', 'mark', 'tube', 'similar', 'route', 'brand', 'appear', 'pi', 'link'];
  var CHECK_TEXT = { C3: '代碼重複', C4: '兩版內容待確認', C5: '高警訊標示待確認', C7: '病人版待整理', C8: '儲存條件待確認', C9: '換廠後待確認', C11: '別名列已有內容' };

  /* =========================================================
   * 啟動與登入（Google 驗證一次，之後使用平台工作階段）
   * ========================================================= */
  function start() {
    try { if (localStorage.getItem('di_night') === '1') document.body.classList.add('night'); } catch (e) {}
    fetch('config.json', { cache: 'no-store' }).then(function (r) { return r.json(); }).then(function (cfg) {
      S.cfg = cfg;
      if (!cfg.apiUrl) { showLogin('系統尚未設定後端網址。'); return; }
      try { S.shared = sessionStorage.getItem('di_shared') === '1'; S.session = sessionStorage.getItem('di_sess') || null; S.place = sessionStorage.getItem('di_place') || ''; } catch (e) {}
      $('#sharedDevice').checked = S.shared;
      if (S.session) {
        $('#login').hidden = false; $('#loginMsg').textContent = '登入中…';
        api('boot').then(enter).catch(function () { S.session = null; try { sessionStorage.removeItem('di_sess'); } catch (e) {} loadGsi(); });
      } else loadGsi();
    }).catch(function () { showLogin('無法載入系統設定，請重新整理。'); });
  }

  function loadGsi() {
    if (inAppBrowser()) { showExternal(); return; }
    if (window.google && google.accounts) { initGsi(); return; }
    var sc = document.createElement('script');
    sc.src = 'https://accounts.google.com/gsi/client'; sc.async = true;
    sc.onload = initGsi;
    sc.onerror = function () { showLogin('無法連到 Google 登入服務。請確認網路，或此電腦是否封鎖 accounts.google.com。'); };
    document.head.appendChild(sc);
  }
  function initGsi() {
    google.accounts.id.initialize({ client_id: S.cfg.clientId, callback: onCredential, auto_select: !S.shared, cancel_on_tap_outside: false, itp_support: true });
    showLogin('');
    google.accounts.id.renderButton($('#gsiBtn'), { theme: 'outline', size: 'large', text: 'signin_with', locale: 'zh-TW', width: 300 });
    if (!S.shared) google.accounts.id.prompt();
  }

  /* LINE、Facebook 等 App 內建瀏覽器無法使用 Google 登入：先說明怎麼用外部瀏覽器開啟 */
  function inAppBrowser() { return /\bLine\/|FBAN|FBAV|Instagram|MicroMessenger/i.test(navigator.userAgent); }
  function showExternal() {
    var isLine = /\bLine\//i.test(navigator.userAgent), url = location.origin + location.pathname + '?openExternalBrowser=1' + location.hash;
    showLogin('');
    $('#gsiBtn').innerHTML = '<p>這個 App 內建的瀏覽器不能用 Google 登入，請改用手機的瀏覽器開啟。</p>' +
      (isLine ? '<p><a class="btn primary" href="' + esc(url) + '">用手機瀏覽器開啟</a></p>' : '<p>請按右上角選單，選「用瀏覽器開啟」。</p>') +
      '<p><button type="button" class="btn" id="btnCopyUrl">複製網址</button></p>';
    $('#btnCopyUrl').onclick = function () { copyText(url).then(function () { $('#loginMsg').textContent = '已複製，請貼到 Safari 或 Chrome。'; }, function () { $('#loginMsg').textContent = url; }); };
  }

  function showLogin(msg) {
    $('#login').hidden = false; $('#app').hidden = true;
    $('#loginMsg').textContent = msg || '';
  }

  function onCredential(resp) {
    S._t0 = performance.now();
    S.shared = $('#sharedDevice').checked;
    try { sessionStorage.setItem('di_shared', S.shared ? '1' : '0'); } catch (e) {}
    $('#loginMsg').textContent = '登入中…';
    post({ action: 'login', idToken: resp.credential, payload: { shared: S.shared } }).then(function (b) {
      S.session = b.session;
      try { sessionStorage.setItem('di_sess', b.session); } catch (e) {}
      enter(b);
    }).catch(function (e) { showLogin(errText(e)); });
  }

  function enter(b) {
    S._pfDone = 0;
    applyBoot(b);
    $('#login').hidden = true; $('#app').hidden = false;
    startIdle(); startPing();
    if (!b.user.profile || !b.user.profile.role) openProfile(true);
    route();
    if (S._t0) { pf('login', performance.now() - S._t0); S._t0 = 0; }
    var t1 = performance.now(); loadAll().then(function () { pf('all', performance.now() - t1); });
  }

  function applyBoot(b) {
    S.boot = b; S.version = b.version; S.suspended = b.suspended || [];
    S.index = b.index || []; S.byId = {}; S.byCode = {};
    S.index.forEach(function (it) {
      S.byId[it.id] = it;
      it._n = norm(it.name + ' ' + it.aliases.join(' '));
      it._g = norm(it.ingr || '');
      it.codes.forEach(function (c) { (S.byCode[norm(c)] = S.byCode[norm(c)] || []).push(it); });
    });
    S.role = (b.user.profile && b.user.profile.role) || '';
    if (!S.shared) { S.fav = (b.user.fav || []).slice(); if (!S.recent.length) S.recent = (b.user.recent || []).slice(); }
    drawMenu();
    var skb = $('.search kbd'); if (skb) skb.hidden = !feat('ask');
    $('#footText').textContent = b.settings.footer || '';
    $('#verText').textContent = '資料版本 ' + b.version + '（同步於 ' + fmtTime(b.syncedAt) + '）｜系統 ' + b.appVersion + '｜' + b.user.email;
    if (feat('search')) prep();
    drawBottom(); drawCmpBar();
  }

  /* 選單：整併後（nav）與整併前各一套，順序在 index.html */
  function drawMenu() {
    var n = feat('nav'), ad = S.boot.user.isAdmin, show = {
      menuBrowse: !n, menuCmp: feat('cmp'), menuMulti: !n && feat('read'), menuMap: !n && feat('map'), menuUnit: !n && feat('map'), menuRep: !n, menuChecks: !n && (ad || S.role === '藥師'), btnProfile: !n,
      menuClass: n, menuMine: n, menuMe: n, menuLearn: feat('learn'), menuAdmin: ad, btnLogout: !n || S.shared
    };
    Object.keys(show).forEach(function (k) { $('#' + k).hidden = !show[k]; });
    $('#menuCmp span').textContent = n ? '並排比較' : '同類比較'; $('#menuLearn span').textContent = n ? '複習' : '複習與學習路徑';
  }
  /* 目前的單位：本班場域 → 個人資料的單位 */
  function myUnit() { var u = S.place || (S.boot.user.profile && S.boot.user.profile.unit) || ''; return u && deptByName(u) ? u : ''; }
  function classHref(scope, k) { return '#/class/' + encodeURIComponent(scope || 'all') + (k ? '/' + k : ''); }
  function feat(k) { return !!(S.boot && S.boot.feat && S.boot.feat[k]); }

  /* 版本更新時只重抓內容有變的品項；超過 200 項或第一次載入才抓全部 */
  function loadChanged() {
    if (!S.allLoaded) return loadAll();
    var need = [], sus = (S.boot.suspended || []).map(function (x) { return x.code; });
    Object.keys(S.items).forEach(function (id) { if (!S.byId[id]) delete S.items[id]; });
    S.index.forEach(function (it) {
      var b = S.items[it.id];
      if (!b || !it.h || b.suspended || sus.some(function (c) { return it.codes.indexOf(c) >= 0; }) || String(b.h || '').slice(0, 12) !== it.h || (b.held === '待上架') !== (it.status === '待上架')) need.push(it.id);
    });
    if (!need.length) return Promise.resolve();
    if (need.length > 200) return loadAll();
    return api('items', { ids: need }).then(function (r) { need.forEach(function (id) { if (r.items[id]) S.items[id] = r.items[id]; else delete S.items[id]; }); }).catch(function () { need.forEach(function (id) { delete S.items[id]; }); });
  }

  function loadAll() {
    return Promise.all([api('all').then(function (r) { S.items = r.items || {}; S.allLoaded = true; }).catch(function () {}), loadX()]).then(function () { var m = /^#\/item\//.test(location.hash); if (m && S.x && !$('.xi') && $('#modal').hidden) route(true); });
  }

  /* ---------- 後端呼叫 ---------- */
  function post(body) {
    return fetch(S.cfg.apiUrl, { method: 'POST', redirect: 'follow', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify(body) })
      .then(function (r) { if (!r.ok) throw new Error('NETWORK'); return r.json(); })
      .then(function (j) { if (!j.ok) throw new Error(j.error || 'SERVER_ERROR'); return j; });
  }
  function api(action, payload) {
    if (!S.session) return Promise.reject(new Error('AUTH_REQUIRED'));
    return post({ action: action, session: S.session, payload: payload || {} }).catch(function (e) {
      var m = String(e && e.message || e);
      if ((/^AUTH_/.test(m) || /^NOT_ALLOWED/.test(m)) && !$('#app').hidden) logout(/^NOT_ALLOWED/.test(m) ? '此帳號已不在名單內。' : '登入已逾時，請重新登入。');
      throw e;
    });
  }

  function errText(e) {
    var m = String(e && e.message || e);
    if (/^NOT_ALLOWED/.test(m)) return '此帳號（' + (m.split(':')[1] || '') + '）尚未開通。請洽藥劑科管理者把你的 Gmail 加入名單。';
    if (/^AUTH_/.test(m)) return '登入已逾時，請重新登入。';
    if (m === 'NO_DATA') return '資料尚未完成第一次同步，請稍後再試。';
    if (m === 'BAD_MEMBER') return '成員要填院內處置代碼或藥理分類碼（ATC）開頭，而且合計要對到至少 2 個品項。';
    if (m === 'BAD_DUP') return '已有同名的比較群組。';
    if (m === 'BAD_GROUP') return '請填群組名稱並選擇類型。';
    if (m === 'NOT_PHARM') return '此頁僅提供職類為藥師的同仁查看。';
    if (m === 'NETWORK' || /Failed to fetch/i.test(m)) return '目前無法連線，無法確認最新資料。這不代表沒有資料；請稍後再試，或洽藥劑科。';
    return '系統暫時無法回應（' + m + '），請稍後再試。';
  }

  function logout(msg) {
    if (S.session) post({ action: 'logout', session: S.session }).catch(function () {});
    pfFlush(); flushTrack();
    S.session = null; S.items = {}; S.index = []; S.byId = {}; S.byCode = {}; S.boot = null; S.allLoaded = false; S.events = []; S.x = null; S.xLast = ''; S.multi = []; S.cmpIds = null; S.cmpOne = false; S._lay = ''; S._moved = ''; NM = null; S._lrn = null; S._pfDone = 1; if (S._palClose && $('.pal')) S._palClose(); closePop(); document.body.classList.remove('home');
    if (S.shared) { S.recent = []; S.fav = []; }
    clearTimeout(S.idleTimer); clearInterval(S.pingTimer);
    try { sessionStorage.removeItem('di_sess'); sessionStorage.removeItem('di_place'); sessionStorage.removeItem('di_cmp'); google.accounts.id.disableAutoSelect(); } catch (e) {}
    $('#main').innerHTML = ''; $('#printArea').innerHTML = '';
    location.hash = '#/';
    showLogin(msg || '已登出。');
    loadGsi();
  }

  /* ---------- 閒置登出、版本與撤下檢查 ---------- */
  function startIdle() {
    var mins = S.shared ? (S.boot.settings.idleShared || 10) : (S.boot.settings.idlePersonal || 60);
    var reset = function () {
      clearTimeout(S.idleTimer);
      S.idleTimer = setTimeout(function () { logout('閒置超過 ' + mins + ' 分鐘，已自動登出。'); }, mins * 60000);
    };
    ['click', 'keydown', 'touchstart', 'scroll'].forEach(function (ev) { window.addEventListener(ev, reset, { passive: true }); });
    reset();
  }

  function check() {
    if (!S.session || !S.boot) return Promise.resolve();
    flushTrack();
    return api('ping').then(function (r) {
      var before = JSON.stringify(S.suspended), after = JSON.stringify(r.suspended || []);
      if (before !== after) {
        var codes = {}; (r.suspended || []).concat(S.suspended).forEach(function (s) { codes[s.code] = 1; });
        Object.keys(S.items).forEach(function (id) { var it = S.byId[id]; if (it && it.codes.some(function (c) { return codes[c]; })) delete S.items[id]; });
        S.suspended = r.suspended || [];
        $('#printArea').innerHTML = '';
      }
      if (r.version && r.version !== S.version) {
        return api('boot').then(function (b) { applyBoot(b); return loadChanged(); }).then(function () { toast('資料已更新到最新版本'); route(true); });
      } else if (before !== after) route(true);
    }).catch(function () {});
  }
  function startPing() { clearInterval(S.pingTimer); S.pingTimer = setInterval(function () { if (!document.hidden) check(); }, 60000); }
  document.addEventListener('visibilitychange', function () { if (document.hidden) flushTrack(); else check(); });

  /* ---------- 使用統計（不含個人）與最近查詢 ---------- */
  function track(code, field) { if (code) S.events.push({ c: code, f: field || 'open' }); }
  function flushTrack() {
    if (!S.session || (!S.events.length && !S._recentDirty)) return;
    var ev = S.events.splice(0, 200), p = { events: ev };
    if (S._recentDirty && !S.shared) { p.recent = S.recent.slice(0, 10); S._recentDirty = false; }
    post({ action: 'track', session: S.session, payload: p }).catch(function () {});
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
    var words = [];
    ((S.boot && S.boot.intents) || []).forEach(function (it) { it.words.forEach(function (w) { words.push({ w: w, it: it }); }); });
    words.sort(function (a, b) { return b.w.length - a.w.length; });
    for (var i = 0; i < words.length; i++) {
      var w = words[i].w;
      if (q === w) continue;
      if (q.slice(-w.length) === w && q.length > w.length) { intent = words[i].it; q = q.slice(0, -w.length).trim(); break; }
      if (feat('search') && q.slice(0, w.length) === w && /^[ a-z0-9.]/.test(q.slice(w.length)) && (q.charAt(w.length) === ' ' || /[^\x00-\x7f]$/.test(w))) { intent = words[i].it; q = q.slice(w.length).trim(); break; }
    }
    return { q: q, intent: intent };
  }

  /* ---------- 新搜尋：字詞不限順序、含量單位互通、中文商品名、院內檢索碼、分類縮寫 ---------- */
  var CLASSES = [
    ['腎上腺素', '腎上腺素（epinephrine）', ['C01CA24']], ['正腎上腺素', '正腎上腺素（norepinephrine）', ['C01CA03']],
    ['ppi', '氫離子幫浦阻斷劑', ['A02BC']], ['h2ra h2阻斷劑', 'H2 阻斷劑', ['A02BA']], ['sglt2 sglt2i', 'SGLT2 抑制劑', ['A10BK', 'A10BD15', 'A10BD16', 'A10BD19', 'A10BD20', 'A10BD21']], ['dpp4 dpp-4 dpp4i', 'DPP-4 抑制劑', ['A10BH', 'A10BD07', 'A10BD08', 'A10BD10', 'A10BD11', 'A10BD13', 'A10BD19', 'A10BD21']],
    ['glp1 glp-1', 'GLP-1 受體促效劑', ['A10BJ', 'A10AE54', 'A10AE56', 'A10BX16']], ['insulin 胰島素', '胰島素', ['A10A']], ['acei ace', 'ACE 抑制劑', ['C09A', 'C09B']], ['arb', '血管張力素受體阻斷劑', ['C09C', 'C09D']], ['ccb', '鈣離子阻斷劑', ['C08', 'C09BB', 'C09DB', 'C09DX']],
    ['bb betablocker 乙型阻斷劑', '乙型阻斷劑', ['C07']], ['statin 他汀', 'Statin 類降血脂藥', ['C10AA', 'C10BA', 'C10BX']], ['doac noac', '直接作用口服抗凝血劑', ['B01AF', 'B01AE07']], ['lmwh', '低分子量肝素', ['B01AB04', 'B01AB05', 'B01AB06', 'B01AB10']], ['抗凝血 抗凝血劑', '抗凝血劑', ['B01AA', 'B01AB', 'B01AE', 'B01AF']], ['抗血小板', '抗血小板藥', ['B01AC']],
    ['ssri', 'SSRI', ['N06AB']], ['bzd', '苯二氮平類', ['N05BA', 'N05CD', 'N03AE']], ['nsaid nsaids', '非類固醇抗發炎藥', ['M01A']], ['類固醇', '全身性類固醇', ['H02']], ['利尿劑 利尿', '利尿劑', ['C03']],
    ['降血壓 降壓', '降血壓藥', ['C02', 'C03', 'C07', 'C08', 'C09']], ['降血糖', '降血糖藥', ['A10']], ['降血脂', '降血脂藥', ['C10']], ['抗生素', '全身性抗生素', ['J01']], ['抗黴菌', '抗黴菌藥', ['J02', 'D01']], ['抗病毒', '抗病毒藥', ['J05']], ['疫苗', '疫苗', ['J07']],
    ['止痛 止痛藥', '止痛藥', ['N02A', 'N02B', 'M01A']], ['嗎啡類 類鴉片', '類鴉片', ['N02A']], ['安眠 安眠藥 助眠', '安眠鎮靜藥', ['N05C']], ['抗癲癇', '抗癲癇藥', ['N03']], ['抗憂鬱', '抗憂鬱藥', ['N06A']], ['抗精神病', '抗精神病藥', ['N05A']], ['帕金森', '抗帕金森藥', ['N04']],
    ['止吐', '止吐藥', ['A04']], ['瀉藥 軟便 軟便劑', '瀉劑', ['A06']], ['痛風', '抗痛風藥', ['M04']], ['抗組織胺', '抗組織胺', ['R06']], ['化療 抗癌', '抗腫瘤藥', ['L01']], ['骨鬆', '骨質疏鬆用藥', ['M05', 'G03XC', 'H05AA']]
  ];
  var CLASS_BY = {}; CLASSES.forEach(function (c) { c[0].split(' ').forEach(function (w) { CLASS_BY[w] = c; }); });
  var FORMS = [
    [/^(tab|tabs|tablet|tablets|錠|錠劑|藥錠)$/, /\btab|錠/i], [/^(cap|caps|capsule|capsules|膠囊)$/, /\bcap|膠囊/i], [/^(inj|injection|vial|amp|針|針劑|注射|注射液|注射劑)$/, /\binj|注射|infusion|concentrate|vial|\bpen\b|syringe|針/i],
    [/^(syrup|solution|sol'n|elixir|糖漿|口服液|液劑)$/, /syrup|solution|sol'n|elixir|suspension|糖漿|液/i], [/^(cream|oint|ointment|gel|藥膏|乳膏|凝膠)$/, /cream|ointment|\bgel\b|膏|凝膠/i], [/^(patch|貼片)$/, /patch|貼片/i], [/^(supp|suppository|栓劑|塞劑)$/, /supposit|栓/i]
  ];
  var UNIT = '(mg|毫克|公絲|g|gm|公克|克|mcg|ug|μg|µg|微克|ml|cc|毫升|iu|units|unit|u|單位|%|meq)';
  function canon(num, unit) {
    var n = parseFloat(String(num).replace(/,/g, '')); if (isNaN(n)) return '';
    unit = String(unit || '').toLowerCase();
    if (/^(g|gm|公克|克)$/.test(unit)) return +(n * 1000).toFixed(6) + 'mg';
    if (/^(mcg|ug|μg|µg|微克)$/.test(unit)) return +(n / 1000).toFixed(6) + 'mg';
    if (/^(mg|毫克|公絲)$/.test(unit)) return +n.toFixed(6) + 'mg';
    if (/^(ml|cc|毫升)$/.test(unit)) return n + 'ml';
    if (/^(iu|units?|u|單位)$/.test(unit)) return n + 'iu';
    return n + unit;
  }
  function strengths(name) {
    var o = {}, re = new RegExp('(\\d[\\d,]*(?:\\.\\d+)?)\\s*' + UNIT + '(?![a-z])', 'gi'), m;
    while ((m = re.exec(name))) { o[canon(m[1], m[2])] = 1; o['#' + parseFloat(m[1].replace(/,/g, ''))] = 1; }
    (String(name).match(/\d[\d,]*(?:\.\d+)?/g) || []).forEach(function (x) { o['#' + parseFloat(x.replace(/,/g, ''))] = 1; });
    return o;
  }
  function tokenize(q) {
    var t = q.replace(/["“”'’「」]/g, '').replace(new RegExp('(\\d[\\d,]*(?:\\.\\d+)?)\\s*' + UNIT + '(?![a-z])', 'gi'), ' $1$2 ').replace(/([a-z0-9%.])([\u4e00-\u9fff])/g, function (m, a, b, i, all) { return new RegExp('^' + UNIT + '$').test(b) ? m : a + ' ' + b; })
      .replace(/([\u4e00-\u9fff])([a-z])/g, '$1 $2').replace(/[，、]/g, ' ');
    return t.split(/\s+/).filter(String).slice(0, 8);
  }
  function prep() {
    S.index.forEach(function (it) {
      var sq = function (x) { return norm(x).replace(/[\s"“”'’「」]/g, ''); };
      it._q = { n: sq(it.name), w: norm(it.name).split(/[\s\/／（）()、,]+/), cn: sq((it.cn || []).join('|')), al: sq(it.aliases.join('|')), alt: (it.alt || []).map(norm), c: it.codes.map(norm), g: sq(it.ingr), moa: norm(it.moa), st: strengths(it.name) };
    });
  }
  function search2(q) {
    var toks = tokenize(q), text = [], nums = [], forms = [], cls = CLASS_BY[q.replace(/\s/g, '')] || null;
    toks.forEach(function (t) {
      var m = t.match(new RegExp('^(\\d[\\d,]*(?:\\.\\d+)?)' + UNIT + '$', 'i'));
      if (m) return nums.push(canon(m[1], m[2]));
      if (/^\d[\d,]*(\.\d+)?$/.test(t) && toks.length > 1) return nums.push('#' + parseFloat(t.replace(/,/g, '')));
      var f = FORMS.filter(function (x) { return x[0].test(t); })[0];
      if (f && toks.length > 1) return forms.push(f[1]);
      text.push(t);
    });
    var qn = q.replace(/\s/g, '');
    var run = function (useNum) {
      var hits = [];
      S.index.forEach(function (it) {
        var x = it._q, s = 0, why = '', isCode = x.c.indexOf(q) >= 0;
        if (it.archived && !isCode) return;
        if (isCode) { s = 1000; why = '代碼'; }
        else {
          if (useNum && !nums.every(function (n) { return x.st[n]; })) return;
          if (!forms.every(function (f) { return f.test(it.name); })) return;
          var ok = text.every(function (t) {
            var b = 0, w = '', tn = t.replace(/\s/g, '');
            if (x.n.indexOf(tn) === 0) { b = 300; w = '名稱'; }
            else if (x.w.some(function (k) { return k.indexOf(tn) === 0; })) { b = 240; w = '名稱'; }
            else if (x.n.indexOf(tn) >= 0) { b = 200; w = '名稱'; }
            else if (x.cn.indexOf(tn) >= 0) { b = 195; w = '中文名'; }
            else if (x.al.indexOf(tn) >= 0) { b = 190; w = '別名'; }
            else if (tn.length >= 3 && x.alt.indexOf(tn) >= 0) { b = 170; w = '院內檢索碼'; }
            else if (x.c.some(function (c) { return c.indexOf(tn) >= 0; })) { b = 150; w = '代碼'; }
            else if (x.g.indexOf(tn) >= 0) { b = 120; w = '成分'; }
            else if (x.moa.indexOf(t) >= 0) { b = 40; w = '作用'; }
            else if (tn.length >= 2 && S.items[it.id] && S.items[it.id].f && norm(S.items[it.id].f.ind).indexOf(t) >= 0) { b = 30; w = '適應症'; }
            if (!b) return false;
            if (!why || b < s) { s = b; why = w; }
            return true;
          });
          if (!ok || (!text.length && !cls)) { s = 0; why = ''; }
          if (cls && it.atc && cls[2].some(function (p) { return it.atc.indexOf(p) === 0; })) { if (s < 260) { s = 260; why = '分類：' + cls[1]; } }
          if (!s) return;
        }
        if (it.status === '已停用') s -= 100;
        hits.push({ it: it, s: s, why: why });
      });
      hits.sort(function (a, b) { return b.s - a.s || a.it.name.localeCompare(b.it.name); });
      return hits;
    };
    var hits = run(true), note = '';
    if (!hits.length && nums.length && text.length) {
      hits = run(false).filter(function (h) { return h.s >= 150 - (h.it.status === '已停用' ? 100 : 0) && !/作用|適應症/.test(h.why); });
      if (hits.length) note = '手冊中沒有「' + nums.map(function (n) { return n.replace('#', ''); }).join('、') + '」這個含量，以下是「' + text.join(' ') + '」的其他含量';
    }
    return { hits: hits, note: note, cls: cls };
  }

  /* 命中原因：代碼、名稱、別名、成分、作用、適應症 */
  function search(q) {
    if (!q) return { hits: [], fuzzy: [] };
    if (feat('search')) { var r2 = search2(q); if (r2.hits.length) return { hits: r2.hits, fuzzy: [], note: r2.note, cls: r2.cls }; return search1(q); }
    return search1(q);
  }
  function search1(q) {
    var exact = S.byCode[q] || [];
    var hits = [], seen = {};
    exact.forEach(function (it) { hits.push({ it: it, s: 1000, why: '代碼' }); seen[it.id] = 1; });
    var qn = q.replace(/\s/g, '');
    S.index.forEach(function (it) {
      if (seen[it.id]) return;
      var s = 0, why = '';
      var nm = norm(it.name), nmc = nm.replace(/\s/g, ''), al = norm(it.aliases.join(' '));
      if (nm.indexOf(q) === 0) { s = 300; why = '名稱'; }
      else if (nmc.indexOf(qn) >= 0) { s = 220; why = '名稱'; }
      else if (al.replace(/\s/g, '').indexOf(qn) >= 0) { s = 200; why = '別名'; }
      else if (it.codes.some(function (c) { return norm(c).indexOf(q) >= 0; })) { s = 150; why = '代碼'; }
      else if (it._g && it._g.replace(/\s/g, '').indexOf(qn) >= 0) { s = 120; why = '成分'; }
      else if (norm(it.moa).indexOf(q) >= 0) { s = 40; why = '作用'; }
      else if (qn.length >= 2 && S.items[it.id] && S.items[it.id].f && norm(S.items[it.id].f.ind).indexOf(q) >= 0) { s = 30; why = '適應症'; }
      if (!s) return;
      if (it.archived) return;
      if (it.status === '已停用') s -= 100;
      hits.push({ it: it, s: s, why: why }); seen[it.id] = 1;
    });
    hits.sort(function (a, b) { return b.s - a.s || a.it.name.localeCompare(b.it.name); });
    var fuzzy = [];
    if (hits.length < 3 && qn.length >= 3) {
      S.index.forEach(function (it) {
        if (seen[it.id] || it.archived) return;
        var best = 0;
        it._n.split(/[\s\/（）()、,]+/).forEach(function (tok) { if (tok.length >= 3) best = Math.max(best, dice(qn, tok)); });
        if (best >= 0.55) fuzzy.push({ it: it, s: best });
      });
      fuzzy.sort(function (a, b) { return b.s - a.s; });
      fuzzy = fuzzy.slice(0, 8);
    }
    return { hits: hits, fuzzy: fuzzy };
  }

  function dice(a, b) {
    var bg = function (s) { var o = {}; for (var i = 0; i < s.length - 1; i++) { var k = s.substr(i, 2); o[k] = (o[k] || 0) + 1; } return o; };
    var A = bg(a), B = bg(b), inter = 0, na = 0, nb = 0;
    Object.keys(A).forEach(function (k) { na += A[k]; if (B[k]) inter += Math.min(A[k], B[k]); });
    Object.keys(B).forEach(function (k) { nb += B[k]; });
    return na + nb ? 2 * inter / (na + nb) : 0;
  }

  function nm(h) { return h.replace(/([^<])\/(?=[^<>]*(<|$))/g, '$1/<wbr>'); }
  function hl(text, q) {
    var t = esc(text);
    if (!q) return t;
    var i = t.toLowerCase().indexOf(esc(q).toLowerCase());
    if (i < 0) return t;
    return t.slice(0, i) + '<mark class="hl">' + t.slice(i, i + esc(q).length) + '</mark>' + t.slice(i + esc(q).length);
  }

  /* 只有代碼完全相同，或名稱完全相同且唯一時，按 Enter 才直接開啟 */
  function directHit(p) {
    var byCode = (S.byCode[p.q] || []).filter(function (it) { return !it.orphanDone; });
    if (byCode.length === 1) return byCode[0];
    var live = S.index.filter(function (it) { return it.status !== '已停用' && !it.archived; });
    var byName = live.filter(function (it) { return norm(it.name) === p.q; });
    if (byName.length === 1) return byName[0];
    var byAlias = live.filter(function (it) { return it.aliases.some(function (a) { return norm(a) === p.q; }); });
    if (byAlias.length === 1) return byAlias[0];
    var byWord = live.filter(function (it) { return norm(it.name).split(/[\s(（]/)[0] === p.q; });
    if (byWord.length === 1 && search(p.q).hits.filter(function (h) { return h.it.status !== '已停用'; }).length === 1) return byWord[0];
    return null;
  }

  /* =========================================================
   * 畫面：路由
   * ========================================================= */
  function route(keep) {
    if (!S.boot) return;
    var h = decodeURIComponent(location.hash.replace(/^#\/?/, ''));
    var parts = h.split('/');
    $('#menu').hidden = true; $('#btnMenu').setAttribute('aria-expanded', 'false');
    S._keep = keep === true;
    if (!S._keep) closePop();
    document.body.classList.toggle('home', !parts[0] && feat('ask'));
    drawBottom(); drawCmpBar(); if (!S._keep && parts[0] !== 's') $('#q').value = '';
    if (feat('nav')) {
      var to = navMove(parts);
      if (to) { location.replace(to); return; }
      if (parts[0] === 'class') return mod('explore', 'cls', [parts[1] || 'all', parts[2] || '']);
      if (parts[0] === 'me') return viewMe();
      if (parts[0] === 'mine') return myUnit() ? viewDept(myUnit()) : viewBrowse();
      if (parts[0] === 'cmp') return mod('cmp', 'viewSide', [parts[1] || '', parts[2] || '']);
    } else {
      if (parts[0] === 'class') { location.replace(parts[1] && parts[1] !== 'all' ? '#/dept/' + encodeURIComponent(parts[1]) : feat('map') ? '#/map' + (parts[2] ? '/' + parts[2] : '') : '#/browse'); return; }
      if (parts[0] === 'me') return viewMyReports();
      if (parts[0] === 'mine') return myUnit() ? viewDept(myUnit()) : viewBrowse();
    }
    if (parts[0] === 'item' && parts[1]) return viewItem(parts[1], parts[2] || '', parts[3] || '', parts[4] || '');
    if (parts[0] === 's') return viewSearch(parts.slice(1).join('/'));
    if (parts[0] === 'lens' && parts[1]) return viewLens(parts[1], parts[2] || '');
    if (parts[0] === 'dept' && parts[1]) return viewDept(parts[1]);
    if (parts[0] === 'browse') return viewBrowse();
    if (parts[0] === 'changes') return viewChanges();
    if (parts[0] === 'fav') return viewFav();
    if (parts[0] === 'myreports') return viewMyReports();
    if (parts[0] === 'checks') return viewChecks();
    if (parts[0] === 'cmp') return mod('cmp', 'viewCmp', [parts[1] || '', parts[2] || '']);
    if (parts[0] === 'admin') return S.boot.user.isAdmin ? mod('admin', 'viewAdmin', [parts[1] || '']) : viewHome();
    if (parts[0] === 'multi') return mod('cmp', 'viewMulti', []);
    if (parts[0] === 'map' && feat('map')) return mod('explore', 'map', [parts[1] || '']);
    if (parts[0] === 'unit' && feat('map')) return mod('explore', 'unit', [parts.slice(1).join('/')]);
    if (parts[0] === 'learn' && learnOn()) return mod('learn', 'view', [parts[1] || '', parts.slice(2).join('/')]);
    if (parts[0] === 'ui' && S.boot.user.isAdmin) return mod('explore', 'kit', []);
    return viewHome();
  }

  /* 整併後，舊網址轉到對應的新頁；第一次轉到時在頁首說明一次 */
  function navMove(p) {
    var tell = function (k, t) { try { var st = S.shared ? sessionStorage : localStorage, d = (st.getItem('di_mv') || '').split(','); if (d.indexOf(k) < 0) { S._moved = t; st.setItem('di_mv', d.concat(k).filter(String).join(',')); } } catch (e) { S._moved = t; } };
    if (p[0] === 'map') { tell('map', '「藥品地圖」已併入「藥品分類」，內容相同；上方可切換全院或某個科別。'); return classHref('all', p[1]); }
    if (p[0] === 'multi') { tell('multi', '「多藥同看」已併入「並排比較」：最多 12 個品項，一次看一個主題。'); S.cmpOne = true; return '#/cmp'; }
    if (p[0] === 'unit') { tell('unit', '「單位月報」已併入「本單位」頁面下方。'); return p[1] ? '#/dept/' + encodeURIComponent(p.slice(1).join('/')) : '#/mine'; }
    if (p[0] === 'learn' && p[1] === 'path') { tell('path', '「學習路徑」已併入「藥品分類」：選「我的複習進度」可看各類進度並加入卡片。'); S._lay = 'learn'; return classHref(p.slice(2).join('/') || myUnit()); }
    if (p[0] === 'myreports') return '#/me';
    return '';
  }

  function setMain(html, title) {
    if (S._moved) { html = '<p class="notice moved" role="status">' + esc(S._moved) + '</p>' + html; S._moved = ''; }
    var m = $('#main'); m.innerHTML = html;
    document.title = (title ? title + '｜' : '') + '藥物資訊查詢';
    var y = S.scroll[location.hash];
    if (S._keep) return;
    window.scrollTo(0, /^#\/(s|lens|dept|class)\//.test(location.hash) && y ? y : 0);
  }
  window.addEventListener('scroll', function () { if (/^#\/(s|lens|dept|class)\//.test(location.hash)) S.scroll[location.hash] = window.scrollY; }, { passive: true });

  function itemRow(it, q, lens, why, extra) {
    var href = '#/item/' + encodeURIComponent(it.id) + (lens ? '/' + lens.field + '/' + encodeURIComponent(lens.seg || '') : '');
    var cb = cmpBtn(it);
    return '<li class="result' + (cb ? ' hascmp' : '') + '"><a href="' + href + '"><div class="rname">' + nm(hl(it.name, q)) + '</div><div class="rmeta">' +
      it.codes.map(function (c) { return '<span class="code">' + hl(c, q) + '</span>'; }).join('') + (extra || '') + badges(it, true) +
      (why && why !== '名稱' && why !== '代碼' ? '<span class="muted small">符合' + esc(why) + '</span>' : '') +
      (cnText(it) ? '<span class="muted small">' + hl(cnText(it), q) + '</span>' : '') + (it.aliases.length ? '<span class="muted small">' + hl(it.aliases.join('、'), q) + '</span>' : '') + '</div></a>' + cb + '</li>';
  }

  function cnText(it) { return feat('search') && it.cn && it.cn.length ? it.cn.join('、') : ''; }

  function badges(it, compact) {
    var b = [];
    if (isSuspended(it, '全部')) b.push('<span class="chip hi">暫停顯示</span>');
    if (it.orphan && !it.orphanDone) b.push('<span class="chip warn">來源已移除，待確認</span>');
    if (it.status === '已停用') b.push('<span class="chip stop">已停用' + (it.stopDate ? '（' + esc(it.stopDate) + '）' : '') + '</span>');
    else if (it.codeStatus && it.codeStatus.some(function (c) { return c.s === '已停用'; })) b.push('<span class="chip stop">部分代碼已停用</span>');
    if (it.pendingStop) b.push('<span class="chip warn">預定 ' + esc(it.pendingStop) + ' 停用</span>');
    if (it.status === '暫時缺藥') b.push('<span class="chip warn">暫時缺藥</span>');
    if (it.status === '待上架') b.push('<span class="chip">待上架</span>');
    if (it.isNew) b.push('<span class="chip ok">新進品項</span>');
    if (it.hi === 'Y') b.push('<span class="chip hi">高警訊</span>');
    if (it.hi === '?') b.push('<span class="chip warn">高警訊標示待確認</span>');
    if (it.flags.cold) b.push('<span class="chip">需冷藏</span>');
    if (!compact && it.flags.coldTbd) b.push('<span class="chip warn">冷藏標示未填</span>');
    if (it.flags.nhi) b.push('<span class="chip">健保有規定</span>');
    if (it.flags.insulin) b.push('<span class="chip">胰島素</span>');
    if (it.flags.fall) b.push('<span class="chip">防跌</span>');
    if (it.flags.lvp) b.push('<span class="chip">大量點滴</span>');
    if (!compact && it.flags.hazard) b.push('<span class="chip">危害藥品</span>');
    return b.join('');
  }

  function isSuspended(it, sec) {
    return S.suspended.some(function (s) { return it.codes.indexOf(s.code) >= 0 && (!s.id || s.id === it.id) && (sec ? s.section === sec : true); });
  }

  /* ---------- 底部常用列（手機） ---------- */
  function drawBottom() {
    var unit = S.place || (S.boot.user.profile && S.boot.user.profile.unit) || '';
    var u = unit && deptByName(unit);
var h = decodeURIComponent(location.hash), on = function (r) { return r.test(h) ? ' class="on" aria-current="page"' : ''; }, isIt = /^#\/item\//.test(h);
    var tb = [['#/', 'search', '查藥', /^(#\/?|)$/], u ? ['#/dept/' + encodeURIComponent(u.name), 'dept', '本單位', /^#\/dept/] : ['#/browse', 'dept', '科別場域', /^#\/(browse|dept)/]];
    if (feat('nav')) {
      tb = [tb[0], ['#/class/all', 'map', '分類', /^#\/class/], ['#/mine', 'dept', '本單位', /^#\/(mine|dept|browse)/]];
      if (feat('cmp')) tb.push(['#/cmp', 'cmp', '比較' + (S.cmpIds && S.cmpIds.length ? ' ' + S.cmpIds.length : ''), /^#\/cmp/]);
      if (learnOn() && !(isIt && feat('read'))) tb.push(['#/learn', 'learn', '複習' + (dueN() ? ' ' + dueN() : ''), /^#\/learn/]);
      else if (!learnOn()) tb.push(['#/fav', 'star', '常用藥', /^#\/fav/]);
    } else {
    if (feat('map')) tb.push(['#/map', 'map', '分類', /^#\/map/]); else tb.push(['#/fav', 'star', '常用藥', /^#\/fav/]);
    if (learnOn()) tb.push(['#/learn', 'learn', '複習' + (dueN() ? ' ' + dueN() : ''), /^#\/learn/]); else tb.push(['#/lens/T09', 'safety', '高警訊', /^#\/lens\/T09/]);
    }
    $('#bottomBar').innerHTML = tb.map(function (t) { return '<a href="' + t[0] + '"' + on(t[3]) + '>' + ic(t[1]) + esc(t[2]) + '</a>'; }).join('') + (isIt && feat('read') ? '<button type="button" id="btnSec">' + ic('list') + '目錄</button>' : '');
  }

  /* 首頁的全院品項條：寬度為 ATC 大類的品項數 */
  var HUE = { A: 174, B: 356, C: 338, D: 28, G: 300, H: 268, J: 136, L: 246, M: 46, N: 214, P: 92, R: 194, S: 62, V: 230 };
  var ATC1 = { A: '消化道與代謝', B: '血液與造血', C: '心血管', D: '皮膚', G: '泌尿生殖與性荷爾蒙', H: '全身性荷爾蒙', J: '全身性抗感染', L: '抗腫瘤與免疫調節', M: '肌肉骨骼', N: '神經系統', P: '抗寄生蟲', R: '呼吸系統', S: '感覺器官', V: '其他' };
  function atcStrip(live) {
    var n = {}; live.forEach(function (it) { if (it.atc) n[it.atc.charAt(0)] = (n[it.atc.charAt(0)] || 0) + 1; });
    return '<div class="strip" role="group" aria-label="依藥理大類">' + Object.keys(n).sort().map(function (k) { return '<a href="' + (feat('nav') ? '#/class/all/' : '#/map/') + k + '" style="--h:' + HUE[k] + '" title="' + esc(ATC1[k] + ' ' + n[k] + ' 項') + '" aria-label="' + esc(ATC1[k] + '，' + n[k] + ' 項') + '"><span>' + esc(ATC1[k]) + '<small>' + n[k] + '</small></span></a>'; }).join('') + '</div>';
  }

  /* ---------- 首頁 ---------- */
  function viewHome() {
    var recent = S.shared ? [] : S.recent;
    var ch = (S.boot.changes || []).filter(function (c) { return daysAgo(c.date) <= 30 && (c.type === '狀態' || c.type === '新增' || c.type === '移除' || RISK_LABELS.some(function (l) { return String(c.fields).indexOf(l) >= 0; })); });
    var stops = S.index.filter(function (it) { return it.status === '暫時缺藥'; });
    var sus = S.suspended;
    var lensKeys = Object.keys(LENSES).map(function (k) { return { k: k, n: S.index.filter(function (it) { return it.status !== '已停用' && LENSES[k].test(it); }).length }; });
    lensKeys.sort(function (a, b) { return (a.n < 20) - (b.n < 20); });
    var lensCards = lensKeys.map(function (x) {
      var L = LENSES[x.k];
      return '<a class="card" href="#/lens/' + x.k + '"><h3>' + esc(L.q) + '</h3><p>' + esc(L.name) + '｜' + (x.n < 20 ? '建置中，目前 ' + x.n + ' 項' : x.n + ' 項') + '</p></a>';
    }).join('');
    var placeCard = S.place ? '<p class="muted small">本班場域：<a href="#/dept/' + encodeURIComponent(S.place) + '">' + esc(S.place) + '</a>（<a href="#" id="clrPlace">取消</a>）</p>' : '';
var TP = [['腎', '腎功能', 'dose'], ['肝', '肝功能', 'dose'], ['懷孕', '懷孕', 'safety'], ['禁忌', '禁忌', 'safety'], ['儲存', '儲存', 'admin'], ['管灌', '磨粉與管灌', 'admin']];
    var ask = feat('ask'), due = dueN(), nav = feat('nav'), mapOn = feat('map') || nav, live = S.index.filter(isLive);
    var fav = S.fav.map(function (c) { return (S.byCode[norm(c)] || [])[0]; }).filter(Boolean), rec = recent.map(function (id) { return S.byId[id]; }).filter(Boolean).slice(0, 8);
    setMain(
      (ask ? '<section class="hero"><h1>查藥品</h1><button type="button" class="askbox" id="askBox">' + ic('search') + '<span>藥名、商品名、成分或院內代碼</span><kbd>Ctrl K</kbd></button>' +
        '<ul class="topics" aria-label="加在藥名後面的主題">' + TP.map(function (t) { return '<li><a class="s-' + t[2] + '" href="#" data-topic="' + t[0] + '">' + ic(t[2]) + esc(t[1]) + '</a></li>'; }).join('') + '</ul><p class="muted small">藥名後面加上主題，直接顯示該段原文，例如「xarelto 腎」。</p></section>'
        : '<h1 class="page">查藥品</h1><p class="muted">輸入藥名、商品名、成分或院內代碼。後面加上「腎」「儲存」「懷孕」「管灌」等字，會直接打開該段落，例如「xarelto 腎」。</p>') + placeCard +
      (sus.length ? '<div class="alertbox"><h3>暫停顯示中</h3><p>' + sus.map(function (s) { return esc(s.code + (s.section && s.section !== '全部' ? '（' + s.section + '）' : '') + (s.reason ? '：' + s.reason : '')); }).join('\n') + '</p></div>' : '') +
      (stops.length ? '<div class="alertbox warn"><h3>暫時缺藥</h3><ul class="plain">' + stops.map(function (it) { return '<li><a href="#/item/' + encodeURIComponent(it.id) + '">' + esc(it.name) + '</a>' + esc((it.notice ? '：' + it.notice : '') + (it.eta ? '（預計 ' + it.eta + '）' : '')) + replLinks(it.replaceBy, '，替代：') + '</li>'; }).join('') + '</ul></div>' : '') +
      (learnOn() ? '<div class="today"><p>' + (due ? '<strong>' + due + '</strong> 張卡片到期，每次最多 5 張' : '今天沒有到期的卡片') + '</p><a class="btn' + (due ? ' primary' : '') + '" href="#/learn' + (due ? '/go' : '') + '">' + (due ? '開始複習' : nav ? '看複習' : '看學習路徑') + '</a></div>' : '') +
      '<div class="two">' + (rec.length ? '<section><h2 class="sec">最近查過</h2><ul class="results">' + rec.map(function (it) { return itemRow(it); }).join('') + '</ul></section>' : '') +
      (fav.length ? '<section><h2 class="sec">我的常用藥</h2><ul class="results">' + fav.map(function (it) { return itemRow(it); }).join('') + '</ul></section>' : '') + '</div>' +
      (mapOn ? '<h2 class="sec">全院 ' + live.length + ' 個品項</h2>' + atcStrip(live) + '<p class="small">' + (nav ? '<a href="#/class/all">看藥品分類</a>' : '<a href="#/map">開啟藥品地圖</a>') + '</p>' : '') +
      '<h2 class="sec">常見問題</h2><div class="grid cards">' + lensCards + '</div>' +
      '<h2 class="sec">依科別或場域</h2><p><a class="btn" href="#/browse">選擇科別或工作場域</a></p>' +
      '<h2 class="sec">近 30 日重要異動</h2><p class="muted small">只列新增、移除、停用缺藥等狀態，以及用法用量、劑量調整、禁忌、禁忌併用、警語、高警訊的修正。</p>' + changesList(ch.slice(0, 20)) +
      '<p><a href="#/changes">看全部異動</a></p>'
    , '');
    var ab = $('#askBox'); if (ab) ab.onclick = function () { openPal(''); };
    $$('[data-topic]').forEach(function (x) { x.onclick = function (e) { e.preventDefault(); openPal(' ' + x.dataset.topic); var q = $('#pq'); if (q) q.setSelectionRange(0, 0); }; });
    $('#q').value = '';
    var cp = $('#clrPlace'); if (cp) cp.onclick = function (e) { e.preventDefault(); S.place = ''; try { sessionStorage.removeItem('di_place'); } catch (x) {} drawBottom(); viewHome(); };
  }

  function replLinks(codes, prefix) {
    if (!codes) return '';
    var a = String(codes).split(/[、,，\s]+/).filter(String).map(function (c) {
      var it = (S.byCode[norm(c)] || [])[0];
      return it ? '<a href="#/item/' + encodeURIComponent(it.id) + '">' + esc(it.name) + '（' + esc(c) + '）</a>' : esc(c);
    });
    return a.length ? esc(prefix || '') + a.join('、') : '';
  }

  function changesList(list) {
    if (!list.length) return '<p class="muted">沒有異動。</p>';
    return '<table class="t"><thead><tr><th>日期</th><th>品項</th><th>類型</th><th>內容</th></tr></thead><tbody>' + list.map(function (c) {
      var it = (S.byCode[norm(String(c.code).split('、')[0])] || [])[0];
      var name = it ? '<a href="#/item/' + encodeURIComponent(it.id) + '">' + esc(c.name || it.name) + '</a>' : esc(c.name || c.code);
      return '<tr><td>' + esc(c.date) + '</td><td>' + name + '<div class="muted small">' + esc(c.code) + '</div></td><td>' + esc(c.type) + '</td><td>' + esc(c.fields) + '</td></tr>';
    }).join('') + '</tbody></table>';
  }

  function daysAgo(d) { return (Date.now() - new Date(String(d).slice(0, 10) + 'T00:00:00+08:00').getTime()) / 86400000; }

  /* ---------- 搜尋結果 ---------- */
  function viewSearch(raw) {
    var p = parseQuery(raw);
    $('#q').value = raw;
    var r = search(p.q);
    var active = r.hits.filter(function (h) { return h.it.status !== '已停用'; });
    var stopped = r.hits.filter(function (h) { return h.it.status === '已停用'; });
    var lens = p.intent ? { field: p.intent.field, seg: p.intent.seg } : null;
    var intentNote = p.intent ? '<p class="notice">點選後直接打開「' + esc(F[p.intent.field] || p.intent.field) + '」段落</p>' : '';
    if (!r.hits.length && !r.fuzzy.length) return viewMiss(p.q);
    var PAGE = 50, shown = PAGE;
    var gs = feat('ask') && p.intent ? ansGroups(r.hits) : [];
    if (gs.length) intentNote = '<div id="ansBox"></div>';
    setMain('<h1 class="page">搜尋「' + esc(p.q) + '」</h1>' + intentNote + (r.note ? '<p class="notice">' + esc(r.note) + '。</p>' : '') + (r.cls ? '<p class="notice">「' + esc(p.q) + '」依藥理分類列出' + esc(r.cls[1]) + '；尚未分類的品項不會出現在這裡。</p>' : '') +
      '<p class="muted small">共 ' + active.length + ' 個使用中品項' + (stopped.length ? '、' + stopped.length + ' 個已停用' : '') + '。' + (active.length > 1 ? '請確認規格、劑型與代碼後再點選。' : '') + '</p>' +
      '<ul class="results" id="resList"></ul><p id="moreBox"></p>' +
      (r.fuzzy.length ? '<h2 class="sec">可能要找的藥（拼字相近，不代表相同）</h2><ul class="results">' + r.fuzzy.map(function (h) { return itemRow(h.it, '', lens); }).join('') + '</ul>' : '') +
      (stopped.length ? '<h2 class="sec">已停用品項（' + stopped.length + '）</h2><ul class="results">' + stopped.map(function (h) { return itemRow(h.it, p.q, lens, h.why); }).join('') + '</ul>' : '')
    , '搜尋');
    var draw = function () {
      $('#resList').innerHTML = active.slice(0, shown).map(function (h) { return itemRow(h.it, p.q, lens, h.why); }).join('');
      $('#moreBox').innerHTML = active.length > shown ? '<button class="btn" id="btnMore">再顯示 ' + Math.min(PAGE, active.length - shown) + ' 筆（共 ' + active.length + '）</button>' : '';
      var b = $('#btnMore'); if (b) b.onclick = function () { shown += PAGE; draw(); };
    };
    draw();
    if (gs.length) drawAns($('#ansBox'), gs, p.intent, '');
  }

  /* 查無結果：分辨主檔有此品項（建置中）、主檔也沒有、拼錯 */
  function viewMiss(q) {
    api('miss', { q: q }).catch(function () {});
    setMain('<h1 class="page">手冊中找不到「' + esc(q) + '」</h1><p class="loading">正在查院內藥品主檔…</p>', '查無結果');
    api('lookup', { q: q }).then(function (r) {
      var html = '<h1 class="page">手冊中找不到「' + esc(q) + '」</h1>';
      var inBook = r.hits.filter(function (h) { return h.id && S.byId[h.id]; }), notBuilt = r.hits.filter(function (h) { return !(h.id && S.byId[h.id]); });
      if (inBook.length) {
        html = '<h1 class="page">「' + esc(q) + '」在手冊中的名稱</h1><div class="field box"><h3>手冊有這個藥，名稱寫法不同</h3><ul class="plain">' + inBook.map(function (h) {
          return '<li><a href="#/item/' + encodeURIComponent(h.id) + '">' + esc(S.byId[h.id].name) + '</a> <span class="muted small">主檔名稱：' + esc(h.name) + '（' + esc(h.code) + '）</span></li>';
        }).join('') + '</ul></div>';
      }
      if (notBuilt.length) {
        html += '<div class="alertbox warn"><h3>院內藥品主檔有以下品項，手冊資料建置中</h3><ul class="plain">' + notBuilt.map(function (h) {
          return '<li><span class="code">' + esc(h.code) + '</span> ' + esc(h.name) + ' <button class="btn small" data-need="' + r.hits.indexOf(h) + '">我需要這個藥的資料</button></li>';
        }).join('') + '</ul><p class="small">建置前請先查仿單或洽藥師' + esc(contact()) + '。按「我需要」會讓藥劑科優先建置。</p></div>';
      }
      if (!r.hits.length) html += r.catalogSize ? '<p>院內藥品主檔也沒有符合「' + esc(q) + '」的品項。可能是院外藥品、已不再進用，或名稱拼法不同。</p>'
        : '<p>目前無法查詢院內藥品主檔，不能判斷院內是否有此藥。請洽藥師' + esc(contact()) + '。</p>';
      html += '<p><button class="btn" id="btnMissReport">回報缺少的藥品</button></p>';
      setMain(html, '查無結果');
      $$('[data-need]').forEach(function (b) {
        b.onclick = function () { var h = r.hits[Number(b.dataset.need)]; api('need', { code: h.code, name: h.name }).then(function () { b.disabled = true; b.textContent = '已通知藥劑科'; }).catch(function (e) { toast(errText(e)); }); };
      });
      $('#btnMissReport').onclick = function () { openReport({ codes: [''], name: q }, '院內品項', '找不到藥'); };
    }).catch(function (e) { setMain('<h1 class="page">手冊中找不到「' + esc(q) + '」</h1><p class="msg">' + esc(errText(e)) + '</p>', '查無結果'); });
  }

  /* ---------- 常見問題清單 ---------- */
  function viewLens(key, deptName) {
    var L = LENSES[key]; if (!L) return viewHome();
    var dept = deptName ? deptByName(deptName) : null;
    var list = S.index.filter(function (it) { return it.status !== '已停用' && !it.archived && L.test(it) && (!dept || deptMatch(dept, it)); });
    list.sort(function (a, b) { return a.name.localeCompare(b.name); });
    var target = L;
    setMain('<h1 class="page">' + esc(L.q) + (dept ? '｜' + esc(dept.name) : '') + '</h1><p class="muted">' + esc(L.name) + '。共 ' + list.length + ' 項' + (list.length < 20 ? '（建置中，其他品項尚未建立這段資料）' : '') + '，點選直接打開該段落。</p>' +
      '<input class="filterin" id="lensFilter" placeholder="在這個清單內篩選藥名或代碼">' +
      '<ul class="results" id="lensList">' + list.map(function (it) { return itemRow(it, '', lensTarget(target, it)); }).join('') + '</ul>', L.name);
    $('#lensFilter').oninput = function () {
      var q = norm(this.value);
      $('#lensList').innerHTML = list.filter(function (it) { return !q || it._n.indexOf(q) >= 0 || it.codes.some(function (c) { return norm(c).indexOf(q) >= 0; }); })
        .map(function (it) { return itemRow(it, q, lensTarget(target, it)); }).join('');
    };
  }
  function lensTarget(L, it) { return L.alt && !has(it, L.field) ? L.alt : L; }

  /* ---------- 科別與場域 ---------- */
  function deptByName(n) { return (S.boot.depts || []).filter(function (d) { return d.name === n; })[0]; }
  function hasRange(d) { return !!(feat('dept') && ((d.atc && d.atc.length) || (d.cond && d.cond.length))); }
  function condHit(c, it) { return c === '兒童劑量' ? !!it.flags.pedsDose : c === '高齡' ? !!it.flags.older : false; }
  /* 英文關鍵字比整詞（可有複數 s），中文關鍵字比包含；與後端 deptMatch_ 同規則 */
  function kwHit(k, hay) {
    if (/[\u4e00-\u9fff]/.test(k)) return hay.indexOf(k.toLowerCase()) >= 0;
    return new RegExp('(^|[^a-z0-9])' + k.toLowerCase().replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '(e?s)?($|[^a-z0-9])').test(hay);
  }
  function kwMatch(d, it) {
    if (!d.kw.length) return false;
    if (d.kw.indexOf('全部') >= 0) return true;
    var hay = (it.moa + ' ' + it.name).toLowerCase();
    return d.kw.some(function (k) { return kwHit(k, hay); });
  }
  function deptMatch(d, it) {
    if (!hasRange(d)) return kwMatch(d, it);
    if (!it.atc || (d.ex || []).some(function (p) { return it.atc.indexOf(p) === 0; })) return false;
    return d.atc.some(function (p) { return it.atc.indexOf(p) === 0; }) || (d.cond || []).some(function (c) { return condHit(c, it); });
  }
  function isLive(it) { return it.status !== '已停用' && !it.archived; }

  var ATC3 = { A01A: '口腔用藥', A02A: '制酸劑', A02B: '消化性潰瘍與胃食道逆流', A02X: '其他胃酸相關', A03A: '功能性腸胃用藥', A03B: '顛茄類', A03F: '促胃腸蠕動', A04A: '止吐', A05A: '膽道用藥', A05B: '肝臟用藥', A06A: '便祕用藥', A07A: '腸道抗感染', A07B: '腸道吸附劑', A07C: '口服電解質補充', A07D: '抑制腸蠕動止瀉', A07E: '腸道抗發炎', A07F: '止瀉益生菌', A07X: '其他止瀉', A08A: '減重', A09A: '消化酵素', A10A: '胰島素', A10B: '降血糖藥（非胰島素）', A11A: '綜合維生素（含礦物質）', A11C: '維生素 A、D', A11D: '維生素 B1', A11E: '維生素 B 群', A11G: '維生素 C', A11H: '其他維生素', A12A: '鈣', A12B: '鉀', A12C: '其他礦物質', A16A: '其他消化道與代謝用藥',
    B01A: '抗血栓', B02A: '抗纖維蛋白溶解', B02B: '維生素 K 與其他止血', B03A: '鐵劑', B03B: '維生素 B12 與葉酸', B03X: '其他貧血用藥', B05A: '血液製品與代用血漿', B05B: '靜脈輸液', B05C: '沖洗液', B05D: '腹膜透析液', B05X: '輸液添加劑', B05Z: '血液透析與過濾液', B06A: '其他血液用藥', C01A: '強心配醣體', C01B: '抗心律不整', C01C: '升壓與強心劑', C01D: '心絞痛用血管擴張劑', C01E: '其他心臟用藥', C02A: '中樞作用降壓藥', C02C: '甲型阻斷劑（降壓）', C02D: '小動脈平滑肌作用降壓藥', C02K: '其他降壓藥（含肺動脈高壓）', C03A: 'Thiazide 利尿劑', C03B: '類 thiazide 利尿劑', C03C: '環利尿劑', C03D: '保鉀利尿劑', C03X: '其他利尿劑', C04A: '周邊血管擴張劑', C05A: '痔瘡與肛裂局部用藥', C05B: '靜脈曲張與外用抗凝', C05C: '微血管穩定劑', C07A: '乙型阻斷劑', C08C: '鈣離子阻斷劑（血管選擇性）', C08D: '鈣離子阻斷劑（心臟作用）', C09A: 'ACE 抑制劑', C09B: 'ACE 抑制劑複方', C09C: 'ARB', C09D: 'ARB 複方', C10A: '降血脂', C10B: '降血脂複方',
    D01A: '外用抗黴菌', D01B: '全身性抗黴菌（皮膚用）', D02A: '潤膚與皮膚保護', D03A: '傷口癒合', D04A: '止癢', D05A: '外用乾癬用藥', D05B: '全身性乾癬用藥', D06A: '外用抗生素', D06B: '外用化療與抗病毒', D07A: '外用類固醇', D07C: '外用類固醇合併抗生素', D07X: '外用類固醇其他複方', D08A: '消毒劑', D09A: '含藥敷料', D10A: '外用痤瘡用藥', D10B: '口服痤瘡用藥', D11A: '其他皮膚用藥', G01A: '婦科抗感染', G02A: '子宮收縮劑', G02B: '局部避孕', G02C: '其他婦科用藥', G03A: '全身性荷爾蒙避孕', G03B: '雄性素', G03C: '雌激素', G03D: '黃體素', G03F: '黃體素與雌激素複方', G03G: '促排卵', G03H: '抗雄性素', G03X: '其他性荷爾蒙調節', G04B: '泌尿用藥', G04C: '攝護腺肥大',
    H01A: '腦下垂體前葉荷爾蒙', H01B: '腦下垂體後葉荷爾蒙', H01C: '下視丘荷爾蒙', H02A: '全身性類固醇', H03A: '甲狀腺素', H03B: '抗甲狀腺', H03C: '碘製劑', H04A: '升糖素', H05A: '副甲狀腺素與類似物', H05B: '抗副甲狀腺', J01A: '四環黴素類', J01B: '氯黴素類', J01C: '青黴素類', J01D: '其他 beta-lactam（頭孢菌素、碳青黴烯等）', J01E: '磺胺與 trimethoprim', J01F: '巨環類與林可醯胺', J01G: '胺基醣苷類', J01M: '喹諾酮類', J01X: '其他抗菌藥', J02A: '全身性抗黴菌', J04A: '抗結核', J04B: '抗痲瘋', J05A: '抗病毒', J06A: '免疫血清', J06B: '免疫球蛋白', J07A: '細菌疫苗', J07B: '病毒疫苗', J07C: '細菌與病毒混合疫苗',
    L01A: '烷化劑', L01B: '抗代謝', L01C: '植物鹼與其他天然物', L01D: '細胞毒性抗生素', L01E: '蛋白激酶抑制劑', L01F: '單株抗體與抗體藥物複合體', L01X: '其他抗腫瘤', L02A: '荷爾蒙', L02B: '荷爾蒙拮抗劑', L03A: '免疫促進', L04A: '免疫抑制', M01A: '非類固醇抗發炎', M01C: '特定抗風濕', M02A: '外用止痛', M03A: '周邊作用肌肉鬆弛（含神經肌肉阻斷）', M03B: '中樞作用肌肉鬆弛', M03C: '直接作用肌肉鬆弛', M04A: '痛風', M05B: '骨骼結構與礦化', M09A: '其他肌肉骨骼', N01A: '全身麻醉', N01B: '局部麻醉', N02A: '鴉片類', N02B: '其他止痛退燒', N02C: '偏頭痛', N03A: '抗癲癇', N04A: '抗膽鹼（帕金森）', N04B: '多巴胺類（帕金森）', N05A: '抗精神病', N05B: '抗焦慮', N05C: '安眠鎮靜', N06A: '抗憂鬱', N06B: '中樞興奮與腦代謝', N06C: '精神藥複方', N06D: '失智', N07A: '副交感神經作用', N07B: '成癮治療', N07C: '抗眩暈', N07X: '其他神經用藥',
    P01A: '抗阿米巴與原蟲', P01B: '抗瘧', P01C: '抗利什曼與錐蟲', P02B: '抗吸蟲', P02C: '抗線蟲', P02D: '抗條蟲', P03A: '疥瘡與蝨', R01A: '鼻用', R01B: '全身性鼻充血解除', R02A: '喉部用藥', R03A: '吸入乙型促效劑（含複方）', R03B: '其他吸入型阻塞性呼吸道用藥', R03C: '全身性乙型促效劑', R03D: '其他全身性阻塞性呼吸道用藥', R05C: '祛痰與化痰', R05D: '止咳', R05F: '止咳與祛痰複方', R05X: '其他感冒製劑', R06A: '抗組織胺', R07A: '其他呼吸用藥', S01A: '眼用抗感染', S01B: '眼用抗發炎', S01C: '眼用抗發炎合併抗感染', S01E: '青光眼與縮瞳', S01F: '散瞳', S01G: '眼用抗過敏', S01H: '眼用局部麻醉', S01J: '眼科診斷', S01K: '眼科手術輔助', S01L: '眼底血管疾病', S01X: '其他眼用', S02A: '耳用抗感染', S02B: '耳用類固醇', S02C: '耳用類固醇合併抗感染', S02D: '其他耳用', S03A: '眼耳用抗感染', V03A: '解毒與其他治療用', V04C: '診斷', V06D: '營養品', V07A: '其他非治療', V08A: 'X 光顯影劑', V08B: '鋇劑', V08C: 'MRI 顯影劑', V08D: '超音波顯影劑' };

  /* 途徑：控制台「途徑」欄 → 主表診療代碼 → 依品名判讀（畫面標示） */
  function routeOf(it) {
    if (it._rt) return it._rt;
    var r = '', src = '';
    if (it.rt) { r = it.rt; src = 'sheet'; }
    else if ({ I: 1, O: 1, E: 1 }[it.rtc]) { r = { I: '注射', O: '口服', E: '外用' }[it.rtc]; src = 'sheet'; }
    else {
      var n = it.name, a = it.atc || '';
      r = /inhal|\bpuffs?\b|nebul|respimat|turbuhaler|ellipta|handihaler|breezhaler|evohaler|aerosphere|吸入/i.test(n) ? '吸入'
        : /\binj|infusion/i.test(n) && /\boral\b/i.test(n) ? ''
        : /patch|transdermal|貼片/i.test(n) ? '貼片' : /vaginal|intrauterine|陰道/i.test(n) ? '陰道／子宮' : /supposit|\bsupp\b|enema/i.test(n) ? '直腸'
        : /cream|ointment|\boint|\bgel\b|jelly|\bfoam\b|lacquer|gingival|\bpaste\b|lotion|ophthalmic|\beye\b|\botic\b|\bear\b|nasal|spray|shampoo|topical|mouthwash|gargle|aqueous solution|外用/i.test(n) && !/oral spray|\btab|capsule/i.test(n) ? '外用'
        : /\binj|infusion|\bI\.?V\.?\b|\bS\.?C\.?\b|\bI\.?M\.?\b|vial|ampoule|\bamp\b|prefilled|\bpen\b|\bbag\b|注射|輸注/i.test(n) ? '注射'
        : /\btab|\bcaps?\b|capsule|syrup|suspension|\boral\b|granul|powder|sachet|lozenge|elixir|錠|膠囊|口服|糖漿/i.test(n) ? '口服'
        : /^(A10A|J07|J06|B05|L01F)/.test(a) || (/mg\/mL|units?\/mL|IU\/mL/i.test(n) && /^(L01|L03A|L04A|J01|H01|B01AB)/.test(a)) ? '注射' : '';
      src = 'name';
    }
    return (it._rt = { r: r, src: src });
  }
  function routeNote(list) { return list.some(function (o) { var x = routeOf(o); return x.r && x.src === 'name'; }) ? '途徑標示依品名判讀，請以品項規格為準。' : ''; }
  function routeChip(it) { var x = routeOf(it); return x.r ? '<span class="chip"' + (x.src === 'name' ? ' title="依品名判讀"' : '') + '>' + esc(x.r) + '</span>' : ''; }
  function isCombo(it) {
    var l5 = Number((it.atc || '').slice(5));
    if (l5 >= 50 && l5 < 80) return true;
    return /[A-Za-z)]\s*[\/／+]\s*[A-Za-z(]/.test(it.name.replace(/[（(][^）)]*[）)]/g, '').split(/\d/)[0]);
  }

  var ATC2 = { A01: '口腔', A02: '胃酸與潰瘍', A03: '腸胃機能', A04: '止吐', A05: '肝膽', A06: '便祕', A07: '止瀉與腸道', A08: '減重', A09: '消化酵素', A10: '糖尿病', A11: '維生素', A12: '礦物質', A16: '其他代謝', B01: '抗血栓', B02: '止血', B03: '貧血', B05: '輸液與營養', B06: '其他血液', C01: '心臟', C02: '降血壓（其他）', C03: '利尿', C04: '周邊血管', C05: '血管保護', C07: '乙型阻斷劑', C08: '鈣離子阻斷劑', C09: 'ACEI／ARB', C10: '降血脂', D01: '皮膚抗黴菌', D02: '皮膚保護', D03: '傷口', D04: '止癢', D05: '乾癬', D06: '皮膚抗感染', D07: '外用類固醇', D08: '消毒', D10: '痤瘡', D11: '其他皮膚', G01: '婦科抗感染', G02: '其他婦科', G03: '性荷爾蒙', G04: '泌尿', H01: '腦下垂體荷爾蒙', H02: '全身性類固醇', H03: '甲狀腺', H04: '升糖素', H05: '鈣平衡', J01: '抗生素', J02: '全身性抗黴菌', J04: '抗結核', J05: '抗病毒', J06: '免疫球蛋白', J07: '疫苗', L01: '抗腫瘤', L02: '荷爾蒙治療', L03: '免疫促進', L04: '免疫抑制', M01: '抗發炎', M02: '外用止痛', M03: '肌肉鬆弛', M04: '痛風', M05: '骨骼', M09: '其他肌肉骨骼', N01: '麻醉', N02: '止痛', N03: '抗癲癇', N04: '帕金森', N05: '精神安定與安眠', N06: '抗憂鬱與認知', N07: '其他神經', P01: '抗原蟲', P02: '驅蟲', P03: '疥瘡與蝨', R01: '鼻用', R02: '喉部', R03: '氣喘與 COPD', R05: '咳嗽與祛痰', R06: '抗組織胺', R07: '其他呼吸', S01: '眼用', S02: '耳用', S03: '眼耳用', V03: '解毒與其他', V04: '診斷', V06: '營養品', V07: '其他非治療', V08: '顯影劑' };

  function viewBrowse() {
    var depts = S.boot.depts || [];
    var places = depts.filter(function (d) { return d.type === '場域'; });
    var groups = {};
    depts.filter(function (d) { return d.type === '科別'; }).forEach(function (d) { (groups[d.group] = groups[d.group] || []).push(d); });
    var mine = S.boot.user.profile && S.boot.user.profile.unit;
    setMain('<h1 class="page">' + (feat('nav') ? '選擇科別或場域' : '依常見問題、科別或場域') + '</h1>' + (feat('nav') && !myUnit() ? '<p class="notice">還沒有設定單位。點一個科別或場域查看；要固定成「本單位」，請到「我的」填寫單位。</p>' : '') +
      '<p class="muted">入口只調整排序與捷徑，不是該科的用藥清單或用藥建議；任何科別都查得到全院品項。</p>' +
      '<h2 class="sec">工作場域</h2><div class="grid cards">' + places.map(deptCard).join('') + '</div>' +
      Object.keys(groups).map(function (g) { return '<h2 class="sec">' + esc(g) + '</h2><div class="grid cards">' + groups[g].map(deptCard).join('') + '</div>'; }).join('') +
      '<h2 class="sec">常見問題</h2><div class="grid cards">' + Object.keys(LENSES).map(function (k) { return '<a class="card" href="#/lens/' + k + '"><h3>' + esc(LENSES[k].q) + '</h3><p>' + esc(LENSES[k].name) + '</p></a>'; }).join('') + '</div>'
    , '科別與場域');
    function deptCard(d) {
      return '<a class="card" href="#/dept/' + encodeURIComponent(d.name) + '"><h3>' + esc(d.name) + (mine && mine === d.name ? '（我的單位）' : '') + (S.place === d.name ? '（本班）' : '') + '</h3><p>' + d.lenses.map(function (l) { return LENSES[l] ? LENSES[l].name : l; }).join('、') + '</p></a>';
    }
  }

  /* 科別品項清單：科別頁（整併前）與藥品分類頁共用，兩處數量必然相同 */
  function deptData(d) {
    var ranged = hasRange(d), all = S.index.filter(isLive), byN = function (a, b) { return a.name.localeCompare(b.name); };
    var noAtc = ranged ? all.filter(function (it) { return !it.atc; }) : [], kwAll = d.kw.indexOf('全部') >= 0, fs = SEC_BY_NAME[d.first];
    return { ranged: ranged, all: all, noAtc: noAtc, kwAll: kwAll, list: all.filter(function (it) { return deptMatch(d, it); }).sort(byN), maybe: (kwAll ? noAtc.slice() : noAtc.filter(function (it) { return kwMatch(d, it); })).sort(byN), lens: fs ? { field: fs.fields[0], seg: '' } : null };
  }
  function deptListHtml(d, D) {
    var ranged = D.ranged, kwAll = D.kwAll, list = D.list, maybe = D.maybe;
    return '<h2 class="sec">' + (ranged ? '依藥理分類' : kwAll ? '全院品項' : d.kw.length ? '相關藥理分類品項' : '本單位未設品項範圍') + (ranged || d.kw.length ? '<span class="muted small">｜' + list.length + ' 個品項</span>' : '') + '</h2>' +
      '<p class="muted small">本清單只含手冊已建置的品項；找不到請用上方搜尋，或 <button type="button" class="btn small" id="btnDeptNeed">回報建檔需求</button></p>' +
      (list.length ? '<input class="filterin" id="deptFilter" placeholder="在這個清單內篩選藥名或代碼" aria-label="在這個清單內篩選">' : '') +
      '<div id="deptGroups"></div><ul class="results" id="deptList"></ul><p id="deptMore"></p>' +
      (maybe.length ? '<details class="atcg" id="deptNoAtc"><summary>另有 ' + maybe.length + ' 項尚未分類，可能屬於本科</summary><p class="muted small">' + (kwAll ? '列出全院所有尚未分類的品項。' : '依作用欄或品名的關鍵字列出，可能多列或漏列。') + '補上分類後會自動歸入上方。</p><ul class="results">' + maybe.map(function (it) { return itemRow(it, '', D.lens); }).join('') + '</ul></details>'
        : D.noAtc.length ? '<p class="muted small">全院另有 ' + D.noAtc.length + ' 項尚未分類，不會出現在本頁；可用搜尋查到。</p>' : '');
  }
  /* deco(分類碼, 品項) 可在分群標題後加上占比、群內加上按鈕 */
  function deptListWire(d, D, deco) {
    var shown = 100, list = D.list, lens = D.lens;
    /* 分群到 ATC 第 4 碼；順序依〈科別與場域〉填寫的前綴順序 */
    var pos = function (k) { for (var i = 0; i < d.atc.length; i++) if (k.indexOf(d.atc[i].slice(0, 4)) === 0) return i; return 999; };
    var draw = function (q) {
      if (D.ranged && !q) {
        var g = {}; list.forEach(function (it) { var k = it.atc.slice(0, 4); (g[k] = g[k] || []).push(it); });
        $('#deptGroups').innerHTML = Object.keys(g).sort(function (x, y) { return pos(x) - pos(y) || (x < y ? -1 : 1); }).map(function (k) {
          var x = deco ? deco(k, g[k]) : {};
          return '<details class="atcg" data-g="' + k + '"><summary>' + grpTitle(k, g[k].length) + (x.head || '') + '</summary>' + (x.body || '') + cmpLinks5(g[k]) + '<ul class="results">' + g[k].map(function (it) { return itemRow(it, '', lens); }).join('') + '</ul></details>';
        }).join('');
        $('#deptList').innerHTML = ''; $('#deptMore').innerHTML = ''; return;
      }
      $('#deptGroups').innerHTML = '';
      var l = list.filter(function (it) { return !q || it._n.indexOf(q) >= 0 || it.codes.some(function (c) { return norm(c).indexOf(q) >= 0; }); });
      $('#deptList').innerHTML = l.slice(0, shown).map(function (it) { return itemRow(it, q, lens); }).join('');
      $('#deptMore').innerHTML = l.length > shown ? '<button class="btn" id="btnDeptMore">再顯示 100 筆（共 ' + l.length + '）</button>' : '';
      var b = $('#btnDeptMore'); if (b) b.onclick = function () { shown += 100; draw(q); };
    };
    draw('');
    var df = $('#deptFilter'); if (df) df.oninput = function () { shown = 100; draw(norm(this.value)); };
    $('#btnDeptNeed').onclick = function () { openReport({ codes: [''], name: d.name + '｜找不到的品項' }, '院內品項', '找不到藥'); };
  }

  function viewDept(name) {
    var d = deptByName(name); if (!d) return viewBrowse();
    if (d.type === '科別') S.cmpDept = d.name;
    var D = deptData(d), list = D.list, all = D.all, nav = feat('nav'), mine = nav && myUnit() === d.name;
    var pins = (d.pin || []).map(function (c) { return (S.byCode[norm(c)] || [])[0]; }).filter(Boolean);
    var top = ((S.boot.unitTop || {})[d.name] || []).map(function (id) { return S.byId[id]; }).filter(Boolean);
    var lensChips = d.lenses.filter(function (k) { return LENSES[k]; }).map(function (k) {
      var n = list.filter(function (it) { return LENSES[k].test(it); }).length;
      return '<a class="card" href="#/lens/' + k + '/' + encodeURIComponent(d.name) + '"><h3>' + esc(LENSES[k].q) + '</h3><p>' + esc(LENSES[k].name) + '｜' + n + ' 項</p></a>';
    }).join('');
    var custom = feat('cmp') ? cmpCustom().map(function (g) { return { g: g, l: all.filter(function (o) { return cmpMember(g, o); }) }; }).filter(function (x) {
      if (x.l.length < 2) return false;
      return x.g.depts && x.g.depts.length ? x.g.depts.indexOf(d.name) >= 0 : D.ranged && x.l.every(function (o) { return deptMatch(d, o); });
    }) : [];
    setMain('<h1 class="page">' + (mine ? '本單位｜' : '') + esc(d.name) + '</h1>' +
      '<p class="muted small">' + (nav ? '這個單位常問的問題與常查的藥；不是用藥清單或用藥建議。' : '本頁為查詢捷徑，不是本科用藥清單或用藥建議。') + '</p>' +
      (nav || d.type === '場域' ? '<p class="linkrow">' + (nav ? '<a class="btn small" href="#/browse">改看其他科別或場域</a>' : '') + (d.type === '場域' ? '<button class="btn small" id="btnPlace">' + (S.place === d.name ? '已設為本班場域' : '設為本班場域') + '</button>' : '') + '</p>' : '') +
      (/草案|待確認/.test(d.state || '') ? '<p class="notice" >範圍尚待本科確認。</p>' : '') +
      '<div class="grid cards">' + lensChips + '</div>' +
      (nav && (D.ranged || d.kw.length) ? '<p class="linkrow mt"><a class="btn primary" href="' + classHref(d.name) + '">看' + (mine ? '本單位' : esc(d.name)) + '的藥品分類（' + list.length + ' 個品項）</a></p>' : '') +
      (pins.length ? '<h2 class="sec">本單位置頂</h2><ul class="results">' + pins.map(function (it) { return itemRow(it, '', D.lens); }).join('') + '</ul>' : '') +
      (top.length ? '<h2 class="sec">本單位最常查的 ' + top.length + ' 項（近 90 日）</h2><ul class="results">' + top.map(function (it) { return itemRow(it, '', D.lens); }).join('') + '</ul>' : '<p class="muted small">本單位查詢累積達 30 次後，這裡會列出最常查的品項。</p>') +
      (custom.length ? '<h2 class="sec">藥師指定的比較群組</h2>' + custom.map(function (x) {
        return '<details class="atcg"><summary>' + esc(x.g.name) + '<span class="muted small">｜' + x.l.length + ' 個品項</span> <span class="chip">' + esc(x.g.type) + '</span></summary>' + (x.g.note ? '<div class="simraw"><div class="cksrc">比較重點（藥師撰寫）</div><div class="ckbody">' + codeTx(x.g.note, 'similar') + '</div></div>' : '') + cmpGo5(x.l) + cmpRows(x.l) + '</details>';
      }).join('') : '') +
      (nav ? '<div id="unitBox"></div>' : deptListHtml(d, D)), d.name);
    if (nav) { if (feat('map') && (S.boot.user.isAdmin || ((S.boot.user.profile || {}).unit === d.name))) mod('explore', 'unitBox', [d.name], true); }
    else deptListWire(d, D);
    var bp = $('#btnPlace');
    if (bp) bp.onclick = function () { S.place = d.name; try { sessionStorage.setItem('di_place', d.name); } catch (e) {} drawBottom(); bp.textContent = '已設為本班場域'; toast('本次登入期間以「' + d.name + '」為本班場域'); };
  }

  /* 一群有 2–4 個成分時直接開比較（每個成分先取一個規格）；超過就請使用者自己勾 */
  function cmpReps(l) {
    var by = {}, order = [], rt = {};
    l.forEach(function (o) { var r = routeOf(o).r; if (r) rt[r] = (rt[r] || 0) + 1; });
    var main = Object.keys(rt).sort(function (a, b) { return rt[b] - rt[a]; })[0];
    l.filter(function (o) { return cmpOk(o) && o.status !== '待上架'; }).forEach(function (o) { var k = o.atc || o.ingKey || o.id; if (!by[k]) { by[k] = []; order.push(k); } by[k].push(o); });
    return order.map(function (k) { return by[k].filter(function (o) { return routeOf(o).r === main; })[0] || by[k][0]; });
  }
  /* 按鈕與標題用的成分名：取自品名，複方以／相連 */
  function ingLabel(o) {
    var a = []; String(o.name).replace(/[（(].*?[）)]/g, ' ').split(/[\/／+＋,，、&]|\sand\s|\swith\s/i).forEach(function (p) {
      var w = nmWords(p.split(/(?:^|\s)\d/)[0]), i = w.findIndex(function (x) { return NM_FORM.test(x) || /(coated|release|acting|dried|filled)$/.test(x) || /^(f|c|sod|hbr|br|h2o)$/.test(x); });
      if (i >= 0) w = w.slice(0, i); while (w.length > 1 && NM_SALT.test(w[w.length - 1])) w.pop();
      if (w.length && w.join('').length > 2 && a.indexOf(w.join(' ')) < 0) a.push(w.join(' '));
    });
    return a.slice(0, 3).join('／') + (a.length > 3 ? ' 等複方' : '') || o.name.split(/\s\d/)[0].slice(0, 30);
  }
  function cmpMax() { return feat('nav') ? MU_MAX : CMP_MAX; }
  /* 分群標題：先寫名稱，再寫數量，分類碼放最後 */
  function grpTitle(k, n) { return esc(ATC3[k] || ATC2[k.slice(0, 3)] || '其他') + '<span class="muted small">｜' + n + ' 個品項</span><span class="gcode" title="藥理分類碼">' + esc(k) + '</span>'; }
  function cmpGo5(l) {
    if (!feat('cmp')) return '';
    var r = cmpReps(l);
    if (r.length < 2) return '';
    var nm2 = r.map(ingLabel), cnt = {}; nm2.forEach(function (x) { cnt[x] = (cnt[x] || 0) + 1; });
    nm2 = nm2.map(function (x, i) { return cnt[x] > 1 ? x + '（' + (routeOf(r[i]).r || r[i].codes[0]) + '）' : x; });
    if (r.length > CMP_MAX) return '<details class="gpick"><summary>從 ' + r.length + ' 個成分挑選比較：' + esc(nm2.slice(0, 3).join('、')) + ' 等</summary><div class="ckgrid">' + r.map(function (o, i) { return '<label class="check"><input type="checkbox" value="' + esc(o.id) + '"> ' + esc(nm2[i]) + '</label>'; }).join('') + '</div><p class="linkrow"><button type="button" class="btn small primary" data-gpgo disabled>請勾選 2 至 ' + cmpMax() + ' 個</button></p></details>';
    return '<p class="linkrow"><a class="btn small cmpname" href="' + cmpHref(r.map(function (o) { return o.id; })) + '">' + ic('cmp') + '<span>比較 ' + esc(nm2.join('、')) + '</span></a></p>';
  }
  function cmpLinks5(l) {
    if (!feat('cmp')) return '';
    var g = {}; l.forEach(function (o) { var k = o.atc.slice(0, 5); (g[k] = g[k] || []).push(o); });
    var ks = Object.keys(g).sort();
    var h = ks.filter(function (k) { return !/^(B05|V)/.test(k) && !isMixed(k); }).map(function (k) { return cmpGo5(g[k]); }).join('');
    return h ? h + (l.length > ks.length ? '<p class="muted small">同成分有多個規格時，先帶入其中一個；到比較畫面可以移除再換。</p>' : '') : '';
  }

  /* ---------- 異動公告、常用藥、我的回報 ---------- */
  function viewChanges(page) {
    setMain('<h1 class="page">異動公告（近 30 日）</h1><div class="loading" role="status"><span class="sr">載入中</span><i class="skel"></i><i class="skel"></i><i class="skel"></i></div>', '異動公告');
    api('changes_page', { page: page || 1 }).then(function (r) {
      if (!/^#\/changes/.test(location.hash)) return;
      var nav = r.pages > 1 ? '<div class="actions"><button type="button" class="btn small" id="chPrev"' + (r.page <= 1 ? ' disabled' : '') + '>上一頁</button><span class="muted small">第 ' + r.page + '／' + r.pages + ' 頁</span><button type="button" class="btn small" id="chNext"' + (r.page >= r.pages ? ' disabled' : '') + '>下一頁</button></div>' : '';
      setMain('<h1 class="page">異動公告（近 30 日）</h1><p class="muted small">共 ' + r.total + ' 筆，新的在前。</p>' + nav + changesList(r.rows) + nav, '異動公告');
      $$('#chPrev').forEach(function (b) { b.onclick = function () { viewChanges(r.page - 1); window.scrollTo(0, 0); }; });
      $$('#chNext').forEach(function (b) { b.onclick = function () { viewChanges(r.page + 1); window.scrollTo(0, 0); }; });
    }).catch(function (e) { setMain('<h1 class="page">異動公告（近 30 日）</h1><p class="msg">' + esc(errText(e)) + '，以下為裝置內最近 300 筆。</p>' + changesList(S.boot.changes || []), '異動公告'); });
  }

  function viewFav() {
    var list = S.fav.map(function (c) { return (S.byCode[norm(c)] || [])[0]; }).filter(Boolean);
    setMain('<h1 class="page">我的常用藥</h1>' + (S.shared ? '<p class="muted">共用電腦不保存常用藥。</p>' : '') +
      (list.length ? '<ul class="results">' + list.map(function (it) { return itemRow(it); }).join('') + '</ul>' : '<p class="muted">在藥品頁按「☆ 加入常用」即可加到這裡，換裝置登入也看得到。</p>'), '常用藥');
  }

  function viewMe() {
    var p = S.boot.user.profile || {};
    setMain('<h1 class="page">我的</h1><section><h2 class="sec">我的資料</h2><dl class="me"><dt>姓名</dt><dd>' + esc(p.name || '未填') + '</dd><dt>職類</dt><dd>' + esc(p.role || '未填') + '</dd><dt>單位</dt><dd>' + esc(p.unit || '未填') + '</dd><dt>帳號</dt><dd>' + esc(S.boot.user.email) + '</dd></dl><p class="linkrow"><button type="button" class="btn" id="meEdit">修改資料</button><button type="button" class="btn" id="meOut">登出</button></p></section><section><h2 class="sec">我的回報</h2><div id="meRep"><p class="loading">載入中…</p></div></section>', '我的');
    $('#meEdit').onclick = function () { openProfile(false); }; $('#meOut').onclick = function () { logout('已登出。'); };
    api('my_reports').then(function (r) { var b = $('#meRep'); if (b) b.innerHTML = repTable(r.reports); }).catch(function (e) { var b = $('#meRep'); if (b) b.innerHTML = '<p class="msg">' + esc(errText(e)) + '</p>'; });
  }
  function repTable(l) {
    return l.length ? '<table class="t"><thead><tr><th>案件</th><th>品項與內容</th><th>處理情形</th></tr></thead><tbody>' + l.map(function (x) {
      return '<tr><td>' + esc(x.id) + '<div class="muted small">' + esc(x.time) + '</div></td><td>' + esc(x.name || x.code) + '<div class="muted small">' + esc((x.section ? '【' + x.section + '】' : '') + x.text) + '</div></td><td><span class="chip' + (x.status === '已處理' ? ' ok' : '') + '">' + esc(x.status) + '</span>' + (x.reply ? '<div class="small">' + esc(x.reply) + '</div>' : '') + '</td></tr>';
    }).join('') + '</tbody></table>' : '<p class="muted">還沒有回報。</p>';
  }
  function viewMyReports() {
    setMain('<h1 class="page">我的回報</h1><div class="loading" role="status"><span class="sr">載入中</span><i class="skel"></i><i class="skel"></i><i class="skel"></i></div>', '我的回報');
    api('my_reports').then(function (r) {
      setMain('<h1 class="page">我的回報</h1>' + repTable(r.reports), '我的回報');
    }).catch(function (e) { setMain('<h1 class="page">我的回報</h1><p class="msg">' + esc(errText(e)) + '</p>', '我的回報'); });
  }

  /* ---------- 藥師：資料完整度與檢查提醒 ---------- */
  function viewChecks() {
    setMain('<h1 class="page">資料完整度</h1><div class="loading" role="status"><span class="sr">載入中</span><i class="skel"></i><i class="skel"></i><i class="skel"></i></div>', '資料完整度');
    api('checks').then(function (t) {
      var cv = t.coverage, onlyHi = false;
      var draw = function () {
        var w = cv.worst.filter(function (x) { return !onlyHi || x.hi; });
        $('#worst').innerHTML = w.map(function (x) { return '<tr><td><a href="#/item/' + encodeURIComponent(x.id) + '">' + esc(x.name) + '</a>' + (x.hi ? ' <span class="chip hi">高警訊</span>' : '') + '<div class="muted small">' + esc(x.code) + '</div></td><td>' + x.n + '／9</td><td>' + esc(x.miss.join('、')) + '</td></tr>'; }).join('');
      };
      setMain('<h1 class="page">資料完整度</h1><p class="muted">核心 9 欄：適應症、用法用量、劑量調整、禁忌、禁忌併用、警語、副作用、懷孕說明、醫護用藥須知。發現錯誤請在藥品頁按「回報疑義」。</p>' +
        '<p>使用中 ' + cv.total + ' 項；9 欄全建 ' + cv.full + ' 項；只建 4 欄以下 ' + cv.low + ' 項。</p>' +
        '<table class="t"><tbody>' + CORE.map(function (k) { var n = cv.byField[k] || 0; return '<tr><td>' + esc(F[k]) + '</td><td>' + n + '／' + cv.total + '（' + Math.round(100 * n / Math.max(cv.total, 1)) + '%）</td></tr>'; }).join('') + '</tbody></table>' +
        '<h2 class="sec">缺最多欄的品項（前 150）</h2><label class="check"><input type="checkbox" id="onlyHi"> 只看高警訊</label><table class="t"><thead><tr><th>品項</th><th>已建</th><th>缺</th></tr></thead><tbody id="worst"></tbody></table>' +
        '<h2 class="sec">資料檢查提醒（' + t.checks.length + '）</h2>' + checksBlock(t.checks), '資料完整度');
      draw();
      $('#onlyHi').onchange = function () { onlyHi = this.checked; draw(); };
    }).catch(function (e) { setMain('<h1 class="page">資料完整度</h1><p class="msg">' + esc(errText(e)) + '</p>', '資料完整度'); });
  }
  function checksBlock(checks) {
    var by = {}; checks.forEach(function (c) { (by[c.check] = by[c.check] || []).push(c); });
    return Object.keys(by).sort().map(function (c) {
      return '<details><summary>' + esc(c + ' ' + (CHECK_TEXT[c] || '')) + '（' + by[c].length + '）</summary><table class="t"><tbody>' + by[c].map(function (x) {
        return '<tr><td><a href="#/item/' + encodeURIComponent(x.id) + '">' + esc(x.name) + '</a><div class="muted small">' + esc(x.code) + '</div></td><td>' + esc(x.msg) + (x.key && S.boot.user.isAdmin ? ' <button class="btn small" data-split="' + esc(x.key) + '">分開顯示</button>' : '') + '</td></tr>';
      }).join('') + '</tbody></table></details>';
    }).join('');
  }

  /* =========================================================
   * 藥品頁
   * ========================================================= */
  function viewItem(id, field, seg, ver) {
    var it = S.byId[id];
    if (!it) { setMain('<h1 class="page">找不到這個品項</h1><p>可能已移除或代碼已變更，請重新搜尋。</p>', ''); return; }
    var body = S.items[id];
    if (!body) {
      if (!S._keep) setMain('<div class="loading" role="status"><span class="sr">載入中</span><i class="skel"></i><i class="skel"></i><i class="skel"></i></div>', it.name);
      api('item', { id: id }).then(function (r) { S.items[id] = r.item; viewItem(id, field, seg, ver); })
        .catch(function (e) { setMain('<h1 class="page">' + esc(it.name) + '</h1><p class="msg">' + esc(errText(e)) + '</p>', it.name); });
      return;
    }
    if (!S._keep) { remember(id); track(it.codes[0], field || 'open'); }
    var f = body.f || {};
    var susAll = isSuspended(it, '全部');
    var held = body.held === '待上架';
    var order = secOrder(), rd = feat('read');
    var secs = order.map(function (sid) { return SECTIONS.filter(function (s) { return s.id === sid; })[0]; });
    var warnTop = it.warn.filter(function (w) { return ['C3', 'C4', 'C5', 'C9'].indexOf(w.c) >= 0; });
    var nCore = CORE.filter(function (k) { return f[k]; }).length;
    var isFav = S.fav.indexOf(it.codes[0]) >= 0;
    var replacedBy = it.replaceBy ? replLinks(it.replaceBy) : '';
    var replacing = S.index.filter(function (o) { return o.replaces && it.codes.some(function (c) { return String(o.replaces).split(/[、,，\s]+/).indexOf(c) >= 0; }); });

    var html = '<article class="item">' +
      '<div class="fp"><h1>' + esc(it.name) + '</h1>' +
      (it.aliases.length || cnText(it) ? '<div class="aliases">也稱：' + esc([cnText(it)].concat(it.aliases).filter(String).join('、')) + '</div>' : '') +
      '<div class="row">' + codeChips(it) + (rd ? routeChip(it) : '') + badges(it, false) + (rd && !susAll && !held && f.preg ? '<span class="chip">懷孕分級 ' + esc(String(f.preg).split('\n')[0].slice(0, 40)) + '</span>' : '') +
      '<span class="muted small">本頁更新於 ' + esc(it.updated || '') + '｜核心 9 欄已建 ' + nCore + ' 欄</span>' +
      (S.shared ? '' : '<button type="button" class="btn small" id="btnFav" aria-pressed="' + isFav + '">' + (isFav ? '★ 已在常用' : '☆ 加入常用') + '</button>') + cmpBtn(it) + '</div>' + insertLinks(it) +
      (it.orphan && !it.orphanDone ? '<div class="alertbox warn"><h3>來源已移除，待確認</h3><p>此品項已從手冊來源表移除（' + esc(it.orphan) + '），以下為移除前的最後內容。使用前請洽藥師確認。' + esc(contact()) + '</p></div>' : '') +
      (it.status === '暫時缺藥' || it.status === '已停用' || it.pendingStop ? '<div class="alertbox warn"><h3>' + esc(it.pendingStop && it.status !== '已停用' ? '預定 ' + it.pendingStop + ' 停用' : it.status) + '</h3><p>' + esc([it.notice, it.eta ? '預計恢復：' + it.eta : '', it.stopDate && it.status === '已停用' ? '停用日：' + it.stopDate : ''].filter(String).join('\n') || '請洽藥劑科') + '</p>' + (replacedBy ? '<p>院內改用／替代品項：' + replacedBy + '</p><p class="small">若手上仍是本品項的包裝，請先核對廠牌與規格；本頁內容只適用本品項。</p>' : '') + '</div>' : '') +
      (feat('cmp') && (it.status === '暫時缺藥' || it.status === '已停用') ? '<p class="linkrow"><a class="btn small" href="#sec-items" data-jump="items">看同類品項</a></p>' : '') +
      (replacing.length ? '<div class="notice">本品項已由 ' + replacing.map(function (o) { return '<a href="#/item/' + encodeURIComponent(o.id) + '">' + esc(o.name) + '</a>'; }).join('、') + ' 接續。</div>' : '') +
      (it.replaces ? '<div class="notice">本品項取代 ' + replLinks(it.replaces) + (it.swapOk ? '' : '（換廠後的產品資訊待確認）') + '。新舊並存期間，請依手上包裝開啟對應品項。</div>' : '') +
      (held ? '<div class="alertbox"><h3>待上架</h3><p>此品項尚未開始使用，暫不提供用法等臨床內容。' + esc(contact()) + '</p></div>' : '') +
      (susAll ? '<div class="alertbox"><h3>此品項暫停顯示</h3><p>內容正在確認，暫不提供；請洽藥師。' + esc(contact()) + '</p></div>' : '') +
      (!susAll && !held && f.warn ? '<div class="alertbox boxed"><h3>警語</h3><p>' + codeTx(f.warn, 'warn', it.id) + '</p></div>' : '') +
      (warnTop.length ? '<div class="alertbox warn"><h3>資料提醒</h3><p>' + warnTop.map(function (w) { return esc(w.m); }).join('\n') + '</p></div>' : '') +
      '</div>';

    if (!susAll && !held) {
      html += (rd ? viewSwitch() : '') + roleBar(it);
      html += '<nav class="secnav" aria-label="資訊區">' + secs.map(function (s, i) { return '<a href="#sec-' + s.id + '" data-sec="' + s.id + '"' + (i === 0 ? ' class="on s-' + s.id + '"' : ' class="s-' + s.id + '"') + '>' + ic(s.id) + esc(s.name) + '</a>'; }).join('') + '</nav>';
      secs.forEach(function (s) { html += renderSection(it, body, s); });
    }
    html += '</article>';
    if (rd && !susAll && !held) html = '<div class="itemgrid g">' + html + '<aside class="smap" aria-label="本頁目錄">' + secMap(it, body) + '</aside></div>';
    setMain(html, it.name);
    wireItem(it, body); wireRead(it, body);

    if (field && !S._keep) {
      var el = $('#fld-' + field);
      if (el) {
        el.classList.add('target');
        if (!S._ansSkip) { var ckS = ckOf(field, seg); if (seenSeg(it, ckS)) askAdd(el, it, ckS); }
        if (seg) { var btn = $$('.segs button', el).filter(function (b) { return b.dataset.seg.toLowerCase().indexOf(seg.toLowerCase()) >= 0; })[0]; if (btn) btn.click(); }
        if (ver && body.fu && body.fu[field] && body.fu[field] > ver) {
          el.insertAdjacentHTML('afterbegin', '<div class="notice">你收到的是 ' + esc(ver) + ' 的連結；此段已於 ' + esc(body.fu[field]) + ' 修正，以下為目前內容。</div>');
        }
        setTimeout(function () { el.scrollIntoView({ block: 'start' }); }, 30);
      } else {
        var secId = FIELD_SEC[field];
        var sec = secId && $('#sec-' + secId);
        if (sec) setTimeout(function () { sec.scrollIntoView({ block: 'start' }); }, 30);
        toast(isSuspended(it, (SECTIONS.filter(function (s) { return s.id === secId; })[0] || {}).name) ? '這一段目前暫停顯示' : '此品項的「' + (F[field] || field) + '」尚未建置');
      }
    }
  }

  /* 食藥署藥品仿單查詢平台：以許可證字號直接開啟，按鈕上顯示字號供核對 */
  /* ---------- ⓘ 外部資料庫：只產生網址，不讀取也不存內容 ---------- */
  function loadX() {
    if (!feat('xdb')) { S.x = null; return Promise.resolve(); }
    return api('xlinks').then(function (r) { S.x = r.off ? null : r; }).catch(function () { S.x = null; });
  }
  function xRow(it) {
    var n = it.name.toLowerCase(), hit = null;
    (S.x.rows || []).some(function (r) { if (it.codes.indexOf(r[0]) >= 0 && (!r[1] || n.indexOf(r[1]) >= 0)) { hit = r; return true; } return false; });
    if (!hit && it.atc) S.x.rows.some(function (r) { if (r[0] === it.atc && (!r[1] || n.indexOf(r[1]) >= 0)) { hit = r; return true; } return false; });
    return hit;
  }
  function xTerm(it, row) {
    if (row && row[2]) return row[2];
    var k = String(it.ingKey || '').replace(/[／\/+]/g, ' ').replace(/\s+/g, ' ').trim();
    return /[a-z]{3}/i.test(k) ? k : '';
  }
  function xEntries(it, field) {
    if (!S.x) return [];
    var row = xRow(it), q = xTerm(it, row), out = [], inj = FORMS[2][1].test(it.name), oral = /\btab|\bcap|錠|膠囊|syrup|solution|suspension|granul|powder|gra?\.|糖漿|口服/i.test(it.name) && !inj;
    var fill = function (t, o) { return t.replace(/\{(\w+)\}/g, function (m, k) { return encodeURIComponent(o[k] || ''); }); };
    S.x.map.forEach(function (m) {
      if (m[0] !== field) return;
      if (m[2] === '注射' && oral) return;
      if (m[2] === '口服' && inj) return;
      S.x.src.forEach(function (s) {
        if (s.mode === '隱藏') return;
        var id = row ? { lexi: row[3], mdx: row[4], utd: row[5] }[s.k] : '', url = '', direct = false;
        if (s.k === 'lexi' && !m[3]) return;
        if (s.k === 'mdx' && !m[4] && !m[5]) return;
        if (s.k === 'utd' && !m[7]) return;
        if (id && s.mode === '直達') {
          if (s.k === 'lexi') { url = fill(s.doc, { id: id, sec: m[3] }); direct = true; }
          if (s.k === 'mdx' && m[4]) { var a = m[4].split('/'); url = fill(s.doc, { id: id, sec1: a[0], sec2: a[1] }); direct = true; }
          if (s.k === 'utd' && row[6][m[6]]) { url = fill(s.doc, { id: id, sec: row[6][m[6]] }); direct = true; }
        }
        if (!url && q) url = fill(s.find, { q: q, w: { lexi: '', mdx: m[5] || m[1], utd: m[7] }[s.k] });
        if (!url || !/^https:\/\//.test(url)) return;
        out.push({ src: s.k, srcName: s.name, name: m[1], direct: direct, url: S.x.proxy ? S.x.proxy + url : url });
      });
    });
    /* 搜尋式連結同一資料庫、同一網址只留一筆 */
    var seen = {}; out = out.filter(function (e) { if (seen[e.url]) return false; seen[e.url] = 1; return true; });
    var order = S.x.src.map(function (s) { return s.k; }); if (S.xLast) order = [S.xLast].concat(order.filter(function (k) { return k !== S.xLast; }));
    return out.sort(function (a, b) { return order.indexOf(a.src) - order.indexOf(b.src); });
  }
  function xButton(it, k) {
    if (!S.x || !xEntries(it, k).length) return '';
    return '<button type="button" class="xi" data-xdb="' + esc(k) + '" title="外部資料庫" aria-label="' + esc(F[k] || k) + '：查外部資料庫">ⓘ 查資料庫</button>';
  }
  function openX(it, k) {
    var row = xRow(it), list = xEntries(it, k), by = {}, order = [];
    list.forEach(function (e) { if (!by[e.src]) { by[e.src] = []; order.push(e.src); } by[e.src].push(e); });
    var pend = row && row[7] === 1 && S.boot.user.isAdmin;
    modal((F[k] || k) + '｜外部資料庫', '<p class="muted small">' + esc(it.name) + '</p>' + order.map(function (s) {
      return '<h3 class="xsrc">' + esc(by[s][0].srcName) + '</h3><ul class="xlist">' + by[s].map(function (e) {
        return '<li><a target="_blank" rel="noopener noreferrer" data-xs="' + e.src + '" href="' + esc(e.url) + '"><span>' + esc(e.direct ? e.name : e.src === 'lexi' ? '搜尋此藥' : '搜尋：' + e.name) + '</span><span class="chip' + (e.direct ? ' ok' : '') + '">' + (e.direct ? '直達' : '需再點一次') + '</span></a></li>';
      }).join('') + '</ul>';
    }).join('') + (it.lic && it.lic.length && feat('insert') ? '<h3 class="xsrc">台灣仿單</h3>' + insertLinks(it) : '') +
      '<p class="muted small">需在院內網路或已登入資料庫。國外資料庫的適應症與劑量，不一定與台灣核准內容相同。</p>' +
      (pend ? '<div class="notice">直達編號由 AI 依標題核對，尚待藥師確認；確認前其他人只看到搜尋連結。<div class="linkrow"><button type="button" class="btn small" id="xOk">連結都正確，確認</button></div></div>' : '') +
      (S.boot.user.isAdmin ? '<details><summary>貼網址更正編號</summary><p class="muted small">在資料庫開啟這個藥的專論，複製網址貼到這裡。</p><input class="filterin" id="xUrl" placeholder="https://"><div class="linkrow"><button type="button" class="btn small" id="xSet">更新</button></div></details>' : '') +
      '<div class="actions"><button type="button" class="btn" id="xBad">連結不對</button><button type="button" class="btn" data-close>關閉</button></div>');
    $$('[data-xs]').forEach(function (a) { a.addEventListener('click', function () { S.xLast = a.dataset.xs; track(it.codes[0], 'x:' + a.dataset.xs + ':' + k); }); });
    var done = function (r) { toast(r.message || '已更新'); return loadX().then(function () { openX(it, k); }); };
    var fail = function (e) { toast({ BAD_MDX_URL: '請用 Micromedex「深入解答」頁上、網址含 contentSetId=31 的連結', BAD_URL: '認不出這個網址，請貼專論頁的網址' }[e.message] || errText(e)); };
    var ok = $('#xOk'); if (ok) ok.onclick = function () { ok.disabled = true; api('admin_xdb', { op: 'confirm', key: row[0], has: row[1] }).then(done).catch(function (e) { ok.disabled = false; fail(e); }); };
    var st = $('#xSet'); if (st) st.onclick = function () {
      var key = row ? row[0] : (it.atc || it.codes[0]);
      st.disabled = true; api('admin_xdb', { op: 'set', key: key, has: row ? row[1] : '', q: xTerm(it, row), url: $('#xUrl').value }).then(done).catch(function (e) { st.disabled = false; fail(e); });
    };
    $('#xBad').onclick = function () {
      openReport(it, F[k] || k, '連結失效');
      $('#repText').value = '哪一個資料庫：' + order.map(function (s) { return by[s][0].srcName; }).join('、') + '（請刪去正常的）\n段落：' + (F[k] || k) + '\n實際看到：';
    };
  }

  function insertLinks(it) {
    if (!feat('insert') || !it.lic || !it.lic.length) return '';
    var by = {}, order = [];
    it.lic.forEach(function (x) { if (!by[x[1]]) { by[x[1]] = []; order.push(x[1]); } by[x[1]].push(x[0]); });
    return '<div class="linkrow">' + order.map(function (l) {
      return '<a class="btn small" target="_blank" rel="noopener noreferrer" href="https://mcp.fda.gov.tw/im_detail_1/' + encodeURIComponent(l) + '">食藥署仿單｜' + esc(l) + (order.length > 1 ? '（' + esc(by[l].join('、')) + '）' : '') + '</a>';
    }).join('') + '</div>';
  }

  function codeChips(it) {
    var multi = it.codeStatus && it.codeStatus.length > 1;
    return it.codes.map(function (c) {
      var st = multi ? (it.codeStatus.filter(function (x) { return x.c === c; })[0] || {}) : {};
      var extra = multi && st.s && st.s !== '啟用' ? '<span class="chip ' + (st.s === '已停用' ? 'stop' : 'warn') + '">' + esc(c + ' ' + st.s + (st.d ? '（' + st.d + '）' : '')) + '</span>' : '';
      return '<span class="code">' + esc(c) + '</span>' + extra;
    }).join('');
  }

  /* 職類快捷：醫師三個跳轉；護理師給藥前核對 */
  function roleBar(it) {
    var vr = vRole();
    if (vr === '醫師') return '<div class="quick"><a href="#fld-ind" data-jump="ind">適應症與健保</a><a href="#fld-dose" data-jump="dose">劑量與腎肝調整</a><a href="#fld-ci" data-jump="ci">禁忌與併用</a></div>';
    if (vr === '護理師') return '<div class="quick"><button type="button" class="btn small primary" id="btnPreCheck">給藥前核對</button><a href="#fld-store" data-jump="store">儲存</a><a href="#fld-nurse" data-jump="nurse">醫護用藥須知</a></div>';
    if (vr === '藥師') return '<div class="quick"><a href="#fld-ddi" data-jump="ddi">禁忌併用</a><a href="#fld-adj" data-jump="adj">劑量調整</a><a href="#sec-items" data-jump="items">同成分品項</a>' + (S.role === '藥師' ? '<a href="#/checks">資料完整度</a>' : '') + (S.role === '藥師' && feat('lint') && it.lint && it.lint[0] + it.lint[1] + it.lint[2] ? '<button type="button" class="btn small" id="btnLint">寫法提醒 ' + (it.lint[0] + it.lint[1] + it.lint[2]) + '</button>' : '') + '</div>';
    return '';
  }

  function renderSection(it, body, s) {
    var f = body.f || {};
    var susSec = isSuspended(it, s.name);
    var h = '<section class="section s-' + s.id + '" id="sec-' + s.id + '"><h2><span>' + ic(s.id) + ' ' + esc(s.name) + ' <span class="muted small">｜' + esc(s.q) + '</span></span>' +
      '<span class="tools"><button type="button" data-report="' + esc(s.name) + '">回報疑義</button>' +
      (s.id === 'patient' && !susSec ? '<button type="button" data-print="1">列印衛教單</button>' : '') + '</span></h2>';
    if (susSec) return h + '<div class="alertbox"><h3>此資訊區暫停顯示</h3><p>內容正在確認，請洽藥師。' + esc(contact()) + '</p></div></section>';
    if (s.id === 'items') return h + renderItems(it) + '</section>';
    s.fields.forEach(function (k) {
      if (!f[k] && OPTIONAL.indexOf(k) >= 0) return;
      h += renderField(it, body, k, f[k]);
    });
    (body.x || []).forEach(function (x, i) { if ((x.s || '藥品資料與來源') === s.name) h += renderField(it, body, 'x' + i, x.v, x.l); });
    if (s.id === 'info') h += crossLinks(it);
    if (s.id === 'dose' && it.flags.renal) {
      var L = S.boot.settings.links || {};
      if (L.PSMDE) h += '<div class="linkrow"><a class="btn small" target="_blank" rel="noopener" href="' + esc(L.PSMDE) + '">到 PSMDE 計算肝腎劑量</a></div>';
    }
    return h + '</section>';
  }

  function renderField(it, body, k, text, label) {
    var name = label || F[k] || k;
    var id = 'fld-' + k;
    var empty = !text;
    var conflict = text && /筆不同內容/.test(text);
    var segs = (k === 'dose' || k === 'adj') && text ? splitSegs(text) : null;
    var tags = k === 'nurse' && text ? splitTags(text) : null;
    var parts = segs || tags;
    var fu = body.fu && body.fu[k];
    var h = '<div class="field" id="' + id + '"><header><h3>' + esc(name) + (fu && daysAgo(fu) <= 30 ? ' <span class="chip ok">' + esc(fu) + ' 修正</span>' : fu ? '<span class="fdate">修正 ' + esc(fu) + '</span>' : '') + '</h3><span class="tools">' +
      (empty ? '' : '<button type="button" data-copy="' + esc(k) + '">複製</button><button type="button" data-share="' + esc(k) + '">分享這一段</button>') +
      (parts ? '<button type="button" data-raw="' + esc(k) + '">看原文</button>' : '') + (learnOn() && !empty && F[k] && !/^x\d/.test(k) ? '<button type="button" data-ladd="' + esc(it.codes[0] + '|' + ckOf(k, '').k) + '">加入複習</button>' : '') + xButton(it, k) + '</span></header>';
    if (conflict) h += '<div class="notice">此項有兩版內容，尚待確認；兩版都列在下方。</div>';
    if (it.noPrint.indexOf(k) >= 0) h += '<div class="notice">此項含查核註記，整理完成前不列入病人衛教單。</div>';
    if (empty) {
      h += '<div class="body empty">' + (k === 'ddi' ? '此項尚未建置（不代表沒有交互作用；完整檢核以醫令系統為準）' : '此項尚未建置，請洽藥師。' + esc(contact())) + '</div>';
    } else if (parts && parts.length > 1) {
      h += '<div class="segs">' + '<button type="button" class="on" data-seg="">全部</button>' + uniqHeads(parts).map(function (hh) { return '<button type="button" data-seg="' + esc(hh) + '">' + esc(zhSeg(hh)) + '</button>'; }).join('') + '</div>' +
        '<div class="body" data-rendered="1">' + parts.map(function (p) { return '<span class="seg" data-h="' + esc(p.h || '') + '">' + (p.pre ? '<span class="seg-h">' + esc(p.pre) + '</span>' : '') + codeTx(p.t, k, it.id) + '</span>'; }).join('') + '</div>' +
        '<div class="body" data-rawbody="1" hidden>' + codeTx(text, k, it.id) + '</div>';
    } else {
      if (k === 'ddi') h += '<input class="filterin" data-ddi="1" placeholder="輸入藥名，查是否列在此清單內">';
      h += '<div class="body" data-text="1">' + codeTx(text, k, it.id) + '</div>';
      if (k === 'ddi') h += '<p class="muted small">此欄只列已核對的禁忌等級；完整交互作用檢核以醫令系統為準，需要時請洽藥師。</p>';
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

  /* 依原文既有的「標頭：」切段；每段 = pre（原文標頭字樣）＋ t（其後原文），依序相接等於原文 */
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

  /* 標籤只認行首；行中的【Lexidrug】【台灣仿單】是來源註記，不切段 */
  function splitTags(text) {
    var re = /(^|\n)([ \t　]*)【([^】\n]{1,24})】/g, out = [], m, cur = { h: '', pre: '', start: 0 };
    while ((m = re.exec(text))) {
      var at = m.index + m[1].length + m[2].length;
      cur.t = text.slice(cur.start, at); out.push(cur);
      cur = { h: m[3], pre: '【' + m[3] + '】', start: re.lastIndex };
    }
    cur.t = text.slice(cur.start); out.push(cur);
    out = out.filter(function (p) { return p.pre || p.t; });
    return out.filter(function (p) { return p.h; }).length >= 2 ? out : null;
  }
  /* 依標籤取段：整行照原文（含標籤）保留 */
  function tagSeg(text, rx) {
    var out = [], on = false;
    String(text || '').split('\n').forEach(function (ln) {
      var m = ln.match(/^[ \t　]*【([^】]{1,24})】/);
      if (m) on = rx.test(m[1]);
      if (on) out.push(ln);
    });
    return out.join('\n').replace(/\s+$/, '');
  }
  function tagText(text, tag) { return tagSeg(text, new RegExp(tag)).replace(/^[ \t　]*【[^】]{1,24}】/, '').trim(); }

  function renderItems(it) {
    var g = sameGroups(it), same = g.same;
    var rows = [it].concat(same);
    var h = cmpBlock(it) + '<p class="muted small">' + (g.byAtc ? '同成分（藥理分類與成分名稱都相同）' : '同成分') + '其他院內品項（規格、途徑、劑型可能不同，不代表可互換）。' + (g.none ? '輸液與電解質濃度不同風險不同，不列同成分比較。' : '') + '</p>';
    h += '<table class="t"><thead><tr><th>品項</th><th>代碼</th><th>狀態</th><th>標示</th></tr></thead><tbody>' + rows.map(function (o) {
      return '<tr' + (o.id === it.id ? ' class="diff"' : '') + '><td>' + (o.id === it.id ? esc(o.name) + '（本頁）' : '<a href="#/item/' + encodeURIComponent(o.id) + '">' + esc(o.name) + '</a>') + '</td><td>' + esc(o.codes.join('、')) + '</td><td>' + esc(o.status) + '</td><td>' + badges(o, true) + '</td></tr>';
    }).join('') + '</tbody></table>';
    if (same.length && feat('cmp')) h += '<p><a class="btn small" href="' + cmpHref(rows.slice(0, CMP_MAX).map(function (o) { return o.id; })) + '">並排比較' + (rows.length > CMP_MAX ? '前 ' + CMP_MAX : '這 ' + rows.length) + ' 個同成分品項</a></p>';
    else if (same.length) h += '<p><button type="button" class="btn small" id="btnCompare">並排比較這 ' + rows.length + ' 個品項</button></p>';
    var extra = function (list, t) { return list.length ? '<details><summary>' + esc(t) + '（' + list.length + '）</summary><ul class="results">' + list.map(function (o) { return itemRow(o); }).join('') + '</ul></details>' : ''; };
    h += extra(g.name, '名稱相同，但藥理分類不同或尚未分類，請先核對用途') + extra(g.atc, '同一藥理分類、成分不完全相同');
    if (it.replaces) h += '<p>本品項取代：' + replLinks(it.replaces) + (it.swapOk ? '' : '（換廠後的產品資訊待確認）') + '</p>';
    if (it.replaceBy) h += '<p>替代品項：' + replLinks(it.replaceBy) + '</p>';
    return h;
  }

  function sameGroups(it) {
    var others = S.index.filter(function (o) { return o.id !== it.id && !o.archived; });
    var byName = function (o) { return !!o.ingKey && o.ingKey === it.ingKey; };
    if (!feat('same')) return { same: others.filter(byName), name: [], atc: [], none: !it.ingKey };
    if (/^(B05|V)/.test(it.atc || '') || !it.ingKey) return { same: [], name: [], atc: [], none: true, byAtc: true };
    var ok = function (o) { return !!it.atc && o.atc === it.atc; };
    return { byAtc: true, same: others.filter(function (o) { return byName(o) && ok(o); }), name: others.filter(function (o) { return byName(o) && !ok(o); }), atc: others.filter(function (o) { return !byName(o) && ok(o); }) };
  }

  function openCompare(it) {
    var rows = [it].concat(sameGroups(it).same);
    var keys = ['dose', 'adj', 'nhi', 'store'];
    var cell = function (o, k) { var b = S.items[o.id]; var t = b && b.f ? b.f[k] : ''; return t ? '<div class="clip">' + codeTx(t, k, o.id) + '</div>' : '<span class="muted small">' + (b ? '尚未建置' : '載入中') + '</span>'; };
    modal('同成分品項並排比較', '<p class="muted small">文字照原文呈現，不代表可互換；開立或給藥前請核對手上品項。</p><div class="cmp"><table class="t"><thead><tr><th></th>' + rows.map(function (o) { return '<th><a href="#/item/' + encodeURIComponent(o.id) + '" data-close>' + esc(o.name) + '</a><div class="muted small">' + esc(o.codes.join('、')) + '</div></th>'; }).join('') + '</tr></thead><tbody>' +
      '<tr><td>狀態</td>' + rows.map(function (o) { return '<td>' + esc(o.status) + ' ' + badges(o, true) + '</td>'; }).join('') + '</tr>' +
      keys.map(function (k) { return '<tr><td>' + esc(F[k]) + '</td>' + rows.map(function (o) { return '<td>' + cell(o, k) + '</td>'; }).join('') + '</tr>'; }).join('') +
      '</tbody></table></div><div class="actions"><button type="button" class="btn" data-close>關閉</button></div>');
  }

  function crossLinks(it) {
    var L = S.boot.settings.links || {}, a = [];
    if (L.ANSHIN && (it.flags.older || it.flags.fall)) a.push('<a class="btn small" target="_blank" rel="noopener" href="' + esc(L.ANSHIN) + '">安心桃選（高齡用藥）</a>');
    if (L.CARE) a.push('<a class="btn small" target="_blank" rel="noopener" href="' + esc(L.CARE) + '">疾病全人照護</a>');
    if (L.TEACH) a.push('<a class="btn small" target="_blank" rel="noopener" href="' + esc(L.TEACH) + '">桃e藥師教學歷程</a>');
    return a.length ? '<div class="linkrow">' + a.join('') + '</div>' : '';
  }

  /* 複製、分享、列印前向伺服器重新取得；撤下或離線時不輸出 */
  function fresh(it) {
    return api('item', { id: it.id }).then(function (r) { S.items[it.id] = r.item; return r.item; });
  }
  function textOf(b, k) {
    if (/^x\d+$/.test(k)) { var x = (b.x || [])[Number(k.slice(1))]; return x ? { t: x.v, l: x.l } : null; }
    return b.f && b.f[k] ? { t: b.f[k], l: F[k] } : null;
  }

  function wireItem(it, body) {
    var nav = $('.secnav');
    if (nav) $$('a', nav).forEach(function (a) {
      a.onclick = function (e) {
        e.preventDefault();
        var el = $('#sec-' + a.dataset.sec); if (el) el.scrollIntoView({ block: 'start' });
        $$('a', nav).forEach(function (x) { x.classList.toggle('on', x === a); });
      };
    });
    $$('[data-jump]').forEach(function (a) {
      a.onclick = function (e) {
        e.preventDefault();
        var el = $('#fld-' + a.dataset.jump) || $('#sec-' + a.dataset.jump);
        if (el) { el.scrollIntoView({ block: 'start' }); track(it.codes[0], a.dataset.jump); } else toast('此品項的「' + (F[a.dataset.jump] || a.textContent) + '」尚未建置');
      };
    });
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
        fresh(it).then(function (nb) {
          var x = textOf(nb, k);
          if (!x) { toast('這一段目前暫停顯示或已更新，無法複製'); route(true); return; }
          var fu = nb.fu && nb.fu[k] ? '，本段修正於 ' + nb.fu[k] : '';
          var out = it.name + '（' + it.codes.join('、') + '）｜' + x.l + '\n' + x.t + '\n— 院內藥物資訊查詢，資料版本 ' + S.version + fu;
          return copyText(out).then(function () { toast('已複製（含品項、資料版本與修正日）'); track(it.codes[0], 'copy:' + k); }, function () { toast('無法複製，請手動選取'); });
        }).catch(function (e) { toast('無法確認最新內容，暫不複製：' + errText(e)); });
      };
    });
    $$('[data-xdb]').forEach(function (b) { b.onclick = function () { openX(it, b.dataset.xdb); }; });
    var cg = $('#cmpGo'); if (cg) cg.onclick = function () {
      if (S.cmpIds.indexOf(it.id) < 0 && S.cmpIds.length < cmpMax() && cmpOk(it)) { S.cmpIds.unshift(it.id); cmpSave(); }
      if (S.cmpIds.length < 2) return toast('請先按「＋比較」選至少一個同類品項');
      location.hash = cmpHref(S.cmpIds);
    };
    $$('[data-share]').forEach(function (b) {
      b.onclick = function () {
        var k = b.dataset.share;
        var url = location.origin + location.pathname + '?openExternalBrowser=1#/item/' + encodeURIComponent(it.id) + '/' + k + '//' + (S.version || '').slice(0, 4) + '-' + (S.version || '').slice(4, 6) + '-' + (S.version || '').slice(6, 8);
        copyText(it.name + '｜' + (F[k] || k) + '\n' + url).then(function () { toast('已複製連結；對方需登入才看得到'); }, function () { toast('無法複製'); });
      };
    });
    $$('[data-report]').forEach(function (b) { b.onclick = function () { openReport(it, b.dataset.report); }; });
    $$('[data-print]').forEach(function (b) { b.onclick = function () { printPatient(it); }; });
    var bc = $('#btnCompare'); if (bc) bc.onclick = function () { openCompare(it); };
    var bf = $('#btnFav'); if (bf) bf.onclick = function () { toggleFav(it); };
    var bl = $('#btnLint'); if (bl) bl.onclick = function () {
      api('lint', { id: it.id }).then(function (r) {
        modal('寫法提醒｜' + it.name, '<p class="muted small">只檢查寫法與欄位矛盾，不代表臨床內容有錯。請在來源表「新手冊」修改，下次同步後消失。</p><table class="t"><thead><tr><th>等級</th><th>欄位</th><th>問題</th></tr></thead><tbody>' + r.list.map(function (x) {
          return '<tr><td>' + esc(x.level) + '</td><td>' + esc(x.field) + '</td><td>' + esc(x.name) + (x.hit ? '<div class="muted small">' + esc(x.hit) + '</div>' : '') + '</td></tr>';
        }).join('') + '</tbody></table><div class="actions"><button type="button" class="btn" data-close>關閉</button></div>');
      }).catch(function (e) { toast(errText(e)); });
    };
    var pc = $('#btnPreCheck'); if (pc) pc.onclick = function () { preCheck(it); };
    $$('[data-ddi]').forEach(function (inp) {
      var box = inp.nextElementSibling, raw = box.textContent, full = box.innerHTML;
      inp.oninput = function () {
        var q = this.value.trim();
        box.innerHTML = full; var tp = inp.parentNode.querySelector('.ddi-tip'); if (!q) { if (tp) tp.remove(); return; }
        var re = new RegExp(q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'gi');
        var n = (raw.match(re) || []).length, tw = document.createTreeWalker(box, NodeFilter.SHOW_TEXT), nodes = [];
        while (tw.nextNode()) nodes.push(tw.currentNode);
        nodes.forEach(function (x) { if (!x.data.match(re)) return; var f = document.createElement('span'), ms = x.data.match(re); f.innerHTML = x.data.split(re).map(function (y, i) { return esc(y) + (i < ms.length ? '<mark class="hl">' + esc(ms[i]) + '</mark>' : ''); }).join(''); while (f.firstChild) x.parentNode.insertBefore(f.firstChild, x); x.remove(); });
        var tip = inp.parentNode.querySelector('.ddi-tip') || inp.insertAdjacentElement('afterend', Object.assign(document.createElement('p'), { className: 'muted small ddi-tip' }));
        tip.textContent = n ? '清單內出現 ' + n + ' 次（只比對此欄文字，請閱讀上下文）' : '此欄文字未出現「' + q + '」；不代表可以併用，完整檢核以醫令系統為準。';
      };
    });
  }

  function hiText(it) {
    var n = it.hiNote ? '\n' + it.hiNote : '';
    if (it.hi === 'Y') return '是（依院內規定核對）' + n;
    if (it.hi === 'N') return '否' + n;
    if (it.hi === '?') return '標示待確認，請依高警訊流程處理' + n;
    return '未填，請洽藥劑科' + contact();
  }

  function preCheck(it) {
    fresh(it).then(function (b) {
      var f = b.f || {};
      var rows = [
        ['高警訊', hiText(it)],
        ['危害藥品', it.flags.hazard ? '是：' + (tagText(f.nurse, '危害') || '見醫護用藥須知') : ''],
        ['給藥途徑', tagText(f.nurse, '給藥途徑')],
        ['磨粉、剝半、管灌', f.tube || ''],
        ['儲存', f.store || ''],
        ['監測', tagText(f.nurse, '監測')]
      ];
      modal('給藥前核對｜' + it.name, '<p class="muted small">摘自本品項原文；欄位空白代表尚未建置，不代表不需要核對。</p><div class="big">' + rows.map(function (r) {
        return '<div class="pc"><h3>' + esc(r[0]) + '</h3><p' + (r[1] ? '' : ' class="muted"') + '>' + (r[1] ? codeTx(r[1], 'nurse', it.id) : '尚未建置') + '</p></div>';
      }).join('') + '</div><div class="actions"><button type="button" class="btn" data-close>關閉</button></div>');
      track(it.codes[0], 'precheck');
    }).catch(function (e) { toast(errText(e)); });
  }

  function toggleFav(it) {
    var c = it.codes[0], i = S.fav.indexOf(c);
    if (i >= 0) S.fav.splice(i, 1); else { if (S.fav.length >= 30) { toast('常用藥最多 30 項'); return; } S.fav.unshift(c); }
    api('prefs', { fav: S.fav }).then(function () { toast(i >= 0 ? '已移出常用' : '已加入常用'); }).catch(function (e) { toast(errText(e)); });
    var b = $('#btnFav'); if (b) { b.textContent = i >= 0 ? '☆ 加入常用' : '★ 已在常用'; b.setAttribute('aria-pressed', String(i < 0)); }
  }

  function remember(id) {
    if (S.shared) return;
    S.recent = [id].concat(S.recent.filter(function (x) { return x !== id; })).slice(0, 10);
    S._recentDirty = true;
  }

  function contact() { var c = S.boot && S.boot.settings.contact; return c ? '（' + c + '）' : ''; }

  /* ---------- 病人衛教單：選段落、重新取得、加註版本與列印時間 ---------- */
  function printPatient(it) {
    fresh(it).then(function (body) {
      var f = body.f || {};
      var keys = ['pt_note', 'pt_miss', 'pt_ae', 'pt_aeact'];
      var titles = { pt_note: '怎麼用、要注意什麼', pt_miss: '忘記用藥時', pt_ae: '可能的副作用', pt_aeact: '出現副作用怎麼辦、何時要就醫' };
      if (isSuspended(it, '病人衛教') || isSuspended(it, '全部')) { $('#printArea').innerHTML = ''; toast('病人衛教目前暫停顯示，不提供列印'); route(true); return; }
      var ok = keys.filter(function (k) { return f[k] && it.noPrint.indexOf(k) < 0; });
      var held = keys.filter(function (k) { return f[k] && it.noPrint.indexOf(k) >= 0; });
      if (!ok.length) { toast(held.length ? '衛教內容整理中，暫不提供列印' : '此品項尚未建置病人衛教內容'); return; }
      modal('列印衛教單', '<form class="form" id="prForm"><p class="muted small">勾選要印的段落。' + (held.length ? held.length + ' 段含查核註記，不列入。' : '') + '</p>' +
        ok.map(function (k) { return '<label class="check"><input type="checkbox" name="pk" value="' + k + '" checked> ' + esc(titles[k]) + '</label>'; }).join('') +
        '<div class="actions"><button type="button" class="btn" data-close>取消</button><button class="btn primary" type="submit">列印</button></div></form>');
      $('#prForm').onsubmit = function (e) {
        e.preventDefault();
        var pick = $$('input[name=pk]:checked').map(function (x) { return x.value; });
        closeModal();
        if (!pick.length) return;
        var now = new Date().toLocaleString('zh-TW', { hour12: false, timeZone: 'Asia/Taipei' });
        $('#printArea').innerHTML = '<h1>' + esc(it.name) + '</h1>' + pick.map(function (k) { return '<h2>' + titles[k] + '</h2><p>' + esc(f[k]) + '</p>'; }).join('') +
          '<p style="margin-top:12pt;font-size:11pt">請依醫師處方與藥袋指示使用。有疑問請洽藥師。桃園醫院藥劑科｜資料版本 ' + esc(S.version) + '｜列印時間 ' + esc(now) + '</p>';
        track(it.codes[0], 'print');
        setTimeout(function () { window.print(); }, 50);
      };
    }).catch(function (e) { $('#printArea').innerHTML = ''; toast('無法確認最新內容，暫不列印：' + errText(e)); });
  }
  window.addEventListener('afterprint', function () { $('#printArea').innerHTML = ''; });

  /* ---------- 回報 ---------- */
  function openReport(it, section, kind) {
    modal('回報疑義', '<form class="form" id="repForm">' +
      '<p class="muted small">品項：' + esc(it.name) + '（' + esc((it.codes || []).join('、')) + '）｜資訊區：' + esc(section) + '</p>' +
      '<label for="repKind">類別</label><select id="repKind"><option>一般疑義</option><option>立即危害</option><option>找不到藥</option><option>連結失效</option></select>' +
      '<p class="hint">立即危害：錯藥、錯劑量、錯途徑、錯濃度、回收未撤，會同時通知管理者。</p>' +
      '<label for="repText">內容</label><textarea id="repText" maxlength="1000" required placeholder="哪一段有疑義、正確內容或依據是什麼"></textarea>' +
      '<p class="hint">請勿填寫病人姓名、病歷號或床號。處理進度可在選單「我的回報」查看。</p>' +
      '<div class="actions"><button type="button" class="btn" data-close>取消</button><button class="btn primary" type="submit">送出</button></div></form>');
    if (kind) $('#repKind').value = kind;
    $('#repForm').onsubmit = function (e) {
      e.preventDefault();
      var btn = $('button[type=submit]', this); btn.disabled = true; btn.textContent = '送出中…';
      api('report', { code: (it.codes || []).join('、'), name: it.name, section: section, kind: $('#repKind').value, text: $('#repText').value })
        .then(function (r) { closeModal(); toast('已送出，案件編號 ' + (r.caseId || '') + '；可在「我的回報」查看處理情形'); })
        .catch(function (err) { btn.disabled = false; btn.textContent = '送出'; toast('送出失敗：' + errText(err)); });
    };
  }

  /* ---------- 我的資料 ---------- */
  function openProfile(first) {
    var p = (S.boot.user.profile) || {};
    var units = (S.boot.depts || []).map(function (d) { return d.name; });
    modal(first ? '第一次使用，請填寫基本資料' : '我的資料', '<form class="form" id="profForm">' +
      '<p class="muted small">職類決定藥品頁先顯示哪一區；單位用於預設入口與本單位常查統計（不記個人）。不影響可查看的內容。</p>' +
      '<label for="pfName">姓名</label><input id="pfName" maxlength="30" value="' + esc(p.name || '') + '">' +
      '<label for="pfRole">職類</label><select id="pfRole">' + ['醫師', '藥師', '護理師', '其他醫事人員'].map(function (r) { return '<option' + (p.role === r ? ' selected' : '') + '>' + r + '</option>'; }).join('') + '</select>' +
      '<label for="pfUnit">單位（科別或場域）</label><input id="pfUnit" list="unitList" maxlength="30" value="' + esc(p.unit || '') + '"><datalist id="unitList">' + units.map(function (u) { return '<option value="' + esc(u) + '">'; }).join('') + '</datalist>' +
      '<div class="actions">' + (first ? '' : '<button type="button" class="btn" data-close>取消</button>') + '<button class="btn primary" type="submit">儲存</button></div></form>');
    $('#profForm').onsubmit = function (e) {
      e.preventDefault();
      var data = { name: $('#pfName').value, role: $('#pfRole').value, unit: $('#pfUnit').value };
      api('profile', data).then(function (r) { S.boot.user.profile = r.profile; S.role = r.profile.role; drawMenu(); drawBottom(); closeModal(); toast('已儲存'); route(); })
        .catch(function (err) { toast('儲存失敗：' + errText(err)); });
    };
  }

  /* =========================================================
   * 管理頁（手機可操作）
   * ========================================================= */
  function modal(title, html) {
    if ($('#modal').hidden) S._mBack = document.activeElement;
    $('#modalTitle').textContent = title; $('#modalBody').innerHTML = html; $('#modal').hidden = false;
    $$('[data-close]', $('#modal')).forEach(function (b) { b.addEventListener('click', closeModal); });
    var first = $('input,select,textarea,button', $('#modalBody')); if (first) first.focus({ preventScroll: true });
    [$('#modal'), $('#modalBody'), $('#modalBody').parentNode].forEach(function (el) { el.scrollTop = 0; });
  }
  function closeModal() { $('#modal').hidden = true; $('#modalBody').innerHTML = ''; if (S._mBack && S._mBack.isConnected) S._mBack.focus({ preventScroll: true }); S._mBack = null; }
  function toast(t) { var el = $('#toast'); el.textContent = t; el.hidden = false; clearTimeout(el._t); el._t = setTimeout(function () { el.hidden = true; }, 4000); }
  function fmtTime(iso) { if (!iso) return ''; var d = new Date(iso); return d.toLocaleString('zh-TW', { hour12: false, timeZone: 'Asia/Taipei' }); }
  function copyText(t) {
    if (navigator.clipboard && window.isSecureContext) return navigator.clipboard.writeText(t);
    return new Promise(function (res, rej) {
      var ta = document.createElement('textarea'); ta.value = t; document.body.appendChild(ta); ta.select();
      try { document.execCommand('copy') ? res() : rej(); } catch (e) { rej(e); } finally { ta.remove(); }
    });
  }

  /* =========================================================
   * 同類比較（v1.4）：並列試算表原文；不改寫、不排名、不推薦
   * ========================================================= */
  var CMP_MAX = 4;
  /* 族群標頭只認「族群名稱（可帶括號或年齡）」；以族群字樣開頭的適應症名稱不算，避免把成人內容列在兒童段 */
  var POP_P = '(neonates?|infants?|children|child|pediatrics?|paediatrics?|adolescents?|兒童|小兒|新生兒|嬰兒|嬰幼兒|青少年)';
  var RE_PEDS = new RegExp('^' + POP_P + '(\\s*(and|or|與|及|、|/|,)\\s*' + POP_P + ')*\\s*([（(【\\[<>≥≤0-9].*)?$', 'i');
  var RE_OLD = /^(older adults?|elderly|geriatrics?|高齡者?|老年人?)\s*([（(【\[<>≥≤0-9].*)?$/i;
  var RE_OBE = /^(obesity|obese|肥胖)\s*([（(【\[].*)?$/i, RE_MAX = /^(max(imum)?( daily)? dose|max|最大劑量|每日最大劑量)\s*([（(【\[].*)?$/i;
  var RE_REN = /^(腎|renal|kidney)/i, RE_LIV = /^(肝|hepatic|liver)/i;
  var RE_DIAL = /透析|洗腎|dialysis|CRRT|PIRRT/i;
  var RE_LIV_END = /^(腎|renal|kidney|高齡|老年|older|減量|毒性|血液毒性|基因|交互作用|低白蛋白|腹瀉|DPD|兒童|體重|肥胖|obes)|透析|洗腎|dialysis|CRRT|PIRRT/i;
  var RE_ANY = /[\s\S]/;
  /* 比較項目：src 依序取文字；a＝段落開頭標頭、z＝段落結束標頭、whole＝取不到段落時顯示整欄並標示 */
  var CK = [
    { k: 'ind', n: '適應症', src: [{ f: 'ind' }] },
    { k: 'dose', n: '用法用量', src: [{ f: 'dose' }] },
    { k: 'max', n: '最大劑量', src: [{ f: 'dose', a: RE_MAX, z: RE_ANY }] },
    { k: 'peds', n: '兒童劑量', src: [{ f: 'dose', a: RE_PEDS, z: RE_ANY }] },
    { k: 'older', n: '高齡', src: [{ f: 'dose', a: RE_OLD, z: RE_ANY }, { f: 'adj', a: RE_OLD, z: RE_ANY }, { f: 'nurse', tag: /高齡|老年/ }] },
    { k: 'obese', n: '肥胖', src: [{ f: 'dose', a: RE_OBE, z: RE_ANY }] },
    { k: 'renal', n: '腎功能', src: [{ f: 'adj', a: RE_REN, z: RE_LIV, also: RE_DIAL, whole: 1, tail: 1 }, { f: 'dose', a: /^(renal|kidney|腎功能)/i, z: RE_ANY }] },
    { k: 'liver', n: '肝功能', src: [{ f: 'adj', a: RE_LIV, z: RE_LIV_END, whole: 1, tail: 1 }, { f: 'dose', a: /^(hepatic|liver|肝功能)/i, z: RE_ANY }] },
    { k: 'ci', n: '禁忌', src: [{ f: 'ci' }] },
    { k: 'ddi', n: '禁忌併用', src: [{ f: 'ddi' }] },
    { k: 'warn', n: '警語', src: [{ f: 'warn' }] },
    { k: 'ae', n: '副作用', src: [{ f: 'ae' }] },
    { k: 'preg', n: '懷孕', src: [{ f: 'preg' }, { f: 'pregtxt' }] },
    { k: 'lact', n: '哺乳', src: [{ f: 'lact' }] },
    { k: 'nhi', n: '健保規定', src: [{ f: 'nhi' }] },
    { k: 'note', n: '醫療提示', src: [{ f: 'note' }] },
    { k: 'nurse', n: '醫護用藥須知', src: [{ f: 'nurse' }] },
    { k: 'periop', n: '圍術期', src: [{ f: 'nurse', tag: /圍術期|手術/ }] },
    { k: 'monitor', n: '監測', src: [{ f: 'nurse', tag: /監測/ }] },
    { k: 'stop', n: '停藥', src: [{ f: 'nurse', tag: /停藥|戒斷/ }] },
    { k: 'disease', n: '疾病慎用', src: [{ f: 'nurse', tag: /慎用/ }] },
    { k: 'ddid', n: 'D級交互作用', src: [{ f: 'nurse', tag: /D ?級/ }] },
    { k: 'drive', n: '駕駛', src: [{ f: 'nurse', tag: /駕駛|操作機械/ }] },
    { k: 'fall', n: '跌倒', src: [{ f: 'nurse', tag: /跌倒|跌落/ }] },
    { k: 'allergy', n: '過敏', src: [{ f: 'nurse', tag: /過敏/ }] },
    { k: 'hazard', n: '危害藥品', src: [{ f: 'nurse', tag: /危害(性)?藥品/ }] },
    { k: 'extrav', n: '外滲', src: [{ f: 'nurse', tag: /外滲/ }] },
    { k: 'labint', n: '檢驗干擾', src: [{ f: 'nurse', tag: /檢驗干擾/ }] },
    { k: 'sick', n: '生病日', src: [{ f: 'nurse', tag: /生病日|急性疾病/ }] },
    { k: 'admin', n: '給藥', src: [{ f: 'nurse', tag: /給藥/ }] },
    { k: 'od', n: '過量', src: [{ f: 'nurse', tag: /過量/ }] },
    { k: 'ctrl', n: '管制藥品', src: [{ f: 'nurse', tag: /^管制/ }] },
    { k: 'lasa', n: '易混淆', src: [{ f: 'nurse', tag: /混淆|LASA/i }] },
    { k: 'tube', n: '磨粉與管灌', src: [{ f: 'tube' }] },
    { k: 'store', n: '儲存', src: [{ f: 'store' }] },
    { k: 'compat', n: '相容性', src: [{ f: 'compat' }] },
    { k: 'similar', n: '類似產品', src: [{ f: 'similar' }] },
    { k: 'moa', n: '作用', src: [{ f: 'moa' }] },
    { k: 'ingr', n: '成分', src: [{ f: 'ingr' }] }
  ];
  var CK_BY = {}, CK_BY_NAME = {}; CK.forEach(function (c) { CK_BY[c.k] = c; CK_BY_NAME[c.n] = c; });
  /* 控制台可登記「標籤：名稱」＝取醫護用藥須知中該標籤的段落，不必改程式 */
  function ckGet(k) {
    if (Object.prototype.hasOwnProperty.call(CK_BY, k)) return CK_BY[k];
    var m = /^tag_([^,\/]{1,12})$/.exec(k || ''); if (!m) return null;
    return (CK_BY[k] = { k: k, n: m[1], src: [{ f: 'nurse', tag: new RegExp(m[1].replace(/[.*+?^${}()|[\]\\]/g, '\\$&')) }] });
  }
  function ckKey(n) { var m = /^標籤[：:](.{1,12})$/.exec(n); if (m) return ckGet('tag_' + m[1]) ? 'tag_' + m[1] : ''; return CK_BY_NAME[n] ? CK_BY_NAME[n].k : ''; }
  function ckKeys(names) { return names.map(ckKey).filter(Boolean); }
  /* 科別建議項目（施工建議書第 9 節，草案）；控制台〈比較項目〉有填「適用科別」時以控制台為準 */
  var CK_DEPT = (function () {
    var o = {};
    [['心臟血管內科', '適應症、用法用量、腎功能、禁忌併用、高齡、健保規定、停藥、監測'], ['胸腔內科', '適應症、用法用量、給藥、腎功能、禁忌併用、健保規定、懷孕'], ['肝膽腸胃科', '適應症、用法用量、肝功能、腎功能、禁忌併用、懷孕、健保規定'],
      ['腎臟內科', '腎功能、用法用量、最大劑量、監測、禁忌併用、生病日、健保規定'], ['神經內科', '適應症、用法用量、腎功能、肝功能、禁忌併用、高齡、駕駛、停藥、懷孕'], ['風濕免疫科', '適應症、用法用量、監測、懷孕、哺乳、警語、健保規定、腎功能'],
      ['新陳代謝科', '適應症、用法用量、腎功能、肝功能、生病日、副作用、健保規定、高齡'], ['血液腫瘤科', '適應症、用法用量、腎功能、肝功能、禁忌併用、危害藥品、外滲、健保規定、監測'], ['感染科', '適應症、用法用量、腎功能、肝功能、禁忌併用、相容性、監測、健保規定、懷孕'],
      ['精神科（身心科）', '適應症、用法用量、高齡、禁忌併用、駕駛、停藥、懷孕、哺乳、肝功能'], ['精神科（身心共照）', '適應症、用法用量、高齡、禁忌併用、駕駛、停藥、懷孕、哺乳、肝功能'], ['成癮治療科', '用法用量、管制藥品、停藥、過量、禁忌併用、肝功能'],
      ['心臟血管外科', '圍術期、停藥、腎功能、相容性、給藥、監測、禁忌併用'], ['胸腔外科暨肺癌篩檢', '圍術期、用法用量、腎功能、副作用、健保規定'], ['直腸肛門外科', '用法用量、圍術期、腎功能、副作用、懷孕'], ['一般及消化、微創外科', '圍術期、用法用量、腎功能、相容性、副作用'], ['一般外科', '圍術期、用法用量、腎功能、相容性、副作用'],
      ['泌尿科', '適應症、用法用量、高齡、副作用、禁忌併用、腎功能、健保規定'], ['神經外科', '用法用量、相容性、給藥、腎功能、監測、圍術期'], ['骨科', '用法用量、腎功能、高齡、圍術期、副作用、健保規定、跌倒'], ['整形外科', '用法用量、圍術期、副作用、儲存'],
      ['一般暨乳房外科', '適應症、用法用量、健保規定、副作用、禁忌併用、危害藥品'], ['小兒外科', '兒童劑量、最大劑量、用法用量、腎功能、副作用'], ['復健科', '用法用量、高齡、跌倒、駕駛、腎功能、副作用'], ['眼科', '適應症、用法用量、儲存、健保規定、副作用'],
      ['耳鼻喉科', '適應症、用法用量、兒童劑量、懷孕、高齡、副作用'], ['牙科', '用法用量、兒童劑量、懷孕、哺乳、禁忌併用、過敏、腎功能'], ['皮膚科', '適應症、用法用量、懷孕、哺乳、兒童劑量、監測、健保規定'], ['婦產科', '懷孕、哺乳、適應症、用法用量、禁忌、禁忌併用、健保規定'],
      ['生殖助孕門診', '適應症、用法用量、懷孕、儲存、副作用、健保規定'], ['小兒科', '兒童劑量、最大劑量、用法用量、腎功能、副作用、儲存'], ['放射腫瘤科', '用法用量、副作用、禁忌併用、腎功能'], ['營養諮詢（門診）', '適應症、用法用量、腎功能、相容性、儲存'],
      ['旅遊醫學科', '適應症、用法用量、兒童劑量、懷孕、禁忌、儲存'], ['職業醫學科', '駕駛、跌倒、副作用、禁忌併用'], ['預立醫療照護諮商門診', '用法用量、腎功能、肝功能、給藥、副作用、相容性']].forEach(function (r) { o[r[0]] = r[1].split('、'); });
    return o;
  })();
  /* 同一 ATC 5 碼但用途不同，不自動列為同類：第 5 碼為 X（N05AX、M03BX 除外）與下列各群；控制台〈ATC 共用組〉的「不主動列出」可覆寫 */
  var MIXED5 = ['B01AC', 'C01CA', 'C01EB', 'A07AA', 'H01BA', 'L04AA', 'B03XA', 'A04AD', 'J06BB', 'J05AF'];
  function isMixed(a5) {
    var m = S.boot.cmp && S.boot.cmp.mixed;
    if (m) return m.some(function (p) { return a5.indexOf(p) === 0; });
    return MIXED5.indexOf(a5) >= 0 || (a5.charAt(4) === 'X' && a5 !== 'N05AX' && a5 !== 'M03BX');
  }
  var CK_ROLE = { '醫師': ['ind', 'dose', 'renal', 'liver', 'ci', 'preg', 'lact', 'nhi'], '藥師': ['ind', 'dose', 'renal', 'liver', 'ddi', 'tube', 'nhi', 'store'], '護理師': ['nurse', 'compat', 'tube', 'store', 'warn'], '': ['ind', 'dose', 'renal', 'liver', 'ci', 'ddi'] };
  var CK_LENS = { T01: ['renal'], T02: ['liver'], T03: ['preg', 'lact'], T04: ['peds'], T05: ['older'], T06: ['periop'], T07: ['compat', 'nurse'], T08: ['tube'], T09: ['warn'], T10: ['note', 'monitor'], T11: ['ddi'], T12: ['store'], T14: ['ind', 'nhi'] };

  /* 依原文的行首標頭取段：整行照原文保留，不增刪字。
     a＝開始標頭、z＝結束標頭（其餘標頭視為子項保留）、also＝不在段內時也單獨收的標頭（如透析）、tail＝段後的「依據」來源行 */
  function ckHead(ln) {
    if (/^[（(]?依據/.test(ln)) return '依據';
    var m = ln.match(/^([^\s•·\-–—*　\d（(【][^：:\n]{0,39})[：:]/);
    return m ? m[1].trim() : '';
  }
  function cutSeg(text, a, z, tail, also) {
    var out = [], mode = 'off', any = false;
    String(text || '').split('\n').forEach(function (ln) {
      var h = ckHead(ln);
      if (h) {
        if (a.test(h)) mode = 'on';
        else if (mode === 'on' && !z.test(h)) { /* 子項，留在段內 */ }
        else if (also && also.test(h)) mode = 'one';
        else if (tail && any && h === '依據') mode = 'tail';
        else mode = 'off';
      }
      if (mode !== 'off') { out.push(ln); if (mode !== 'tail') any = true; }
    });
    return any ? out.join('\n').replace(/\s+$/, '') : '';
  }
  function cmpStore() { try { return S.shared ? sessionStorage : localStorage; } catch (e) { return null; } }
  function cmpLoad() {
    if (S.cmpIds) return;
    S.cmpIds = [];
    try { S.cmpIds = (JSON.parse(sessionStorage.getItem('di_cmp') || '[]') || []).filter(function (x) { return typeof x === 'string'; }).slice(0, CMP_MAX); } catch (e) {}
    try { var st = cmpStore(), k = st && JSON.parse(st.getItem('di_ck2') || 'null'); if (Array.isArray(k)) S.cmpKeys = k.filter(function (x) { return !!ckGet(x); }); } catch (e2) {}
  }
  function cmpSave() {
    /* 超過 4 個或一次看一個主題時，清單只在記憶體，不寫入網址與裝置 */
    try { if (S.cmpIds.length > CMP_MAX || S.cmpOne) sessionStorage.removeItem('di_cmp'); else sessionStorage.setItem('di_cmp', JSON.stringify(S.cmpIds)); } catch (e) {}
    drawCmpBar(); cmpMarks(); if (feat('nav')) drawBottom();
  }
  function cmpKeysSave(keys) { S.cmpKeys = keys.slice(); try { var st = cmpStore(); if (st) st.setItem('di_ck2', JSON.stringify(keys)); } catch (e) {} }
  function cmpOk(it) { return !!it && !it.archived; }
  function cmpToggle(id) {
    cmpLoad();
    var i = S.cmpIds.indexOf(id);
    if (i >= 0) S.cmpIds.splice(i, 1);
    else {
      if (!cmpOk(S.byId[id])) return toast('這個品項無法加入比較');
      if (S.cmpIds.length >= cmpMax()) return toast('一次最多比較 ' + cmpMax() + ' 個品項，請先移除一個');
      S.cmpIds.push(id);
    }
    cmpSave();
  }
  function cmpHref(ids, keys) { if (ids.length > CMP_MAX) return '#/cmp'; return '#/cmp/' + ids.map(encodeURIComponent).join(',') + (keys && keys.length ? '/' + keys.join(',') : ''); }
  function cmpBtn(it) {
    if (!feat('cmp') || !cmpOk(it)) return '';
    cmpLoad();
    var on = S.cmpIds.indexOf(it.id) >= 0;
    return '<button type="button" class="cmpadd' + (on ? ' on' : '') + '" data-cmp="' + esc(it.id) + '" aria-pressed="' + on + '" aria-label="' + esc((on ? '移出比較：' : '加入比較：') + it.name) + '">' + (on ? '✓ 已選' : '＋比較') + '</button>';
  }
  function cmpMarks() {
    $$('[data-cmp]').forEach(function (b) {
      var on = S.cmpIds.indexOf(b.dataset.cmp) >= 0, big = b.classList.contains('btn');
      b.classList.toggle('on', on); b.setAttribute('aria-pressed', on);
      b.textContent = big ? (on ? '✓ 已加入比較' : '＋加入比較') : (on ? '✓ 已選' : '＋比較');
    });
  }
  function drawCmpBar() {
    var bar = $('#cmpBar'); if (!bar) return;
    cmpLoad();
    S.cmpIds = S.cmpIds.filter(function (id) { return cmpOk(S.byId[id]); });
    var n = S.cmpIds.length, here = /^#\/(cmp|learn|multi|unit|admin|ui|checks)(\/|$)/.test(location.hash);
    bar.hidden = !feat('cmp') || !n || here;
    document.body.classList.toggle('hascmpbar', !bar.hidden);
    if (bar.hidden) return;
    bar.innerHTML = '<span class="cmpn">已選 ' + n + ' 個品項' + (n < 2 ? '，再選一個就能比較' : '') + '</span><span class="cmpacts"><button type="button" class="btn small" id="cmpClear">清空</button>' +
      '<a class="btn small primary" href="' + (n >= 2 ? cmpHref(S.cmpIds) : '#/cmp') + '">' + (n >= 2 ? '比較 ' + n + ' 個品項' : '看已選品項') + '</a></span>';
    $('#cmpClear').onclick = function () { S.cmpIds = []; cmpSave(); };
  }

  /* 類似產品欄：一行一個標籤；括號內對得到院內現行代碼的才列為候選 */
  /* 類似產品欄的代碼：括號內外都讀；括號外的純英文字須緊接括號或頓號、句號 */
  var simTokens = function (t) {
    var out = [], re = /[.0-9A-Za-z][0-9A-Za-z.+\-]*/g, m, depth = 0, pos = 0, i;
    while ((m = re.exec(t))) {
      for (i = pos; i < m.index; i++) { var ch = t.charAt(i); if (ch === '（' || ch === '(') depth++; else if ((ch === '）' || ch === ')') && depth > 0) depth--; }
      pos = m.index;
      var c = m[0].replace(/[.\-]+$/, '');
      if (c.length < 2 || c.length > 12 || !/[A-Z]/.test(c)) continue;
      var nx = t.charAt(m.index + m[0].length), pv = m.index ? t.charAt(m.index - 1) : '', strong = c.charAt(0) === '.' || /\d/.test(c);
      if (depth > 0 || strong || nx === '' || /[（(、，,。；;\n）)]/.test(nx) || /[：:、]/.test(pv)) out.push(c);
    }
    return out;
  };
  function simGroups(it) {
    var b = S.items[it.id], t = b && b.f ? b.f.similar : '', out = [];
    if (!t) return out;
    String(t).split('\n').forEach(function (ln) {
      var lab = '';
      ln.split(/[；;。]/).forEach(function (cl) {
        var i = cl.search(/[：:]/), pre = i > 0 ? cl.slice(0, i).trim() : '';
        if (pre && pre.length <= 24 && !/[（(【、]/.test(pre)) lab = pre;
        var items = [];
        simTokens(cl).forEach(function (tk) {
          var list = (S.byCode[norm(tk)] || []).filter(function (o) { return o.codes.indexOf(tk) >= 0; });
          list.sort(function (x, y) { return x.codes.length - y.codes.length; });
          if (list[0] && items.indexOf(list[0]) < 0) items.push(list[0]);
        });
        if (!items.length) return;
        var g = out.filter(function (x) { return x.label === (lab || '類似產品'); })[0];
        if (g) items.forEach(function (o) { if (g.items.indexOf(o) < 0) g.items.push(o); }); else out.push({ label: lab || '類似產品', items: items });
      });
    });
    return out;
  }
  function cmpMember(g, o) { return g.members.some(function (m) { return o.codes.indexOf(m) >= 0 || (/^[A-Z]\d{2}([A-Z]([A-Z](\d{2})?)?)?$/.test(m) && !!o.atc && o.atc.indexOf(m) === 0); }); }
  function cmpCustom() { return (S.boot.cmp && S.boot.cmp.groups) || []; }
  /* 候選：類似產品欄 → 自訂群組 → ATC 同類 → 同成分；同一品項只出現在第一個來源 */
  function cmpGroups(it) {
    var used = {}, out = []; used[it.id] = 1;
    var live = function (o) { return cmpOk(o) && o.status !== '已停用' && o.status !== '待上架'; };
    var take = function (list) { return list.filter(function (o) { if (!live(o) || used[o.id]) return false; used[o.id] = 1; return true; }); };
    simGroups(it).forEach(function (g) { var l = take(g.items); if (l.length) out.push({ src: 'sim', label: g.label, tag: '類似產品欄，藥師撰寫', items: l }); });
    cmpCustom().forEach(function (g) {
      if (!cmpMember(g, it)) return;
      var l = take(S.index.filter(function (o) { return cmpMember(g, o); }));
      if (l.length) out.push({ src: 'grp', label: g.name, tag: g.type + '，藥師指定', items: l, note: g.note });
    });
    if (it.atc && !/^(B05|V)/.test(it.atc) && isMixed(it.atc.slice(0, 5))) out.mixed = it.atc.slice(0, 5);
    else if (it.atc && !/^(B05|V)/.test(it.atc)) {
      var l5 = take(S.index.filter(function (o) { return !!o.atc && o.atc.slice(0, 5) === it.atc.slice(0, 5) && o.atc !== it.atc; }));
      if (l5.length) out.push({ src: 'atc', label: '同一藥理分類' + (ATC3[it.atc.slice(0, 4)] ? '：' + ATC3[it.atc.slice(0, 4)] : ''), tag: '成分不同，不代表可互換', items: l5 });
    }
    var same = take(sameGroups(it).same);
    if (same.length) out.push({ src: 'same', label: '同成分', tag: '規格、途徑或劑型可能不同', items: same });
    return out;
  }
  /* 同成分、同途徑的不同含量收成一列，其餘放在「另有 n 個規格」 */
  function cmpRows(list) {
    var by = {}, order = [];
    list.slice().sort(function (a, b) { return a.name.localeCompare(b.name); }).forEach(function (o) {
      var k = o.atc && o.ingKey ? o.atc + '|' + o.ingKey + '|' + routeOf(o).r : o.id;
      if (!by[k]) { by[k] = []; order.push(k); } by[k].push(o);
    });
    var row = function (o) { return itemRow(o, '', null, '', routeChip(o)); };
    return '<ul class="results">' + order.map(function (k) {
      var g = by[k];
      return row(g[0]) + (g.length > 1 ? '<li class="more"><details><summary>同成分另有 ' + (g.length - 1) + ' 個規格</summary><ul class="results">' + g.slice(1).map(row).join('') + '</ul></details></li>' : '');
    }).join('') + '</ul>';
  }
  function cmpFilter(it, list, f) {
    var r = routeOf(it).r;
    return list.filter(function (o) { return (!f.route || routeOf(o).r === r) && (!f.single || !isCombo(o)) && (!f.combo || isCombo(o)); });
  }
  function cmpChips(it, list, gi) {
    if (list.length <= CMP_MAX) return '';
    var r = routeOf(it).r, nr = r ? cmpFilter(it, list, { route: 1 }).length : 0, nc = cmpFilter(it, list, { combo: 1 }).length, ns = list.length - nc, b = [];
    if (nr && nr < list.length) b.push(['route', '同途徑（' + r + '）', nr]);
    if (nc && ns) { b.push(['single', '單方', ns]); b.push(['combo', '複方', nc]); }
    return b.length ? '<div class="linkrow cfs" data-cfs="' + gi + '">' + b.map(function (x) { return '<button type="button" class="btn small" data-cf="' + x[0] + '" aria-pressed="false">' + esc(x[1]) + ' ' + x[2] + '</button>'; }).join('') + '</div>' : '';
  }
  function cmpBlock(it) {
    if (!feat('cmp')) return '';
    cmpLoad();
    var gs = cmpGroups(it);
    S._cg = { it: it, gs: gs };
    var mix = gs.mixed ? '<p class="notice">這個藥理分類（' + esc(gs.mixed) + '）內的成分用途不同，不自動列為同類；請用藥師指定群組或自行挑選。</p>' : '';
    var h = '<div class="cmpblock" id="cmpBlock"><h3>同類品項比較</h3>';
    if (!gs.length) return h + (mix || '<p class="muted small">沒有可自動列出的同類品項' + (it.atc ? '' : '（此品項尚未分類）') + '。</p>') + '<p class="muted small">可以在搜尋結果按「＋比較」自行挑選。</p><p>' + cmpBigBtn(it) + '</p></div>';
    h += '<p class="muted small">按「＋比較」選取，最多 ' + cmpMax() + ' 個。列在同一組不代表可以互換；換藥前請核對適應症、劑量與病人狀況。' + routeNote(gs.reduce(function (a, g) { return a.concat(g.items); }, [])) + '</p>';
    var simText = (S.items[it.id] && S.items[it.id].f && S.items[it.id].f.similar) || '';
    if (simText && gs.some(function (g) { return g.src === 'sim'; })) h += '<div class="simraw"><div class="cksrc">類似產品欄原文（藥師撰寫；互換限制與換算以這段文字為準）</div><div class="ckbody">' + codeTx(simText, 'similar', it.id) + '</div></div>';
    gs.forEach(function (g, i) { h += '<h4>' + esc(g.label) + ' <span class="chip">' + esc(g.tag) + '</span></h4>' + cmpChips(it, g.items, i) + '<div data-cg="' + i + '">' + cmpRows(g.items) + '</div>'; });
    return h + mix + '<p class="linkrow">' + cmpBigBtn(it) + '<button type="button" class="btn primary" id="cmpGo">開始比較</button></p></div>';
  }
  function cmpBigBtn(it) {
    if (!cmpOk(it)) return '';
    var on = S.cmpIds.indexOf(it.id) >= 0;
    return '<button type="button" class="btn' + (on ? ' on' : '') + '" data-cmp="' + esc(it.id) + '" aria-pressed="' + on + '">' + (on ? '✓ 已加入比較' : '＋加入比較') + '</button>';
  }

  /* 一格的內容：parts＝[{ label, text, whole }]；state＝ok／empty／noseg／sus／held／wait */
  function ckCell(it, c) {
    var b = S.items[it.id];
    if (!b) return { state: 'wait', parts: [] };
    if (b.held) return { state: 'held', parts: [] };
    if (isSuspended(it, '全部')) return { state: 'sus', parts: [] };
    var f = b.f || {}, parts = [], had = false, sus = false;
    c.src.forEach(function (s) {
      var t = f[s.f];
      if (!t) { var sec = SECTIONS.filter(function (x) { return x.id === FIELD_SEC[s.f]; })[0]; if (sec && isSuspended(it, sec.name)) sus = true; return; }
      had = true;
      var x = s.tag ? tagSeg(t, s.tag) : s.a ? cutSeg(t, s.a, s.z, s.tail, s.also) : String(t).replace(/\s+$/, '');
      if (x) parts.push({ f: s.f, label: F[s.f] || s.f, text: x });
      else if (s.whole) parts.push({ f: s.f, label: F[s.f] || s.f, text: String(t).replace(/\s+$/, ''), whole: true });
    });
    if (parts.length && (c.k === 'compat' || c.k === 'tube') && parts.every(function (p) { return /^\s*不適用/.test(p.text); })) return { state: 'na', parts: parts, text: parts.map(function (p) { return p.text; }).join('\n') };
    return { state: parts.length ? 'ok' : sus ? 'sus' : had ? 'noseg' : 'empty', parts: parts, text: parts.map(function (p) { return p.text; }).join('\n') };
  }
  function ckStateText(st, c) {
    return { wait: '載入中…', held: '待上架，暫不提供', sus: '這一段目前暫停顯示，請洽藥師', noseg: '原文沒有標示「' + c.n + '」的段落，請看整欄原文', empty: c.k === 'ddi' ? '尚未建置（不代表沒有交互作用）' : '尚未建置' }[st] || '';
  }
  function cmpPresets() { return (S.boot.cmp && S.boot.cmp.presets) || []; }
  /* 目前科別：剛看過的科別頁 → 本班場域 → 個人資料的單位 */
  function cmpDepts() { return [S.cmpDept, S.place, S.boot.user.profile && S.boot.user.profile.unit].filter(function (x, i, a) { return x && a.indexOf(x) === i; }); }
  /* 預設項目：控制台「科別＋職類」→ 控制台「科別」→ 內建科別建議（草案，護理師不自動套用）→ 職類 */
  function cmpDeptSet() {
    var ds = cmpDepts(), ps = cmpPresets(), i, p, k;
    for (i = 0; i < ds.length; i++) {
      p = ps.filter(function (x) { return (x.depts || []).indexOf(ds[i]) >= 0 && x.role === S.role; })[0] || ps.filter(function (x) { return (x.depts || []).indexOf(ds[i]) >= 0 && x.role === '全部'; })[0];
      if (p && (k = ckKeys(p.keys)).length) return { keys: k, label: ds[i] + '常看項目', auto: true };
      if (Object.prototype.hasOwnProperty.call(CK_DEPT, ds[i])) return { keys: ckKeys(CK_DEPT[ds[i]]), label: ds[i] + '常看項目（草案）', auto: S.role !== '護理師' };
    }
    return null;
  }
  function cmpRoleKeys() {
    var ps = cmpPresets().filter(function (p) { return p.role === S.role && !(p.depts || []).length; })[0];
    if (ps) { var k = ckKeys(ps.keys); if (k.length) return k; }
    return (CK_ROLE[S.role] || CK_ROLE['']).slice();
  }
  function cmpDefaultKeys() { var d = cmpDeptSet(); return d && d.auto ? d.keys.slice() : cmpRoleKeys(); }
  function cmpTitle() { return feat('nav') ? '並排比較' : '同類比較'; }
  function cmpShared(ids) {
    var its = ids.map(function (id) { return S.byId[id]; });
    var a5 = its[0].atc ? its[0].atc.slice(0, 5) : '';
    if (a5 && !isMixed(a5) && its.every(function (o) { return o.atc && o.atc.slice(0, 5) === a5; })) return true;
    if (its[0].atc && its.every(function (o) { return o.atc === its[0].atc; })) return true;
    if (its.every(function (o) { return o.ingKey && o.ingKey === its[0].ingKey; })) return true;
    if (cmpCustom().some(function (g) { return its.every(function (o) { return cmpMember(g, o); }); })) return true;
    return its.some(function (o) { var l = []; simGroups(o).forEach(function (g) { l = l.concat(g.items.map(function (x) { return x.id; })); }); return its.every(function (x) { return x.id === o.id || l.indexOf(x.id) >= 0; }); });
  }




  document.addEventListener('click', function (e) {
    var f = e.target && e.target.closest ? e.target.closest('[data-cf]') : null;
    if (f && S._cg) {
      var bar = f.parentNode, gi = Number(bar.dataset.cfs), on = f.getAttribute('aria-pressed') !== 'true', q = {};
      f.setAttribute('aria-pressed', on); f.classList.toggle('on', on);
      if (on && f.dataset.cf !== 'route') $$('[data-cf]', bar).forEach(function (x) { if (x !== f && x.dataset.cf !== 'route') { x.setAttribute('aria-pressed', 'false'); x.classList.remove('on'); } });
      $$('[data-cf][aria-pressed=true]', bar).forEach(function (x) { q[x.dataset.cf] = 1; });
      var l = cmpFilter(S._cg.it, S._cg.gs[gi].items, q);
      $('[data-cg="' + gi + '"]').innerHTML = l.length ? cmpRows(l) : '<p class="muted small">沒有符合的品項。</p>';
      return;
    }
    var gp = e.target && e.target.closest ? e.target.closest('[data-gpgo]') : null;
    if (gp) { var gi2 = $$('input:checked', gp.closest('.gpick')).map(function (x) { return x.value; }); if (gi2.length > CMP_MAX) { S.cmpIds = gi2; cmpSave(); } location.hash = cmpHref(gi2); return; }
    var b = e.target && e.target.closest ? e.target.closest('[data-cmp]') : null;
    if (!b || b.dataset.rm) return;
    e.preventDefault(); e.stopPropagation(); cmpToggle(b.dataset.cmp);
  });

  document.addEventListener('change', function (e) {
    var g = e.target && e.target.closest ? e.target.closest('.gpick') : null; if (!g || e.target.type !== 'checkbox') return;
    var l = $$('input:checked', g), b = $('[data-gpgo]', g), M = cmpMax();
    if (l.length > M) { e.target.checked = false; toast('一次最多比較 ' + M + ' 個'); l = $$('input:checked', g); }
    b.disabled = l.length < 2; b.textContent = l.length < 2 ? '請勾選 2 至 ' + M + ' 個' : '比較所選 ' + l.length + ' 個';
  });

  /* =========================================================
   * 2.0：圖示、量測、答案卡、快速查詢、代碼預覽、視圖、段落地圖、多藥同看
   * 內容一律取自手冊原文；不改寫、不排名、不推薦
   * ========================================================= */
  var IC = {
    search: '<circle cx="11" cy="11" r="7"/><path d="m20 20-4-4"/>', moon: '<path d="M20 14.5A8.5 8.5 0 0 1 9.5 4a8.5 8.5 0 1 0 10.5 10.500Z"/>', menu: '<path d="M4 7h16M4 12h16M4 17h16"/>',
    dose: '<path d="M4.8 19.200a4.5 4.5 0 0 1 0-6.400l8-8a4.5 4.5 0 0 1 6.4 6.400l-8 8a4.5 4.5 0 0 1-6.4 0ZM8.8 8.800l6.4 6.4"/>', safety: '<path d="M12 3 5 6v5.500c0 4.3 2.9 7.7 7 9.5 4.1-1.8 7-5.2 7-9.500V6l-7-3ZM12 8.500v4M12 15.800v.1"/>',
    admin: '<path d="m18 3 3 3M19.5 4.5 16 8M9 6l9 9M16.5 13.5 9.5 20.500H3.500V14.500l7-7M12 10l-2.5 2.500M9 13l-2.5 2.5"/>', patient: '<path d="M4 5h16v11H11l-5 4v-4H4V5ZM8 9h8M8 12h5"/>',
    info: '<path d="M6 3h8l4 4v14H6V3ZM14 3v4h4M9 12h6M9 16h6"/>', items: '<path d="M4 8l8-4 8 4v8l-8 4-8-4V8ZM4 8l8 4 8-4M12 12v8"/>',
    star: '<path d="m12 4 2.4 5.1 5.6.700-4.1 3.8 1.1 5.500L12 16.4 7 19.100l1.1-5.500L4 9.800l5.6-.700L12 4Z"/>', dept: '<path d="M4 20V8l8-4 8 4v12M9 20v-5h6v5M9 10h.1M15 10h.1"/>', clock: '<circle cx="12" cy="12" r="8"/><path d="M12 8v4l3 2"/>',
    cmp: '<path d="M4 5h6v14H4zM14 5h6v14h-6z"/>', multi: '<path d="M8 6h12M8 12h12M8 18h12M4 6h.1M4 12h.1M4 18h.1"/>', map: '<path d="M4 4h9v9H4zM16 4h4v5h-4zM16 12h4v8h-4zM4 16h9v4H4z"/>', learn: '<path d="M7 7V4h13v12h-3M4 8h13v12H4zM8 13h5"/>',
    report: '<path d="M5 20V11M10 20V5M15 20v-7M20 20V8"/>', bell: '<path d="M6 16V11a6 6 0 0 1 12 0v5l1.5 2h-15L6 16ZM10 20.500h4"/>', gear: '<path d="M4 7h9M17 7h3M4 17h3M11 17h9"/><circle cx="15" cy="7" r="2"/><circle cx="9" cy="17" r="2"/>', out: '<path d="M10 4H5v16h5M14 8l4 4-4 4M18 12H9"/>',
    x: '<path d="m6 6 12 12M18 6 6 18"/>', go: '<path d="m9 6 6 6-6 6"/>', pin: '<path d="M9 4h6l-1 6 3 3H7l3-3-1-6ZM12 13v7"/>', user: '<circle cx="12" cy="8" r="4"/><path d="M4.5 20c1.2-3.6 4-5 7.5-5s6.3 1.4 7.5 5"/>', flag: '<path d="M6 21V4M6 5h12l-2.5 4L18 13H6"/>', list: '<path d="M5 6h6M5 12h14M5 18h10"/>'
  };
  function ic(n) { return '<svg class="ic" viewBox="0 0 24 24" aria-hidden="true">' + (IC[n] || '') + '</svg>'; }
  function secOf(f) { return FIELD_SEC[f] || 'info'; }

  /* ---------- 量測：只記區間與功能名稱，不含帳號、品項或輸入內容 ---------- */
  function ui(name) { S.events.push({ c: '', f: 'ui:' + name }); }
  var PB = [50, 100, 200, 300, 500, 1000, 1500, 2500, 4000, 6000, 10000, 99999];
  function pf(k, v) { for (var i = 0; i < PB.length; i++) if (v <= PB[i]) { S.events.push({ c: '', f: 'pf:' + k + ':' + PB[i] }); return; } }
  var PV = { inp: 0, cls: 0, lcp: 0 };
  (function () {
    if (!window.PerformanceObserver) return;
    var ob = function (t, fn, o) { try { new PerformanceObserver(function (l) { l.getEntries().forEach(fn); }).observe(Object.assign({ type: t, buffered: true }, o || {})); } catch (e) {} };
    ob('event', function (e) { if (e.interactionId && e.duration > PV.inp) PV.inp = e.duration; }, { durationThreshold: 40 });
    ob('layout-shift', function (e) { if (!e.hadRecentInput) PV.cls += e.value; });
    ob('largest-contentful-paint', function (e) { PV.lcp = e.startTime; });
  })();
  function pfFlush() {
    if (!S.session || S._pfDone) return;
    if (PV.lcp) { pf('lcp', PV.lcp); PV.lcp = 0; }
    if (PV.inp) { pf('inp', PV.inp); PV.inp = 0; }
    if (!S._pfCls) { S._pfCls = 1; pf('cls', Math.round(PV.cls * 1000)); }
  }
  document.addEventListener('visibilitychange', function () { if (document.hidden) pfFlush(); }, true);

  /* ---------- 依主題取原文段落（與比較畫面同一套規則） ---------- */
  function ckOf(field, seg) {
    seg = seg || '';
    if (field === 'adj') return /腎|renal/i.test(seg) ? CK_BY.renal : /肝|hepatic/i.test(seg) ? CK_BY.liver : ckWhole('adj');
    if (field === 'dose' && /child|ped|兒/i.test(seg)) return CK_BY.peds;
    if (field === 'dose' && /max|最大/i.test(seg)) return CK_BY.max;
    if (field === 'dose' && /older|高齡/i.test(seg)) return CK_BY.older;
    if (field === 'nurse' && seg) { var t = CK.filter(function (c) { return c.src.length === 1 && c.src[0].tag && (c.n === seg || c.src[0].tag.test(seg)); })[0]; return seg === '高齡' ? CK_BY.older : t || ckGet('tag_' + seg) || CK_BY.nurse; }
    if (field === 'pregtxt') return CK_BY.preg;
    return CK_BY[field] && CK_BY[field].src[0].f === field && !CK_BY[field].src[0].tag && !CK_BY[field].src[0].a ? CK_BY[field] : ckWhole(field);
  }
  function ckWhole(f) { return { k: 'f_' + f, n: F[f] || f, src: [{ f: f }] }; }
  function ckAny(k) { var m = /^f_([a-z_]+)$/.exec(k || ''); return m ? (F[m[1]] ? ckWhole(m[1]) : null) : ckGet(k); }
  function needItems(ids) {
    var miss = ids.filter(function (id) { return S.byId[id] && !S.items[id]; });
    if (!miss.length) return Promise.resolve();
    return api('items', { ids: miss }).then(function (r) { Object.keys(r.items || {}).forEach(function (id) { S.items[id] = r.items[id]; }); });
  }

  /* =========================================================
   * 2.1：內文藥名連結
   * 名單每次載入時由已同步的品項（名稱、別名、中文商品名）產生；程式內不放院內品項
   * 只比對整個字完全相同；連結只包在文字外層，字元不變
   * ========================================================= */
  /* 名稱裡的鹽類與劑型用字：取成分名時略去 */
  var NM_SALT = /^(sodium|potassium|calcium|magnesium|hcl|hydrochloride|dihydrochloride|hydrobromide|sulfate|sulphate|acetate|maleate|besylate|besilate|mesylate|mesilate|dimesylate|esylate|phosphate|diphosphate|tartrate|bitartrate|citrate|fumarate|hemifumarate|succinate|lactate|nitrate|tosylate|bromide|chloride|malate|pamoate|gluconate|propionate|dipropionate|valerate|furoate|acetonide|trihydrate|monohydrate|dihydrate|hemihydrate|anhydrous|arginine|tromethamine|trometamol|disoproxil|alafenamide|medoxomil|cilexetil|proxetil|axetil|etexilate|disodium|dipotassium|meglumine|ditosylate|camsylate|isethionate|micronized|liposomal|pegylated|human|recombinant|decanoate|enanthate|palmitate|hexahydrate|micronised|base|edisylate|sesquihydrate|estolate|stearate|xinafoate|olamine|lysine|bisulfate|pentahydrate)$/i;
  var NM_FORM = /^(tab|tabs|tablet|tablets|cap|caps|capsule|capsules|inj|injection|injections|injectable|for|in|with|and|of|oral|solution|sol|sol'n|soln|suspension|susp|powder|powd|syrup|cream|crm|ointment|oint|gel|lotion|patch|patches|spray|nasal|inhaler|inhalation|inhal|nebulizer|nebules|ophthalmic|oph|ophth|eye|ear|otic|drop|drops|topical|vaginal|rectal|suppository|supp|enema|film|coated|enteric|ec|sr|xr|er|cr|mr|la|xl|od|odt|ir|dr|extended|sustained|controlled|modified|prolonged|delayed|release|released|retard|chewable|dispersible|orally|disintegrating|effervescent|sublingual|sl|buccal|iv|im|sc|subcutaneous|intravenous|intramuscular|intravitreal|intrathecal|infusion|concentrate|lyophilized|lyophilised|prefilled|pre-filled|syringe|pen|vial|ampoule|amp|bottle|bag|penfill|cartridge|kit|set|dry|liquid|granule|granules|sachet|emulsion|elixir|implant|depot|long-acting|turbuhaler|evohaler|accuhaler|respimat|ellipta|breezhaler|handihaler|diskus|hfa|mdi|dpi|adult|pediatric|child|infant|sterile|water|forte|plus|once|weekly|daily|per|dose|doses|unit|units|soft|hard|sugar|gargle|mouthwash|paste|jelly|foam|shampoo|scalp|transdermal|system|irrigation|dialysis|lozenge|troche|tincture|stick|wash|cleanser|plaster|preservative|free)$/i;
  /* 會和一般英文字、檢驗項目或營養素混淆，或太籠統的字：單獨出現時不連結 */
  var NM_STOP = 'sodium potassium calcium magnesium chloride phosphate acetate citrate sulfate nitrate glucose dextrose sucrose lactose mannitol water saline iron ferric ferrous zinc copper selenium oxygen urea ethanol alcohol glycerin glycerol amino acid acids vitamin vitamins mineral minerals multivitamin human animal plasma serum blood serum protein albumin insulin starch sugar enzyme enzymes lipid fat oil honey stable active basic simple packet normal regular standard mixed mixture compound complex formula combination rabies mumps measles rubella varicella tetanus influenza hepatitis pneumococcal vaccine vaccines antivenom antitoxin globulin immunoglobulin immune toxoid virus bacteria lauryl kaolin charcoal contrast barium tracer needle needles filter device lancet strip strips gauze placebo control test extract herbal aqua sterile phenol menthol camphor paraffin petrolatum silver hydrogen carbon carbonate bicarbonate hydroxide oxide peroxide trace element elements interferon heparinoid estrogen estrogens progestin steroid steroids antacid antacids opioid opioids statin statins penicillins cephalosporins tablet capsule solution suspension injection powder cream total factor factors premix neutral advance active essential ultra maxi balance combi purified central peripheral antifungal antibacterial antiseptic inactivated attenuated liposome liposomal extractum types setron acetal penicillin povidone conjugated succinylated recombinant aluminium aluminum bismuth methyl benzyl ethinyl chloral castor polyethylene bacillus japanese respiratory clostridium lactated amylase glyceryl rotavirus thrombin fibrin 白蛋白 皮質醇 黃體素'.split(' ');
  /* 國際通用的同一成分兩種寫法；藥師確認後由管理頁開啟才生效 */
  var NM_SYN = [['rifampin', 'rifampicin'], ['acetaminophen', 'paracetamol'], ['epinephrine', 'adrenaline'], ['norepinephrine', 'noradrenaline'], ['albuterol', 'salbutamol'], ['levalbuterol', 'levosalbutamol'], ['cyclosporine', 'ciclosporin', 'cyclosporin'], ['leucovorin', 'folinic acid'], ['levoleucovorin', 'levofolinate', 'levofolinic acid'], ['meperidine', 'pethidine'], ['glyburide', 'glibenclamide'], ['isoproterenol', 'isoprenaline'], ['phenobarbital', 'phenobarbitone'], ['valproic acid', 'valproate', 'divalproex'], ['aspirin', 'acetylsalicylic acid'], ['penicillin g', 'benzylpenicillin'], ['amphotericin b', 'amphotericin'], ['mesalamine', 'mesalazine'], ['nitroglycerin', 'glyceryl trinitrate'], ['furosemide', 'frusemide'], ['acyclovir', 'aciclovir'], ['cephalexin', 'cefalexin'], ['cephradine', 'cefradine'], ['cefazolin', 'cephazolin'], ['hydroxyurea', 'hydroxycarbamide'], ['mercaptopurine', '6-mercaptopurine'], ['fluorouracil', '5-fluorouracil'], ['mycophenolate mofetil', 'mycophenolate'], ['vitamin k1', 'phytonadione', 'phytomenadione'], ['thiamine', 'thiamin'], ['ergonovine', 'ergometrine'], ['methylergonovine', 'methylergometrine'], ['trihexyphenidyl', 'benzhexol'], ['dicyclomine', 'dicycloverine'], ['chlorpheniramine', 'chlorphenamine'], ['torsemide', 'torasemide'], ['lidocaine', 'lignocaine'], ['tetracaine', 'amethocaine'], ['estradiol', 'oestradiol'], ['methimazole', 'thiamazole'], ['succinylcholine', 'suxamethonium'], ['glycopyrrolate', 'glycopyrronium'], ['simethicone', 'simeticone'], ['oxytetracycline', 'terramycin'], ['bcg', 'bacillus calmette-guerin'], ['vasopressin', 'argipressin'], ['somatropin', 'growth hormone'], ['alteplase', 'rt-pa'], ['ketorolac', 'ketorolac tromethamine'], ['sulfamethoxazole/trimethoprim', 'co-trimoxazole', 'cotrimoxazole']];
  var NM = null; /* { m: Map 名稱 → [品項 id], f: 首字 → 名稱最多幾個字, zh: 前兩字 → [名稱], syn: 名稱 → 對應名稱 } */
  function nmWords(s) { return String(s).toLowerCase().match(/[a-z][a-z0-9'\-]*/g) || []; }
  function nmOk(n) { return !/^(water|fat) soluble|^types? \d/.test(n) && !NM_SALT.test(n) && !NM_FORM.test(n) && n.replace(/[^a-z]/g, '').length >= 5 && NM_STOP.indexOf(n) < 0; }
  /* 後面接這些字時，第一個字單獨不能代表該成分（例：lactic acid、trastuzumab emtansine） */
  var NM_PAIR = /^(acid|acids|glycol|oil|hydroxide|oxide|salicylate|estradiol|estrogens?|picosulfate|emtansine|deruxtecan|govitecan|vedotin|ozogamicin|tirumotecan|vaccine|virus|toxoids?|immune|immunoglobulin|globulin|factors?|complex|mixture|soluble|peroxide|chloride|bicarbonate)$/i;
  function nmIngr(name) {
    var out = [], put = function (x) { if (out.indexOf(x) < 0 && nmOk(x)) out.push(x); };
    String(name).replace(/[（(].*?[）)]/g, ' ').replace(/\s(as|eq)\s.*$/i, ' ').split(/[\/／+＋,，、&]|\sand\s|\swith\s/i).forEach(function (p) {
      var w = nmWords(p.split(/(?:^|\s)\d/)[0]);
      while (w.length > 1 && /^(sterile|recombinant|purified|live|human|dried)$/.test(w[0])) { w.shift(); if (w.length > 1 && w[0] === 'sodium') w.shift(); }
      var i = w.findIndex(function (x) { return NM_FORM.test(x) || /(coated|release|acting|dried|filled)$/.test(x) || /^(f|c|sod|hbr|br|h2o)$/.test(x); });
      if (i >= 0) w = w.slice(0, i);
      if (!w.length || w.length > 4 || w[0] === 'as') return;
      put(w.join(' '));
      var core = w.slice(); while (core.length > 1 && NM_SALT.test(core[core.length - 1])) core.pop();
      if (core.length === 2 && NM_SALT.test(core[0])) core.shift();
      put(core.join(' '));
      if (core.length > 1 && !NM_PAIR.test(core[1]) && !NM_SALT.test(core[0])) put(core[0]);
    });
    return out;
  }
  function nmBrand(it) {
    var out = [];
    it.aliases.forEach(function (a) { String(a).split(/[；;、,，\/]/).forEach(function (x) { x = x.trim().replace(/[®™]/g, ''); if (/^[A-Za-z][A-Za-z0-9'\- ]{2,29}$/.test(x) && !/^vit\b/i.test(x)) out.push(x.toLowerCase()); }); });
    (it.cn || []).forEach(function (c) { var m = String(c).match(/([A-Za-z][A-Za-z0-9'\-]{3,24})\s*$/); if (m) out.push(m[1].toLowerCase()); });
    return out.filter(function (x) { return nmOk(x) && !NM_FORM.test(x) && !NM_SALT.test(x); });
  }
  /* 中文商品名：去掉廠名引號、括號、劑型與含量，留 3 個字以上才用 */
  function nmZh(it) {
    return (it.cn || []).map(function (c) {
      var s = String(c).replace(/["“”「」『』'＂][^"“”「」『』'＂]{1,10}["“”「」『』'＂]/g, '').replace(/[（(].*?[）)]/g, '').trim();
      var m = s.match(/^[\u4e00-\u9fff]+/); if (!m) return '';
      return m[0].replace(/(持續性|長效|緩釋|控釋|持效|腸溶|速溶|口溶|口腔|口服|靜脈|皮下|肌肉|凍晶|乾粉|濃縮|預充填|針筒裝|眼用|點眼|鼻用|外用|膜衣|糖衣|發泡|咀嚼|軟|硬|注射|吸入|輸注|懸浮|懸液|溶液|乳膏|軟膏|凝膠|貼片|噴|膠囊|錠|散|粉|液|糖漿|滴|栓|藥膏|膏|劑|用).*$/, '');
    }).filter(function (x) { return x.length >= 3 && NM_STOP.indexOf(x) < 0; });
  }
  function nmBuild() {
    var m = new Map(), f = {}, zh = {}, put = function (n, id) { var l = m.get(n); if (!l) m.set(n, l = []); if (l.indexOf(id) < 0) l.push(id); };
    S.index.forEach(function (it) {
      if (it.archived || it.status === '已停用') return;
      nmIngr(it.name).concat(nmBrand(it)).forEach(function (n) { put(n, it.id); });
      nmZh(it).forEach(function (n) { put(n, it.id); var k = n.slice(0, 2); zh[k] = zh[k] || []; if (zh[k].indexOf(n) < 0) zh[k].push(n); });
    });
    var syn = {};
    if (feat('syn')) NM_SYN.forEach(function (g) { var ids = []; g.forEach(function (n) { (m.get(n) || []).forEach(function (id) { if (ids.indexOf(id) < 0) ids.push(id); }); }); if (ids.length) g.forEach(function (n) { if (!m.get(n)) syn[n] = 1; ids.forEach(function (id) { put(n, id); }); }); });
    m.forEach(function (v, n) { if (/^[a-z0-9]/.test(n)) { var w = nmTok(n); f[w[0]] = Math.max(f[w[0]] || 0, w.length); } });
    Object.keys(zh).forEach(function (k) { zh[k].sort(function (a, b) { return b.length - a.length; }); });
    NM = { m: m, f: f, zh: zh, syn: syn, src: S.index };
    return NM;
  }
  function nmTok(s) { return String(s).toLowerCase().match(/[a-z0-9][a-z0-9'\-]*/g) || []; }
  function names() { return NM && NM.src === S.index && NM.sy === feat('syn') ? NM : ((NM = nmBuild()).sy = feat('syn'), NM); }
  /* 名稱對應的品項；在自己的藥品頁上，自己的成分名不連結。複方頁提到其中一個成分時，連到其他含該成分的品項 */
  function nmIds(n, self) {
    var l = names().m.get(n) || [], me = self && l.indexOf(self) >= 0 ? S.byId[self] : null;
    if (!me) return l;
    var parts = me.name.replace(/[（(].*?[）)]/g, ' ').split(/[\/／+＋]/).filter(function (p) { return nmWords(p).some(function (w) { return w.length > 4 && !NM_FORM.test(w) && !NM_SALT.test(w); }); });
    return parts.length > 1 ? l.filter(function (id) { var o = S.byId[id]; return id !== self && !(o.ingKey && o.ingKey === me.ingKey); }) : [];
  }
  /* 找出內文中的代碼與藥名：回傳 [{ s, e, c | n }]，依位置排列、不重疊 */
  function nmScan(t, self) {
    var N = names(), out = [], re = /[.0-9A-Za-z][0-9A-Za-z.+\-']*|[\u4e00-\u9fff]+/g, m, tk = [], i, me = self && S.byId[self], codes = {};
    simTokens(t).forEach(function (c) { if (/[.\d]/.test(c) || /^[A-Z]{3,}$/.test(c)) codes[c] = 1; });
    while ((m = re.exec(t))) {
      var w = m[0], s = m.index;
      if (/^[\u4e00-\u9fff]/.test(w)) {
        for (i = 0; i < w.length - 2; i++) { var z = N.zh[w.substr(i, 2)], hit = z && z.filter(function (x) { return w.substr(i, x.length) === x; })[0]; if (hit && nmIds(hit, self).length) { out.push({ s: s + i, e: s + i + hit.length, n: hit }); i += hit.length - 1; } }
        continue;
      }
      var cw = w.replace(/[.\-']+$/, '');
      if (codes[cw] && (S.byCode[norm(cw)] || []).some(function (o) { return o.codes.indexOf(cw) >= 0; }) && !(me && me.codes.indexOf(cw) >= 0)) { out.push({ s: s, e: s + cw.length, c: cw }); continue; }
      tk.push([s, w]);
    }
    /* 英文名稱：由長到短比對連續的字；字與字之間只允許空白或連字號 */
    var W = []; tk.forEach(function (x) { var r = /[0-9A-Za-z][0-9A-Za-z\-']*/g, q; while ((q = r.exec(x[1]))) { var y = q[0].replace(/[\-']+$/, ''); if (y) W.push({ s: x[0] + q.index, e: x[0] + q.index + y.length, w: y.toLowerCase() }); } });
    for (i = 0; i < W.length; i++) {
      var max = N.f[W[i].w] || 0, done = false;
      for (var k = Math.min(max, W.length - i); k > 0 && !done; k--) {
        var n = W[i].w, ok = true;
        for (var j = 1; j < k; j++) { if (!/^[ \u00a0]$/.test(t.slice(W[i + j - 1].e, W[i + j].s))) { ok = false; break; } n += ' ' + W[i + j].w; }
        if (ok && N.m.has(n)) { done = true; if (nmIds(n, self).length) out.push({ s: W[i].s, e: W[i + k - 1].e, n: n }); i += k - 1; }
      }
      /* 以連字號相連的複方（例 a-b）逐段再試 */
      if (!done && W[i].w.indexOf('-') > 0) { var o = 0; W[i].w.split('-').forEach(function (p) { if (N.m.has(p) && nmIds(p, self).length) out.push({ s: W[i].s + o, e: W[i].s + o + p.length, n: p }); o += p.length + 1; }); }
    }
    return out.sort(function (a, b) { return a.s - b.s; });
  }

  /* 內文轉成可點的連結；網址、字號等欄位不處理；成分欄的賦形劑之後不連結 */
  var NM_SKIP = { link: 1, pi: 1, route: 1, license: 1 };
  function codeTx(t, k, self) {
    t = String(t == null ? '' : t);
    if (!t || !feat('link') || NM_SKIP[k]) return esc(t);
    var r = nmScan(t, self), stop = k === 'ingr' ? t.search(/賦形劑|輔劑|不含/) : -1, out = '', p = 0;
    r.forEach(function (x) {
      if (stop >= 0 && x.s > stop) return;
      var w = t.slice(x.s, x.e);
      out += esc(t.slice(p, x.s)) + '<span class="dl" role="button" tabindex="0" aria-haspopup="dialog" ' + (x.c ? 'data-code="' + esc(x.c) + '"' : 'data-nm="' + esc(x.n) + '"') + (self ? ' data-self="' + esc(self) + '"' : '') + '>' + esc(w) + '</span>'; p = x.e;
    });
    return out + esc(t.slice(p));
  }
  function closePop() { var p = $('.pop'); if (p) { var b = p._b; p.remove(); $$('.popbg').forEach(function (x) { x.remove(); }); if (b && b.isConnected) { b.removeAttribute('aria-expanded'); b.classList.remove('now'); } return b; } }
  function openPop(b) {
    closePop();
    var c = b.dataset.code, n = b.dataset.nm, l = c ? (S.byCode[norm(c)] || []).filter(function (o) { return o.codes.indexOf(c) >= 0; }) : nmIds(n, b.dataset.self).map(function (id) { return S.byId[id]; }).filter(Boolean);
    if (!l.length) return;
    var narrow = window.innerWidth < 860, p = document.createElement('div');
    p.className = 'pop' + (narrow ? ' sheet' : ''); p.setAttribute('role', 'dialog'); p.setAttribute('aria-label', b.textContent + '：院內品項');
    l = l.slice().sort(function (x, y) { return (x.status === '已停用') - (y.status === '已停用') || x.name.localeCompare(y.name); });
    p.innerHTML = '<div class="poph"><b>' + esc(b.textContent) + '</b><span class="muted small">' + (l.length > 1 ? '院內 ' + l.length + ' 個品項，請核對規格與途徑' : '院內品項') + (names().syn[n] ? '｜依別名對照' : '') + '</span><button type="button" class="icon" data-popx aria-label="關閉">' + ic('x') + '</button></div><div class="popl">' +
      l.map(function (o) { return '<div class="popi"><div class="rname">' + esc(o.name) + '</div><div class="rmeta">' + o.codes.map(function (x) { return '<span class="code">' + esc(x) + '</span>'; }).join('') + routeChip(o) + badges(o, true) + '</div><div class="linkrow"><a class="btn small" href="#/item/' + encodeURIComponent(o.id) + '">開啟藥品頁</a>' + cmpBtn(o) + '</div></div>'; }).join('') + '</div>';
    p._b = b; b.classList.add('now'); b.setAttribute('aria-expanded', 'true');
    if (narrow) { var bg = document.createElement('div'); bg.className = 'popbg'; document.body.appendChild(bg); }
    document.body.appendChild(p);
    var r = b.getBoundingClientRect();
    if (narrow) { var over = r.bottom + 24 - (window.innerHeight - p.offsetHeight); if (over > 0 && !b.closest('.modal')) window.scrollBy(0, Math.min(over, r.top - 136)); }
    else {
      var w = p.offsetWidth, below = r.bottom + 8 + p.offsetHeight < window.innerHeight - 16;
      p.style.left = Math.max(16, Math.min(r.left, document.documentElement.clientWidth - w - 16)) + 'px';
      p.style.top = (window.scrollY + (below ? r.bottom + 8 : Math.max(72, r.top - p.offsetHeight - 8))) + 'px';
    }
    var a = $('a', p); if (a) a.focus({ preventScroll: true });
    ui('code');
  }

  /* ---------- 答案卡 ---------- */
  function ansGroups(hits) {
    var l = hits.filter(function (h) { return h.it.status !== '已停用' && cmpOk(h.it) && (/^(代碼|名稱|中文名|別名)$/.test(h.why)); });
    if (!l.length) return [];
    var top = l[0].s >= 1000 ? 1000 : l[0].s >= 300 ? 300 : 0;
    var by = {}, order = [];
    l.filter(function (h) { return h.s >= top; }).forEach(function (h) { var k = h.it.ingKey ? h.it.ingKey : h.it.id; if (!by[k]) { by[k] = []; order.push(k); } by[k].push(h.it); });
    /* 「vancomycin hcl」與「vancomycin hcl powder for injection」視為同一成分 */
    order.slice().sort(function (a, b) { return b.length - a.length; }).forEach(function (k) { var p = order.filter(function (x) { return x !== k && by[x] && k.indexOf(x + ' ') === 0; })[0]; if (p) { by[p] = by[p].concat(by[k]); delete by[k]; } });
    return order.filter(function (k) { return by[k]; }).map(function (k) { return by[k]; });
  }
  /* 不同成分，或同成分不同途徑，都先讓使用者選，不自動代選 */
  function ansPicks(gs) {
    var out = []; gs.forEach(function (g) { var rt = {}; g.forEach(function (o) { var r = routeOf(o).r || '途徑未標示'; if (!rt[r]) { rt[r] = 1; out.push({ it: o, r: r }); } }); }); return out;
  }
  function ansBody(it, ck) {
    var x = ckCell(it, ck);
    if (x.state === 'wait') return { x: x, h: '<p class="atext loading">載入中…</p>' };
    if (x.state !== 'ok' && x.state !== 'na') return { x: x, h: '<div class="atext muted">' + esc(ckStateText(x.state, ck)) + '</div>' };
    return { x: x, h: x.parts.map(function (p) {
      var long = p.text.length > 150 || p.text.split('\n').length > 6;
      return '<div class="atext">' + (x.parts.length > 1 || p.whole ? '<div class="cksrc">' + esc(p.label) + (p.whole ? '｜原文未分段，以下為整欄' : '') + '</div>' : '') + '<div class="ckbody' + (long ? ' clip' : '') + '">' + codeTx(p.text, p.f, it.id) + '</div>' + (long ? '<button type="button" class="ckmore" data-more="1">顯示全文</button>' : '') + '</div>';
    }).join('') };
  }
  function fuText(it, f) { var b = S.items[it.id], d = b && b.fu && b.fu[f]; return d ? '修正 ' + d : ''; }
  function ansCard(gs, intent, sel, inPal) {
    var ck = ckOf(intent.field, intent.seg), sec = secOf(ck.src[0].f);
    var pk = sel ? [] : ansPicks(gs);
    if (pk.length > 1) {
      return '<section class="ans s-' + sec + '"><header><span class="band">' + ic(sec) + esc(ck.n) + '</span><h2>' + (gs.length > 1 ? '有 ' + gs.length + ' 個藥符合，先選一個' : '同成分有不同途徑，先選一個') + '</h2></header><div class="pick">' + pk.slice(0, 8).map(function (x) { return '<button type="button" class="btn small" data-apick="' + esc(x.it.id) + '">' + esc(x.it.name.replace(/(\s|）)\d.*$/, '$1').trim().slice(0, 48)) + '｜' + esc(x.r) + '</button>'; }).join('') + '</div><footer>' + (pk.length > 8 ? '只列前 8 個；多打幾個字可以縮小範圍。' : '') + '</footer></section>';
    }
    var it = (sel && S.byId[sel]) || gs[0][0], g = gs.filter(function (x) { return x.indexOf(it) >= 0; })[0] || [it], b = ansBody(it, ck), f = (b.x.parts[0] || ck.src[0]).f, seg = intent.seg || '';
    return '<section class="ans s-' + sec + '" data-ans="' + esc(it.id) + '" data-ck="' + esc(ck.k) + '"><header><span class="band">' + ic(sec) + esc(ck.n) + '</span><h2>' + esc(it.name) + '</h2><div class="rmeta">' + it.codes.map(function (c) { return '<span class="code">' + esc(c) + '</span>'; }).join('') + routeChip(it) + badges(it, true) + '</div></header>' +
      (g.length > 1 ? '<div class="specs" role="group" aria-label="同成分其他規格">' + g.slice(0, 8).map(function (o) { return '<button type="button" class="btn small' + (o === it ? ' on' : '') + '" aria-pressed="' + (o === it) + '" data-apick="' + esc(o.id) + '">' + esc([o.codes[0], [routeOf(o).r, (o.name.match(/\d[\d.,]*\s*(?:mg|mcg|g|units?|IU|mL|%)(?:\s*\/\s*[\d.]*\s*\w+)?/i) || [''])[0]].filter(String).join(' ')].filter(String).join('｜')) + '</button>'; }).join('') + '</div>' : '') +
      b.h + '<footer><a href="#/item/' + encodeURIComponent(it.id) + '/' + f + (seg ? '/' + encodeURIComponent(seg) : '') + '">' + (inPal ? '開啟這一段' : '看整欄原文') + '</a>' + (learnOn() && b.x.state === 'ok' ? '<button type="button" class="lk" data-ladd="' + esc(it.codes[0]) + '|' + esc(ck.k) + '">加入複習</button>' : '') +
      '<span>手冊「' + esc(F[f] || f) + '」欄原文' + (fuText(it, f) ? '｜' + esc(fuText(it, f)) : '') + '</span></footer></section>';
  }
  function ansSeen(it, ck, state) {
    var sig = it.id + ck.k; if (S._ansSig === sig) return; S._ansSig = sig;
    ui('ask'); track(it.codes[0], ck.src[0].f); if (state === 'empty' || state === 'noseg') track(it.codes[0], 'nil:' + ck.k);
    seenSeg(it, ck);
  }
  function wireAns(box, redraw) {
    $$('[data-apick]', box).forEach(function (b) { b.onclick = function () { redraw(b.dataset.apick); }; });
    $$('[data-more]', box).forEach(function (b) { var bx = b.previousElementSibling; if (bx && bx.scrollHeight <= bx.clientHeight + 2) { bx.classList.remove('clip'); b.hidden = true; } b.onclick = function () { var on = bx.classList.toggle('clip'); b.textContent = on ? '顯示全文' : '收合'; }; });
  }
  /* 搜尋頁最上方的答案卡 */
  function drawAns(box, gs, intent, sel) {
    if (!box || !gs.length) return;
    box.innerHTML = ansCard(gs, intent, sel);
    wireAns(box, function (id) { drawAns(box, gs, intent, id); });
    var a = $('[data-ans]', box); if (!a) return;
    var it = S.byId[a.dataset.ans], ck = ckOf(intent.field, intent.seg);
    if (!S.items[it.id]) return void needItems([it.id]).then(function () { if (S.items[it.id] && box.isConnected) drawAns(box, gs, intent, it.id); }).catch(function (e) { toast(errText(e)); });
    ansSeen(it, ck, ckCell(it, ck).state);
  }

  /* ---------- 快速查詢視窗：Ctrl＋K、「/」、點搜尋框 ---------- */
  function cmds() {
    var l = feat('nav') ? [['藥品分類', '#/class/all', 'map', true], ['本單位', '#/mine', 'dept', true], ['其他科別或場域', '#/browse', 'dept', true], ['並排比較', '#/cmp', 'cmp', feat('cmp')], ['複習', '#/learn', 'learn', learnOn()], ['我的常用藥', '#/fav', 'star', !S.shared], ['異動公告', '#/changes', 'bell', true], ['我的資料與回報', '#/me', 'user', true], ['資料完整度', '#/checks', 'list', S.role === '藥師' || S.boot.user.isAdmin], ['管理', '#/admin', 'gear', S.boot.user.isAdmin]]
      : [['同類比較', '#/cmp', 'cmp', feat('cmp')], ['多藥同看', '#/multi', 'multi', feat('read')], ['藥品地圖', '#/map', 'map', feat('map')], ['今日複習', '#/learn', 'learn', learnOn()], ['單位月報', '#/unit', 'report', feat('map')], ['我的常用藥', '#/fav', 'star', !S.shared], ['依常見問題、科別或場域', '#/browse', 'dept', true], ['異動公告', '#/changes', 'bell', true], ['我的回報', '#/myreports', 'flag', true], ['資料完整度', '#/checks', 'list', S.role === '藥師' || S.boot.user.isAdmin], ['管理', '#/admin', 'gear', S.boot.user.isAdmin]];
    return l.filter(function (x) { return x[3]; });
  }
  function openPal(v) {
    if ($('.pal') || !S.boot) return;
    var back = document.activeElement, p = document.createElement('div'); p.className = 'pal';
    p.innerHTML = '<div class="palbox" role="dialog" aria-modal="true" aria-label="快速查詢"><form class="palin" autocomplete="off">' + ic('search') + '<label class="sr" for="pq">查藥品、段落、科別或功能</label><input id="pq" type="search" role="combobox" aria-expanded="true" aria-controls="pls" aria-autocomplete="list" enterkeyhint="search" spellcheck="false" placeholder="藥名、代碼；加「腎」「懷孕」直接看段落"><button type="button" class="icon" data-pclose aria-label="關閉">' + ic('x') + '</button></form><div class="palls" id="pls" tabindex="-1" role="listbox" aria-label="結果"></div></div>';
    document.body.appendChild(p); document.body.style.overflow = 'hidden';
    var q = $('#pq'), box = $('#pls'), act = 0, sel = '', tm;
    q.value = v || ''; q.focus(); ui('pal');
    var close = function () { clearTimeout(tm); p.remove(); document.body.style.overflow = ''; if (back && back.focus && back.id !== 'q') back.focus({ preventScroll: true }); };
    S._palClose = close;
    var rows = [], add = function (href, icon, html, extra) { rows.push(1); return '<a class="pr" role="option" id="pr' + (rows.length - 1) + '" href="' + href + '" tabindex="-1">' + ic(icon) + '<span class="pn">' + html + '</span>' + (extra || '') + '</a>'; };
    var itRow = function (it, qq, lens) { return add('#/item/' + encodeURIComponent(it.id) + (lens ? '/' + lens.field + '/' + encodeURIComponent(lens.seg || '') : ''), 'dose', hl(it.name, qq), '<span class="rmeta"><span class="code">' + esc(it.codes[0]) + '</span>' + (it.hi === 'Y' ? '<span class="chip hi">高警訊</span>' : '') + (it.status === '暫時缺藥' ? '<span class="chip warn">缺藥</span>' : '') + '</span>'); };
    var mark = function () { $$('.pr', box).forEach(function (a, i) { a.classList.toggle('on', i === act); a.setAttribute('aria-selected', String(i === act)); if (i === act) { q.setAttribute('aria-activedescendant', a.id); a.scrollIntoView({ block: 'nearest' }); } }); };
    var draw = function () {
      rows = []; act = 0; var raw = q.value.trim(), h = '';
      if (!raw) {
        var pick = function (t, l) { l = l.filter(function (it, i, a) { return it && cmpOk(it) && a.indexOf(it) === i; }).slice(0, 5); return l.length ? '<h3>' + t + '</h3>' + l.map(function (it) { return itRow(it); }).join('') : ''; };
        if (learnOn() && dueN()) h += '<h3>今天</h3>' + add('#/learn/go', 'learn', '今日複習', '<span class="chip">' + dueN() + ' 張到期</span>');
        if (!S.shared) h += pick('最近查過', S.recent.map(function (id) { return S.byId[id]; })) + pick('我的常用藥', S.fav.map(function (c) { return (S.byCode[norm(c)] || [])[0]; }));
        var u = S.place || (S.boot.user.profile && S.boot.user.profile.unit); h += pick('本單位常查', ((S.boot.unitTop || {})[u] || []).map(function (id) { return S.byId[id]; }));
        h += '<h3>功能</h3>' + cmds().map(function (c) { return add(c[1], c[2], esc(c[0])); }).join('');
      } else {
        var pr = parseQuery(raw), r = search(pr.q), live = r.hits.filter(function (x) { return x.it.status !== '已停用'; }), gs = pr.intent ? ansGroups(r.hits) : [];
        if (gs.length) h += ansCard(gs, pr.intent, sel, true);
        var n = norm(raw), cm = cmds().filter(function (c) { return norm(c[0]).indexOf(n) >= 0; }), dp = (S.boot.depts || []).filter(function (d) { return norm(d.name).indexOf(n) >= 0; }).slice(0, 4);
        if (cm.length) h += '<h3>功能</h3>' + cm.map(function (c) { return add(c[1], c[2], esc(c[0])); }).join('');
        if (dp.length) h += '<h3>科別與場域</h3>' + dp.map(function (d) { return add('#/dept/' + encodeURIComponent(d.name), 'dept', esc(d.name)) + (feat('nav') ? add(classHref(d.name), 'map', esc(d.name + '的藥品分類')) : ''); }).join('');
        var show = live.slice(0, gs.length ? 5 : 8);
        if (show.length) h += '<h3>藥品' + (r.note ? '（' + esc(r.note) + '）' : '') + '</h3>' + show.map(function (x) { return itRow(x.it, pr.q, pr.intent); }).join('');
        else if (r.fuzzy.length) h += '<h3>可能要找的藥（拼字相近，不代表相同）</h3>' + r.fuzzy.slice(0, 5).map(function (x) { return itRow(x.it, '', pr.intent); }).join('');
        h += add('#/s/' + encodeURIComponent(raw), 'search', live.length ? '看全部 ' + live.length + ' 個結果' : '在院內藥品主檔查「' + esc(raw) + '」');
      }
      box.innerHTML = h; box.scrollTop = 0; mark();
      wireAns(box, function (id) { sel = id; draw(); box.focus({ preventScroll: true }); });
      var a = $('[data-ans]', box);
      if (a) {
        var it = S.byId[a.dataset.ans], ck = ckAny(a.dataset.ck);
        if (!S.items[it.id]) needItems([it.id]).then(function () { if (p.isConnected && S.items[it.id]) draw(); }).catch(function () {});
        else { clearTimeout(tm); tm = setTimeout(function () { ansSeen(it, ck, ckCell(it, ck).state); }, 1200); }
      }
    };
    var go = function (a) { if (!a) return; var h = a.getAttribute('href'); close(); if (location.hash === h) route(); else location.hash = h; };
    q.oninput = function () { sel = ''; clearTimeout(q._t); q._t = setTimeout(draw, 60); };
    $('form', p).onsubmit = function (e) {
      e.preventDefault(); clearTimeout(q._t);
      var raw = q.value.trim(); if (raw && act === 0) { var pr = parseQuery(raw), it = directHit(pr); if (it) { close(); location.hash = '#/item/' + encodeURIComponent(it.id) + (pr.intent ? '/' + pr.intent.field + '/' + encodeURIComponent(pr.intent.seg || '') : ''); return; } }
      draw0(); go($$('.pr', box)[act]);
    };
    var draw0 = function () { if (q._v !== q.value) { var a = act; draw(); act = a; mark(); } };
    p.addEventListener('keydown', function (e) {
      var n = $$('.pr', box).length;
      if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); close(); }
      else if (e.key === 'ArrowDown') { e.preventDefault(); act = Math.min(n - 1, act + 1); mark(); q.focus(); }
      else if (e.key === 'ArrowUp') { e.preventDefault(); act = Math.max(0, act - 1); mark(); q.focus(); }
      else if (e.key === 'Enter' && e.target === box) { e.preventDefault(); go($$('.pr', box)[act]); }
      else if (e.key === 'Tab') { var f = $$('button,a[href]:not(.pr),input', p).filter(function (x) { return x.offsetParent; }), i = f.indexOf(document.activeElement); if (e.shiftKey ? i <= 0 : i === f.length - 1) { e.preventDefault(); f[e.shiftKey ? f.length - 1 : 0].focus(); } }
    });
    p.addEventListener('click', function (e) {
      if (e.target === p || e.target.closest('[data-pclose]')) return close();
      var a = e.target.closest('a[href]'); if (a) { e.preventDefault(); go(a); }
    });
    draw();
  }

  /* ---------- 三種視圖：只改段落順序；個人順序只記段落名稱 ---------- */
  var VIEWS = [['處方', '醫師'], ['調劑', '藥師'], ['給藥', '護理師']];
  function vStore() { try { return S.shared ? sessionStorage : localStorage; } catch (e) { return null; } }
  function vGet(k) { try { return vStore().getItem(k) || ''; } catch (e) { return ''; } }
  function vSet(k, v) { try { if (v) vStore().setItem(k, v); else vStore().removeItem(k); } catch (e) {} }
  function vRole() { if (!feat('read')) return S.role; var v = VIEWS.filter(function (x) { return x[0] === vGet('di_view'); })[0]; return v ? v[1] : S.role; }
  function secOrder() {
    var o = (ROLE_ORDER[vRole()] || ROLE_ORDER['醫師']).slice();
    if (!feat('read')) return o;
    var c = vGet('di_so').split(',').filter(function (x) { return o.indexOf(x) >= 0; });
    return c.length === o.length ? c : o;
  }
  function viewSwitch() {
    var r = vRole(), own = !!vGet('di_so');
    return '<div class="linkrow"><span class="vlabel">段落順序</span><div class="views" role="group" aria-label="段落順序">' + VIEWS.map(function (v) { var on = !own && v[1] === r; return '<button type="button" data-view="' + v[0] + '" class="' + (on ? 'on' : '') + '" aria-pressed="' + on + '">' + v[0] + '</button>'; }).join('') + '</div><span class="muted small">' + (own ? '目前用你自訂的段落順序' : '依工作情境排列，內容都相同') + '</span></div>';
  }
  function secMap(it, body, sheet) {
    var f = body.f || {};
    return '<h2>目錄</h2><ul class="smlist">' + secOrder().map(function (sid) {
      var s = SECTIONS.filter(function (x) { return x.id === sid; })[0], sus = isSuspended(it, s.name);
      return '<li class="s-' + sid + '" draggable="' + (sheet ? 'false' : 'true') + '" data-sid="' + sid + '"><a class="sh" draggable="false" href="#sec-' + sid + '" data-go="sec-' + sid + '">' + esc(s.name) + '</a>' + (sus ? '' : s.fields.filter(function (k) { return f[k]; }).map(function (k) { return '<a draggable="false" href="#fld-' + k + '" data-go="fld-' + k + '">' + esc(F[k].replace(/（.*$/, '')) + '</a>'; }).join('')) + '<span class="mv" hidden><button type="button" class="btn small" data-mv="-1" aria-label="' + esc(s.name) + '往前">往前</button><button type="button" class="btn small" data-mv="1" aria-label="' + esc(s.name) + '往後">往後</button></span></li>';
    }).join('') + '</ul><div class="linkrow"><button type="button" class="lk" data-smedit>調整順序</button>' + (vGet('di_so') ? '<button type="button" class="lk" data-smreset>還原</button>' : '') + '</div>';
  }
  function wireMap(box, sheet) {
    if (!box) return;
    $$('[data-go]', box).forEach(function (a) { a.onclick = function (e) { e.preventDefault(); if (sheet) closeModal(); var el = $('#' + a.dataset.go); if (el) { el.scrollIntoView({ block: 'start' }); el.setAttribute('tabindex', '-1'); el.focus({ preventScroll: true }); } ui('smap'); }; });
    var save = function (list) { vSet('di_so', list.join(',')); if (sheet) closeModal(); var y = window.scrollY; route(true); window.scrollTo(0, y); };
    var ids = function () { return $$('[data-sid]', box).map(function (x) { return x.dataset.sid; }); };
    var ed = $('[data-smedit]', box); if (ed) ed.onclick = function () { var on = $('.mv', box).hidden; $$('.mv', box).forEach(function (x) { x.hidden = !on; }); ed.textContent = on ? '完成' : '調整順序'; };
    var rs = $('[data-smreset]', box); if (rs) rs.onclick = function () { vSet('di_so', ''); if (sheet) closeModal(); route(true); };
    $$('[data-mv]', box).forEach(function (b) { b.onclick = function () { var l = ids(), sid = b.closest('[data-sid]').dataset.sid, i = l.indexOf(sid), j = i + Number(b.dataset.mv); if (j < 0 || j >= l.length) return; l.splice(i, 1); l.splice(j, 0, sid); save(l); }; });
    var drag = '';
    $$('li[draggable=true]', box).forEach(function (li) {
      li.addEventListener('dragstart', function (e) { drag = li.dataset.sid; e.dataTransfer.effectAllowed = 'move'; try { e.dataTransfer.setData('text/plain', drag); } catch (x) {} });
      li.addEventListener('dragover', function (e) { if (drag) e.preventDefault(); });
      li.addEventListener('drop', function (e) { e.preventDefault(); var l = ids(), to = li.dataset.sid; if (!drag || drag === to) return; l.splice(l.indexOf(drag), 1); l.splice(l.indexOf(to), 0, drag); drag = ''; save(l); });
    });
  }
  var smOb = null;
  function wireRead(it, body) {
    if (smOb) { smOb.disconnect(); smOb = null; }
    if (!feat('read')) return;
    $$('[data-view]').forEach(function (b) { b.onclick = function () { vSet('di_view', b.dataset.view); vSet('di_so', ''); ui('view'); route(true); }; });
    wireMap($('.smap'), false);
    var bs = $('#btnSec'); if (bs) bs.onclick = function () { modal('目錄', secMap(it, body, true).replace('<h2>目錄</h2>', '') + '<div class="actions"><button type="button" class="btn" data-close>關閉</button></div>'); wireMap($('#modalBody'), true); };
    if (!window.IntersectionObserver) return;
    var vis = {}; smOb = new IntersectionObserver(function (es) {
      es.forEach(function (e) { vis[e.target.id] = e.isIntersecting; });
      var first = $$('.section,.field').filter(function (x) { return x.id && vis[x.id]; }).sort(function (a, b) { return (a.classList.contains('section') - b.classList.contains('section')); })[0];
      var cur = first && first.id, sec = first && (first.closest('.section') || first).id;
      $$('.smap [data-go]').forEach(function (a) { var on = a.dataset.go === cur; a.classList.toggle('now', on); if (on) a.setAttribute('aria-current', 'true'); else a.removeAttribute('aria-current'); });
      $$('.secnav a').forEach(function (a) { a.classList.toggle('on', 'sec-' + a.dataset.sec === sec); });
    }, { rootMargin: '-120px 0px -65% 0px' });
    $$('.section,.section .field').forEach(function (x) { if (x.id) smOb.observe(x); });
  }


  /* ---------- 多藥同看：清單只在記憶體，不寫入網址與裝置 ---------- */
  var MU_MAX = 12;

  /* ---------- 複習的本機資料：只存處置代碼、項目代號、日期；共用電腦只在記憶體 ---------- */
  function learnOn() { return feat('learn'); }
  function tday(n) { var d = new Date(Date.now() + (n || 0) * 864e5); return new Date(d.getTime() + 288e5).toISOString().slice(0, 10); }
  function h32(s) { var h = 0; for (var i = 0; i < s.length; i++) h = (Math.imul(h, 31) + s.charCodeAt(i)) >>> 0; return h.toString(36); }
  function lKey() { return 'di_lrn_' + h32(S.boot.user.email); }
  function lGet() {
    if (S.shared) return (S._lrn = S._lrn || { v: 1, c: {}, s: {}, log: {} });
    var o = null; try { o = JSON.parse(localStorage.getItem(lKey()) || 'null'); } catch (e) {}
    return o && o.v === 1 ? o : { v: 1, c: {}, s: {}, log: {} };
  }
  function lPut(o) { if (S.shared) { S._lrn = o; return true; } try { localStorage.setItem(lKey(), JSON.stringify(o)); return true; } catch (e) { toast('這台裝置無法儲存複習紀錄'); return false; } }
  function lText(code, k) { var it = (S.byCode[norm(code)] || []).filter(function (o) { return o.codes.indexOf(code) >= 0; })[0], c = ckAny(k); if (!it || !c) return null; var x = ckCell(it, c); return { it: it, c: c, x: x }; }
  function lAdd(code, k, quiet) {
    var o = lGet(), id = code + '|' + k; if (o.c[id]) { if (!quiet) toast('已在複習清單內'); return false; }
    var t = lText(code, k); if (!t || t.x.state !== 'ok') { if (!quiet) toast('這一段沒有可複習的原文'); return false; }
    o.c[id] = { i: 0, d: tday(), h: h32(t.x.text) }; delete o.s[id]; if (!lPut(o)) return false;
    if (!quiet) toast(S.shared ? '已加入；共用電腦登出後不保留' : '已加入複習，今天就可以練'); ui('ladd'); drawBottom(); return true;
  }
  function dueL() { if (!learnOn()) return []; var o = lGet(), t = tday(); return Object.keys(o.c).filter(function (k) { return o.c[k].d <= t && S.byCode[norm(k.split('|')[0])]; }).sort(function (a, b) { return o.c[a].d < o.c[b].d ? -1 : 1; }); }
  function dueN() { return dueL().length; }
  /* 同一段 30 天內在不同日查過 2 次，詢問是否加入 */
  function seenSeg(it, ck) {
    if (!learnOn() || S.shared || !ck) return false;
    var o = lGet(), id = it.codes[0] + '|' + ck.k, t = tday(), cut = tday(-30); if (o.c[id] || o.s[id] === 'x') return false;
    Object.keys(o.s).forEach(function (k) { if (o.s[k] !== 'x') { o.s[k] = o.s[k].filter(function (d) { return d >= cut; }); if (!o.s[k].length) delete o.s[k]; } });
    var l = o.s[id] || []; if (l.indexOf(t) < 0) l.push(t); o.s[id] = l; lPut(o);
    return l.length >= 2;
  }
  function askAdd(el, it, ck) {
    el.insertAdjacentHTML('beforeend', '<div class="askadd"><span>這一段 30 天內查過 2 次以上，要加入複習嗎？</span><button type="button" class="btn small" data-ladd="' + esc(it.codes[0] + '|' + ck.k) + '">加入複習</button><button type="button" class="lk" data-lno="' + esc(it.codes[0] + '|' + ck.k) + '">不用</button></div>');
  }

  /* ---------- 按需載入的模組 ---------- */
  function mod(name, fn, args, keep) {
    var run = function () { window.DIM[name](X)[fn].apply(null, args || []); };
    window.DIM = window.DIM || {}; if (window.DIM[name]) return run();
    if (!keep) setMain('<div class="loading" role="status"><span class="sr">載入中</span><i class="skel"></i><i class="skel"></i><i class="skel"></i></div>', '');
    var h = location.hash, s = document.createElement('script'); s.src = 'mod-' + name + '.js?v=' + encodeURIComponent(S.cfg.build || '');
    s.onload = function () { if (location.hash === h && S.boot) run(); }; s.onerror = function () { s.remove(); if (!keep) setMain('<p class="msg">這一頁無法載入，請確認網路後重新整理。</p>', ''); };
    document.head.appendChild(s);
  }
  var X = { ansBody: ansBody, ckKeys: ckKeys, ckStateText: ckStateText, cmpCustom: cmpCustom, cmpDefaultKeys: cmpDefaultKeys, cmpDeptSet: cmpDeptSet, cmpKeysSave: cmpKeysSave, cmpLoad: cmpLoad, cmpMax: cmpMax, cmpMember: cmpMember, cmpOk: cmpOk, cmpPresets: cmpPresets, cmpRoleKeys: cmpRoleKeys, cmpSave: cmpSave, cmpShared: cmpShared, cmpStore: cmpStore, cmpTitle: cmpTitle, copyText: copyText, directHit: directHit, nm: nm, openX: openX, route: route, routeNote: routeNote, track: track, wireAns: wireAns, xEntries: xEntries, get CK_BY() { return CK_BY; }, get CK_LENS() { return CK_LENS; }, get CMP_MAX() { return CMP_MAX; }, get FIELD_SEC() { return FIELD_SEC; }, get LENSES() { return LENSES; }, get MU_MAX() { return MU_MAX; }, names: names, nmScan: nmScan, get NM_FORM() { return NM_FORM; }, get NM_SALT() { return NM_SALT; }, get NM_SKIP() { return NM_SKIP; }, get NM_SYN() { return NM_SYN; }, $: $, $$: $$, get ATC1() { return ATC1; }, get ATC2() { return ATC2; }, get ATC3() { return ATC3; }, get CK() { return CK; }, get CORE() { return CORE; }, get F() { return F; }, get HUE() { return HUE; }, get IC() { return IC; }, S: S, get SECTIONS() { return SECTIONS; }, api: api, applyBoot: applyBoot, badges: badges, check: check, checksBlock: checksBlock, ckAny: ckAny, ckCell: ckCell, ckGet: ckGet, closeModal: closeModal, cmpDepts: cmpDepts, cmpGroups: cmpGroups, cmpReps: cmpReps, codeChips: codeChips, codeTx: codeTx, get NM_STOP() { return NM_STOP; }, ingLabel: ingLabel, cmpLinks5: cmpLinks5, grpTitle: grpTitle, cmpHref: cmpHref, mod: mod, deptData: deptData, deptListHtml: deptListHtml, deptListWire: deptListWire, classHref: classHref, myUnit: myUnit, deptByName: deptByName, deptMatch: deptMatch, drawBottom: drawBottom, dueL: dueL, errText: errText, esc: esc, feat: feat, fmtTime: fmtTime, fuText: fuText, h32: h32, has: has, hasRange: hasRange, ic: ic, isCombo: isCombo, isLive: isLive, itemRow: itemRow, kwMatch: kwMatch, lAdd: lAdd, lGet: lGet, lPut: lPut, lText: lText, loadAll: loadAll, loadChanged: loadChanged, loadX: loadX, modal: modal, needItems: needItems, norm: norm, openReport: openReport, routeChip: routeChip, search: search, secOf: secOf, setMain: setMain, start: start, tday: tday, toast: toast, ui: ui, viewHome: viewHome };

  document.addEventListener('click', function (e) {
    var t = e.target && e.target.closest ? e.target : null; if (!t) return;
    if (t.closest('[data-popx],.popbg')) { var pb = closePop(); if (pb && pb.isConnected) pb.focus({ preventScroll: true }); return; }
    var c = t.closest('.dl'); if (c) { e.preventDefault(); var open = $('.pop'), same = open && open._b === c; closePop(); if (!same) openPop(c); return; }
    if ($('.pop') && (!t.closest('.pop') || t.closest('.pop a'))) closePop();
    var a = t.closest('[data-ladd]'); if (a) { var s = a.dataset.ladd.split('|'); lAdd(s[0], s.slice(1).join('|')); var bx = a.closest('.askadd'); if (bx) bx.remove(); return; }
    var n = t.closest('[data-lno]'); if (n) { var o = lGet(); o.s[n.dataset.lno] = 'x'; lPut(o); n.closest('.askadd').remove(); }
  });
  document.addEventListener('keydown', function (e) {
    if (e.key === 'Escape' && $('.pop')) { var pb = closePop(); if (pb && pb.isConnected) pb.focus({ preventScroll: true }); }
    if ((e.key === 'Enter' || e.key === ' ') && e.target && e.target.classList && e.target.classList.contains('dl')) { e.preventDefault(); e.target.click(); }
    if (e.key === 'Tab' && $('.pop.sheet')) { var pf2 = $$('a[href],button', $('.pop')), pi = pf2.indexOf(document.activeElement); if (e.shiftKey ? pi <= 0 : pi === pf2.length - 1) { e.preventDefault(); pf2[e.shiftKey ? pf2.length - 1 : 0].focus(); } }
    if ((e.ctrlKey || e.metaKey) && !e.altKey && !e.shiftKey && e.key.toLowerCase() === 'k' && feat('ask') && !$('#app').hidden) { e.preventDefault(); if ($('.pal')) S._palClose(); else if ($('#modal').hidden) openPal(''); }
  });

  /* ---------- 事件 ---------- */
  $('#q').addEventListener('click', function () { if (feat('ask')) openPal(this.value); });
  $('#searchForm').addEventListener('submit', function (e) {
    e.preventDefault();
    var raw = $('#q').value.trim(); if (!raw) return;
    var p = parseQuery(raw), it = directHit(p);
    if (it) location.hash = '#/item/' + encodeURIComponent(it.id) + (p.intent ? '/' + p.intent.field + '/' + encodeURIComponent(p.intent.seg || '') : '');
    else location.hash = '#/s/' + encodeURIComponent(raw);
    $('#q').blur();
  });
  document.addEventListener('keydown', function (e) {
    if (e.key === '/' && !/input|textarea|select/i.test(document.activeElement.tagName) && !$('#app').hidden && $('#modal').hidden && !$('.pal')) { e.preventDefault(); if (feat('ask')) openPal(''); else $('#q').focus(); }
    if (e.key === 'Escape' && !$('#modal').hidden) closeModal();
    if ((e.key === 'ArrowDown' || e.key === 'ArrowUp') && /^#\/(s|lens|dept)\//.test(location.hash) && !/input|textarea|select/i.test(document.activeElement.tagName || '')) {
      var links = $$('.result a'); if (!links.length) return;
      var i = links.indexOf(document.activeElement);
      i = e.key === 'ArrowDown' ? Math.min(links.length - 1, i + 1) : Math.max(0, i - 1);
      links[i].focus(); e.preventDefault();
    }
    if (e.key === 'ArrowDown' && document.activeElement === $('#q')) { var l = $('.result a'); if (l) { l.focus(); e.preventDefault(); } }
  });
  $('#btnMenu').innerHTML = ic('menu'); $('#btnNight').innerHTML = ic('moon');
  $$('#login [data-ic], #app [data-ic]').forEach(function (e) { e.insertAdjacentHTML('afterbegin', ic(e.dataset.ic)); });
  if (/Mac|iPhone|iPad/.test(navigator.platform)) { var kb = $('.search kbd'); if (kb) kb.textContent = '⌘K'; }
  if (window.innerWidth < 640) $('#q').placeholder = '藥名或代碼';
  $('#btnMenu').onclick = function () { var m = $('#menu'); m.hidden = !m.hidden; this.setAttribute('aria-expanded', String(!m.hidden)); };
  $('#btnNight').onclick = function () {
    var on = document.body.classList.toggle('night'); this.setAttribute('aria-pressed', String(on));
    try { localStorage.setItem('di_night', on ? '1' : '0'); } catch (e) {}
  };
  $('#btnLogout').onclick = function () { logout('已登出。'); };
  $('#btnProfile').onclick = function () { $('#menu').hidden = true; openProfile(false); };
  /* 頁面之間以系統轉場銜接；瀏覽器不支援或設定減少動態時直接切換 */
  window.addEventListener('hashchange', function () {
    var t = performance.now(), go = function () { route(); pf('nav', performance.now() - t); };
    if (!document.startViewTransition || document.hidden || window.matchMedia('(prefers-reduced-motion:reduce)').matches) return go();
    var v = document.startViewTransition(go), no = function () {}; v.ready.catch(no); v.finished.catch(no); v.updateCallbackDone.catch(no);
  });
  document.addEventListener('click', function (e) { if (!$('#menu').hidden && !e.target.closest('#menu,#btnMenu')) $('#menu').hidden = true; });

  start();
})();
