/**
 * 院內藥物資訊查詢系統｜後端（Apps Script，綁定「藥品治療手冊_控制台」）
 * 版本：1.0.0
 *
 * 原則
 * - 主表（工作表1，IMPORTRANGE 自來源表「新手冊」）為唯一內容來源；本程式不改寫任何主表文字。
 * - 依欄名（表頭第一行）對應欄位，不依欄位位置；表頭新增或移動不影響運作，未登記欄名照原名顯示。
 * - 同步即顯示（2026-12-20 裁決 R1–R3）：同步後全部品項開放；資料檢查只產生標示與待辦，不阻擋顯示。
 * - 每個請求驗證 Google 登入憑證與名單；未登入、名單外一律不回傳藥品內容。
 * - 「暫停顯示」分頁勾選後，伺服器端即不回傳該品項或該資訊區。
 */

var APP_VERSION = '1.0.0';

var TAB = {
  MAIN: '工作表1',
  ITEMS: '品項管理',
  USERS: '名單',
  PROFILE: '使用者資料',
  SUSPEND: '暫停顯示',
  REPORT: '回報',
  SETTINGS: '設定',
  DEPTS: '科別與場域',
  INTENTS: '意圖詞',
  SYNCLOG: '同步紀錄',
  CHANGES: '異動紀錄',
  MISS: '查無結果'
};

/* ---------- 欄位定義：表頭第一行（去空白）→ 內部欄位 ---------- */
var FIELDS = [
  { h: '處置代碼', k: 'code' },
  { h: '名稱', k: 'name' },
  { h: '診療代碼', k: 'route', label: '診療代碼' },
  { h: '作用', k: 'moa', label: '作用' },
  { h: '適應症', k: 'ind', label: '適應症' },
  { h: '用法用量', k: 'dose', label: '用法用量' },
  { h: '副作用', k: 'ae', label: '副作用' },
  { h: '禁忌', k: 'ci', label: '禁忌' },
  { h: '交互作用', k: 'ddi', label: '禁忌併用（交互作用）' },
  { h: '醫療提示(注意事項)', k: 'note', label: '醫療提示（監測與注意事項）' },
  { h: '類似產品', k: 'similar', label: '類似產品' },
  { h: '其他補充', k: 'compat', label: '其他補充（輸注相容性等）' },
  { h: '藥品成份', k: 'ingr', label: '藥品成分' },
  { h: '懷孕用藥分級', k: 'preg', label: '懷孕用藥分級' },
  { h: '藥品外觀', k: 'appear', label: '藥品外觀' },
  { h: '藥品許可證字號', k: 'license', label: '藥品許可證字號' },
  { h: '高警訊藥品', k: 'hi', label: '高警訊藥品' },
  { h: '廠牌', k: 'brand', label: '廠牌' },
  { h: '懷孕用藥分級說明內容', k: 'pregtxt', label: '懷孕用藥說明' },
  { h: '警語', k: 'warn', label: '警語' },
  { h: '醫護用藥須知', k: 'nurse', label: '醫護用藥須知' },
  { h: '藥品仿單PDF', k: 'pi', label: '藥品仿單' },
  { h: '儲存條件', k: 'store', label: '儲存條件' },
  { h: '註記', k: 'mark', label: '註記' },
  { h: '健保規定', k: 'nhi', label: '健保規定' },
  { h: '劑量調整', k: 'adj', label: '劑量調整（腎、肝、高齡）' },
  { h: '哺乳安全性', k: 'lact', label: '哺乳安全性' },
  { h: '民眾用-注意事項', k: 'pt_note', label: '用藥注意事項' },
  { h: '民眾忘記服用事項', k: 'pt_miss', label: '忘記用藥時' },
  { h: '民眾用-副作用', k: 'pt_ae', label: '可能的副作用' },
  { h: '民眾用-副作用處理', k: 'pt_aeact', label: '副作用怎麼處理、何時就醫' },
  { h: '超連結', k: 'link', label: '超連結' }
];
/* 不顯示的管理欄位與無顯示權的圖片欄位（表頭第一行前綴） */
var SKIP_PREFIX = ['修改者', '建立時間', '建立人員', '處理時間', '處理人員', '圖片', '特殊標記'];
var CONTENT_KEYS = ['moa', 'ind', 'dose', 'ae', 'ci', 'ddi', 'note', 'pregtxt', 'warn', 'nurse', 'store', 'adj', 'lact', 'pt_note', 'pt_ae', 'pt_aeact'];
var PATIENT_KEYS = ['pt_note', 'pt_miss', 'pt_ae', 'pt_aeact'];
var SECTION_NAMES = ['用法用量', '用藥安全', '給藥與調配', '病人衛教', '藥品資料與來源', '院內品項'];
var STATUS_LIST = ['啟用', '暫時缺藥', '已停用', '待上架'];

/* =================================================================
 * 網頁入口
 * ================================================================= */
function doGet(e) {
  var meta = getMeta_();
  return json_({ ok: true, app: '院內藥物資訊查詢系統', appVersion: APP_VERSION, dataVersion: meta.version || null, syncedAt: meta.syncedAt || null });
}

function doPost(e) {
  var req;
  try { req = JSON.parse((e && e.postData && e.postData.contents) || '{}'); }
  catch (err) { return json_({ ok: false, error: 'BAD_REQUEST' }); }
  try {
    var user = authenticate_(req.idToken);
    var p = req.payload || {};
    switch (req.action) {
      case 'boot': return json_(boot_(user));
      case 'all': return json_(allItems_(user));
      case 'item': return json_(oneItem_(user, String(p.id || '')));
      case 'ping': return json_(ping_(user));
      case 'profile': return json_(saveProfile_(user, p));
      case 'report': return json_(saveReport_(user, p));
      case 'miss': return json_(saveMiss_(p));
      case 'admin_todo': requireAdmin_(user); return json_(adminTodo_());
      case 'admin_report': requireAdmin_(user); return json_(updateReport_(user, p));
      case 'admin_sync': requireAdmin_(user); return json_(syncNow());
      default: return json_({ ok: false, error: 'UNKNOWN_ACTION' });
    }
  } catch (err) {
    var code = String(err && err.message || err);
    if (!/^(AUTH_|NOT_ALLOWED|NOT_ADMIN|NO_DATA|NOT_FOUND|BAD_)/.test(code)) {
      console.error(err && err.stack || err);
      code = 'SERVER_ERROR';
    }
    return json_({ ok: false, error: code });
  }
}

function json_(o) {
  return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON);
}

/* =================================================================
 * 身分驗證
 * ================================================================= */
function authenticate_(idToken) {
  if (!idToken || typeof idToken !== 'string' || idToken.length > 4096) throw new Error('AUTH_REQUIRED');
  var cache = CacheService.getScriptCache();
  var key = 'tok:' + sha_(idToken);
  var email = cache.get(key);
  if (!email) {
    var res = UrlFetchApp.fetch('https://oauth2.googleapis.com/tokeninfo?id_token=' + encodeURIComponent(idToken), { muteHttpExceptions: true });
    if (res.getResponseCode() !== 200) throw new Error('AUTH_INVALID');
    var t = JSON.parse(res.getContentText());
    var cid = setting_('Google 登入用戶端 ID');
    var now = Math.floor(Date.now() / 1000);
    if (!cid || t.aud !== cid) throw new Error('AUTH_INVALID');
    if (t.iss !== 'accounts.google.com' && t.iss !== 'https://accounts.google.com') throw new Error('AUTH_INVALID');
    if (!(Number(t.exp) > now)) throw new Error('AUTH_EXPIRED');
    if (String(t.email_verified) !== 'true') throw new Error('AUTH_INVALID');
    email = String(t.email || '').toLowerCase();
    var ttl = Math.min(Number(t.exp) - now, 3000);
    if (ttl > 30) cache.put(key, email, ttl);
  }
  var admins = adminList_();
  var allowed = admins.indexOf(email) >= 0 || allowList_().indexOf(email) >= 0;
  if (!allowed) throw new Error('NOT_ALLOWED:' + email);
  return { email: email, isAdmin: admins.indexOf(email) >= 0 };
}

function requireAdmin_(user) { if (!user.isAdmin) throw new Error('NOT_ADMIN'); }

function allowList_() {
  return cached_('allow', 60, function () {
    var sh = ss_().getSheetByName(TAB.USERS);
    if (!sh || sh.getLastRow() < 2) return [];
    return sh.getRange(2, 1, sh.getLastRow() - 1, 1).getValues()
      .map(function (r) { return String(r[0] || '').trim().toLowerCase(); })
      .filter(function (s) { return /@/.test(s); });
  });
}

function adminList_() {
  return String(setting_('管理者 Gmail') || '').split(/[,，、\s]+/)
    .map(function (s) { return s.trim().toLowerCase(); }).filter(function (s) { return /@/.test(s); });
}

/* =================================================================
 * 對外資料
 * ================================================================= */
function boot_(user) {
  var snap = loadIndex_();
  var prof = profileOf_(user.email);
  touchLogin_(user.email);
  return {
    ok: true,
    appVersion: APP_VERSION,
    user: { email: user.email, isAdmin: user.isAdmin, profile: prof },
    settings: publicSettings_(),
    version: snap.version,
    syncedAt: snap.syncedAt,
    index: snap.index,
    changes: snap.changes,
    depts: deptConfig_(),
    intents: intentConfig_(),
    suspended: suspendedList_()
  };
}

function ping_(user) {
  var meta = getMeta_();
  return { ok: true, version: meta.version, syncedAt: meta.syncedAt, suspended: suspendedList_() };
}

function allItems_(user) {
  var meta = getMeta_();
  var items = loadAllItems_();
  var sus = suspendedList_();
  Object.keys(items).forEach(function (id) { items[id] = applySuspend_(items[id], sus); });
  return { ok: true, version: meta.version, items: items };
}

function oneItem_(user, id) {
  var items = loadAllItems_();
  if (!items[id]) throw new Error('NOT_FOUND');
  return { ok: true, version: getMeta_().version, item: applySuspend_(items[id], suspendedList_()) };
}

function applySuspend_(it, sus) {
  var hits = sus.filter(function (s) { return it.codes.indexOf(s.code) >= 0; });
  if (!hits.length) return it;
  var out = JSON.parse(JSON.stringify(it));
  out.suspended = [];
  hits.forEach(function (s) {
    if (!s.section || s.section === '全部') {
      out.f = {}; out.x = []; out.suspended.push({ section: '全部', reason: s.reason });
    } else {
      SECTION_FIELDS_[s.section] && SECTION_FIELDS_[s.section].forEach(function (k) { delete out.f[k]; });
      if (s.section === '藥品資料與來源') out.x = [];
      out.suspended.push({ section: s.section, reason: s.reason });
    }
  });
  return out;
}

var SECTION_FIELDS_ = {
  '用法用量': ['ind', 'dose', 'adj', 'nhi'],
  '用藥安全': ['ci', 'ddi', 'warn', 'ae', 'preg', 'pregtxt', 'lact', 'note'],
  '給藥與調配': ['nurse', 'store', 'compat', 'mark'],
  '病人衛教': ['pt_note', 'pt_miss', 'pt_ae', 'pt_aeact'],
  '藥品資料與來源': ['moa', 'ingr', 'similar', 'route', 'license', 'brand', 'appear', 'pi', 'link'],
  '院內品項': []
};

function publicSettings_() {
  return {
    clientId: setting_('Google 登入用戶端 ID'),
    contact: setting_('洽詢方式') || '',
    footer: setting_('頁尾聲明') || '',
    idleShared: Number(setting_('共用電腦閒置鎖定（分鐘）')) || 10,
    idlePersonal: Number(setting_('個人裝置閒置登出（分鐘）')) || 60,
    links: {
      PSMDE: setting_('連結：PSMDE') || '',
      ANSHIN: setting_('連結：安心桃選') || '',
      CARE: setting_('連結：疾病全人照護') || '',
      TEACH: setting_('連結：桃e藥師教學歷程') || ''
    }
  };
}

function profileOf_(email) {
  var sh = ss_().getSheetByName(TAB.PROFILE);
  if (!sh || sh.getLastRow() < 2) return null;
  var v = sh.getRange(2, 1, sh.getLastRow() - 1, 4).getValues();
  for (var i = 0; i < v.length; i++) {
    if (String(v[i][0]).toLowerCase() === email) return { name: v[i][1], role: v[i][2], unit: v[i][3] };
  }
  return null;
}

function touchLogin_(email) {
  var c = CacheService.getScriptCache(), k = 'seen:' + sha_(email);
  if (c.get(k)) return;
  c.put(k, '1', 6 * 3600);
  withLock_(function () {
    var sh = ensureTab_(TAB.PROFILE);
    var last = sh.getLastRow();
    var v = last >= 2 ? sh.getRange(2, 1, last - 1, 1).getValues() : [];
    for (var i = 0; i < v.length; i++) {
      if (String(v[i][0]).toLowerCase() === email) { sh.getRange(i + 2, 6).setValue(new Date()); return; }
    }
    sh.appendRow([email, '', '', '', new Date(), new Date()]);
  });
}

function saveProfile_(user, p) {
  var name = clip_(p.name, 30), role = clip_(p.role, 20), unit = clip_(p.unit, 30);
  withLock_(function () {
    var sh = ensureTab_(TAB.PROFILE);
    var last = sh.getLastRow();
    var v = last >= 2 ? sh.getRange(2, 1, last - 1, 1).getValues() : [];
    for (var i = 0; i < v.length; i++) {
      if (String(v[i][0]).toLowerCase() === user.email) { sh.getRange(i + 2, 2, 1, 3).setValues([[name, role, unit]]); return; }
    }
    sh.appendRow([user.email, name, role, unit, new Date(), new Date()]);
  });
  return { ok: true, profile: { name: name, role: role, unit: unit } };
}

function saveReport_(user, p) {
  var kinds = ['立即危害', '一般疑義', '找不到藥'];
  var kind = kinds.indexOf(p.kind) >= 0 ? p.kind : '一般疑義';
  var text = maskIds_(clip_(p.text, 1000));
  if (!text) throw new Error('BAD_REPORT');
  var prof = profileOf_(user.email) || {};
  var meta = getMeta_();
  var row = [new Date(), user.email, prof.role || '', clip_(p.code, 40), clip_(p.name, 120), clip_(p.section, 20), kind, text, meta.version || '', '待處理', '', '', ''];
  withLock_(function () { ensureTab_(TAB.REPORT).appendRow(row); });
  if (kind === '立即危害') {
    var to = String(setting_('立即危害通知信箱') || '').trim();
    if (to) {
      try {
        MailApp.sendEmail(to, '【藥物資訊查詢｜立即危害回報】' + (p.code || '') + ' ' + (p.name || ''),
          '回報者：' + user.email + '\n品項：' + (p.code || '') + ' ' + (p.name || '') + '\n資訊區：' + (p.section || '') +
          '\n內容：' + text + '\n資料版本：' + (meta.version || '') +
          '\n\n可先至控制台「暫停顯示」分頁勾選該品項，再修正內容。');
      } catch (err) { console.error(err); }
    }
  }
  return { ok: true };
}

function saveMiss_(p) {
  var q = clip_(p.q, 60);
  if (!q || /\d{4,}/.test(q)) return { ok: true };
  withLock_(function () { ensureTab_(TAB.MISS).appendRow([new Date(), q]); });
  return { ok: true };
}

/* 遮蔽疑似病歷號或身分證號 */
function maskIds_(s) {
  return String(s).replace(/[A-Za-z]\d{9}/g, '＊＊＊').replace(/\d{6,}/g, '＊＊＊');
}

function clip_(s, n) { return String(s === null || s === undefined ? '' : s).trim().slice(0, n); }

/* =================================================================
 * 管理
 * ================================================================= */
function adminTodo_() {
  var meta = getMeta_();
  var sh = ss_().getSheetByName(TAB.REPORT);
  var reports = [];
  if (sh && sh.getLastRow() >= 2) {
    var v = sh.getRange(2, 1, sh.getLastRow() - 1, 13).getValues();
    v.forEach(function (r, i) {
      if (r[9] !== '已處理' && r[9] !== '不處理') {
        reports.push({ row: i + 2, time: fmt_(r[0]), by: r[1], role: r[2], code: r[3], name: r[4], section: r[5], kind: r[6], text: r[7], version: r[8], status: r[9] });
      }
    });
  }
  var order = { '立即危害': 0, '一般疑義': 1, '找不到藥': 2 };
  reports.sort(function (a, b) { return (order[a.kind] - order[b.kind]) || (a.row - b.row); });
  var idx = loadIndex_();
  var checks = [];
  idx.index.forEach(function (it) {
    (it.warn || []).forEach(function (w) { checks.push({ id: it.id, code: it.codes.join('、'), name: it.name, check: w.c, field: w.f || '', msg: w.m }); });
  });
  var miss = [];
  var ms = ss_().getSheetByName(TAB.MISS);
  if (ms && ms.getLastRow() >= 2) {
    var start = Math.max(2, ms.getLastRow() - 499);
    var cnt = {};
    ms.getRange(start, 2, ms.getLastRow() - start + 1, 1).getValues().forEach(function (r) {
      var q = String(r[0]).trim().toLowerCase(); if (q) cnt[q] = (cnt[q] || 0) + 1;
    });
    miss = Object.keys(cnt).map(function (q) { return { q: q, n: cnt[q] }; }).sort(function (a, b) { return b.n - a.n; }).slice(0, 30);
  }
  var coverage = { total: idx.index.length, full: 0, low: 0 };
  idx.index.forEach(function (it) {
    var n = CONTENT_KEYS.filter(function (k) { return it.have.indexOf(k) >= 0; }).length;
    if (n === CONTENT_KEYS.length) coverage.full++;
    if (n <= 4) coverage.low++;
  });
  return {
    ok: true, version: meta.version, syncedAt: meta.syncedAt, lastSync: meta.lastSync || null,
    reports: reports, checks: checks, miss: miss, coverage: coverage, suspended: suspendedList_(),
    health: healthCheck_()
  };
}

function updateReport_(user, p) {
  var row = Number(p.row);
  var status = ['待處理', '處理中', '已處理', '不處理'].indexOf(p.status) >= 0 ? p.status : '已處理';
  withLock_(function () {
    var sh = ss_().getSheetByName(TAB.REPORT);
    if (!sh || row < 2 || row > sh.getLastRow()) throw new Error('NOT_FOUND');
    sh.getRange(row, 10, 1, 4).setValues([[status, user.email, clip_(p.reply, 500), new Date()]]);
  });
  return { ok: true };
}

function healthCheck_() {
  var meta = getMeta_();
  var out = [];
  var age = meta.syncedAt ? (Date.now() - new Date(meta.syncedAt).getTime()) / 3600000 : 9999;
  out.push({ item: '最近一次同步', ok: age < 30, detail: meta.syncedAt ? fmt_(new Date(meta.syncedAt)) + '（' + Math.round(age) + ' 小時前）' : '尚未同步', fix: '在控制台選單按「藥物資訊查詢 › 立即同步」；仍失敗請看「同步紀錄」分頁最後一列的說明。' });
  out.push({ item: '同步結果', ok: !meta.lastError, detail: meta.lastError || '正常', fix: '依「同步紀錄」說明修正主表表頭或分頁名稱後再同步一次。' });
  var trig = ScriptApp.getProjectTriggers().filter(function (t) { return t.getHandlerFunction() === 'syncNow'; }).length;
  out.push({ item: '每日自動同步排程', ok: trig > 0, detail: trig > 0 ? '已設定' : '未設定', fix: '在控制台選單按「藥物資訊查詢 › 初始化／修復」。' });
  out.push({ item: '登入用戶端 ID', ok: !!setting_('Google 登入用戶端 ID'), detail: setting_('Google 登入用戶端 ID') ? '已設定' : '未設定', fix: '在「設定」分頁填入。' });
  return out;
}

/* =================================================================
 * 同步：主表 → 同步版本
 * ================================================================= */
function syncNow() {
  var t0 = Date.now();
  var lock = LockService.getScriptLock();
  if (!lock.tryLock(30000)) return { ok: false, error: 'BUSY' };
  try {
    ensureAllTabs_();
    var ss = ss_();
    var main = ss.getSheetByName(setting_('主表分頁名稱') || TAB.MAIN);
    if (!main) return failSync_(t0, '找不到主表分頁「' + (setting_('主表分頁名稱') || TAB.MAIN) + '」');
    var values = main.getDataRange().getDisplayValues();
    if (values.length < 2) return failSync_(t0, '主表沒有資料列（IMPORTRANGE 可能尚未載入或失去存取權）');
    var head = values[0].map(function (h) { return String(h).split(/\r?\n/)[0].replace(/\s+/g, ''); });
    var colOf = {}, extras = [];
    head.forEach(function (h, i) {
      if (!h) return;
      var f = FIELDS.filter(function (d) { return d.h === h; })[0];
      if (f) { if (colOf[f.k] === undefined) colOf[f.k] = i; return; }
      if (SKIP_PREFIX.some(function (p) { return h.indexOf(p) === 0; })) return;
      extras.push({ i: i, label: String(values[0][i]).split(/\r?\n/)[0].trim() });
    });
    if (colOf.code === undefined || colOf.name === undefined) return failSync_(t0, '主表表頭找不到「處置代碼」或「名稱」');

    /* 1. 讀列 */
    var rows = [];
    for (var r = 1; r < values.length; r++) {
      var v = values[r];
      var codeRaw = String(v[colOf.code] || '').trim();
      if (!codeRaw) continue;
      var f = {};
      FIELDS.forEach(function (d) {
        if (d.k === 'code' || colOf[d.k] === undefined) return;
        var s = String(v[colOf[d.k]] || '').replace(/\r\n/g, '\n').trim();
        if (s) f[d.k] = s;
      });
      var x = [];
      extras.forEach(function (e) {
        var s = String(v[e.i] || '').replace(/\r\n/g, '\n').trim();
        if (s) x.push({ l: e.label, v: s });
      });
      var codes = codeRaw.split(/[、;；,，\s]+/).map(function (s) { return s.trim(); }).filter(String);
      rows.push({ codes: codes, f: f, x: x, multi: codes.length > 1 });
    }

    /* 2. 別名列：單一代碼已含在多碼合併列內、且內容極少者，併為別名 */
    var inMulti = {};
    rows.forEach(function (row, i) { if (row.multi) row.codes.forEach(function (c) { inMulti[c] = i; }); });
    var aliasOf = {};
    rows.forEach(function (row, i) {
      if (row.multi || inMulti[row.codes[0]] === undefined) return;
      var n = CONTENT_KEYS.filter(function (k) { return row.f[k]; }).length;
      if (n <= 2) aliasOf[i] = inMulti[row.codes[0]];
    });

    /* 3. 品項管理 */
    var mgmt = readMgmt_(rows);

    /* 4. 組品項 */
    var items = {}, index = [], seenId = {};
    rows.forEach(function (row, i) {
      if (aliasOf[i] !== undefined) return;
      var id = row.codes[0];
      if (seenId[id]) { seenId[id]++; id = id + '~' + seenId[id]; } else seenId[id] = 1;
      row.id = id;
    });
    var codeOwners = {};
    rows.forEach(function (row, i) {
      if (!row.id) return;
      row.codes.forEach(function (c) { (codeOwners[c] = codeOwners[c] || []).push(row.id); });
    });
    rows.forEach(function (row, i) {
      if (!row.id) return;
      var aliases = [];
      Object.keys(aliasOf).forEach(function (j) { if (aliasOf[j] === i && rows[j].f.name && rows[j].f.name !== row.f.name) aliases.push(rows[j].f.name); });
      var m = mergeMgmt_(mgmt, row.codes);
      if (m.alias) m.alias.split(/[、,，;；]/).forEach(function (a) { a = a.trim(); if (a) aliases.push(a); });
      var warn = checks_(row, codeOwners, m);
      var have = Object.keys(row.f).filter(function (k) { return k !== 'name'; });
      var tags = uniq_((String(row.f.nurse || '').match(/【[^】]{1,12}】/g) || []).map(function (t) { return t.replace(/[【】]/g, ''); }));
      var segs = uniq_([].concat(segHeads_(row.f.dose), segHeads_(row.f.adj)));
      var mark = String(row.f.mark || '');
      var flags = {
        insulin: /(^|[^A-Za-z])A([^A-Za-z]|$)|胰島素/.test(mark) && !/不適用|^無/.test(mark),
        fall: /(^|[^A-Za-z])B([^A-Za-z]|$)|防跌/.test(mark) && !/不適用|^無/.test(mark),
        lvp: /(^|[^A-Za-z])C([^A-Za-z]|$)|大量點滴/.test(mark) && !/不適用|^無/.test(mark),
        cold: /(^|[^A-Za-z])D([^A-Za-z]|$)|需冷藏/.test(mark) && !/不適用|^無/.test(mark),
        tube: /磨粉|管灌|剝半|鼻胃管|壓碎|打開膠囊|咀嚼/.test([row.f.nurse, row.f.note, row.f.pt_note].join(' ')),
        ddiNone: String(row.f.ddi || '').trim() === '無',
        hazard: /危害/.test(String(row.f.nurse || '')),
        hepatic: segHas_(row.f.adj, /肝功能/),
        renal: segHas_(row.f.adj, /腎功能|CrCl|eGFR|透析/),
        peds: /Child|Pediatric|Infant|Neonat|Adolescent|兒童|小兒|新生兒/i.test(String(row.f.dose || '') + String(row.f.adj || '')),
        older: /Older adult|Elderly|Geriatric|高齡/i.test(String(row.f.dose || '') + String(row.f.nurse || '') + String(row.f.adj || ''))
      };
      var hiRaw = String(row.f.hi || '').trim();
      var hi = hiRaw === 'Y' ? 'Y' : (hiRaw === 'N' ? 'N' : (hiRaw ? '?' : ''));
      var it = {
        id: row.id, codes: row.codes, name: row.f.name || row.codes.join('、'), aliases: uniq_(aliases),
        hi: hi, flags: flags, status: m.status || '啟用', stopDate: m.stopDate || '', replaceBy: m.replaceBy || '',
        notice: m.notice || '', replaces: m.replaces || '', swapOk: !!m.swapOk,
        ingKey: ingKey_(row.f.name || ''), moa: String(row.f.moa || '').split(/。/)[0].slice(0, 200),
        have: have, tags: tags, segs: segs, warn: warn,
        noPrint: PATIENT_KEYS.filter(function (k) { return row.f[k] && metaRe_().test(row.f[k]); })
      };
      index.push(it);
      items[row.id] = { id: row.id, codes: row.codes, name: it.name, f: row.f, x: row.x, h: hashObj_(row.f, row.x) };
    });

    /* 5. 異動比對 */
    var prev = loadPrevHashes_();
    var today = Utilities.formatDate(new Date(), 'Asia/Taipei', 'yyyy-MM-dd');
    var updated = prev.updated || {};
    var added = 0, modified = 0, removed = 0, changeRows = [];
    var baseline = !prev.hashes;
    index.forEach(function (it) {
      var h = items[it.id].h;
      if (baseline) { updated[it.id] = updated[it.id] || today; return; }
      var old = prev.hashes[it.id];
      if (!old) { added++; updated[it.id] = today; changeRows.push([today, it.codes.join('、'), it.name, '新增', '']); }
      else if (old.h !== h) {
        modified++; updated[it.id] = today;
        var fieldsChanged = diffFields_(old.fh || {}, fieldHashes_(items[it.id].f));
        changeRows.push([today, it.codes.join('、'), it.name, '修正', fieldsChanged.join('、')]);
      }
    });
    if (!baseline) Object.keys(prev.hashes).forEach(function (id) {
      if (!items[id]) { removed++; changeRows.push([today, id, prev.hashes[id].n || '', '移除', '']); }
    });
    index.forEach(function (it) { it.updated = updated[it.id] || today; });
    if (changeRows.length) ensureTab_(TAB.CHANGES).getRange(ensureTab_(TAB.CHANGES).getLastRow() + 1, 1, changeRows.length, 5).setValues(changeRows);

    /* 6. 寫入同步版本 */
    var version = Utilities.formatDate(new Date(), 'Asia/Taipei', 'yyyyMMdd-HHmm');
    var hashes = {};
    index.forEach(function (it) { hashes[it.id] = { h: items[it.id].h, n: it.name, fh: fieldHashes_(items[it.id].f) }; });
    var changes = recentChanges_(30);
    var snap = { version: version, syncedAt: new Date().toISOString(), index: index, items: items, hashes: hashes, updated: updated, changes: changes, extras: extras.map(function (e) { return e.label; }) };
    var check = verifySnapshot_(snap);
    if (check) return failSync_(t0, check);
    writeSnapshot_(snap);

    var nWarn = index.reduce(function (s, it) { return s + it.warn.length; }, 0);
    var msg = baseline ? '首次同步，建立比對基準' : '';
    ensureTab_(TAB.SYNCLOG).appendRow([new Date(), version, index.length, added, modified, removed, nWarn, Math.round((Date.now() - t0) / 1000), '成功', msg]);
    setMeta_({ version: version, syncedAt: snap.syncedAt, lastError: '', lastSync: { added: added, modified: modified, removed: removed, warn: nWarn } });
    return { ok: true, version: version, items: index.length, added: added, modified: modified, removed: removed, warn: nWarn };
  } catch (err) {
    console.error(err && err.stack || err);
    return failSync_(t0, String(err && err.message || err));
  } finally {
    lock.releaseLock();
  }
}

function failSync_(t0, msg) {
  try { ensureTab_(TAB.SYNCLOG).appendRow([new Date(), '', '', '', '', '', '', Math.round((Date.now() - t0) / 1000), '失敗（沿用上一版）', msg]); } catch (e) {}
  var meta = getMeta_(); meta.lastError = msg; setMeta_(meta);
  try {
    var to = String(setting_('立即危害通知信箱') || '').trim();
    if (to) MailApp.sendEmail(to, '【藥物資訊查詢｜同步失敗】', '同步失敗，網頁沿用上一版資料。\n原因：' + msg + '\n處理方式見控制台「同步紀錄」分頁。');
  } catch (e) {}
  return { ok: false, error: 'SYNC_FAILED', message: msg };
}

function verifySnapshot_(snap) {
  if (!snap.index.length) return '同步結果沒有任何品項';
  var ids = {};
  for (var i = 0; i < snap.index.length; i++) {
    var id = snap.index[i].id;
    if (ids[id]) return '品項識別重複：' + id;
    ids[id] = 1;
    if (!snap.items[id]) return '索引與內容不一致：' + id;
  }
  if (Object.keys(snap.items).length !== snap.index.length) return '索引與內容筆數不一致';
  return '';
}

/* ---------- 資料檢查 C3–C9（只標示，不阻擋） ---------- */
function metaRe_() { return /依據：|Last Updated|覆核讀取|Lexi-Drugs|【Lexidrug】|【台灣仿單】|UpToDate|Micromedex|DynaMed/; }

function checks_(row, codeOwners, m) {
  var w = [], f = row.f;
  row.codes.forEach(function (c) {
    if ((codeOwners[c] || []).length > 1) w.push({ c: 'C3', m: '處置代碼 ' + c + ' 同時對應 ' + codeOwners[c].length + ' 個品項' });
  });
  Object.keys(f).forEach(function (k) {
    if (/筆不同內容/.test(f[k])) w.push({ c: 'C4', f: k, m: labelOf_(k) + '有兩版內容待確認' });
  });
  var hi = String(f.hi || '').trim();
  var txt = [f.nurse, f.warn, f.note].join(' ');
  if (hi && hi !== 'Y' && hi !== 'N') w.push({ c: 'C5', f: 'hi', m: '高警訊欄不是 Y 或 N' });
  else if (hi !== 'Y' && /ISMP 高警訊|高警訊藥品/.test(txt)) w.push({ c: 'C5', f: 'hi', m: '內文寫有高警訊，但高警訊欄為「' + (hi || '空白') + '」' });
  PATIENT_KEYS.forEach(function (k) {
    if (f[k] && metaRe_().test(f[k])) w.push({ c: 'C7', f: k, m: labelOf_(k) + '含查核註記，暫不提供病人版列印' });
  });
  var mark = String(f.mark || ''), store = String(f.store || '');
  var cold = /(^|[^A-Za-z])D([^A-Za-z]|$)|需冷藏/.test(mark) && !/不適用|^無/.test(mark);
  var has28 = /2\s*[–-]\s*8/.test(store);
  if (cold && !has28) w.push({ c: 'C8', f: 'store', m: store ? '註記需冷藏，但儲存條件未寫 2–8°C' : '註記需冷藏，但儲存條件空白' });
  if (!cold && has28 && !/冷凍/.test(store)) w.push({ c: 'C8', f: 'mark', m: '儲存條件含 2–8°C，但註記未標需冷藏' });
  if (m.replaces && !m.swapOk) w.push({ c: 'C9', m: '換廠品項（取代 ' + m.replaces + '），產品層欄位待確認' });
  return w;
}

function labelOf_(k) { var d = FIELDS.filter(function (x) { return x.k === k; })[0]; return d ? (d.label || d.h) : k; }

function segHeads_(s) {
  if (!s) return [];
  var out = [];
  String(s).split('\n').forEach(function (line) {
    var m = line.match(/^\s*([A-Za-z][A-Za-z0-9 ()\/,&+-]{1,40}|[\u4e00-\u9fff（）()A-Za-z0-9-]{2,16})\s*[:：]/);
    if (m) out.push(m[1].trim());
  });
  return out;
}

/* 該主題段落存在且不是「無資料」 */
function segHas_(text, re) {
  var lines = String(text || '').split('\n');
  for (var i = 0; i < lines.length; i++) {
    var m = lines[i].match(re);
    if (!m) continue;
    var rest = lines[i].slice(m.index + m[0].length).replace(/^[（(][^）)]*[）)]/, '').replace(/^\s*[:：]\s*/, '');
    if (!/^(無資料|仿單未提供|仿單無調整|Lexidrug\s*未列|未列|未提供)/.test(rest)) return true;
  }
  return false;
}

function ingKey_(name) {
  var s = String(name).replace(/[（(].*$/, '').split(/\s\d|\d/)[0];
  s = s.replace(/\b(tab|tablet|cap|capsule|inj|injection|for|film-coated|f\.c\.|sr|er|oral|solution|sustained-release|controlled-release|hydrochloride|hcl|sodium|potassium|mesylate|maleate|sulfate|citrate|tartrate|besylate|acetate|calcium)\b\.?/gi, ' ');
  return s.replace(/\s+/g, ' ').trim().toLowerCase();
}

/* ---------- 品項管理分頁 ---------- */
var MGMT_HEAD = ['處置代碼', '名稱（同步時自動更新）', '狀態', '停用日', '替代品項代碼', '公告文字', '別名（商品名、中文名，以、分隔）', '取代哪個品項（換廠時填舊代碼）', '換廠已確認', '備註'];

function readMgmt_(rows) {
  var sh = ensureTab_(TAB.ITEMS);
  var last = sh.getLastRow();
  var v = last >= 2 ? sh.getRange(2, 1, last - 1, MGMT_HEAD.length).getValues() : [];
  var map = {}, rowOf = {};
  v.forEach(function (r, i) {
    var c = String(r[0]).trim(); if (!c) return;
    rowOf[c] = i + 2;
    map[c] = { status: STATUS_LIST.indexOf(r[2]) >= 0 ? r[2] : '啟用', stopDate: r[3] ? fmtDate_(r[3]) : '', replaceBy: String(r[4] || '').trim(), notice: String(r[5] || '').trim(), alias: String(r[6] || '').trim(), replaces: String(r[7] || '').trim(), swapOk: r[8] === true };
  });
  /* 新代碼自動加列；名稱欄同步更新 */
  var add = [], nameUpd = [];
  var seen = {};
  rows.forEach(function (row) {
    row.codes.forEach(function (c) {
      if (seen[c]) return; seen[c] = 1;
      var nm = row.f.name || '';
      if (!rowOf[c]) { add.push([c, nm, '啟用', '', '', '', '', '', false, '']); map[c] = { status: '啟用' }; }
      else nameUpd.push([rowOf[c], nm]);
    });
  });
  if (add.length) {
    var start = sh.getLastRow() + 1;
    sh.getRange(start, 1, add.length, MGMT_HEAD.length).setValues(add);
    sh.getRange(start, 9, add.length, 1).insertCheckboxes();
  }
  if (nameUpd.length) {
    var col = sh.getRange(2, 2, Math.max(sh.getLastRow() - 1, 1), 1).getValues();
    nameUpd.forEach(function (u) { col[u[0] - 2] = [u[1]]; });
    sh.getRange(2, 2, col.length, 1).setValues(col);
  }
  return map;
}

function mergeMgmt_(mgmt, codes) {
  var out = { status: '啟用' }, rank = { '已停用': 3, '暫時缺藥': 2, '待上架': 1, '啟用': 0 };
  var allStop = true;
  codes.forEach(function (c) {
    var m = mgmt[c] || {};
    if (m.status !== '已停用') allStop = false;
    ['stopDate', 'replaceBy', 'notice', 'replaces'].forEach(function (k) { if (m[k] && !out[k]) out[k] = m[k]; });
    if (m.alias) out.alias = (out.alias ? out.alias + '、' : '') + m.alias;
    if (m.swapOk) out.swapOk = true;
    if (m.status === '暫時缺藥' && rank[out.status] < 2) out.status = '暫時缺藥';
    if (m.status === '待上架' && rank[out.status] < 1) out.status = '待上架';
  });
  if (allStop && codes.length) out.status = '已停用';
  return out;
}

/* ---------- 暫停顯示 ---------- */
function suspendedList_() {
  return cached_('sus', 30, function () {
    var sh = ss_().getSheetByName(TAB.SUSPEND);
    if (!sh || sh.getLastRow() < 2) return [];
    return sh.getRange(2, 1, sh.getLastRow() - 1, 4).getValues()
      .filter(function (r) { return r[2] === true && String(r[0]).trim(); })
      .map(function (r) { return { code: String(r[0]).trim(), section: String(r[1] || '全部').trim() || '全部', reason: String(r[3] || '').trim() }; });
  });
}

/* ---------- 科別、場域、意圖詞 ---------- */
function deptConfig_() {
  return cached_('depts', 300, function () {
    var sh = ss_().getSheetByName(TAB.DEPTS);
    if (!sh || sh.getLastRow() < 2) return [];
    return sh.getRange(2, 1, sh.getLastRow() - 1, 6).getValues().filter(function (r) { return String(r[1]).trim(); }).map(function (r) {
      return { type: String(r[0]).trim(), name: String(r[1]).trim(), group: String(r[2]).trim(), lenses: String(r[3]).split(/[、,，\s]+/).filter(String), first: String(r[4]).trim(), kw: String(r[5]).split(/[、,，]/).map(function (s) { return s.trim(); }).filter(String) };
    });
  });
}

function intentConfig_() {
  return cached_('intents', 300, function () {
    var sh = ss_().getSheetByName(TAB.INTENTS);
    if (!sh || sh.getLastRow() < 2) return [];
    return sh.getRange(2, 1, sh.getLastRow() - 1, 3).getValues().filter(function (r) { return String(r[0]).trim(); }).map(function (r) {
      return { words: String(r[0]).split(/[、,，]/).map(function (s) { return s.trim().toLowerCase(); }).filter(String), field: String(r[1]).trim(), seg: String(r[2] || '').trim() };
    });
  });
}

function recentChanges_(days) {
  var sh = ss_().getSheetByName(TAB.CHANGES);
  if (!sh || sh.getLastRow() < 2) return [];
  var start = Math.max(2, sh.getLastRow() - 999);
  var cut = Utilities.formatDate(new Date(Date.now() - days * 86400000), 'Asia/Taipei', 'yyyy-MM-dd');
  return sh.getRange(start, 1, sh.getLastRow() - start + 1, 5).getDisplayValues()
    .filter(function (r) { return r[0] >= cut; })
    .map(function (r) { return { date: r[0], code: r[1], name: r[2], type: r[3], fields: r[4] }; })
    .reverse().slice(0, 300);
}

/* =================================================================
 * 同步版本的儲存（雲端硬碟檔案＋快取）
 * ================================================================= */
function folder_() {
  var p = PropertiesService.getScriptProperties();
  var id = p.getProperty('FOLDER_ID');
  if (id) { try { return DriveApp.getFolderById(id); } catch (e) {} }
  var f = DriveApp.createFolder('藥物資訊查詢_同步版本（勿手動修改）');
  p.setProperty('FOLDER_ID', f.getId());
  return f;
}

function writeSnapshot_(snap) {
  var fo = folder_();
  var file = fo.createFile('snapshot-' + snap.version + '.json', JSON.stringify(snap), 'application/json');
  var p = PropertiesService.getScriptProperties();
  p.setProperty('SNAP_FILE', file.getId());
  /* 保留最近三版 */
  var list = [], it = fo.getFiles();
  while (it.hasNext()) { var f = it.next(); if (/^snapshot-.*\.json$/.test(f.getName())) list.push(f); }
  list.sort(function (a, b) { return b.getName() < a.getName() ? -1 : 1; });
  list.slice(3).forEach(function (f) { try { f.setTrashed(true); } catch (e) {} });
  primeCache_(snap);
}

function readSnapshot_() {
  var id = PropertiesService.getScriptProperties().getProperty('SNAP_FILE');
  if (!id) throw new Error('NO_DATA');
  return JSON.parse(DriveApp.getFileById(id).getBlob().getDataAsString());
}

function primeCache_(snap) {
  var v = snap.version;
  putBig_('idx:' + v, JSON.stringify({ version: v, syncedAt: snap.syncedAt, index: snap.index, changes: snap.changes }));
  putBig_('all:' + v, JSON.stringify(snap.items));
}

function loadIndex_() {
  var meta = getMeta_();
  if (!meta.version) throw new Error('NO_DATA');
  var s = getBig_('idx:' + meta.version);
  if (s) return JSON.parse(s);
  var snap = readSnapshot_();
  primeCache_(snap);
  return { version: snap.version, syncedAt: snap.syncedAt, index: snap.index, changes: snap.changes };
}

function loadAllItems_() {
  var meta = getMeta_();
  if (!meta.version) throw new Error('NO_DATA');
  var s = getBig_('all:' + meta.version);
  if (s) return JSON.parse(s);
  var snap = readSnapshot_();
  primeCache_(snap);
  return snap.items;
}

function loadPrevHashes_() {
  try { var s = readSnapshot_(); return { hashes: s.hashes, updated: s.updated }; } catch (e) { return {}; }
}

/* 快取：單一值上限 100KB，分段存放，6 小時 */
function putBig_(key, str) {
  var c = CacheService.getScriptCache(), size = 90000, n = Math.ceil(str.length / size), obj = {};
  for (var i = 0; i < n; i++) obj[key + ':' + i] = str.substr(i * size, size);
  obj[key + ':n'] = String(n);
  var keys = Object.keys(obj);
  for (var j = 0; j < keys.length; j += 50) {
    var part = {}; keys.slice(j, j + 50).forEach(function (k) { part[k] = obj[k]; });
    try { c.putAll(part, 21600); } catch (e) { console.error(e); return; }
  }
}

function getBig_(key) {
  var c = CacheService.getScriptCache(), n = Number(c.get(key + ':n'));
  if (!n) return null;
  var keys = []; for (var i = 0; i < n; i++) keys.push(key + ':' + i);
  var got = c.getAll(keys), out = '';
  for (var j = 0; j < n; j++) { if (got[keys[j]] === undefined || got[keys[j]] === null) return null; out += got[keys[j]]; }
  return out;
}

function getMeta_() {
  var s = PropertiesService.getScriptProperties().getProperty('META');
  return s ? JSON.parse(s) : {};
}
function setMeta_(m) { PropertiesService.getScriptProperties().setProperty('META', JSON.stringify(m)); }

/* 每 5 小時重新填快取，避免使用者遇到冷啟動 */
function warmCache() {
  try { var snap = readSnapshot_(); primeCache_(snap); } catch (e) { console.error(e); }
}

/* =================================================================
 * 控制台分頁、設定與選單
 * ================================================================= */
function onOpen() {
  SpreadsheetApp.getUi().createMenu('藥物資訊查詢')
    .addItem('立即同步', 'menuSync_')
    .addItem('初始化／修復（建立分頁與排程）', 'setup')
    .addToUi();
}

function menuSync_() {
  var r = syncNow();
  SpreadsheetApp.getUi().alert(r.ok ? ('同步完成：版本 ' + r.version + '，品項 ' + r.items + '，新增 ' + r.added + '、修正 ' + r.modified + '、移除 ' + r.removed + '，資料檢查提醒 ' + r.warn + ' 項。') : ('同步失敗，網頁沿用上一版：' + (r.message || r.error)));
}

function setup() {
  ensureAllTabs_();
  ScriptApp.getProjectTriggers().forEach(function (t) {
    if (['syncNow', 'warmCache'].indexOf(t.getHandlerFunction()) >= 0) ScriptApp.deleteTrigger(t);
  });
  ScriptApp.newTrigger('syncNow').timeBased().everyDays(1).atHour(5).inTimezone('Asia/Taipei').create();
  ScriptApp.newTrigger('warmCache').timeBased().everyHours(4).create();
  return syncNow();
}

function ensureAllTabs_() {
  [TAB.ITEMS, TAB.USERS, TAB.PROFILE, TAB.SUSPEND, TAB.REPORT, TAB.SETTINGS, TAB.DEPTS, TAB.INTENTS, TAB.SYNCLOG, TAB.CHANGES, TAB.MISS].forEach(ensureTab_);
}

var TAB_SPEC = {};
TAB_SPEC[TAB.ITEMS] = { head: MGMT_HEAD, widths: [110, 320, 90, 90, 110, 220, 260, 160, 90, 160] };
TAB_SPEC[TAB.USERS] = { head: ['Gmail（一列一個；刪除該列即停權）'], widths: [320], seed: [['7110er@gmail.com'], ['215sean@gmail.com']] };
TAB_SPEC[TAB.PROFILE] = { head: ['Gmail', '姓名', '職類', '單位', '首次登入', '最近登入'], widths: [240, 100, 90, 140, 150, 150] };
TAB_SPEC[TAB.SUSPEND] = { head: ['處置代碼', '資訊區（留空＝整個品項）', '暫停顯示（勾選即生效）', '原因', '設定人', '設定時間'], widths: [120, 160, 150, 300, 140, 150] };
TAB_SPEC[TAB.REPORT] = { head: ['時間', '回報者', '職類', '處置代碼', '名稱', '資訊區', '類別', '內容', '資料版本', '狀態', '處理人', '處理回覆', '處理時間'], widths: [140, 200, 70, 100, 260, 100, 80, 360, 120, 70, 160, 260, 140] };
TAB_SPEC[TAB.SETTINGS] = { head: ['項目', '值', '說明'], widths: [220, 420, 420] };
TAB_SPEC[TAB.DEPTS] = { head: ['類型', '名稱', '分類', '任務鏡頭（T01–T14，以、分隔）', '首展資訊區', '作用關鍵字（比對藥品「作用」欄，以、分隔；「全部」＝所有品項）'], widths: [60, 200, 160, 200, 120, 520] };
TAB_SPEC[TAB.INTENTS] = { head: ['搜尋詞（以、分隔）', '跳到的欄位代號', '段落關鍵字（選填）'], widths: [320, 140, 220] };
TAB_SPEC[TAB.SYNCLOG] = { head: ['時間', '版本', '品項數', '新增', '修正', '移除', '資料檢查提醒', '耗時（秒）', '結果', '說明'], widths: [150, 130, 70, 60, 60, 60, 100, 80, 120, 400] };
TAB_SPEC[TAB.CHANGES] = { head: ['日期', '處置代碼', '名稱', '類型', '異動欄位'], widths: [100, 140, 320, 70, 320] };
TAB_SPEC[TAB.MISS] = { head: ['時間', '查無結果的字詞'], widths: [150, 260] };

function ensureTab_(name) {
  var ss = ss_(), sh = ss.getSheetByName(name);
  if (sh) return sh;
  sh = ss.insertSheet(name);
  var spec = TAB_SPEC[name];
  if (spec) {
    sh.getRange(1, 1, 1, spec.head.length).setValues([spec.head]).setFontWeight('bold').setBackground('#e8eef5').setWrap(true);
    sh.setFrozenRows(1);
    (spec.widths || []).forEach(function (w, i) { sh.setColumnWidth(i + 1, w); });
    if (spec.seed) sh.getRange(2, 1, spec.seed.length, spec.seed[0].length).setValues(spec.seed);
  }
  if (name === TAB.ITEMS) {
    sh.getRange('C2:C').setDataValidation(SpreadsheetApp.newDataValidation().requireValueInList(STATUS_LIST, true).build());
    sh.getRange('D2:D').setNumberFormat('yyyy-mm-dd');
  }
  if (name === TAB.SUSPEND) {
    sh.getRange('B2:B').setDataValidation(SpreadsheetApp.newDataValidation().requireValueInList(['全部'].concat(SECTION_NAMES.slice(0, 5)), true).build());
    sh.getRange('C2:C200').insertCheckboxes();
  }
  if (name === TAB.REPORT) {
    sh.getRange('J2:J').setDataValidation(SpreadsheetApp.newDataValidation().requireValueInList(['待處理', '處理中', '已處理', '不處理'], true).build());
  }
  if (name === TAB.SETTINGS) seedSettings_(sh);
  if (name === TAB.DEPTS) seedDepts_(sh);
  if (name === TAB.INTENTS) seedIntents_(sh);
  if ([TAB.PROFILE, TAB.SYNCLOG, TAB.CHANGES, TAB.MISS].indexOf(name) >= 0) {
    sh.protect().setDescription('由程式寫入，請勿手動修改').setWarningOnly(true);
  }
  return sh;
}

function seedSettings_(sh) {
  var rows = [
    ['Google 登入用戶端 ID', '523881087015-4d67bs2vagldhpec9ftmskukfl3v01i3.apps.googleusercontent.com', '與 7110er.github.io 其他站台共用'],
    ['管理者 Gmail', '7110er@gmail.com、215sean@gmail.com', '可看管理頁、處理回報、立即同步；以、分隔'],
    ['立即危害通知信箱', '7110er@gmail.com', '立即危害回報與同步失敗時寄信'],
    ['主表分頁名稱', '工作表1', '主表（IMPORTRANGE 結果）所在分頁'],
    ['洽詢方式', '藥劑科藥物諮詢（分機請填）', '顯示在「請洽藥師」之後'],
    ['頁尾聲明', '本頁為藥劑科彙整的參考資訊，部分內容來自國外資料庫，尚未逐項核對台灣仿單；開立與給藥前請核對病人狀況與最新仿單，有疑義請回報或洽藥師。', '每頁頁尾固定顯示'],
    ['共用電腦閒置鎖定（分鐘）', '10', '登入時選「共用電腦」適用'],
    ['個人裝置閒置登出（分鐘）', '60', ''],
    ['連結：PSMDE', 'https://7110er.github.io/PSMDE/', ''],
    ['連結：安心桃選', 'https://7110er.github.io/ANSHIN/', ''],
    ['連結：疾病全人照護', 'https://7110er.github.io/Medication-counseling/', ''],
    ['連結：桃e藥師教學歷程', 'https://7110er.github.io/taoyuan-pharmacist/', '']
  ];
  sh.getRange(2, 1, rows.length, 3).setValues(rows);
}

function seedIntents_(sh) {
  var rows = [
    ['腎、腎功能、透析、洗腎、crcl、egfr', 'adj', '腎'],
    ['肝、肝功能、child-pugh', 'adj', '肝'],
    ['劑量、用法、用量、dose', 'dose', ''],
    ['兒童、小兒、兒科、children', 'dose', 'Child'],
    ['高齡、老人、older', 'dose', 'Older'],
    ['適應症、適應', 'ind', ''],
    ['健保、給付', 'nhi', ''],
    ['禁忌', 'ci', ''],
    ['交互作用、併用、ddi', 'ddi', ''],
    ['副作用、不良反應', 'ae', ''],
    ['警語、黑框', 'warn', ''],
    ['懷孕、孕婦、孕', 'pregtxt', ''],
    ['哺乳、餵奶、母乳、授乳', 'lact', ''],
    ['監測、追蹤、抽血', 'note', ''],
    ['儲存、冷藏、保存、開封、效期、室溫', 'store', ''],
    ['相容、稀釋、y-site、配伍', 'compat', ''],
    ['磨粉、管灌、剝半、鼻胃管、給藥途徑', 'nurse', '給藥途徑'],
    ['手術、圍術期、開刀', 'nurse', '圍術期'],
    ['停藥', 'nurse', '停藥'],
    ['危害、化療防護', 'nurse', '危害藥品'],
    ['衛教、病人', 'pt_note', ''],
    ['忘記、漏服、漏吃', 'pt_miss', ''],
    ['作用、機轉', 'moa', ''],
    ['成分、成份', 'ingr', '']
  ];
  sh.getRange(2, 1, rows.length, 3).setValues(rows);
}

function seedDepts_(sh) {
  var P = '場域', D = '科別';
  var CV = 'Antihypertensive、Anticoagulant、Antiplatelet、Beta-Blocker、Calcium Channel Blocker、Angiotensin、ACE Inhibitor、Diuretic、Antiarrhythmic、Antianginal、Antilipemic、HMG-CoA、Vasodilator、Cardiac Glycoside、Inotrope、Factor Xa、Thrombolytic、Nitrate、Prostacyclin';
  var ONC = 'Antineoplastic、Monoclonal Antibody、Tyrosine Kinase、Immune Checkpoint、Antibody Drug Conjugate、Antiemetic、Alkylating、Antimetabolite、Platinum、Taxane、Vinca、Anthracycline、Topoisomerase、Hematopoietic';
  var rows = [
    [P, '一般病房', '', 'T12、T05、T13、T10', '給藥與調配', '全部'],
    [P, '加護病房', '', 'T07、T09、T01、T10', '給藥與調配', '全部'],
    [P, '急診', '', 'T09、T11、T04、T03', '用藥安全', '全部'],
    [P, '手術室與恢復室', '', 'T06、T09、T07', '用藥安全', '全部'],
    [P, '化療室', '', 'T09、T07、T10、T13', '給藥與調配', ONC],
    [P, '產房與嬰兒室', '', 'T03、T09、T04', '用藥安全', '全部'],
    [P, '兒科病房', '', 'T04、T07、T12、T13', '用法用量', '全部'],
    [P, '門診診間', '', 'T14、T01、T11、T13', '用法用量', '全部'],
    [P, '調劑台與藥物諮詢', '', 'T11、T12、T13、T14', '用藥安全', '全部'],
    [D, '心臟血管內科', '心臟、血壓、肺部', 'T01、T11、T10', '用法用量', CV],
    [D, '心臟血管外科', '心臟、血壓、肺部', 'T06、T07、T09', '用藥安全', CV + '、Hemostatic、Plasma Volume Expander、Electrolyte'],
    [D, '胸腔內科', '心臟、血壓、肺部', 'T13、T12、T05', '給藥與調配', 'Bronchodilator、Beta2、Corticosteroid、Antitussive、Antituberculosis、Anticholinergic、Leukotriene、Mucolytic'],
    [D, '胸腔外科暨肺癌篩檢', '心臟、血壓、肺部', 'T06、T09、T13', '用藥安全', 'Analgesic、Opioid、Anticoagulant、Antineoplastic、Epidermal Growth Factor、Anaplastic Lymphoma Kinase、Immune Checkpoint'],
    [D, '肝膽腸胃科', '腸胃、肝膽、肛門', 'T02、T11、T08', '用法用量', 'Gastrointestinal、Proton Pump、Histamine H2、Antacid、Laxative、Prokinetic、Antiemetic、Antidiarrheal、Hepatoprotective、Antiviral、Aminosalicylate'],
    [D, '直腸肛門外科', '腸胃、肝膽、肛門', 'T06、T13、T08', '給藥與調配', 'Laxative、Antihemorrhoidal、Local Anesthetic、Analgesic、Bowel'],
    [D, '一般及消化、微創外科', '腸胃、肝膽、肛門', 'T06、T07、T08', '用藥安全', 'Antibiotic、Analgesic、Opioid、Anticoagulant、Proton Pump、Antiemetic'],
    [D, '腎臟內科', '腎臟、排尿', 'T01、T10、T11', '用法用量', '全部'],
    [D, '泌尿科', '腎臟、排尿', 'T01、T05、T13', '用法用量', 'Alpha1 Blocker、5-Alpha Reductase、Antispasmodic、Beta3、Phosphodiesterase、Antiandrogen、Gonadotropin Releasing'],
    [D, '神經內科', '腦部、神經', 'T10、T08、T11', '用藥安全', 'Antiseizure、Anticonvulsant、Antiparkinson、Dopamine Agonist、Cholinesterase、Antiplatelet、Anticoagulant、Antimigraine、Barbiturate'],
    [D, '神經外科', '腦部、神經', 'T07、T09、T06', '給藥與調配', 'Antiseizure、Osmotic、Corticosteroid、Opioid、Hemostatic、Antifibrinolytic'],
    [D, '骨科', '骨骼、關節、復健', 'T06、T05、T01', '用法用量', 'Analgesic、Nonsteroidal Anti-inflammatory、Bisphosphonate、Bone、Vitamin D、Calcium、Anticoagulant、Opioid'],
    [D, '風濕免疫科', '骨骼、關節、復健', 'T10、T03、T12', '用藥安全', 'DMARD、Antirheumatic、Immunosuppressant、Janus、Corticosteroid、Monoclonal Antibody、Antigout'],
    [D, '復健科', '骨骼、關節、復健', 'T05、T08、T10', '用藥安全', 'Skeletal Muscle Relaxant、Analgesic、Antispasticity、Antiseizure'],
    [D, '眼科', '眼睛、耳鼻喉、牙齒', 'T12、T07、T13', '給藥與調配', 'Ophthalmic、Vascular Endothelial Growth Factor、VEGF'],
    [D, '耳鼻喉科', '眼睛、耳鼻喉、牙齒', 'T13、T04、T12', '給藥與調配', 'Otic、Nasal、Antihistamine、Decongestant、Corticosteroid'],
    [D, '牙科', '眼睛、耳鼻喉、牙齒', 'T11、T04、T13', '用藥安全', 'Local Anesthetic、Antiseptic、Dental、Antibiotic、Analgesic'],
    [D, '皮膚科', '皮膚、傷口、整形', 'T13、T03、T04', '用法用量', 'Topical、Acne、Retinoic、Antifungal、Corticosteroid、Antipsoriatic'],
    [D, '整形外科', '皮膚、傷口、整形', 'T06、T07、T13', '給藥與調配', 'Topical、Antiseptic、Local Anesthetic、Wound'],
    [D, '婦產科', '婦女、乳房、懷孕、生育', 'T03、T09、T10', '用藥安全', 'Progestin、Estrogen、Contraceptive、Oxytocic、Tocolytic、Ergot、Ovulation、Gonadotropin、Vaginal'],
    [D, '一般暨乳房外科', '婦女、乳房、懷孕、生育', 'T06、T10、T13', '用藥安全', 'Antineoplastic、Anti-HER2、Aromatase、Antiestrogen、Cyclin-Dependent Kinase、Analgesic'],
    [D, '生殖助孕門診', '婦女、乳房、懷孕、生育', 'T12、T13、T03', '給藥與調配', 'Gonadotropin、Ovulation、Progestin、Estrogen'],
    [D, '助產師諮詢門診', '婦女、乳房、懷孕、生育', 'T03、T13', '用藥安全', '全部'],
    [D, '小兒科', '嬰幼兒、兒童', 'T04、T12、T13', '用法用量', '全部'],
    [D, '小兒外科', '嬰幼兒、兒童', 'T04、T07、T06', '用法用量', 'Antibiotic、Analgesic、Local Anesthetic'],
    [D, '新陳代謝科', '血糖、甲狀腺、荷爾蒙', 'T12、T01、T13', '給藥與調配', 'Antidiabetic、Insulin、Sulfonylurea、Biguanide、DPP-4、SGLT2、Glucagon-Like、Thiazolidinedione、Thyroid、Antithyroid、Corticosteroid、Hypoglycemia'],
    [D, '血液腫瘤科', '血液、癌症', 'T09、T07、T10', '給藥與調配', ONC],
    [D, '放射腫瘤科', '血液、癌症', 'T10、T13、T09', '用藥安全', ONC + '、Topical、Mouthwash'],
    [D, '感染科', '發燒、感染', 'T01、T07、T10', '用法用量', 'Antibiotic、Antifungal、Antiviral、Antituberculosis、Antiparasitic、Cephalosporin、Penicillin、Carbapenem、Aminoglycoside、Glycopeptide、Quinolone、Macrolide'],
    [D, '精神科（身心科）', '睡眠、情緒、心理、成癮', 'T05、T11、T10', '用藥安全', 'Antipsychotic、Antidepressant、Benzodiazepine、Hypnotic、Mood Stabilizer、CNS Stimulant、Nonbenzodiazepine、Anxiolytic'],
    [D, '精神科（身心共照）', '睡眠、情緒、心理、成癮', 'T05、T11、T01', '用藥安全', 'Antipsychotic、Antidepressant、Benzodiazepine、Hypnotic、Nonbenzodiazepine'],
    [D, '成癮治療科', '睡眠、情緒、心理、成癮', 'T09、T11、T13', '用藥安全', 'Opioid、Opioid Antagonist、Opioid Partial Agonist、Benzodiazepine、Alcohol Deterrent'],
    [D, '家醫科', '一般疾病、健康照護', 'T05、T01、T13', '用法用量', '全部'],
    [D, '一般外科', '一般疾病、健康照護', 'T06、T07、T09', '用藥安全', 'Antibiotic、Analgesic、Opioid、Anticoagulant、Antiemetic'],
    [D, '藥師門診', '用藥、飲食、營養', 'T11、T05、T13', '用藥安全', '全部'],
    [D, '營養諮詢（門診）', '用藥、飲食、營養', 'T08、T13、T01', '給藥與調配', 'Vitamin、Electrolyte、Nutritional、Mineral、Parenteral'],
    [D, '中醫科', '中醫、針灸', 'T11、T02', '用藥安全', '全部'],
    [D, '中醫三伏／三九貼', '中醫、針灸', 'T13、T03、T04', '給藥與調配', 'Topical'],
    [D, '旅遊醫學科', '旅遊、職業健康', 'T12、T03、T13', '用藥安全', 'Vaccine、Antimalarial、Antidiarrheal'],
    [D, '職業醫學科', '旅遊、職業健康', 'T05、T13', '用藥安全', 'Benzodiazepine、Hypnotic、Antihistamine、Opioid、Skeletal Muscle Relaxant'],
    [D, '預立醫療照護諮商門診', '未來醫療照護規劃', 'T13、T05', '病人衛教', 'Opioid、Analgesic、Antiemetic、Benzodiazepine'],
    [D, '教學門診內科', '教學門診', 'T14、T01、T11', '用法用量', '全部'],
    [D, '家醫科教學門診', '教學門診', 'T05、T13、T14', '用藥安全', '全部'],
    [D, '骨科教學門診', '教學門診', 'T06、T05、T14', '用藥安全', 'Analgesic、Nonsteroidal Anti-inflammatory、Bisphosphonate、Anticoagulant、Opioid'],
    [D, '小兒科教學門診', '教學門診', 'T04、T13、T14', '用法用量', '全部'],
    [D, '住院醫師教學門診', '教學門診', 'T14、T11、T01', '用法用量', '全部']
  ];
  sh.getRange(2, 1, rows.length, 6).setValues(rows);
}

function setting_(name) {
  var map = cached_('settings', 60, function () {
    var sh = ss_().getSheetByName(TAB.SETTINGS);
    var o = {};
    if (!sh || sh.getLastRow() < 2) return o;
    sh.getRange(2, 1, sh.getLastRow() - 1, 2).getDisplayValues().forEach(function (r) { if (r[0]) o[String(r[0]).trim()] = String(r[1]).trim(); });
    return o;
  });
  return map[name];
}

/* =================================================================
 * 工具
 * ================================================================= */
function ss_() {
  var id = PropertiesService.getScriptProperties().getProperty('SHEET_ID');
  if (id) return SpreadsheetApp.openById(id);
  var a = SpreadsheetApp.getActiveSpreadsheet();
  PropertiesService.getScriptProperties().setProperty('SHEET_ID', a.getId());
  return a;
}

function cached_(key, ttl, fn) {
  var c = CacheService.getScriptCache(), s = c.get('c:' + key);
  if (s) return JSON.parse(s);
  var v = fn();
  try { c.put('c:' + key, JSON.stringify(v), ttl); } catch (e) {}
  return v;
}

function withLock_(fn) {
  var l = LockService.getScriptLock();
  if (!l.tryLock(20000)) throw new Error('SERVER_BUSY');
  try { return fn(); } finally { l.releaseLock(); }
}

function sha_(s) {
  return Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, s, Utilities.Charset.UTF_8)
    .map(function (b) { return ('0' + (b & 255).toString(16)).slice(-2); }).join('').slice(0, 40);
}

function hashObj_(f, x) {
  var keys = Object.keys(f).sort();
  return sha_(keys.map(function (k) { return k + '=' + f[k]; }).join('\u0001') + '\u0002' + JSON.stringify(x || []));
}

function fieldHashes_(f) {
  var o = {}; Object.keys(f).forEach(function (k) { o[k] = sha_(f[k]).slice(0, 12); }); return o;
}

function diffFields_(a, b) {
  var out = [];
  uniq_(Object.keys(a).concat(Object.keys(b))).forEach(function (k) { if (a[k] !== b[k]) out.push(labelOf_(k)); });
  return out;
}

function uniq_(a) { var s = {}, o = []; a.forEach(function (x) { if (!s[x]) { s[x] = 1; o.push(x); } }); return o; }
function fmt_(d) { return d instanceof Date ? Utilities.formatDate(d, 'Asia/Taipei', 'yyyy-MM-dd HH:mm') : String(d || ''); }
function fmtDate_(d) { return d instanceof Date ? Utilities.formatDate(d, 'Asia/Taipei', 'yyyy-MM-dd') : String(d || ''); }
