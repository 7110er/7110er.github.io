/**
 * 院內藥物資訊查詢系統｜後端（Apps Script，綁定「藥品治療手冊_控制台」）
 * 版本：3.0.0
 *
 * 原則
 * - 主表（工作表1，IMPORTRANGE 自來源表「新手冊」）為唯一內容來源；本程式不改寫任何主表文字。
 * - 依欄名（表頭第一行）對應欄位，不依欄位位置；來源新增的欄位預設不顯示，於「欄位顯示」分頁勾選後才出現。
 * - 同步即顯示（2026-12-20 裁決 R1–R3）：同步後全部品項開放；資料檢查只產生標示與待辦，不阻擋顯示。
 * - 每個請求驗證 Google 登入憑證與名單；未登入、名單外一律不回傳藥品內容。
 * - 「暫停顯示」分頁勾選後，伺服器端即不回傳該品項或該資訊區。
 */

var APP_VERSION = '3.0.0';
var BUILD = { at: '2026-12-26 00:10', fp: '968391572' }; /* 部署時寫入；指紋＝全檔（此行除外）的雜湊，部署前用來確認正式版沒有被別處改過 */
var SYNC_BUDGET_MS = 240000; /* 同步時間預算；Apps Script 單次上限 360 秒 */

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
  MISS: '查無結果',
  COLS: '欄位顯示',
  CATALOG: '院內品項總表',
  USAGE: '使用統計',
  NEED: '建檔需求',
  HELP: '說明',
  HIRULE: '高警訊裁定',
  AUX: '品項輔助資料',
  LINT: '撰寫檢核',
  XDB: '外部資料庫對照',
  XMAP: '段落對照',
  CGROUP: '比較群組',
  CKEYS: '比較項目',
  DRILL: '查證練習' /* 選用：由團隊自行建立；沒有這個分頁時功能不出現 */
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
  { h: '超連結', k: 'link', label: '超連結' },
  { h: '磨粉管灌提示', k: 'tube', label: '磨粉、剝半、管灌' }
];
/* 不顯示的管理欄位與無顯示權的圖片欄位（表頭第一行前綴） */
var SKIP_PREFIX = ['修改者', '建立時間', '建立人員', '處理時間', '處理人員', '圖片', '特殊標記'];
var CONTENT_KEYS = ['moa', 'tube', 'ind', 'dose', 'ae', 'ci', 'ddi', 'note', 'pregtxt', 'warn', 'nurse', 'store', 'adj', 'lact', 'pt_note', 'pt_ae', 'pt_aeact'];
var PATIENT_KEYS = ['pt_note', 'pt_miss', 'pt_ae', 'pt_aeact'];
var SECTION_NAMES = ['用法用量', '用藥安全', '給藥與調配', '病人衛教', '藥品資料與來源', '院內品項'];
var STATUS_LIST = ['啟用', '暫時缺藥', '已停用', '待上架'];

/* =================================================================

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
    if (req.action === 'login') return json_(login_(req.idToken, req.payload || {}));
    var user = authenticate_(req.session || req.idToken, req.action === 'ping');
    var p = req.payload || {};
    switch (req.action) {
      case 'boot': return json_(boot_(user));
      case 'all': return json_(allItems_(user));
      case 'item': return json_(oneItem_(user, String(p.id || '')));
      case 'ping': return json_(ping_(user));
      case 'profile': return json_(saveProfile_(user, p));
      case 'report': return json_(saveReport_(user, p));
      case 'miss': return json_(saveMiss_(p));
      case 'items': return json_(someItems_(user, p));
      case 'lint': requirePharm_(user); return json_(lintOf_(p));
      case 'xlinks': return json_(xlinks_(user));
      case 'admin_xdb': requireAdmin_(user); return json_(adminXdb_(user, p));
      case 'admin_feature': requireAdmin_(user); return json_(setFeature_(user, p));
      case 'admin_cmp': requireAdmin_(user); return json_(adminCmp_(user, p));
      case 'changes_page': return json_(changesPage_(p));
      case 'lookup': return json_(lookup_(p));
      case 'need': return json_(saveNeed_(user, p));
      case 'track': return json_(track_(user, p));
      case 'unit_report': return json_(unitReport_(user, p));
      case 'prefs': return json_(savePrefs_(user, p));
      case 'my_reports': return json_(myReports_(user));
      case 'checks': requirePharm_(user); return json_(checksView_());
      case 'diff': return json_(diff_(user, p));
      case 'drills': return json_(drills_(user));
      case 'logout': return json_(logout_(user));
      case 'admin_todo': requireAdmin_(user); return json_(adminTodo_());
      case 'admin_report': requireAdmin_(user); return json_(updateReport_(user, p));
      case 'admin_sync': requireAdmin_(user); return json_(syncNow({ manual: true }));
      case 'admin_item': requireAdmin_(user); return json_(adminItem_(user, p));
      case 'admin_verify': requireAdmin_(user); return json_({ ok: true, receipt: receipt_(p) });
      case 'admin_backup': requireAdmin_(user); return json_(backupSheet_(true));
      case 'admin_versions': requireAdmin_(user); return json_(adminVersions_());
      case 'admin_rollback': requireAdmin_(user); return json_(adminRollback_(user, p));
      default: return json_({ ok: false, error: 'UNKNOWN_ACTION' });
    }
  } catch (err) {
    var code = String(err && err.message || err);
    if (!/^(AUTH_|NOT_ALLOWED|NOT_ADMIN|NOT_PHARM|NO_DATA|NOT_FOUND|BAD_|SERVER_BUSY)/.test(code)) {
      console.error(err && err.stack || err);
      code = 'SERVER_ERROR';
    }
    return json_({ ok: false, error: code });
  }
}

function json_(o) {
  return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON);
}

/* ---------- 登入：Google 憑證只在登入時驗一次，之後用平台工作階段 ---------- */
function verifyGoogle_(idToken) {
  if (!idToken || typeof idToken !== 'string' || idToken.length > 4096) throw new Error('AUTH_REQUIRED');
  var res = UrlFetchApp.fetch('https://oauth2.googleapis.com/tokeninfo?id_token=' + encodeURIComponent(idToken), { muteHttpExceptions: true });
  if (res.getResponseCode() !== 200) throw new Error('AUTH_INVALID');
  var t = JSON.parse(res.getContentText());
  var cid = setting_('Google 登入用戶端 ID');
  var now = Math.floor(Date.now() / 1000);
  if (!cid || t.aud !== cid) throw new Error('AUTH_INVALID');
  if (t.iss !== 'accounts.google.com' && t.iss !== 'https://accounts.google.com') throw new Error('AUTH_INVALID');
  if (!(Number(t.exp) > now)) throw new Error('AUTH_EXPIRED');
  if (String(t.email_verified) !== 'true') throw new Error('AUTH_INVALID');
  return String(t.email || '').toLowerCase();
}

function allowed_(email) {
  var admins = adminList_();
  if (admins.indexOf(email) < 0 && allowList_().indexOf(email) < 0) throw new Error('NOT_ALLOWED:' + email);
  return { email: email, isAdmin: admins.indexOf(email) >= 0 };
}

function secret_() {
  var p = PropertiesService.getScriptProperties(), s = p.getProperty('SESSION_SECRET');
  if (!s) { s = Utilities.getUuid() + Utilities.getUuid(); p.setProperty('SESSION_SECRET', s); }
  return s;
}
function sign_(s) { return Utilities.base64EncodeWebSafe(Utilities.computeHmacSha256Signature(s, secret_())).replace(/=+$/, ''); }

function login_(idToken, p) {
  var email = verifyGoogle_(idToken);
  var user = allowed_(email);
  var shared = p.shared ? 1 : 0;
  var nonce = Utilities.getUuid().replace(/-/g, '').slice(0, 16);
  var body = Utilities.base64EncodeWebSafe(JSON.stringify({ e: email, i: Math.floor(Date.now() / 1000), s: shared, n: nonce })).replace(/=+$/, '');
  var idle = shared ? (Number(setting_('共用電腦閒置鎖定（分鐘）')) || 10) : (Number(setting_('個人裝置閒置登出（分鐘）')) || 60);
  CacheService.getScriptCache().put('sess:' + nonce, '1', Math.min(idle * 60, 21600));
  var b = boot_(user);
  b.session = 's1.' + body + '.' + sign_(body);
  b.sessionHours = Number(setting_('工作階段最長時數')) || 10;
  return b;
}

function authenticate_(tok, passive) {
  if (!tok || typeof tok !== 'string' || tok.length > 4096) throw new Error('AUTH_REQUIRED');
  if (tok.indexOf('s1.') !== 0) return allowed_(verifyGoogle_(tok));
  var parts = tok.split('.');
  if (parts.length !== 3 || sign_(parts[1]) !== parts[2]) throw new Error('AUTH_INVALID');
  var pl;
  try { pl = JSON.parse(Utilities.newBlob(Utilities.base64DecodeWebSafe(parts[1] + '==='.slice((parts[1].length + 3) % 4))).getDataAsString()); } catch (e) { throw new Error('AUTH_INVALID'); }
  var maxH = Number(setting_('工作階段最長時數')) || 10;
  if (Date.now() / 1000 - pl.i > maxH * 3600) throw new Error('AUTH_EXPIRED');
  var c = CacheService.getScriptCache(), k = 'sess:' + pl.n;
  if (!c.get(k)) throw new Error('AUTH_EXPIRED');
  if (!passive) {
    var idle = pl.s ? (Number(setting_('共用電腦閒置鎖定（分鐘）')) || 10) : (Number(setting_('個人裝置閒置登出（分鐘）')) || 60);
    c.put(k, '1', Math.min(idle * 60, 21600));
  }
  var u = allowed_(pl.e);
  u.shared = !!pl.s; u.nonce = pl.n;
  return u;
}

function logout_(user) { if (user.nonce) CacheService.getScriptCache().remove('sess:' + user.nonce); return { ok: true }; }

function requireAdmin_(user) { if (!user.isAdmin) throw new Error('NOT_ADMIN'); }
function requirePharm_(user) {
  if (user.isAdmin) return;
  var p = profileOf_(user.email);
  if (!p || p.role !== '藥師') throw new Error('NOT_PHARM');
}

function allowList_() {
  return cached_('allow', 60, function () {
    var sh = ss_().getSheetByName(TAB.USERS);
    if (!sh || sh.getLastRow() < 2) return [];
    return sh.getRange(2, 1, sh.getLastRow() - 1, 1).getValues()
      .map(function (r) { return String(r[0] || '').trim().toLowerCase(); })
      .filter(function (s) { return /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(s); });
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
  try { touchLogin_(user.email); } catch (eT) { console.error(eT); } /* HB-P10 段7 */
  return {
    ok: true,
    appVersion: APP_VERSION,
    user: { email: user.email, isAdmin: user.isAdmin, profile: prof ? { name: prof.name, role: prof.role, unit: prof.unit } : null, fav: prof ? prof.fav : [], recent: prof ? prof.recent : [] },
    settings: publicSettings_(),
    feat: featuresFor_(user),
    cmp: featuresFor_(user).cmp ? cmpConfig_() : null,
    version: snap.version,
    syncedAt: snap.syncedAt,
    index: snap.index,
    changes: snap.changes,
    unitTop: snap.unitTop || {},
    catalogSize: snap.catalogSize || 0,
    depts: deptConfig_(),
    intents: intentConfig_(),
    suspended: suspendedList_(),
    held: user.isAdmin && getMeta_().held ? { at: getMeta_().held.at } : null
  };
}

function ping_(user) {
  var meta = getMeta_();
  return { ok: true, version: meta.version, syncedAt: meta.syncedAt, suspended: suspendedList_() };
}

/* 待上架品項不送出臨床內容（F09） */
function gate_(it, entry) {
  if (!entry || entry.status !== '待上架') return it;
  return { id: it.id, codes: it.codes, name: it.name, f: {}, x: [], fu: {}, held: '待上架' };
}

function allItems_(user) {
  var meta = getMeta_();
  var idx = loadIndex_(), byId = {};
  idx.index.forEach(function (it) { byId[it.id] = it; });
  var items = loadAllItems_();
  var sus = suspendedList_();
  Object.keys(items).forEach(function (id) { items[id] = applySuspend_(gate_(items[id], byId[id]), sus); });
  return { ok: true, version: meta.version, items: items };
}

/* 只取有變動的品項（同一次登入內版本更新時使用） */
function someItems_(user, p) {
  var ids = (Array.isArray(p.ids) ? p.ids : []).slice(0, 200).map(String), sus = suspendedList_();
  var idx = loadIndex_(), byId = {}, items = loadAllItems_(), out = {};
  idx.index.forEach(function (it) { byId[it.id] = it; });
  ids.forEach(function (id) { if (items[id]) out[id] = applySuspend_(gate_(items[id], byId[id]), sus); });
  return { ok: true, version: getMeta_().version, items: out };
}

/* ---------- 功能開關：全部／管理者／關閉 ---------- */
var FEATURES = [
  ['search', '功能：新搜尋', '字詞不限順序、含量單位互通、中文商品名、分類縮寫'],
  ['insert', '功能：食藥署仿單', '藥品頁直接開啟食藥署藥品仿單查詢平台'],
  ['same', '功能：同成分依 ATC', '同成分清單改用 ATC 與成分名稱共同判定'],
  ['dept', '功能：科別 ATC 清單', '科別頁依 ATC 範圍分群；待各科代表確認範圍'],
  ['lint', '功能：寫法提醒', '藥師在藥品頁看到本頁的寫法問題'],
  ['xdb', '功能：外部資料庫連結', '每段旁的 ⓘ，直接開 Lexidrug、Micromedex、UpToDate 的對應段落'],
  ['cmp', '功能：同類比較', '勾選同類或類似產品欄列出的品項，並列比較試算表原文'],
  /* 以下 2.0：第四個值是預設狀態；〈設定〉分頁沒有該列時，狀態存在指令碼屬性，不寫試算表 */
  ['ask', '功能：答案卡與指令列', '搜尋直接顯示段落原文；快速查詢視窗；院內代碼預覽', '管理者'],
  ['read', '功能：三種視圖與多藥同看', '藥品頁處方／調劑／給藥視圖、段落地圖；一次看多個藥的同一主題', '管理者'],
  ['map', '功能：藥品地圖與單位月報', '全院品項依 ATC 呈現；單位近 30 日查詢彙總', '管理者'],
  ['learn', '功能：複習與學習路徑', '回想卡與標記題；紀錄只存在個人裝置', '管理者'],
  ['cloze', '功能：辨識題（試用）', '遮去藥名的原文，選出是哪個藥；試用期建議只開放管理者', '管理者'],
  /* 以下 2.1 */
  ['link', '功能：藥名連結', '內文提到院內其他藥品時，藥名與代碼都可以點開', '全部'],
  ['syn', '功能：藥名別名對照', '例：rifampin＝rifampicin。請先在管理頁「藥名連結」逐組確認再開啟', '關閉'],
  ['nav', '功能：整併選單', '藥品分類、本單位、並排比較合併後的新選單；關閉即回到原選單', '管理者'],
  /* 以下 3.0 */
  ['emph', '功能：重點標示', '內文的劑量數字與「不可、避免」等字加粗，來源標註變淡；只改顯示方式，文字不變', '全部'],
  ['brief', '功能：速覽', '藥品頁最上方列出腎肝功能、懷孕、哺乳、管灌、儲存的原文開頭，點選看全文', '管理者'],
  ['diff', '功能：看改了什麼', '修正過的段落可看修改前後對照（自 3.0 起保留 30 日）', '管理者'],
  ['drill', '功能：查證練習', '教師在〈查證練習〉分頁出題，學員在平台上找出答案所在段落', '管理者']
];
function featureValue_(label) {
  var ok = ['全部', '管理者', '關閉'], v = setting_(label);
  if (ok.indexOf(v) >= 0) return v;
  var f = FEATURES.filter(function (x) { return x[1] === label; })[0];
  if (!f || !f[3]) return '關閉';
  v = jsonProp_('FEAT', {})[f[0]];
  return ok.indexOf(v) >= 0 ? v : f[3];
}
function featuresFor_(user) {
  var o = {};
  FEATURES.forEach(function (f) { var v = featureValue_(f[1]); o[f[0]] = v === '全部' || (v === '管理者' && user.isAdmin); });
  return o;
}
function setFeature_(user, p) {
  var f = FEATURES.filter(function (x) { return x[0] === p.key; })[0];
  if (!f || ['全部', '管理者', '關閉'].indexOf(p.value) < 0) throw new Error('BAD_FEATURE');
  withLock_(function () {
    var sh = ss_().getSheetByName(TAB.SETTINGS), v = sh.getRange(2, 1, sh.getLastRow() - 1, 1).getValues(), at = -1;
    v.forEach(function (r, i) { if (String(r[0]).trim() === f[1]) at = i + 2; });
    if (at < 0) { if (!f[3]) throw new Error('NOT_FOUND'); var fp = jsonProp_('FEAT', {}); fp[f[0]] = p.value; setJsonProp_('FEAT', fp); }
    else sh.getRange(at, 2).setValue(p.value);
    ensureTab_(TAB.CHANGES).appendRow([Utilities.formatDate(new Date(), 'Asia/Taipei', 'yyyy-MM-dd'), '系統', f[1], '設定', '改為「' + p.value + '」', user.email]);
  });
  CacheService.getScriptCache().remove('c:settings');
  return { ok: true, message: f[1] + ' 已改為「' + p.value + '」' };
}

/* ---------- 同類比較（v1.4）：群組與項目預設；藥品內容不另存 ---------- */
var CMP_TYPES = ['可替換', '同適應症', '同類'];
var CMP_KEYS = ['適應症', '用法用量', '最大劑量', '兒童劑量', '高齡', '肥胖', '腎功能', '肝功能', '禁忌', '禁忌併用', '警語', '副作用', '懷孕', '哺乳', '健保規定', '醫療提示', '醫護用藥須知', '圍術期', '監測', '停藥', '疾病慎用', 'D級交互作用', '駕駛', '跌倒', '過敏', '危害藥品', '外滲', '檢驗干擾', '生病日', '給藥', '過量', '管制藥品', '易混淆', '磨粉與管灌', '儲存', '相容性', '類似產品', '作用', '成分'];
/* 類似產品欄的代碼：括號內外都讀；括號外的純英文字須緊接括號或頓號、句號，避免把縮寫當代碼 */
var simTokens_ = function (t) {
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
function splitMembers_(s) { return uniq_(String(s || '').split(/[、,，;；\s]+/).map(function (x) { return x.trim(); }).filter(String)).slice(0, 40); }
function safeCell_(s) { s = String(s === null || s === undefined ? '' : s).trim(); return /^[=+@-]/.test(s) ? ' ' + s : s; }
function ckName_(k) { return CMP_KEYS.indexOf(k) >= 0 || /^標籤[：:].{1,12}$/.test(k); }
function cmpGroupRows_() {
  var sh = ss_().getSheetByName(TAB.CGROUP);
  if (!sh || sh.getLastRow() < 2) return [];
  var cd = colOf_(sh, '主要科別');
  return sh.getRange(2, 1, sh.getLastRow() - 1, Math.max(8, sh.getLastColumn())).getDisplayValues().map(function (r, i) { return { row: i + 2, depts: cd >= 0 ? splitDepts_(r[cd]) : [], name: String(r[0]).trim(), members: splitMembers_(r[1]), type: CMP_TYPES.indexOf(String(r[2]).trim()) >= 0 ? String(r[2]).trim() : '同類', note: String(r[3]).trim(), status: String(r[4]).trim() === '停用' ? '停用' : '啟用', by: String(r[5]).trim(), day: String(r[6]).trim() }; }).filter(function (g) { return g.name; });
}
function splitDepts_(s) { return String(s || '').split(/[、,，;；\n]+/).map(function (x) { return x.trim(); }).filter(String); }
function cmpPresetRows_() {
  var sh = ss_().getSheetByName(TAB.CKEYS);
  if (!sh || sh.getLastRow() < 2) return [];
  var cd = colOf_(sh, '適用科別');
  return sh.getRange(2, 1, sh.getLastRow() - 1, Math.max(5, sh.getLastColumn())).getDisplayValues().map(function (r) {
    var keys = String(r[2]).split(/[、,，\s]+/).map(function (x) { return x.trim(); }).filter(String);
    return { name: String(r[0]).trim(), role: String(r[1]).trim() || '全部', depts: cd >= 0 ? splitDepts_(r[cd]) : [], keys: keys.filter(ckName_), bad: keys.filter(function (k) { return !ckName_(k); }), order: Number(r[3]) || 99, on: /^(true|是|y|v|✓)$/i.test(String(r[4]).trim()) };
  }).filter(function (p) { return p.name; }).sort(function (a, b) { return a.order - b.order; });
}
function cmpConfig_() {
  return cached_('cmpcfg15', 300, function () {
    return {
      groups: cmpGroupRows_().filter(function (g) { return g.status === '啟用' && g.members.length; }).map(function (g) { return { name: clip_(g.name, 40), members: g.members, type: g.type, note: clip_(g.note, 800), depts: g.depts }; }),
      presets: cmpPresetRows_().filter(function (p) { return p.on && p.keys.length; }).map(function (p) { return { name: clip_(p.name, 20), role: p.role, keys: p.keys, depts: p.depts }; }),
      mixed: (function () { var t = atcSets_()['不主動列出']; return t === undefined ? null : parseRange_(t, {}).atc; })()
    };
  });
}
function cmpMemberHits_(members, index) {
  var n = 0, unknown = [];
  members.forEach(function (m) {
    var isAtc = /^[A-Z]\d{2}([A-Z]([A-Z](\d{2})?)?)?$/.test(m);
    var hit = index.filter(function (it) { return !it.archived && (it.codes.indexOf(m) >= 0 || (isAtc && it.atc && it.atc.indexOf(m) === 0)); }).length;
    if (hit) n += hit; else unknown.push(m);
  });
  return { n: n, unknown: unknown };
}
function adminCmp_(user, p) {
  var idx = loadIndex_().index, day = Utilities.formatDate(new Date(), 'Asia/Taipei', 'yyyy-MM-dd');
  if (p.op === 'add') {
    var name = clip_(p.name, 40), type = CMP_TYPES.indexOf(p.type) >= 0 ? p.type : '', members = splitMembers_(p.members), note = clip_(p.note, 800);
    if (!name || !type) throw new Error('BAD_GROUP');
    var h = cmpMemberHits_(members, idx);
    if (h.unknown.length || h.n < 2) throw new Error('BAD_MEMBER');
    withLock_(function () {
      if (cmpGroupRows_().some(function (g) { return g.name === name; })) throw new Error('BAD_DUP');
      ensureTab_(TAB.CGROUP).appendRow([safeCell_(name), members.map(safeCell_).join('、'), type, safeCell_(note), '啟用', user.email, day, '']);
      ensureTab_(TAB.CHANGES).appendRow([day, '系統', '比較群組', '設定', '新增「' + name + '」（' + type + '）', user.email]);
    });
    CacheService.getScriptCache().remove('c:cmpcfg15');
    return { ok: true, message: '已新增比較群組「' + name + '」' };
  }
  if (p.op === 'status') {
    var v = p.value === '停用' ? '停用' : p.value === '啟用' ? '啟用' : '';
    if (!v) throw new Error('BAD_GROUP');
    withLock_(function () {
      var g = cmpGroupRows_().filter(function (x) { return x.name === String(p.name || ''); })[0];
      if (!g) throw new Error('NOT_FOUND');
      ss_().getSheetByName(TAB.CGROUP).getRange(g.row, 5).setValue(v);
      ensureTab_(TAB.CHANGES).appendRow([day, '系統', '比較群組', '設定', '「' + g.name + '」改為' + v, user.email]);
    });
    CacheService.getScriptCache().remove('c:cmpcfg15');
    return { ok: true, message: '比較群組已' + v };
  }
  throw new Error('BAD_GROUP');
}
/* 管理頁：群組、預設與近 90 日使用統計（不含個人） */
function cmpAdmin_(snap) {
  var index = snap ? snap.index : [], byCode = {};
  index.forEach(function (it) { it.codes.forEach(function (c) { if (!byCode[c] || it.codes.length === 1) byCode[c] = it; }); });
  var groups = cmpGroupRows_().map(function (g) { var h = cmpMemberHits_(g.members, index); return { name: g.name, type: g.type, status: g.status, n: h.n, unknown: h.unknown, hasNote: !!g.note, by: g.by, day: g.day }; });
  var presets = cmpPresetRows_().map(function (p) { return { name: p.name, role: p.role, n: p.keys.length, bad: p.bad, depts: p.depts, on: p.on }; });
  var items = {}, keys = {}, pairs = {}, total = 0, now = Date.now();
  var us = ss_().getSheetByName(TAB.USAGE);
  if (us && us.getLastRow() >= 2) {
    var n = Math.min(us.getLastRow() - 1, 12000);
    us.getRange(us.getLastRow() - n + 1, 1, n, 6).getValues().forEach(function (r) {
      var f = String(r[4]), c = String(r[3]), k = Number(r[5] || 0);
      if (now - new Date(r[0]).getTime() > 90 * 864e5) return;
      if (f === 'cmp') { items[c] = (items[c] || 0) + k; }
      else if (f === 'cmpn') total += k;
      else if (f.indexOf('ck:') === 0) keys[f.slice(3)] = (keys[f.slice(3)] || 0) + k;
      else if (f.indexOf('cw:') === 0) { var a = [c, f.slice(3)].sort().join(' ＋ '); pairs[a] = (pairs[a] || 0) + k; }
    });
  }
  var top = function (o, m) { return Object.keys(o).map(function (k) { return { k: k, n: o[k] }; }).sort(function (a, b) { return b.n - a.n; }).slice(0, m); };
  var withItem = function (x) { var it = byCode[x.k]; return { code: x.k, n: x.n, id: it ? it.id : '', name: it ? it.name : '', noSim: !!it && it.have.indexOf('similar') < 0 }; };
  var all = top(items, 400).map(withItem), used = {};
  all.forEach(function (x) { if (x.id) used[x.id] = (used[x.id] || 0) + x.n; });
  return { groups: groups, presets: presets, keyNames: CMP_KEYS, types: CMP_TYPES, used: used, total: total, top: all.slice(0, 15), write: all.filter(function (x) { return x.noSim; }).slice(0, 30), keys: top(keys, 12), pairs: top(pairs, 12),
    noSim: index.filter(function (it) { return !it.archived && !it.orphan && it.status !== '已停用' && it.have.indexOf('similar') < 0; }).length };
}
/* 撰寫檢核：類似產品欄的院內代碼。R01 代碼不在手冊（限主檔有的代碼或以「.」開頭者，避免把縮寫當代碼）、R02 指向已停用、R03 沒寫代碼 */
function simLint_(index, items) {
  var codes = {}, stopped = {}, rows = [], cat = {};
  try { cat = readCatalog_().map; } catch (e) {}
  index.forEach(function (it) { it.codes.forEach(function (c) { codes[c] = 1; }); });
  index.forEach(function (it) { if (it.status === '已停用' || it.archived) it.codes.forEach(function (c) { stopped[c] = (stopped[c] || 0) + 1; }); else it.codes.forEach(function (c) { stopped[c] = -999; }); });
  index.forEach(function (it) {
    if (it.orphan || it.archived || !items[it.id]) return;
    var t = String(items[it.id].f.similar || '').trim(); if (!t) return;
    var hit = 0, miss = [], stop = [];
    simTokens_(t).forEach(function (c) {
      if (it.codes.indexOf(c) >= 0) return;
      if (codes[c]) { hit++; if (stopped[c] > 0) stop.push(c); }
      else if (cat[c] || c.charAt(0) === '.') miss.push(c);
    });
    var base = [it.codes.join('、'), it.name, labelOf_('similar')];
    if (miss.length) rows.push(base.concat(['R01', 'B', LINT_NAME.R01, uniq_(miss).join('、').slice(0, 50)]));
    if (stop.length) rows.push(base.concat(['R02', 'B', LINT_NAME.R02, uniq_(stop).join('、').slice(0, 50)]));
    if (!hit && !miss.length && !/^(無|院內無|不適用|待資料)/.test(t)) rows.push(base.concat(['R03', 'C', LINT_NAME.R03, t.replace(/\s+/g, ' ').slice(0, 40)]));
  });
  return rows;
}

/* ---------- 外部資料庫連結（ⓘ）：只存專論編號與段落代號，不存資料庫內容 ---------- */
var XSRC = [
  ['lexi', 'Lexidrug', 'https://online.lexi.com/lco/action/doc/retrieve/docid/multinat_f/{id}#{sec}', 'https://online.lexi.com/lco/action/search?q={q}&t=name'],
  ['mdx', 'Micromedex', 'https://www.micromedexsolutions.com/micromedex2/librarian/PFDefaultActionId/evidencexpert.IntermediateToDocumentLink?contentSetId=31&docId={id}&topicId={sec1}&subtopicId={sec2}', 'https://www.micromedexsolutions.com/micromedex2/librarian/PFDefaultActionId/evidencexpert.DoIntegratedSearch?SearchTerm={q}%20{w}&UserSearchTerm={q}%20{w}&SearchFilter=filterNone&navitem=searchGlobal'],
  ['utd', 'UpToDate', 'https://www.uptodate.com/contents/{id}-drug-information#{sec}', 'https://www.uptodate.com/contents/search?search={q}%20{w}']
];
var XMODES = ['直達', '只用搜尋', '隱藏'];
function xSettingRows_() {
  var o = [];
  XSRC.forEach(function (x) {
    o.push(['外部資料庫：' + x[1], '直達', '直達＝開到指定段落；只用搜尋＝廠商改版時暫用；隱藏＝不顯示']);
    o.push(['外部資料庫網址：' + x[1] + ' 專論', x[2], '{id}＝專論編號、{sec}＝段落代號；廠商改網址時改這裡']);
    o.push(['外部資料庫網址：' + x[1] + ' 搜尋', x[3], '{q}＝英文學名、{w}＝段落字']);
  });
  o.push(['外部資料庫：代理前綴', '', '圖書館有代理登入時填網址前綴（以 https:// 開頭），沒有就留白']);
  return o;
}
/* 列：0 鍵、1 名稱包含、2 查詢名、3 Lexidrug、4 標題、5 Micromedex、6 標題、7 UpToDate、8 段落代號、9 狀態、10 核對方式、11 核對日、12 藥師確認、13 備註 */
function readXdb_() {
  var sh = ensureTab_(TAB.XDB);
  if (sh.getLastRow() < 2) return [];
  return sh.getRange(2, 1, sh.getLastRow() - 1, 14).getDisplayValues().map(function (r) { return r.map(function (c) { return String(c).trim(); }); });
}
function xlinks_(user) {
  if (!featuresFor_(user).xdb) return { ok: true, off: true };
  var hit = getBig_('xdb'), data;
  if (hit) data = JSON.parse(hit);
  else {
    data = {
      rows: readXdb_().filter(function (r) { return r[0] && r[9] !== '停用'; }).map(function (r) {
        var u = {}; r[8].split(/\s+/).forEach(function (x) { var m = x.match(/^([a-z]+):(F\d+)$/); if (m) u[m[1]] = m[2]; });
        return [r[0], r[1].toLowerCase(), r[2], /^\d+$/.test(r[3]) ? r[3] : '', /^[A-Za-z0-9]+$/.test(r[5]) ? r[5] : '', /^[a-z0-9-]+$/.test(r[7]) ? r[7] : '', u, r[9] === '已核對' ? (r[12] ? 2 : 1) : 0];
      }),
      map: xmapRows_()
    };
    putBig_('xdb', JSON.stringify(data));
  }
  data.ok = true;
  data.src = XSRC.map(function (x) {
    var ok = function (u, d) { return /^https:\/\//.test(u || '') ? u : d; };
    return { k: x[0], name: x[1], mode: XMODES.indexOf(setting_('外部資料庫：' + x[1])) >= 0 ? setting_('外部資料庫：' + x[1]) : '直達', doc: ok(setting_('外部資料庫網址：' + x[1] + ' 專論'), x[2]), find: ok(setting_('外部資料庫網址：' + x[1] + ' 搜尋'), x[3]) };
  });
  var px = setting_('外部資料庫：代理前綴') || ''; data.proxy = /^https:\/\//.test(px) ? px : '';
  /* 未經藥師確認的編號，只有管理者看得到直達；其他人走搜尋 */
  if (!user.isAdmin) data.rows = data.rows.map(function (r) { return r[7] === 2 ? r : [r[0], r[1], r[2], '', '', '', {}, 0]; });
  return data;
}
function xmapRows_() {
  var sh = ensureTab_(TAB.XMAP);
  if (sh.getLastRow() < 2) return [];
  return sh.getRange(2, 1, sh.getLastRow() - 1, 8).getDisplayValues().map(function (r) { return r.map(function (c) { return String(c).trim(); }); }).filter(function (r) { return r[0] && r[1]; });
}
/* 貼上資料庫網址，取出編號 */
function xParse_(url) {
  var m;
  url = String(url || '').trim();
  if ((m = /online\.lexi\.com\/.*multinat_f\/(\d+)/.exec(url))) return ['lexi', m[1]];
  if (/micromedexsolutions\.com/.test(url)) {
    if (/contentSetId=31(&|$)/.test(url) && (m = /[?&]docId=([A-Za-z0-9]+)/.exec(url))) return ['mdx', m[1]];
    throw new Error('BAD_MDX_URL');
  }
  if ((m = /uptodate\.com\/contents\/([a-z0-9-]+?)-drug-information/.exec(url))) return ['utd', m[1]];
  throw new Error('BAD_URL');
}
function adminXdb_(user, p) {
  if (p.op === 'mode') {
    var src = XSRC.filter(function (x) { return x[0] === p.src; })[0];
    if (!src || XMODES.indexOf(p.value) < 0) throw new Error('BAD_FEATURE');
    putSetting_('外部資料庫：' + src[1], p.value, user);
    return { ok: true, message: src[1] + ' 已改為「' + p.value + '」' };
  }
  var key = clip_(p.key, 40), has = clip_(p.has, 60).toLowerCase(), day = Utilities.formatDate(new Date(), 'Asia/Taipei', 'yyyy-MM-dd'), msg = '';
  if (!key) throw new Error('NOT_FOUND');
  var got = p.op === 'set' ? xParse_(p.url) : null;
  withLock_(function () {
    var sh = ensureTab_(TAB.XDB), rows = readXdb_(), at = -1;
    rows.forEach(function (r, i) { if (at < 0 && r[0] === key && r[1].toLowerCase() === has) at = i + 2; });
    if (p.op === 'confirm') {
      if (at < 0 || rows[at - 2][9] !== '已核對') throw new Error('NOT_FOUND');
      sh.getRange(at, 13).setValue(user.email + ' ' + day); msg = '已確認';
    } else if (p.op === 'set') {
      if (at < 0) { at = sh.getLastRow() + 1; sh.getRange(at, 1, 1, 14).setValues([[key, has, clip_(p.q, 80), '', '', '', '', '', '', '', '', '', '', '']]); }
      var col = { lexi: 4, mdx: 6, utd: 8 }[got[0]];
      sh.getRange(at, col).setNumberFormat('@').setValue(got[1]);
      if (got[0] !== 'utd') sh.getRange(at, col + 1).setValue('（管理者貼網址）'); else sh.getRange(at, 9).setValue('');
      sh.getRange(at, 10, 1, 4).setValues([['已核對', '管理者貼網址', day, user.email + ' ' + day]]); msg = '已更新編號';
    } else throw new Error('BAD_OP');
    ensureTab_(TAB.CHANGES).appendRow([day, key, '外部資料庫', p.op === 'confirm' ? '確認' : '修正', msg + (got ? '：' + got.join(' ') : ''), user.email]);
  });
  dropBig_('xdb');
  return { ok: true, message: msg };
}
function putSetting_(label, value, user) {
  withLock_(function () {
    var sh = ss_().getSheetByName(TAB.SETTINGS), v = sh.getRange(2, 1, sh.getLastRow() - 1, 1).getValues(), at = -1;
    v.forEach(function (r, i) { if (String(r[0]).trim() === label) at = i + 2; });
    if (at < 0) throw new Error('NOT_FOUND');
    sh.getRange(at, 2).setValue(value);
    ensureTab_(TAB.CHANGES).appendRow([Utilities.formatDate(new Date(), 'Asia/Taipei', 'yyyy-MM-dd'), '系統', label, '設定', '改為「' + value + '」', user.email]);
  });
  CacheService.getScriptCache().remove('c:settings');
}
/* 管理頁：對照進度、待對照清單、近 30 天點擊、近 7 天失效回報 */
function xAdmin_(snap) {
  var rows = readXdb_(), have = {}, ok = 0, sure = 0;
  rows.forEach(function (r) { have[r[0]] = 1; if (r[9] === '已核對') { ok++; if (r[12]) sure++; } });
  var miss = {}, clicks = {}, bad = {}, now = Date.now();
  (snap ? snap.index : []).forEach(function (it) { if (it.archived || (it.atc && have[it.atc]) || it.codes.some(function (c) { return have[c]; })) return; miss[it.atc || it.codes[0]] = it.name; });
  var us = ss_().getSheetByName(TAB.USAGE);
  if (us && us.getLastRow() >= 2) { var n = Math.min(us.getLastRow() - 1, 8000); us.getRange(us.getLastRow() - n + 1, 1, n, 6).getValues().forEach(function (r) { var m = /^x:([a-z]+):/.exec(String(r[4])); if (m && now - new Date(r[0]).getTime() < 30 * 864e5) clicks[m[1]] = (clicks[m[1]] || 0) + Number(r[5] || 0); }); }
  var rp = ss_().getSheetByName(TAB.REPORT);
  if (rp && rp.getLastRow() >= 2) rp.getRange(2, 1, rp.getLastRow() - 1, 8).getValues().forEach(function (r) { if (r[6] === '連結失效' && now - new Date(r[0]).getTime() < 7 * 864e5) XSRC.forEach(function (x) { if (String(r[7]).indexOf(x[1]) >= 0) bad[x[0]] = (bad[x[0]] || 0) + 1; }); });
  return { total: rows.length, ok: ok, sure: sure, miss: Object.keys(miss).map(function (k) { return { key: k, name: miss[k] }; }).slice(0, 60), missN: Object.keys(miss).length,
    src: XSRC.map(function (x) { return { k: x[0], name: x[1], mode: setting_('外部資料庫：' + x[1]) || '直達', clicks: clicks[x[0]] || 0, bad: bad[x[0]] || 0 }; }) };
}
/* 從雲端硬碟匯入：檔名以「外部資料庫對照匯入」開頭的 CSV。鍵＋名稱包含相同就更新；「藥師確認」有填的列不覆寫 */
function importXdb() {
  var it = DriveApp.searchFiles("title contains '外部資料庫對照匯入' and trashed = false and 'me' in owners"), inc = {}, order = [], n = 0;
  while (it.hasNext()) {
    var f = it.next(); if (!/\.csv$/i.test(f.getName())) continue;
    Utilities.parseCsv(f.getBlob().getDataAsString('UTF-8').replace(/^\uFEFF/, '')).forEach(function (r) { if (r.length < 12 || !r[0] || r[0] === TAB_SPEC[TAB.XDB].head[0]) return; var k = r[0] + '|' + r[1].toLowerCase(); if (!inc[k]) order.push(k); inc[k] = r; });
  }
  var sh = ensureTab_(TAB.XDB), v = readXdb_(), seen = {};
  v = v.filter(function (r) { return r[0]; });
  v.forEach(function (r) { var k = r[0] + '|' + r[1].toLowerCase(), x = inc[k]; seen[k] = 1; if (!x || r[12]) return; for (var i = 2; i < 12; i++) r[i] = x[i]; n++; });
  /* 有「名稱包含」的列要排在同鍵的通用列之前，才會先比對到 */
  order.forEach(function (k) { if (seen[k]) return; var x = inc[k]; v.push(x.slice(0, 12).concat(['', x[13] || ''])); n++; });
  v.sort(function (a, b) { return a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : (b[1] ? 1 : 0) - (a[1] ? 1 : 0); });
  if (v.length) sh.getRange(2, 1, v.length, 14).setNumberFormat('@').setValues(v);
  dropBig_('xdb');
  return { ok: true, rows: n, total: v.length };
}
function menuImportXdb() { var r = importXdb(); SpreadsheetApp.getUi().alert('已匯入 ' + r.rows + ' 列，共 ' + r.total + ' 列，立即生效。'); }

function oneItem_(user, id) {
  var items = loadAllItems_();
  if (!items[id]) throw new Error('NOT_FOUND');
  var entry = loadIndex_().index.filter(function (it) { return it.id === id; })[0];
  return { ok: true, version: getMeta_().version, item: applySuspend_(gate_(items[id], entry), suspendedList_()) };
}

function applySuspend_(it, sus) {
  var hits = sus.filter(function (s) { return it.codes.indexOf(s.code) >= 0 && (!s.id || s.id === it.id); });
  if (!hits.length) return it;
  var out = JSON.parse(JSON.stringify(it));
  out.suspended = [];
  hits.forEach(function (s) {
    if (!s.section || s.section === '全部') {
      out.f = {}; out.x = []; out.suspended.push({ section: '全部', reason: s.reason });
    } else {
      (SECTION_FIELDS_[s.section] || []).forEach(function (k) { delete out.f[k]; });
      out.x = (out.x || []).filter(function (x) { return (x.s || '藥品資料與來源') !== s.section; });
      out.suspended.push({ section: s.section, reason: s.reason });
    }
  });
  return out;
}

var SECTION_FIELDS_ = {
  '用法用量': ['ind', 'dose', 'adj', 'nhi'],
  '用藥安全': ['ci', 'ddi', 'warn', 'ae', 'preg', 'pregtxt', 'lact', 'note'],
  '給藥與調配': ['nurse', 'tube', 'store', 'compat', 'mark'],
  '病人衛教': ['pt_note', 'pt_miss', 'pt_ae', 'pt_aeact'],
  '藥品資料與來源': ['moa', 'ingr', 'similar', 'route', 'license', 'brand', 'appear', 'pi', 'link'],
  '院內品項': []
};

function publicSettings_() {
  var contact = setting_('洽詢方式') || '';
  if (/請填/.test(contact)) contact = '';
  return {
    clientId: setting_('Google 登入用戶端 ID'),
    contact: contact,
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

function profileRows_() {
  var sh = ss_().getSheetByName(TAB.PROFILE);
  if (!sh || sh.getLastRow() < 2) return [];
  return sh.getRange(2, 1, sh.getLastRow() - 1, 8).getValues();
}

function profileOf_(email) {
  var v = profileRows_();
  for (var i = 0; i < v.length; i++) {
    if (String(v[i][0]).toLowerCase() === email) return { name: v[i][1], role: v[i][2], unit: v[i][3], fav: splitList_(v[i][6]), recent: splitList_(v[i][7]), row: i + 2 };
  }
  return null;
}
function splitList_(s) { return String(s || '').split(/[、,]/).map(function (x) { return x.trim(); }).filter(String); }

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
    sh.appendRow([email, '', '', '', new Date(), new Date(), '', '']);
  });
}

function upsertProfile_(email, cols) {
  withLock_(function () {
    var sh = ensureTab_(TAB.PROFILE);
    var last = sh.getLastRow();
    var v = last >= 2 ? sh.getRange(2, 1, last - 1, 1).getValues() : [];
    var row = 0;
    for (var i = 0; i < v.length; i++) if (String(v[i][0]).toLowerCase() === email) { row = i + 2; break; }
    if (!row) { sh.appendRow([email, '', '', '', new Date(), new Date(), '', '']); row = sh.getLastRow(); }
    Object.keys(cols).forEach(function (c) { sh.getRange(row, Number(c)).setValue(cols[c]); });
  });
}

function saveProfile_(user, p) {
  var name = clip_(p.name, 30), role = clip_(p.role, 20), unit = clip_(p.unit, 30);
  upsertProfile_(user.email, { 2: name, 3: role, 4: unit });
  return { ok: true, profile: { name: name, role: role, unit: unit } };
}

function savePrefs_(user, p) {
  if (user.shared) return { ok: true };
  var cols = {};
  if (Array.isArray(p.fav)) cols[7] = p.fav.slice(0, 30).map(function (s) { return clip_(s, 40); }).join('、');
  if (Array.isArray(p.recent)) cols[8] = p.recent.slice(0, 10).map(function (s) { return clip_(s, 40); }).join('、');
  if (Object.keys(cols).length) upsertProfile_(user.email, cols);
  return { ok: true };
}

/* 使用統計：日期×單位×職類×品項×欄位次數，不記個人 */
function track_(user, p) {
  var ev = Array.isArray(p.events) ? p.events.slice(0, 200) : [];
  if (Array.isArray(p.recent) && !user.shared) savePrefs_(user, { recent: p.recent });
  if (!ev.length) return { ok: true };
  var prof = profileOf_(user.email) || {};
  var day = Utilities.formatDate(new Date(), 'Asia/Taipei', 'yyyy-MM-dd');
  var agg = {};
  ev.forEach(function (e) { var k = clip_(e.c, 40) + '\u0001' + clip_(e.f || 'open', 20); agg[k] = (agg[k] || 0) + 1; });
  var rows = Object.keys(agg).map(function (k) { var a = k.split('\u0001'); return [day, clip_(prof.unit || '未填', 30), clip_(prof.role || '未填', 20), a[0], a[1], agg[k]]; });
  withLock_(function () { var sh = ensureTab_(TAB.USAGE); sh.getRange(sh.getLastRow() + 1, 1, rows.length, 6).setValues(rows); });
  return { ok: true };
}

/* ---------- 單位月報：近 30 日彙總，不含個人；查詢未滿 30 次不顯示 ---------- */
function usageRows_(days) {
  var sh = ss_().getSheetByName(TAB.USAGE);
  if (!sh || sh.getLastRow() < 2) return [];
  var n = Math.min(sh.getLastRow() - 1, 20000), cut = Utilities.formatDate(new Date(Date.now() - days * 86400000), 'Asia/Taipei', 'yyyy-MM-dd');
  return sh.getRange(sh.getLastRow() - n + 1, 1, n, 6).getDisplayValues().filter(function (r) { return r[0] >= cut; });
}
function unitReport_(user, p) {
  var f = featuresFor_(user); if (!f.map) throw new Error('BAD_FEATURE');
  var prof = profileOf_(user.email) || {}, unit = user.isAdmin && p.unit ? clip_(p.unit, 30) : clip_(prof.unit || '', 30);
  if (!unit) return { ok: true, unit: '', few: true, total: 0 };
  return cached_('ur:' + sha_(unit).slice(0, 12), 600, function () {
    var item = {}, cmp = {}, keys = {}, nil = {}, total = 0;
    var add = function (o, k, n) { o[k] = (o[k] || 0) + n; };
    usageRows_(30).forEach(function (r) {
      if (r[1] !== unit || !r[3]) return;
      var n = Number(r[5]) || 1, k = r[4], m;
      if (k === 'cmp') return add(cmp, r[3], n);
      if ((m = /^(ck|nil):(.+)$/.exec(k))) return add(m[1] === 'ck' ? keys : nil, m[2], n);
      if (/^(cw|x|copy):|^cmp/.test(k)) return;
      add(item, r[3], n); total += n;
    });
    var top = function (o, m) { return Object.keys(o).map(function (k) { return { k: k, n: o[k] }; }).sort(function (a, b) { return b.n - a.n; }).slice(0, m); };
    if (total < 30) return { ok: true, unit: unit, few: true, total: total };
    return { ok: true, unit: unit, few: false, total: total, items: top(item, 10), cmp: top(cmp, 6), keys: top(keys, 8), nil: top(nil, 8) };
  });
}
/* 管理頁：載入與互動時間的第 75 百分位（以區間上限計）、新功能使用次數 */
function perfAdmin_() {
  var pf = {}, ui = {};
  usageRows_(30).forEach(function (r) {
    if (r[3]) return;
    var m = /^pf:([a-z]+):(\d+)$/.exec(r[4]), n = Number(r[5]) || 1;
    if (m) { pf[m[1]] = pf[m[1]] || {}; pf[m[1]][m[2]] = (pf[m[1]][m[2]] || 0) + n; }
    else if ((m = /^ui:(.+)$/.exec(r[4]))) ui[m[1]] = (ui[m[1]] || 0) + n;
  });
  var out = {};
  Object.keys(pf).forEach(function (k) {
    var b = Object.keys(pf[k]).map(Number).sort(function (a, c) { return a - c; }), tot = b.reduce(function (a, x) { return a + pf[k][x]; }, 0), acc = 0, p75 = 0;
    for (var i = 0; i < b.length; i++) { acc += pf[k][b[i]]; if (acc >= tot * 0.75) { p75 = b[i]; break; } }
    out[k] = { n: tot, p75: p75 };
  });
  return { pf: out, ui: ui };
}

function nextCaseId_() {
  var p = PropertiesService.getScriptProperties();
  var n = Number(p.getProperty('CASE_SEQ') || 0) + 1;
  p.setProperty('CASE_SEQ', String(n));
  return 'R' + Utilities.formatDate(new Date(), 'Asia/Taipei', 'yyMM') + '-' + ('000' + n).slice(-4);
}

function saveReport_(user, p) {
  var kinds = ['立即危害', '一般疑義', '找不到藥', '連結失效'];
  var kind = kinds.indexOf(p.kind) >= 0 ? p.kind : '一般疑義';
  var text = maskIds_(clip_(p.text, 1000));
  if (!text) throw new Error('BAD_REPORT');
  var prof = profileOf_(user.email) || {};
  var meta = getMeta_();
  var id;
  withLock_(function () {
    id = nextCaseId_();
    ensureTab_(TAB.REPORT).appendRow([new Date(), user.email, prof.role || '', clip_(p.code, 40), clip_(p.name, 120), clip_(p.section, 20), kind, text, meta.version || '', '待處理', '', '', '', id]);
  });
  if (kind === '立即危害') {
    mailAdmins_('【藥物資訊查詢｜立即危害回報 ' + id + '】' + (p.code || '') + ' ' + (p.name || ''),
      '案件：' + id + '\n回報者：' + user.email + '\n品項：' + (p.code || '') + ' ' + (p.name || '') + '\n資訊區：' + (p.section || '') +
      '\n內容：' + text + '\n資料版本：' + (meta.version || '') +
      '\n\n可先到網頁管理頁「撤下內容」，或在控制台「暫停顯示」分頁勾選該品項，再修正內容。');
  }
  return { ok: true, caseId: id };
}

function myReports_(user) {
  var sh = ss_().getSheetByName(TAB.REPORT);
  var out = [];
  if (sh && sh.getLastRow() >= 2) sh.getRange(2, 1, sh.getLastRow() - 1, 14).getValues().forEach(function (r) {
    if (String(r[1]).toLowerCase() !== user.email) return;
    out.push({ id: r[13] || '', time: fmt_(r[0]), code: r[3], name: r[4], section: r[5], kind: r[6], text: r[7], status: r[9] || '待處理', reply: r[11], doneAt: fmt_(r[12]) });
  });
  return { ok: true, reports: out.reverse().slice(0, 50) };
}

function saveMiss_(p) {
  var q = clip_(String(p.q || '').replace(/[A-Za-z]?\d{6,}/g, '＊'), 40);
  if (!q) return { ok: true };
  withLock_(function () { ensureTab_(TAB.MISS).appendRow([new Date(), q]); });
  return { ok: true };
}

/* 查無結果時查整份院內品項總表：id 有值＝手冊已有（名稱寫法不同），id 空白＝總表有、手冊未建 */
function lookup_(p) {
  var words = String(p.q || '').slice(0, 40).toLowerCase().split(/\s+/).filter(String);
  var q = words.join('');
  var meta = getMeta_();
  if (q.length < 2) return { ok: true, hits: [], catalogSize: meta.catalogSize || 0 };
  var cat = loadCatalog_();
  var hits = cat.filter(function (r) {
    var n = String(r[1]).toLowerCase().replace(/\s+/g, '');
    return String(r[0]).toLowerCase() === q || words.every(function (w) { return n.indexOf(w) >= 0; });
  });
  var inBook = hits.filter(function (r) { return r[2]; }).slice(0, 10), notBuilt = hits.filter(function (r) { return !r[2]; }).slice(0, 10);
  return { ok: true, hits: inBook.concat(notBuilt).map(function (r) { return { code: r[0], name: r[1], id: r[2] || '' }; }), catalogSize: cat.length };
}

function loadCatalog_() {
  var key = 'cat:' + getMeta_().version, s = getBig_(key);
  if (s) return JSON.parse(s);
  var snap = readSnapshot_(), c = snap.catalogAll || snap.catalog || [];
  putBig_(key, JSON.stringify(c));
  return c;
}

/* 異動公告分頁：近 30 日全部列出，每頁 100 筆 */
function changesPage_(p) {
  var sh = ss_().getSheetByName(TAB.CHANGES), size = 100, page = Math.max(1, Math.floor(Number(p.page) || 1));
  if (!sh || sh.getLastRow() < 2) return { ok: true, total: 0, page: 1, pages: 1, rows: [] };
  var cut = Utilities.formatDate(new Date(Date.now() - 30 * 86400000), 'Asia/Taipei', 'yyyy-MM-dd');
  var start = Math.max(2, sh.getLastRow() - 9999);
  var all = sh.getRange(start, 1, sh.getLastRow() - start + 1, 5).getDisplayValues().filter(function (r) { return r[0] >= cut; }).reverse();
  var pages = Math.max(1, Math.ceil(all.length / size)); page = Math.min(page, pages);
  return { ok: true, total: all.length, page: page, pages: pages, rows: all.slice((page - 1) * size, page * size).map(function (r) { return { date: r[0], code: r[1], name: r[2], type: r[3], fields: r[4] }; }) };
}

function saveNeed_(user, p) {
  var prof = profileOf_(user.email) || {};
  withLock_(function () { ensureTab_(TAB.NEED).appendRow([new Date(), clip_(p.code, 40), clip_(p.name, 120), prof.role || '', prof.unit || '']); });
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
    var v = sh.getRange(2, 1, sh.getLastRow() - 1, 14).getValues();
    v.forEach(function (r, i) {
      if (r[9] !== '已處理' && r[9] !== '不處理') {
        reports.push({ row: i + 2, id: r[13] || '', time: fmt_(r[0]), by: r[1], role: r[2], code: r[3], name: r[4], section: r[5], kind: r[6], text: r[7], version: r[8], status: r[9] || '待處理' });
      }
    });
  }
  var order = { '立即危害': 0, '一般疑義': 1, '找不到藥': 2 };
  reports.sort(function (a, b) { return (order[a.kind] - order[b.kind]) || (a.row - b.row); });
  var snap = null; try { snap = readSnapshot_(); } catch (e) {}
  var cv = checksView_(snap);
  var miss = topCounts_(TAB.MISS, 2, 500, 40);
  var needs = topCounts_(TAB.NEED, 2, 2000, 30, 3);
  var orphans = [], pending = [], shortage = [], isNew = [];
  if (snap) snap.index.forEach(function (it) {
    if (it.orphan && !it.orphanDone) orphans.push({ id: it.id, code: it.codes.join('、'), name: it.name, since: it.orphan });
    if (it.pendingStop) pending.push({ id: it.id, code: it.codes.join('、'), name: it.name, date: it.pendingStop });
    if (it.status === '暫時缺藥') shortage.push({ id: it.id, code: it.codes.join('、'), name: it.name, eta: it.eta || '', notice: it.notice || '' });
    if (it.isNew) isNew.push({ id: it.id, code: it.codes.join('、'), name: it.name });
  });
  return {
    ok: true, version: meta.version, syncedAt: meta.syncedAt, lastSync: meta.lastSync || null, held: meta.held || null, paused: PropertiesService.getScriptProperties().getProperty('SYNC_PAUSED') === '1',
    reports: reports, checks: cv.checks, alerts: snap ? (snap.alerts || []) : [], miss: miss, needs: needs, coverage: cv.coverage, suspended: suspendedList_(),
    orphans: orphans, pending: pending, shortage: shortage, isNew: isNew,
    catalog: snap ? { size: snap.catalogSize || 0, only: (snap.catalog || []).length, handbookOnly: (snap.handbookOnly || []).slice(0, 200) } : null,
    xdb: xAdmin_(snap),
    cmp: cmpAdmin_(snap),
    depts: deptCheck_(),
    perf: perfAdmin_(),
    heldList: meta.held ? heldList_(snap) : [], lastError: meta.lastError || '', rules: RULES, build: BUILD, appVersion: APP_VERSION, backup: jsonProp_('BACKUP', null), drill: drillCheck_(snap),
    features: FEATURES.map(function (f) { return { key: f[0], name: f[1].replace('功能：', ''), note: f[2], value: featureValue_(f[1]) }; }),
    aux: snap ? { atc: snap.index.filter(function (x) { return x.atc; }).length, cn: snap.index.filter(function (x) { return x.cn && x.cn.length; }).length, lic: snap.index.filter(function (x) { return x.lic && x.lic.length; }).length, total: snap.index.length, lint: snap.index.reduce(function (a, x) { (x.lint || []).forEach(function (n, i) { a[i] += n; }); return a; }, [0, 0, 0]) } : null,
    users: userCheck_(), health: healthCheck_()
  };
}

function checksView_(snap) {
  if (!snap) { try { snap = readSnapshot_(); } catch (e) { return { ok: true, checks: [], coverage: {} }; } }
  var checks = [];
  snap.index.forEach(function (it) {
    (it.warn || []).forEach(function (w) { checks.push({ id: it.id, code: it.codes.join('、'), name: it.name, hi: it.hi === 'Y', check: w.c, field: w.f || '', msg: w.m, key: w.key || '' }); });
  });
  var CORE = ['ind', 'dose', 'adj', 'ci', 'ddi', 'warn', 'ae', 'pregtxt', 'nurse'];
  var coverage = { total: 0, full: 0, low: 0, byField: {}, worst: [] };
  snap.index.forEach(function (it) {
    if (it.orphan || it.archived) return;
    coverage.total++;
    var n = CORE.filter(function (k) { return it.have.indexOf(k) >= 0; }).length;
    if (n === CORE.length) coverage.full++;
    if (n <= 4) coverage.low++;
    CORE.forEach(function (k) { if (it.have.indexOf(k) >= 0) coverage.byField[k] = (coverage.byField[k] || 0) + 1; });
    if (n < CORE.length) coverage.worst.push({ id: it.id, code: it.codes.join('、'), name: it.name, hi: it.hi === 'Y', n: n, miss: CORE.filter(function (k) { return it.have.indexOf(k) < 0; }).map(labelOf_) });
  });
  coverage.worst.sort(function (a, b) { return (b.hi - a.hi) || (a.n - b.n); });
  coverage.worst = coverage.worst.slice(0, 150);
  return { ok: true, checks: checks, coverage: coverage, version: snap.version };
}

function topCounts_(tab, col, lastN, top, nameCol) {
  var ms = ss_().getSheetByName(tab);
  if (!ms || ms.getLastRow() < 2) return [];
  var start = Math.max(2, ms.getLastRow() - lastN + 1), cnt = {}, nm = {};
  ms.getRange(start, 1, ms.getLastRow() - start + 1, Math.max(col, nameCol || 0)).getValues().forEach(function (r) {
    var q = String(r[col - 1]).trim().toLowerCase(); if (!q) return;
    cnt[q] = (cnt[q] || 0) + 1; if (nameCol) nm[q] = r[nameCol - 1];
  });
  return Object.keys(cnt).map(function (q) { return { q: q, n: cnt[q], name: nm[q] || '' }; }).sort(function (a, b) { return b.n - a.n; }).slice(0, top);
}

function userCheck_() {
  var sh = ss_().getSheetByName(TAB.USERS), bad = [], dup = [], seen = {};
  if (sh && sh.getLastRow() >= 2) sh.getRange(2, 1, sh.getLastRow() - 1, 1).getValues().forEach(function (r, i) {
    var s = String(r[0] || '').trim().toLowerCase(); if (!s) return;
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(s)) bad.push({ row: i + 2, v: s });
    else if (seen[s]) dup.push({ row: i + 2, v: s }); else seen[s] = 1;
  });
  var inactive = [];
  var cut = Date.now() - 180 * 86400000;
  profileRows_().forEach(function (r) { var t = isDate_(r[5]) ? r[5].getTime() : 0; if (t && t < cut && seen[String(r[0]).toLowerCase()]) inactive.push(String(r[0])); });
  return { total: Object.keys(seen).length, bad: bad, dup: dup, inactive: inactive };
}

function updateReport_(user, p) {
  var row = Number(p.row);
  var status = ['待處理', '處理中', '已處理', '不處理'].indexOf(p.status) >= 0 ? p.status : null;
  if (!status) throw new Error('BAD_STATUS');
  withLock_(function () {
    var sh = ss_().getSheetByName(TAB.REPORT);
    if (!sh || row < 2 || row > sh.getLastRow()) throw new Error('NOT_FOUND');
    var id = String(sh.getRange(row, 14).getValue() || '');
    if (p.id && id && p.id !== id) throw new Error('NOT_FOUND');
    sh.getRange(row, 10, 1, 4).setValues([[status, user.email, clip_(p.reply, 500), new Date()]]);
  });
  return { ok: true };
}

function healthCheck_() {
  var meta = getMeta_();
  var out = [];
  var age = meta.syncedAt ? (Date.now() - new Date(meta.syncedAt).getTime()) / 3600000 : 9999;
  out.push({ item: '最近一次同步', ok: age < 26, detail: meta.syncedAt ? fmt_(new Date(meta.syncedAt)) + '（' + Math.round(age) + ' 小時前）' : '尚未同步', fix: '在管理頁按「立即同步」；仍失敗請看「同步紀錄」分頁最後一列的說明。' });
  out.push({ item: '同步結果', ok: !meta.lastError, detail: meta.lastError || '正常', fix: meta.held ? '確認差異無誤後，在管理頁按「確認後發布」。' : '依「同步紀錄」說明修正主表表頭或分頁名稱後再同步一次。' });
  var hs = ScriptApp.getProjectTriggers().map(function (t) { return t.getHandlerFunction(); });
  out.push({ item: '自動排程（每日同步、週報）', ok: hs.indexOf('syncNow') >= 0 && hs.indexOf('weeklyReport') >= 0 && hs.indexOf('dailyCheck') >= 0, detail: hs.indexOf('syncNow') >= 0 ? '已設定' : '未設定', fix: '在控制台選單按「藥物資訊查詢 › 初始化／修復」。' });
  out.push({ item: '自動同步', ok: PropertiesService.getScriptProperties().getProperty('SYNC_PAUSED') !== '1', detail: PropertiesService.getScriptProperties().getProperty('SYNC_PAUSED') === '1' ? '已暫停（回復版本後）' : '正常', fix: '確認回復的版本無誤、來源已修正後，按「恢復自動同步」。' });
  var admins = adminList_();
  out.push({ item: '管理者人數', ok: admins.length >= 2, detail: admins.length + ' 個帳號', fix: '在「設定」分頁「管理者 Gmail」加入第二位管理者（需為不同人）。' });
  var c = setting_('洽詢方式') || '';
  out.push({ item: '洽詢方式', ok: !!c && !/請填/.test(c), detail: c || '未填', fix: '在「設定」分頁「洽詢方式」填入實際分機；含「請填」字樣時網頁不顯示。' });
  out.push({ item: '登入用戶端 ID', ok: !!setting_('Google 登入用戶端 ID'), detail: setting_('Google 登入用戶端 ID') ? '已設定' : '未設定', fix: '在「設定」分頁填入。' });
  return out;
}

/* ---------- 管理頁品項操作：寫回品項管理、暫停顯示分頁並立即同步 ---------- */
function adminItem_(user, p) {
  var op = String(p.op || ''), now = new Date();
  var codes = (Array.isArray(p.codes) ? p.codes : String(p.code || '').split(/[、,，\s]+/)).map(function (s) { return String(s).trim(); }).filter(String);
  var who = user.email;
  var msg = '';
  withLock_(function () {
    var sh = ensureTab_(TAB.ITEMS);
    var last = sh.getLastRow();
    var col = last >= 2 ? sh.getRange(2, 1, last - 1, 1).getValues().map(function (r) { return String(r[0]).trim(); }) : [];
    var rowOf = function (c) { var i = col.indexOf(c); if (i < 0) throw new Error('NOT_FOUND:' + c); return i + 2; };
    var set = function (c, vals) {
      var r = rowOf(c);
      Object.keys(vals).forEach(function (k) { sh.getRange(r, Number(k)).setValue(vals[k]); });
      sh.getRange(r, 12, 1, 2).setValues([[who, now]]);
    };
    /* 先檢查全部輸入，任一不符就整批不寫入 */
    if (['stop', 'short', 'restore', 'pending'].indexOf(op) >= 0) {
      if (!codes.length) throw new Error('BAD_CODES');
      var miss = codes.filter(function (c) { return col.indexOf(c) < 0; }); if (miss.length) throw new Error('NOT_FOUND:' + miss.join('、'));
    }
    ['date', 'eta'].forEach(function (k) { if (p[k] && !/^\d{4}-\d\d-\d\d$/.test(p[k])) throw new Error('BAD_DATE'); });
    if (p.replaceBy && (op === 'stop' || op === 'short')) {
      var rb = String(p.replaceBy).split(/[、,，;；\s]+/).filter(String).filter(function (c) { return col.indexOf(c) < 0 || codes.indexOf(c) >= 0; }); if (rb.length) throw new Error('BAD_REPLACE:' + rb.join('、'));
    }
    if (op === 'stop') {
      var d = p.date ? new Date(p.date + 'T00:00:00+08:00') : now;
      codes.forEach(function (c) { set(c, { 3: '已停用', 4: d, 5: clip_(p.replaceBy, 60), 6: clip_(p.notice, 200) }); });
      msg = '已設定停用：' + codes.join('、') + (p.date ? '（' + p.date + ' 生效）' : '（今日生效）');
    } else if (op === 'short') {
      codes.forEach(function (c) { set(c, { 3: '暫時缺藥', 6: clip_(p.notice, 200), 11: p.eta ? new Date(p.eta + 'T00:00:00+08:00') : '', 5: clip_(p.replaceBy, 60) }); });
      msg = '已設定暫時缺藥：' + codes.join('、');
    } else if (op === 'restore') {
      codes.forEach(function (c) { set(c, { 3: '啟用', 4: '', 5: '', 6: '', 11: '' }); });
      msg = '已恢復：' + codes.join('、');
    } else if (op === 'pending') {
      codes.forEach(function (c) { set(c, { 3: '待上架', 6: clip_(p.notice, 200) }); });
      msg = '已設為待上架：' + codes.join('、');
    } else if (op === 'swap') {
      var nc = clip_(p.newCode, 40), oc = clip_(p.oldCode, 40);
      if (!nc || !oc || nc === oc) throw new Error('BAD_SWAP');
      rowOf(nc); rowOf(oc);
      var sd = p.date ? new Date(p.date + 'T00:00:00+08:00') : now;
      set(oc, { 3: '已停用', 4: sd, 5: nc, 6: clip_(p.notice || ('院內已改用 ' + nc + '。若手上是舊包裝，請先核對廠牌與規格。'), 200) });
      set(nc, { 8: oc, 9: true });
      msg = '已設定換廠：' + oc + ' → ' + nc + '（' + (p.date || '今日') + ' 起舊品停用）';
    } else if (op === 'hold' || op === 'unhold') {
      var ssh = ensureTab_(TAB.SUSPEND), sl = ssh.getLastRow();
      var sv = sl >= 2 ? ssh.getRange(2, 1, sl - 1, 7).getValues() : [];
      var sec = SECTION_NAMES.indexOf(p.section) >= 0 ? p.section : '全部', pid = clip_(p.id, 60);
      codes.forEach(function (c) {
        var hit = -1, blank = -1;
        sv.forEach(function (r, i) {
          var rc = String(r[0]).trim(), rid = String(r[6] || '').trim();
          if (!rc) { if (blank < 0) blank = i; return; }
          if (rc === c && (!rid || !pid || rid === pid) && (String(r[1] || '全部').trim() || '全部') === sec && (op === 'unhold' ? r[2] === true : true)) hit = i;
        });
        if (op === 'hold') {
          var at = hit >= 0 ? hit : (blank >= 0 ? blank : sv.length);
          var line = [c, sec === '全部' ? '' : sec, true, clip_(p.reason, 200), who, now, pid];
          ssh.getRange(at + 2, 3).insertCheckboxes();
          ssh.getRange(at + 2, 1, 1, 7).setValues([line]);
          sv[at] = line;
        } else if (hit >= 0) { ssh.getRange(hit + 2, 3).setValue(false); sv[hit][2] = false; }
      });
      CacheService.getScriptCache().remove('c:sus');
      msg = (op === 'hold' ? '已撤下：' : '已恢復顯示：') + codes.join('、') + '（' + sec + '）';
    } else if (op === 'alias_add') {
      var al = clip_(p.alias, 40).replace(/[、,，;；\n]/g, ' ').trim(); if (al.length < 2 || !codes.length) throw new Error('BAD_ALIAS');
      var ar = rowOf(codes[0]), oldA = String(sh.getRange(ar, 7).getValue() || '').trim();
      if (oldA.split('、').indexOf(al) < 0) set(codes[0], { 7: oldA ? oldA + '、' + al : al });
      msg = '「' + al + '」已設為 ' + codes[0] + ' 的別名';
    } else if (op === 'confirm_remove') {
      var l = jsonProp_('REMOVED_OK', []); if (l.indexOf(p.id) < 0) l.push(String(p.id)); setJsonProp_('REMOVED_OK', l);
      msg = '已確認移除，品項轉為已停用（舊碼仍可查）';
    } else if (op === 'alias_split') {
      var a = jsonProp_('ALIAS_SPLIT', []); if (a.indexOf(p.key) < 0) a.push(String(p.key)); setJsonProp_('ALIAS_SPLIT', a);
      msg = '已設定分開顯示';
    } else if (op === 'hold_decide') {
      var hl = heldList_(null).map(function (x) { return x.c; }), dec = jsonProp_('HOLD_DEC', {}), k2 = 0;
      (Array.isArray(p.dec) ? p.dec : []).forEach(function (x) { if (x && hl.indexOf(x.c) >= 0 && (x.v === 'keep' || x.v === 'blank')) { dec[x.c] = x.v; k2++; } });
      if (!k2) throw new Error('BAD_NOTHING_HELD');
      setJsonProp_('HOLD_DEC', dec); msg = '已記下 ' + k2 + ' 個代碼的處理方式';
    } else if (op === 'publish') {
      var held = getMeta_().held;
      if (!held || !held.sig) throw new Error('BAD_NOTHING_HELD');
      setJsonProp_('OVERRIDE_ONCE', { sig: held.sig, at: Date.now(), by: who });
      msg = '已確認，重新同步並發布（只對目前這份差異有效，30 分鐘內）';
    } else if (op === 'resume') {
      PropertiesService.getScriptProperties().deleteProperty('SYNC_PAUSED');
      msg = '已恢復自動同步';
    } else throw new Error('BAD_OP');
  });
  if (op === 'hold' || op === 'unhold') return { ok: true, message: msg, receipt: receipt_(p) };
  /* 狀態類動作只重算狀態、不讀來源：內容更新被擋住時也立即生效 */
  var r = STATUS_OPS.indexOf(op) >= 0 ? refreshStatus_({ keep: true }) : syncNow({ manual: true });
  return { ok: true, message: msg, sync: r, receipt: receipt_(p) };
}

var STATUS_OPS = ['stop', 'short', 'restore', 'pending', 'swap', 'confirm_remove'];

/* 回執：重新讀回網頁目前使用的版本，逐碼回答「已生效／未生效」 */
function receipt_(p) {
  var op = String(p.op || ''), idx = loadIndex_().index, today = Utilities.formatDate(new Date(), 'Asia/Taipei', 'yyyy-MM-dd');
  var codes = (Array.isArray(p.codes) ? p.codes : []).map(String), by = {};
  idx.forEach(function (it) { (it.codeStatus || []).forEach(function (c) { by[c.c] = c; }); it.codes.forEach(function (c) { if (!by[c]) by[c] = { c: c, s: it.status }; }); });
  var line = function (c, ok, now) { return { c: c, ok: !!ok, now: now }; };
  var txt = function (x) { return x ? x.s + (x.p ? '（預定 ' + x.p + ' 停用）' : '') + (x.d ? '（' + x.d + '）' : '') : '網頁上沒有這個代碼'; };
  if (op === 'hold' || op === 'unhold') {
    var sec = SECTION_NAMES.indexOf(p.section) >= 0 ? p.section : '全部', sus = suspendedList_();
    return codes.map(function (c) { var on = sus.some(function (s) { return s.code === c && s.section === sec; }); return line(c, on === (op === 'hold'), on ? sec + '：暫停顯示中' : sec + '：正常顯示'); });
  }
  if (op === 'confirm_remove') { var it0 = idx.filter(function (x) { return x.id === p.id; })[0]; return it0 ? [line(it0.codes.join('、'), it0.orphanDone, it0.status)] : []; }
  if (op === 'swap') {
    var o = by[p.oldCode], nw = idx.filter(function (x) { return x.codes.indexOf(p.newCode) >= 0; })[0];
    return [line(p.oldCode, o && (o.s === '已停用' || o.p), txt(o)), line(p.newCode, nw && String(nw.replaces).indexOf(p.oldCode) >= 0, nw ? '取代 ' + (nw.replaces || '（未標示）') : '網頁上沒有這個代碼')];
  }
  var want = { stop: '已停用', short: '暫時缺藥', restore: '啟用', pending: '待上架' }[op];
  if (!want) return [];
  return codes.map(function (c) { var x = by[c]; return line(c, x && (op === 'stop' && p.date > today ? x.p === p.date : x.s === want), txt(x)); });
}

/* 被擋住的代碼清單（防空白記下的那一份） */
function heldList_(snap) {
  var l = jsonProp_('HB_BLANK_LAST', null), dec = jsonProp_('HOLD_DEC', {}), nm = {};
  if (snap) snap.index.forEach(function (it) { it.codes.forEach(function (c) { nm[c] = [it.name, it.id]; }); });
  return ((l && l.lost) || []).map(function (x) { return { c: x.c, why: x.why, name: (nm[x.c] || [''])[0], id: (nm[x.c] || ['', ''])[1], dec: dec[x.c] || '' }; });
}

/* 套用管理者的逐項決定：維持舊內容＝以上一版文字補回；確認空白＝照空白發布。沒有決定的仍會擋下 */
function applyHoldDec_(rows, prev, chk) {
  var dec = jsonProp_('HOLD_DEC', {}), ks = Object.keys(dec);
  if (!ks.length || !prev || !prev.index) return chk;
  var lost = {}; chk.codes.forEach(function (c) { lost[c] = 1; });
  var left = {}; ks.forEach(function (c) { if (lost[c]) left[c] = dec[c]; });
  if (Object.keys(left).length !== ks.length) setJsonProp_('HOLD_DEC', left); /* 來源已補回的，決定作廢 */
  if (!Object.keys(left).length) return chk;
  rows.forEach(function (row) {
    if (!row.codes.some(function (c) { return left[c] === 'keep'; })) return;
    var p = prev.index.filter(function (it) { return !it.orphan && it.codes.some(function (c) { return row.codes.indexOf(c) >= 0; }); }).sort(function (a, b) { return hbContentN_(prev.items[b.id].f) - hbContentN_(prev.items[a.id].f); })[0];
    if (!p) return;
    var o = JSON.parse(JSON.stringify(prev.items[p.id])), name = row.f.name; row.f = o.f; if (name) row.f.name = name; row.x = o.x || [];
  });
  var c2 = hbBlankCheck_(rows, prev), open = c2.codes.filter(function (c) { return !left[c]; });
  c2.holds = c2.holds.filter(function (h) { return !/^防空白：下列/.test(h); });
  if (open.length) c2.holds.unshift('防空白：尚有 ' + open.length + ' 個代碼未處理（整列空白或已不在工作表1）：' + open.slice(0, HB_BLANK_LIST_MAX).join('、'));
  setJsonProp_('HB_BLANK_LAST', { at: new Date().toISOString(), stat: chk.stat, lost: ((jsonProp_('HOLD_LOST', null) || {}).l || []).slice(0, 150) });
  return c2;
}

/* ---------- 修改前後對照：發布時留下舊文字，保留 30 日 ---------- */
var DIFF_DAYS = 30, DIFF_MAX = 3000000;
function buildDiffs_(prev, items, hashes, today) {
  var out = {}, n = 0;
  Object.keys(items).forEach(function (id) {
    var old = (prev && prev.diff && prev.diff[id]) || {}, d = {}, oh = prev && prev.hashes && prev.hashes[id], fh = hashes[id] && hashes[id].fh, pf = prev && prev.items && prev.items[id] && prev.items[id].f, f = items[id].f || {};
    Object.keys(old).forEach(function (k) { if (daysBetween_(old[k][0], today) <= DIFF_DAYS) d[k] = old[k]; });
    if (pf && oh && oh.fh && fh && oh.h !== hashes[id].h) uniq_(Object.keys(oh.fh).concat(Object.keys(fh))).forEach(function (k) {
      if (k === 'name' || oh.fh[k] === fh[k]) return;
      if (!d[k] || d[k][0] !== today) d[k] = [today, String(pf[k] || '')];
    });
    Object.keys(d).forEach(function (k) { if (d[k][1] === String(f[k] || '')) delete d[k]; else n += d[k][1].length; });
    if (Object.keys(d).length) out[id] = d;
  });
  if (n > DIFF_MAX) { /* 超過上限時先捨最舊的日期 */
    var days = {}; Object.keys(out).forEach(function (id) { Object.keys(out[id]).forEach(function (k) { days[out[id][k][0]] = 1; }); });
    Object.keys(days).sort().some(function (dy) { Object.keys(out).forEach(function (id) { Object.keys(out[id]).forEach(function (k) { if (out[id][k][0] === dy) { n -= out[id][k][1].length; delete out[id][k]; } }); if (!Object.keys(out[id]).length) delete out[id]; }); return n <= DIFF_MAX; });
  }
  Object.keys(items).forEach(function (id) { if (out[id]) items[id].df = Object.keys(out[id]); else delete items[id].df; });
  return out;
}
function loadDiffs_() {
  var v = getMeta_().version, s = getBig_('dif:' + v); if (s) return JSON.parse(s);
  var snap = readSnapshot_(); putBig_('dif:' + snap.version, JSON.stringify(snap.diff || {})); return snap.diff || {};
}
/* 暫停顯示或待上架的內容，舊文字也不送出 */
function diff_(user, p) {
  if (!featuresFor_(user).diff) return { ok: true, d: {} };
  var id = String(p.id || ''), items = loadAllItems_(), it = items[id]; if (!it) throw new Error('NOT_FOUND');
  var en = loadIndex_().index.filter(function (x) { return x.id === id; })[0], d = loadDiffs_()[id] || {}, out = {};
  if (en && en.status === '待上架') return { ok: true, d: {} };
  var sus = suspendedList_().filter(function (s) { return it.codes.indexOf(s.code) >= 0 && (!s.id || s.id === id); });
  Object.keys(d).forEach(function (k) {
    if (sus.some(function (s) { return !s.section || s.section === '全部' || (SECTION_FIELDS_[s.section] || []).indexOf(k) >= 0; })) return;
    out[k] = { at: d[k][0], was: d[k][1], now: String((it.f || {})[k] || ''), l: labelOf_(k) };
  });
  return { ok: true, d: out };
}

/* ---------- 查證練習（選用分頁，只讀）：題號、情境、問題、答案所在代碼、答案所在段落、適用對象、撰寫者 ---------- */
var DRILL_HEAD = ['題號', '情境', '問題', '答案所在代碼', '答案所在段落', '適用對象', '撰寫者'];
function drillRows_() {
  return cached_('drill', 300, function () {
    var sh = ss_().getSheetByName(TAB.DRILL); if (!sh || sh.getLastRow() < 2) return [];
    var v = sh.getRange(1, 1, Math.min(sh.getLastRow(), 301), Math.max(7, sh.getLastColumn())).getDisplayValues(), at = DRILL_HEAD.map(function (h) { for (var i = 0; i < v[0].length; i++) if (String(v[0][i]).replace(/\s/g, '').indexOf(h) === 0) return i; return -1; });
    var lab = {}; FIELDS.forEach(function (f) { lab[f.h] = f.k; if (f.label) { lab[f.label] = f.k; lab[f.label.replace(/（.*$/, '')] = f.k; } });
    return v.slice(1).map(function (r) {
      var g = function (i) { return at[i] < 0 ? '' : String(r[at[i]]).trim(); }, sec = g(4).replace(/\s/g, '');
      return { id: clip_(g(0), 20), s: clip_(g(1), 400), q: clip_(g(2), 300), c: g(3).split(/[、,，;；\s]+/).filter(String).slice(0, 20), k: lab[sec] || '', kn: g(4), who: clip_(g(5), 40), by: clip_(g(6), 40) };
    }).filter(function (x) { return x.id && x.q; });
  });
}
function drills_(user) { return { ok: true, list: featuresFor_(user).drill ? drillRows_().filter(function (x) { return x.k && x.c.length; }) : [] }; }
function drillCheck_(snap) {
  var l = drillRows_(), by = {}; if (!snap) return null;
  snap.index.forEach(function (it) { it.codes.forEach(function (c) { by[c] = it.id; }); });
  return { tab: !!ss_().getSheetByName(TAB.DRILL), n: l.length, bad: l.map(function (x) {
    var e = []; if (!x.k) e.push('段落名稱「' + x.kn + '」對不到'); if (!x.c.length) e.push('沒有填代碼');
    x.c.forEach(function (c) { if (!by[c]) e.push(c + ' 不在手冊'); else if (x.k && !(snap.items[by[c]].f || {})[x.k]) e.push(c + ' 這一段沒有內容'); else if (x.k && snap.diff && snap.diff[by[c]] && snap.diff[by[c]][x.k]) e.push(c + ' 這一段在 ' + snap.diff[by[c]][x.k][0] + ' 改過，請確認題目仍適用'); });
    return { id: x.id, e: e };
  }).filter(function (x) { return x.e.length; }) };
}

/* ---------- 每週備份（使用者 2026-12-25 裁決）：把控制台另存成 xlsx（含目前數值），不改原試算表；保留 8 份 ---------- */
function backupSheet_(manual) {
  var b = jsonProp_('BACKUP', null);
  if (!manual && b && b.ok && Date.now() - new Date(b.at).getTime() < 6.5 * 86400000) return { ok: true, skip: true };
  var out = { at: new Date().toISOString(), ok: false };
  try {
    var res = UrlFetchApp.fetch('https://docs.google.com/spreadsheets/d/' + ss_().getId() + '/export?format=xlsx', { headers: { Authorization: 'Bearer ' + ScriptApp.getOAuthToken() }, muteHttpExceptions: true });
    if (res.getResponseCode() !== 200) throw new Error('匯出失敗（' + res.getResponseCode() + '）');
    var name = '控制台備份-' + Utilities.formatDate(new Date(), 'Asia/Taipei', 'yyyyMMdd-HHmm') + '.xlsx', blob = res.getBlob().setName(name);
    out.kb = Math.round(blob.getBytes().length / 1024); if (out.kb < 20) throw new Error('匯出檔太小，可能不完整');
    folder_().createFile(blob); out.name = name; out.ok = true;
    var l = [], it = folder_().getFiles(); while (it.hasNext()) { var f = it.next(); if (/^控制台備份-\d{8}-\d{4}\.xlsx$/.test(f.getName())) l.push(f); }
    l.sort(function (a, c) { return a.getName() < c.getName() ? 1 : -1; }); l.slice(8).forEach(function (f) { try { f.setTrashed(true); } catch (e) {} }); out.n = Math.min(8, l.length);
  } catch (e) { console.error(e); out.err = String(e && e.message || e).slice(0, 200); if (b && b.ok) out.last = b.at; }
  setJsonProp_('BACKUP', out);
  return { ok: true, message: out.ok ? '已備份：' + out.name + '（' + out.kb + ' KB，共 ' + out.n + ' 份）' : '備份沒有完成：' + out.err, backup: out };
}

/* ---------- 目前生效的保護規則（管理頁顯示） ---------- */
var RULES = [
  ['2026-12-20', '同步即顯示', '同步成功後全部品項開放；資料檢查只提醒，不擋顯示。'],
  ['2026-12-20', '來源刪列緩衝', '來源刪掉的品項保留最後內容 14 天，標示「來源已移除，待確認」。一次消失超過 20 項或 5% 就停止發布。'],
  ['2026-12-25', '遇到空白停止發布', '原本有內容的代碼整列變空白或不見，內容就不更新，等管理者逐項決定。單一欄位變空白不擋。'],
  ['2026-12-25', '寄信只留兩種', '只有「立即危害」回報與「內容更新被擋住」會寄信；同一原因只寄一次。'],
  ['2026-12-26', '狀態獨立生效', '缺藥、停用、恢復、換廠、待上架、確認移除不等內容同步；內容被擋住時也立即生效。'],
  ['2026-12-26', '整批檢查後才寫入', '多個代碼一起處理時，任一個對不到就全部不寫入。'],
  ['2026-12-26', '每週備份控制台', '每 7 天另存一份 Excel 到 7110er 的雲端硬碟，保留 8 份；不改原試算表。']
];

/* ---------- 版本回復：內容回到指定日，狀態與撤下沿用目前設定 ---------- */
function adminVersions_() {
  var fo = folder_(), list = [], it = fo.getFiles();
  while (it.hasNext()) { var f = it.next(); if (/^snapshot-.*\.json$/.test(f.getName())) list.push({ id: f.getId(), v: f.getName().replace(/^snapshot-|\.json$/g, '') }); }
  list.sort(function (a, b) { return a.v < b.v ? 1 : -1; });
  return { ok: true, current: getMeta_().version, versions: list };
}

function adminRollback_(user, p) {
  var lock = LockService.getScriptLock();
  if (!lock.tryLock(30000)) throw new Error('SERVER_BUSY');
  try {
    var cur = readSnapshot_();
    var old = JSON.parse(DriveApp.getFileById(String(p.fileId)).getBlob().getDataAsString());
    var curById = {}; cur.index.forEach(function (it) { curById[it.id] = it; });
    var snap = JSON.parse(JSON.stringify(cur));
    var STATUS_KEYS = ['status', 'stopDate', 'pendingStop', 'replaceBy', 'notice', 'eta', 'replaces', 'swapOk', 'codeStatus', 'orphan', 'orphanDone', 'archived', 'isNew'];
    var n = 0;
    snap.index = snap.index.map(function (it) {
      var o = old.index.filter(function (x) { return x.id === it.id; })[0];
      if (!o || !old.items[it.id]) return it;
      var e = JSON.parse(JSON.stringify(o));
      STATUS_KEYS.forEach(function (k) { e[k] = it[k]; });
      e.hi = it.hi; e.hiNote = it.hiNote || ''; e.cn = it.cn; e.atc = it.atc; e.alt = it.alt; e.lic = it.lic; e.h = String(old.items[it.id].h || '').slice(0, 12);
      snap.items[it.id] = old.items[it.id]; n++;
      if (old.hashes && old.hashes[it.id] && snap.hashes[it.id]) { snap.hashes[it.id].h = old.hashes[it.id].h; snap.hashes[it.id].fh = old.hashes[it.id].fh; }
      return e;
    });
    snap.version = Utilities.formatDate(new Date(), 'Asia/Taipei', 'yyyyMMdd-HHmmss') + '-R';
    snap.syncedAt = new Date().toISOString();
    snap.rolledBackFrom = old.version; snap.diff = {}; Object.keys(snap.items).forEach(function (id) { delete snap.items[id].df; });
    PropertiesService.getScriptProperties().setProperty('SYNC_PAUSED', '1');
    var meta = getMeta_(); meta.held = null;
    publish_(snap, meta);
    ensureTab_(TAB.SYNCLOG).appendRow([new Date(), snap.version, snap.index.length, 0, n, 0, '', 0, '回復版本', '內容回復到 ' + old.version + '（' + user.email + '）；狀態與撤下沿用目前設定；自動同步已暫停']);
    ensureTab_(TAB.CHANGES).appendRow([Utilities.formatDate(new Date(), 'Asia/Taipei', 'yyyy-MM-dd'), '全部', '內容回復到 ' + old.version, '回復', '', user.email]);
    return { ok: true, version: snap.version, from: old.version, items: n };
  } finally { lock.releaseLock(); }
}

/* ---------- 每週管理週報（週一 08:00） ---------- */
function weeklyReport() {
  var t = adminTodo_();
  var chs = ss_().getSheetByName(TAB.CHANGES), wk = { 新增: 0, 修正: 0, 狀態: 0, 移除: 0 };
  var cut = Utilities.formatDate(new Date(Date.now() - 7 * 86400000), 'Asia/Taipei', 'yyyy-MM-dd');
  if (chs && chs.getLastRow() >= 2) chs.getRange(Math.max(2, chs.getLastRow() - 2000), 1, Math.min(chs.getLastRow() - 1, 2000), 4).getDisplayValues().forEach(function (r) { if (r[0] >= cut && wk[r[3]] !== undefined) wk[r[3]]++; });
  var us = ss_().getSheetByName(TAB.USAGE), views = 0, units = {};
  if (us && us.getLastRow() >= 2) us.getRange(Math.max(2, us.getLastRow() - 20000), 1, Math.min(us.getLastRow() - 1, 20000), 6).getDisplayValues().forEach(function (r) { if (r[0] >= cut && r[3]) { views += Number(r[5]) || 1; units[r[1]] = 1; } });
  var todo = [];
  if (t.held) todo.push('同步未發布：' + t.held.msg);
  t.health.filter(function (h) { return !h.ok; }).forEach(function (h) { todo.push('系統：' + h.item + '（' + h.detail + '）— ' + h.fix); });
  if (t.reports.length) todo.push('未結回報 ' + t.reports.length + ' 件（立即危害 ' + t.reports.filter(function (r) { return r.kind === '立即危害'; }).length + ' 件）');
  if (t.orphans.length) todo.push('來源已移除待確認 ' + t.orphans.length + ' 項：' + t.orphans.slice(0, 10).map(function (o) { return o.code; }).join('、'));
  t.shortage.filter(function (s) { return !s.eta; }).slice(0, 10).forEach(function (s) { todo.push('缺藥未填預計恢復日：' + s.code + ' ' + s.name); });
  if (t.alerts.length) todo.push('管理資料提醒 ' + t.alerts.length + ' 項（狀態填錯、管理列遺失、替代碼無效）');
  if (t.users.bad.length || t.users.dup.length) todo.push('名單格式錯誤 ' + t.users.bad.length + '、重複 ' + t.users.dup.length);
  if (t.users.inactive.length) todo.push('超過 180 天未登入（建議確認是否移除）：' + t.users.inactive.slice(0, 15).join('、'));
  var body = [
    '本週（' + cut + ' 起）：新增 ' + wk['新增'] + '、內容修正 ' + wk['修正'] + '、狀態異動 ' + wk['狀態'] + '、移除 ' + wk['移除'] + '；查看 ' + views + ' 次，' + Object.keys(units).length + ' 個單位。',
    '',
    todo.length ? '需要處理：\n- ' + todo.join('\n- ') : '沒有需要處理的事項。',
    '',
    t.needs.length ? '建檔需求前 10：' + t.needs.slice(0, 10).map(function (n) { return n.q + (n.name ? ' ' + n.name : '') + '（' + n.n + '）'; }).join('、') : '',
    t.miss.length ? '查無結果前 10：' + t.miss.slice(0, 10).map(function (m) { return m.q + '（' + m.n + '）'; }).join('、') : '',
    '資料檢查提醒 ' + t.checks.length + ' 項；核心 9 欄全建 ' + (t.coverage.full || 0) + '／' + (t.coverage.total || 0) + ' 項。',
    '',
    '管理頁：https://7110er.github.io/drug-info/#/admin'
  ].filter(function (s, i, a) { return s !== '' || a[i - 1] !== ''; }).join('\n');
  mailAdmins_('【藥物資訊查詢｜每週管理週報】' + (todo.length ? todo.length + ' 項待處理' : '無待處理'), body);
}

/* =================================================================
 * 同步版本的儲存（雲端硬碟檔案＋快取）：保留最近 3 版與 30 天內每日一版
 * ================================================================= */
function folder_() {
  var p = PropertiesService.getScriptProperties();
  var id = p.getProperty('FOLDER_ID');
  if (id) { try { return DriveApp.getFolderById(id); } catch (e) {} }
  var f = DriveApp.createFolder('藥物資訊查詢_同步版本（勿手動修改）');
  p.setProperty('FOLDER_ID', f.getId());
  return f;
}

/* 發布：快照與快取都寫好後，才在同一次寫入更新「快照指標＋版本」。中途中止時網站仍是完整的上一版。 */
function publish_(snap, meta) {
  var fo = folder_();
  var file = fo.createFile('snapshot-' + snap.version + '.json', JSON.stringify(snap), 'application/json');
  primeCache_(snap);
  meta.version = snap.version; meta.syncedAt = snap.syncedAt; meta.catalogSize = snap.catalogSize || 0;
  PropertiesService.getScriptProperties().setProperties({ SNAP_FILE: file.getId(), META: JSON.stringify(meta) }, false);
}

/* 清理舊快照：最新 3 份，加上 30 天內每日一份 */
function pruneSnapshots_() {
  var cur = PropertiesService.getScriptProperties().getProperty('SNAP_FILE');
  var list = [], it = folder_().getFiles();
  while (it.hasNext()) { var f = it.next(); if (/^snapshot-.*\.json$/.test(f.getName())) list.push(f); }
  list.sort(function (a, b) { return b.getName() < a.getName() ? -1 : 1; });
  var keepDay = {}, cut = Utilities.formatDate(new Date(Date.now() - 30 * 86400000), 'Asia/Taipei', 'yyyyMMdd');
  list.forEach(function (f, i) {
    var day = f.getName().slice(9, 17);
    var keep = i < 3 || f.getId() === cur || (day >= cut && !keepDay[day]);
    if (day >= cut) keepDay[day] = 1;
    if (!keep) { try { f.setTrashed(true); } catch (e) {} }
  });
}

function readSnapshot_() {
  var id = PropertiesService.getScriptProperties().getProperty('SNAP_FILE');
  if (!id) throw new Error('NO_DATA');
  return JSON.parse(DriveApp.getFileById(id).getBlob().getDataAsString());
}

function loadPrev_() { try { return readSnapshot_(); } catch (e) { return null; } }

function primeCache_(snap) {
  var v = snap.version;
  putBig_('idx:' + v, JSON.stringify({ version: v, syncedAt: snap.syncedAt, index: snap.index, changes: snap.changes, unitTop: snap.unitTop || {}, catalogSize: snap.catalogSize || 0 }));
  putBig_('all:' + v, JSON.stringify(snap.items));
  putBig_('dif:' + v, JSON.stringify(snap.diff || {}));
  if (snap.catalogAll) putBig_('cat:' + v, JSON.stringify(snap.catalogAll));
}

function loadIndex_() {
  var meta = getMeta_();
  if (!meta.version) throw new Error('NO_DATA');
  var s = getBig_('idx:' + meta.version);
  if (s) return JSON.parse(s);
  var snap = readSnapshot_();
  primeCache_(snap);
  return { version: snap.version, syncedAt: snap.syncedAt, index: snap.index, changes: snap.changes, unitTop: snap.unitTop || {}, catalogSize: snap.catalogSize || 0 };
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

/* 快取：單一值上限 100KB；以 UTF-8 位元組計算分段，6 小時 */
function putBig_(key, str) {
  var c = CacheService.getScriptCache(), chunks = [], i = 0;
  while (i < str.length) {
    var len = Math.min(30000, str.length - i);
    chunks.push(str.substr(i, len)); i += len;
  }
  var obj = {};
  chunks.forEach(function (ch, j) { obj[key + ':' + j] = ch; });
  obj[key + ':n'] = String(chunks.length);
  var keys = Object.keys(obj);
  for (var j = 0; j < keys.length; j += 30) {
    var part = {}; keys.slice(j, j + 30).forEach(function (k) { part[k] = obj[k]; });
    try { c.putAll(part, 21600); } catch (e) { console.error(e); c.remove(key + ':n'); return; }
  }
}

function dropBig_(key) { CacheService.getScriptCache().remove(key + ':n'); }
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

function warmCache() {
  try { checkStaleSync_(); } catch (e) { console.error(e); }
  try { var snap = readSnapshot_(); primeCache_(snap); } catch (e) { console.error(e); }
}

/* =================================================================
 * 控制台分頁、設定與選單
 * ================================================================= */
function onOpen() {
  SpreadsheetApp.getUi().createMenu('藥物資訊查詢')
    .addItem('立即同步', 'menuSync')
    .addItem('初始化／修復（建立分頁與排程）', 'setup')
    .addItem('匯入品項輔助資料（雲端硬碟 CSV）', 'menuImportAux')
    .addItem('匯入外部資料庫對照（雲端硬碟 CSV）', 'menuImportXdb')
    .addItem('寄出本週管理週報', 'weeklyReport')
    .addToUi();
}

function menuSync() {
  var r = syncNow({ manual: true });
  SpreadsheetApp.getUi().alert(r.ok ? ('同步完成：版本 ' + r.version + '，品項 ' + r.items + '，新增 ' + r.added + '、內容修正 ' + r.modified + '、狀態異動 ' + r.status + '、移除 ' + r.removed + '，提醒 ' + r.warn + ' 項。') : ('未發布，網頁沿用上一版：' + (r.message || r.error)));
}

function setup() {
  ensureAllTabs_();
  migrate_();
  ScriptApp.getProjectTriggers().forEach(function (t) {
    if (['syncNow', 'warmCache', 'weeklyReport', 'dailyCheck', 'syncRetry'].indexOf(t.getHandlerFunction()) >= 0) ScriptApp.deleteTrigger(t);
  });
  ScriptApp.newTrigger('syncNow').timeBased().everyDays(1).atHour(5).inTimezone('Asia/Taipei').create();
  ScriptApp.newTrigger('dailyCheck').timeBased().everyDays(1).atHour(7).nearMinute(30).inTimezone('Asia/Taipei').create();
  ScriptApp.newTrigger('warmCache').timeBased().everyHours(4).create();
  ScriptApp.newTrigger('weeklyReport').timeBased().onWeekDay(ScriptApp.WeekDay.MONDAY).atHour(8).inTimezone('Asia/Taipei').create();
  return syncNow({ manual: true });
}

/* v1.0 → v1.1：既有分頁補欄位、補設定 */
/* 設定分頁限擁有者編輯；名單分頁維持三位編輯者可用 */
function protectSettings_() {
  try {
    var sh = ss_().getSheetByName(TAB.SETTINGS); if (!sh) return;
    var ps = sh.getProtections(SpreadsheetApp.ProtectionType.SHEET), p = ps.length ? ps[0] : sh.protect();
    p.setDescription('只有擁有者可修改設定與管理者名單').setWarningOnly(false);
    p.removeEditors(p.getEditors());
  } catch (e) { console.error(e); }
}

function migrate_() {
  var ss = ss_();
  var head = function (name, col, text) { var sh = ss.getSheetByName(name); if (sh && !String(sh.getRange(1, col).getValue()).trim()) sh.getRange(1, col).setValue(text).setFontWeight('bold').setBackground('#e8eef5'); };
  MGMT_HEAD.forEach(function (h, i) { head(TAB.ITEMS, i + 1, h); });
  var it = ss.getSheetByName(TAB.ITEMS); if (it) it.getRange('K2:K').setNumberFormat('yyyy-mm-dd');
  head(TAB.REPORT, 14, '案件編號');
  head(TAB.PROFILE, 7, '常用藥（處置代碼）'); head(TAB.PROFILE, 8, '最近查詢（處置代碼）');
  head(TAB.DEPTS, 7, '置頂處置代碼（以、分隔，最多 15；選填）');
  head(TAB.DEPTS, 8, 'ATC 範圍（前綴，以、分隔；選填）');
  head(TAB.CHANGES, 6, '操作者');
  head(TAB.SUSPEND, 7, '品項識別碼（程式寫入；空白＝該代碼全部頁面）');
  protectSettings_();
  var rep = ss.getSheetByName(TAB.REPORT);
  if (rep && rep.getLastRow() >= 2) {
    var ids = rep.getRange(2, 14, rep.getLastRow() - 1, 1).getValues();
    var changed = false;
    ids.forEach(function (r) { if (!r[0]) { r[0] = nextCaseId_(); changed = true; } });
    if (changed) rep.getRange(2, 14, ids.length, 1).setValues(ids);
  }
  var st = ss.getSheetByName(TAB.SETTINGS);
  if (st) {
    var have = {}; if (st.getLastRow() >= 2) st.getRange(2, 1, st.getLastRow() - 1, 1).getValues().forEach(function (r) { have[String(r[0]).trim()] = 1; });
    var add = [
      ['工作階段最長時數', '10', '登入後最長可用時數（不論是否操作）'],
      ['來源缺列保留天數', '14', '來源表刪列後，網頁沿用最後內容並標示「待確認」的天數，到期轉已停用'],
      ['停用後封存天數', '180', '停用滿此天數後，一般搜尋不列出；輸入舊代碼或舊連結仍可開啟'],
      ['新進品項標示天數', '30', '來源表新增的品項，網頁標示「新進品項」的天數']
    ].concat(xSettingRows_()).concat(FEATURES.filter(function (f) { return !f[3]; }).map(function (f) { return [f[1], '管理者', f[2] + '。可填：全部、管理者、關閉']; })).filter(function (r) { return !have[r[0]]; });
    if (add.length) st.getRange(st.getLastRow() + 1, 1, add.length, 3).setValues(add);
    CacheService.getScriptCache().remove('c:settings');
  }
  var cat = ss.getSheetByName(TAB.CATALOG);
  if (cat && !String(cat.getRange('A2').getFormula() || cat.getRange('A2').getValue()).trim()) {
    var src = 'https://docs.google.com/spreadsheets/d/1aaMIkC_xNHHPQk7fZ1zz7L3scCnoPsns70s5xPFRTUk/edit';
    cat.getRange('A2').setFormula('={IMPORTRANGE("' + src + '","\'藥品治療手冊\'!B4:B"),IMPORTRANGE("' + src + '","\'藥品治療手冊\'!D4:D"),IMPORTRANGE("' + src + '","\'藥品治療手冊\'!BQ4:BQ")}');
  }
}

function ensureAllTabs_() {
  [TAB.ITEMS, TAB.USERS, TAB.PROFILE, TAB.SUSPEND, TAB.REPORT, TAB.SETTINGS, TAB.DEPTS, TAB.INTENTS, TAB.SYNCLOG, TAB.CHANGES, TAB.MISS, TAB.COLS, TAB.CATALOG, TAB.USAGE, TAB.NEED, TAB.HELP, TAB.HIRULE, TAB.AUX, TAB.LINT, TAB.XDB, TAB.XMAP, TAB.CGROUP, TAB.CKEYS].forEach(ensureTab_);
}


/* =================================================================
 * 同步：主表 → 同步版本（v1.1：先驗證後提交、固定識別、逐碼狀態、來源缺列緩衝）
 * ================================================================= */
var RISK_KEYS = ['dose', 'adj', 'ci', 'ddi', 'warn', 'hi'];

/* 分段計時與時間預算：每段開始前記下階段；超過預算就在發布前停止 */
function stepper_(t0, info) {
  var props = PropertiesService.getScriptProperties(), last = t0, cur = '準備', parts = [];
  var save = function () { props.setProperty('SYNC_RUN', JSON.stringify({ at: t0, stage: cur, done: parts.join('｜'), manual: !!info.manual, retry: !!info.retry })); };
  save();
  return {
    next: function (name, published) {
      var n = Date.now(); parts.push(cur + ' ' + Math.round((n - last) / 1000) + 's'); last = n; cur = name;
      if (!published && n - t0 > SYNC_BUDGET_MS) throw new Error('SYNC_TIMEOUT');
      save();
    },
    text: function () { return parts.concat([cur + ' ' + Math.round((Date.now() - last) / 1000) + 's']).join('｜'); }
  };
}

function scheduleRetry_() {
  try {
    ScriptApp.getProjectTriggers().forEach(function (t) { if (t.getHandlerFunction() === 'syncRetry') ScriptApp.deleteTrigger(t); });
    ScriptApp.newTrigger('syncRetry').timeBased().after(30 * 60000).create();
    return true;
  } catch (e) { console.error(e); return false; }
}

function syncRetry() {
  ScriptApp.getProjectTriggers().forEach(function (t) { if (t.getHandlerFunction() === 'syncRetry') ScriptApp.deleteTrigger(t); });
  return syncNow({ retry: true });
}

function timeoutSync_(t0, where, info) {
  var again = !info.manual && !info.retry && scheduleRetry_();
  var msg = '時間不足，已停止，網頁沿用上一版。各段秒數：' + where + (again ? '。30 分鐘後自動補跑一次' : '');
  try { ensureTab_(TAB.SYNCLOG).appendRow([new Date(), '', '', '', '', '', '', Math.round((Date.now() - t0) / 1000), '逾時停止（沿用上一版）', msg]); } catch (e) {}
  var meta = getMeta_(); meta.lastError = msg; setMeta_(meta);
  if (!again) mailAdmins_('【藥物資訊查詢｜同步逾時】', msg + '\n\n請到管理頁按「立即同步」；仍逾時請把這封信轉給系統維護者。');
  return { ok: false, error: 'SYNC_TIMEOUT', message: msg };
}

/* 上一次同步被系統強制中止（來不及寫紀錄）時，補寫紀錄並安排補跑 */
function checkStaleSync_() {
  var props = PropertiesService.getScriptProperties(), run = jsonProp_('SYNC_RUN', null);
  if (!run || !run.at || Date.now() - run.at < 8 * 60000) return false;
  props.deleteProperty('SYNC_RUN');
  timeoutSync_(run.at, (run.done ? run.done + '｜' : '') + '中止於「' + run.stage + '」（系統強制中止）', run);
  return true;
}

/* 每日 07:30：超過 26 小時沒有成功同步就寄信；20 小時內不重複寄 */
function dailyCheck() {
  try { checkStaleSync_(); } catch (e) { console.error(e); }
  try { adminWatch_(); } catch (e) { console.error(e); }
  try { backupSheet_(false); } catch (e) { console.error(e); }
  var props = PropertiesService.getScriptProperties(), meta = getMeta_();
  if (props.getProperty('SYNC_PAUSED') === '1') return 'PAUSED';
  var age = meta.syncedAt ? (Date.now() - new Date(meta.syncedAt).getTime()) / 3600000 : 9999;
  if (age <= 26) return 'OK';
  if (Date.now() - Number(props.getProperty('HB_MAILED') || 0) < 20 * 3600000) return 'ALREADY_MAILED';
  props.setProperty('HB_MAILED', String(Date.now()));
  mailAdmins_('【藥物資訊查詢｜超過 26 小時未更新】', '最近一次成功同步：' + (meta.syncedAt ? fmt_(new Date(meta.syncedAt)) : '無') + '。\n最近的錯誤：' + (meta.lastError || '無紀錄') + '\n\n網頁沿用上一版。請用手機開網頁 › 選單「管理」› 立即同步。');
  return 'MAILED';
}

/* 管理者名單變更時通知新舊全部管理者 */
function adminWatch_() {
  var props = PropertiesService.getScriptProperties(), now = adminList_().sort().join('、'), old = props.getProperty('ADMIN_LIST');
  if (old === now) return;
  props.setProperty('ADMIN_LIST', now);
  if (old) MailApp.sendEmail(uniq_(old.split('、').concat(now.split('、'))).join(','), '【藥物資訊查詢｜管理者名單已變更】', '原本：' + old + '\n現在：' + now + '\n\n若非你們本人變更，請檢查控制台「設定」分頁。');
}

function syncNow(opt) {
  var manual = !!(opt && opt.manual === true), info = { manual: manual, retry: !!(opt && opt.retry === true) };
  var t0 = Date.now();
  var props = PropertiesService.getScriptProperties();
  if (props.getProperty('SYNC_PAUSED') === '1') {
    if (manual) return refreshStatus_();
    try { ensureTab_(TAB.SYNCLOG).appendRow([new Date(), '', '', '', '', '', '', 0, '略過（已暫停自動同步）', '管理頁回復版本後暫停；按「恢復自動同步」解除']); } catch (e) {}
    return { ok: false, error: 'PAUSED' };
  }
  var lock = LockService.getScriptLock();
  if (!lock.tryLock(30000)) {
    try { ensureTab_(TAB.SYNCLOG).appendRow([new Date(), '', '', '', '', '', '', 30, '略過（另一個同步進行中）', '']); } catch (e) {}
    return { ok: false, error: 'BUSY' };
  }
  var step = null; /* HB-P10 段1：整理期間不占指令碼鎖；SYNC_RUN 租約（8 分鐘）防同步重入；lock 換成只在持有時才放開的包裝 */ try { checkStaleSync_(); } catch (eS) { console.error(eS); } var hbRun = jsonProp_('SYNC_RUN', null); if (hbRun && hbRun.at && Date.now() - hbRun.at < 8 * 60000) { lock.releaseLock(); try { ensureTab_(TAB.SYNCLOG).appendRow([new Date(), '', '', '', '', '', '', 0, '略過（另一個同步進行中）', '']); } catch (e) {} return { ok: false, error: 'BUSY' }; } props.setProperty('SYNC_RUN', JSON.stringify({ at: t0, stage: '開始', manual: manual, retry: info.retry })); var hbBaseVer = getMeta_().version || ''; var hbRealLock = lock; lock = { held: true, tryLock: function (ms) { if (this.held) return true; this.held = hbRealLock.tryLock(ms); return this.held; }, releaseLock: function () { if (this.held) { this.held = false; hbRealLock.releaseLock(); } } }; lock.releaseLock(); var hbBlank = { holds: [], stat: null };
  try {
    checkStaleSync_();
    step = stepper_(t0, info);
    ensureAllTabs_();
    var ss = ss_();
    var main = ss.getSheetByName(setting_('主表分頁名稱') || TAB.MAIN);
    if (!main) return failSync_(t0, '找不到主表分頁「' + (setting_('主表分頁名稱') || TAB.MAIN) + '」', true);
    step.next('讀來源');
    var values = main.getDataRange().getDisplayValues();
    step.next('讀上一版');
    if (values.length < 2) return failSync_(t0, '主表沒有資料列（IMPORTRANGE 可能尚未載入或失去存取權）', true);
    var today = Utilities.formatDate(new Date(), 'Asia/Taipei', 'yyyy-MM-dd');
    var prev = loadPrev_();
    var ov = jsonProp_('OVERRIDE_ONCE', null), override = false;
    if (props.getProperty('OVERRIDE_ONCE')) props.deleteProperty('OVERRIDE_ONCE');
    var holds = [];
    step.next('合併');

    /* 0. 表頭與欄位顯示設定 */
    var head = values[0].map(function (h) { return String(h).split(/\r?\n/)[0].replace(/\s+/g, ''); });
    var colOf = {}, extras = [];
    var colCfg = colConfig_(prev ? (prev.extras || []) : null);
    var newCols = [];
    head.forEach(function (h, i) {
      if (!h) return;
      var f = FIELDS.filter(function (d) { return d.h === h; })[0];
      if (f) { if (colOf[f.k] === undefined) colOf[f.k] = i; return; }
      if (SKIP_PREFIX.some(function (p) { return h.indexOf(p) === 0; })) return;
      var label = String(values[0][i]).split(/\r?\n/)[0].trim();
      var c = colCfg[label];
      if (!c) { newCols.push(label); return; }
      if (c.show) extras.push({ i: i, label: label, sec: c.sec });
    });
    if (newCols.length) addColConfig_(newCols, today);
    if (colOf.code === undefined || colOf.name === undefined) return failSync_(t0, '主表表頭找不到「處置代碼」或「名稱」', true);
    var heads = Object.keys(colOf);
    if (prev && prev.heads) {
      var lost = prev.heads.filter(function (k) { return heads.indexOf(k) < 0; });
      if (lost.length) holds.push('主表表頭少了：' + lost.map(labelOf_).join('、') + '（可能被改名或刪除）');
    }

    /* 1. 讀列 */
    var rows = [], badCells = 0;
    for (var r = 1; r < values.length; r++) {
      var v = values[r];
      var codeRaw = String(v[colOf.code] || '').trim();
      if (/^#(REF|N\/A|ERROR|VALUE|NAME)|^Loading|^載入中/.test(codeRaw + '') || /^#(REF|N\/A|ERROR)/.test(String(v[colOf.name] || ''))) { badCells++; continue; }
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
        if (s) x.push({ l: e.label, v: s, s: e.sec });
      });
      var codes = codeRaw.split(/[、;；,，\s]+/).map(function (s) { return s.trim(); }).filter(String);
      rows.push({ codes: codes, f: f, x: x, multi: codes.length > 1, key: codes.join('、') + '|' + (f.name || '') });
    }
    if (badCells) holds.push('主表有 ' + badCells + ' 列顯示公式錯誤或「載入中」（來源連結可能中斷）');
    if (!rows.length) return failSync_(t0, '主表沒有任何含處置代碼的資料列', true); /* HB-P10 段2：防空白（使用者 2026-12-25：遇到空白內容會停止發布） */ hbBlank = hbBlankCheck_(rows, prev); setJsonProp_('HOLD_LOST', { l: ((jsonProp_('HB_BLANK_LAST', null) || {}).lost || []).slice(0, 150) }); hbBlank = applyHoldDec_(rows, prev, hbBlank); if (hbBlank.holds.length) holds = holds.concat(hbBlank.holds);

    /* 1b. 院內品項總表：磨粉／管灌欄與比對清單 */
    var cat = readCatalog_();
    rows.forEach(function (row) {
      if (row.f.tube) return;
      for (var i = 0; i < row.codes.length; i++) { var c = cat.map[row.codes[i]]; if (c && c.tube) { row.f.tube = c.tube; break; } }
    });

    /* 2. 別名列（沿用上一版的合併關係；管理者按「分開顯示」才拆） */
    var splitList = jsonProp_('ALIAS_SPLIT', []);
    var keyRow = {}; rows.forEach(function (row, i) { keyRow[row.key] = i; });
    var inMulti = {};
    rows.forEach(function (row, i) { if (row.multi) row.codes.forEach(function (c) { if (inMulti[c] === undefined) inMulti[c] = i; }); });
    var aliasOf = {}, aliasKeys = {}, aliasWarn = {};
    var prevAlias = (prev && prev.aliasOf) || {};
    rows.forEach(function (row, i) {
      if (row.multi || splitList.indexOf(row.key) >= 0) return;
      var n = CONTENT_KEYS.filter(function (k) { return row.f[k]; }).length;
      var pk = prevAlias[row.key];
      if (pk && keyRow[pk] !== undefined) {
        aliasOf[i] = keyRow[pk]; aliasKeys[row.key] = pk;
        if (n > 2) (aliasWarn[keyRow[pk]] = aliasWarn[keyRow[pk]] || []).push(row);
        return;
      }
      if (inMulti[row.codes[0]] === undefined) return;
      if (n <= 2) { aliasOf[i] = inMulti[row.codes[0]]; aliasKeys[row.key] = rows[inMulti[row.codes[0]]].key; }
    });

    /* 3. 固定識別碼：同一列（代碼＋名稱）沿用舊識別；改名時以相同代碼組沿用 */
    var prevIdMap = (prev && prev.idMap) || {};
    var prevIds = {}; ((prev && prev.index) || []).forEach(function (it) { prevIds[it.id] = it; });
    var taken = {}, idMap = {};
    rows.forEach(function (row, i) {
      if (aliasOf[i] !== undefined) return;
      var pid = prevIdMap[row.key];
      if (pid && !taken[pid]) { row.id = pid; taken[pid] = 1; }
    });
    var byCodeSet = {};
    Object.keys(prevIds).forEach(function (id) { if (!taken[id]) { var k = prevIds[id].codes.join('、'); (byCodeSet[k] = byCodeSet[k] || []).push(id); } });
    rows.forEach(function (row, i) {
      if (aliasOf[i] !== undefined || row.id) return;
      var cand = (byCodeSet[row.codes.join('、')] || []).filter(function (id) { return !taken[id] && !prevIds[id].orphan; });
      if (cand.length) { row.id = cand[0]; taken[row.id] = 1; }
    });
    rows.forEach(function (row, i) {
      if (aliasOf[i] !== undefined || row.id) return;
      var id = row.codes[0], n = 1;
      while (taken[id] || prevIds[id]) { n++; id = row.codes[0] + '~' + n; }
      row.id = id; taken[id] = 1;
    });
    rows.forEach(function (row) { if (row.id) idMap[row.key] = row.id; });

    step.next('讀狀態');
    /* 4. 品項管理（逐碼狀態，管理列遺失或填錯時沿用上一版） */
    var alerts = [];
    var mg = readMgmt_(rows, prev ? (prev.codeState || codeStateFromIndex_(prev.index)) : {}, alerts);
    var cs = codeStates_(mg, today, alerts);

    var hiRules = readHiRules_(), aux = readAux_();
    step.next('組品項');

    /* 5. 組品項 */
    var codeOwners = {};
    rows.forEach(function (row) { if (row.id) row.codes.forEach(function (c) { (codeOwners[c] = codeOwners[c] || []).push(row.id); }); });
    var firstSeen = (prev && prev.firstSeen) || null;
    var newFirst = {}, sameIds = {}, newDays = Number(setting_('新進品項標示天數')) || 30; /* 設定只讀一次；放在迴圈內會變成每品項一次遠端呼叫 */
    var items = {}, index = [];
    rows.forEach(function (row, i) {
      if (!row.id) return;
      var aliases = [];
      Object.keys(aliasOf).forEach(function (j) { if (aliasOf[j] === i && rows[j].f.name && rows[j].f.name !== row.f.name) aliases.push(rows[j].f.name); });
      var bn = String(row.f.name || '').match(/[（(]([A-Za-z][^（）()]{1,40})[）)]/g);
      if (bn) bn.forEach(function (b) { aliases.push(b.replace(/[（）()]/g, '').trim()); });
      var m = mergeCodes_(cs, row.codes);
      if (m.alias) m.alias.split(/[、,，;；]/).forEach(function (a) { a = a.trim(); if (a) aliases.push(a); });
      var hi = hiOf_(row.f, row.codes, hiRules);
      var warn = checks_(row, codeOwners, m, hi);
      (aliasWarn[i] || []).forEach(function (ar) { warn.push({ c: 'C11', m: '別名列「' + (ar.f.name || ar.codes.join('、')) + '」已有內容，仍合併在本頁（其內容未顯示）；要分開請到管理頁', key: ar.key }); });
      var it = buildIndex_(row, aliases, m, warn, hi);
      newFirst[row.id] = (firstSeen && firstSeen[row.id]) || (firstSeen ? today : '2000-01-01');
      it.isNew = daysBetween_(newFirst[row.id], today) < newDays;
      var ax = auxOf_(aux, row.codes); it.cn = ax.cn; it.atc = ax.atc; it.alt = ax.alt; it.lic = ax.lic; it.rt = ax.rt; it.rtc = String(row.f.route || '').trim().charAt(0).toUpperCase();
      var lc = [0, 0, 0]; lint_(row.f).forEach(function (l) { lc['ABC'.indexOf(l[1])]++; }); it.lint = lc;
      index.push(it);
      items[row.id] = { id: row.id, codes: row.codes, name: it.name, f: row.f, x: row.x };
      /* 文字與上一版相同就沿用雜湊值；雜湊是遠端服務呼叫，全部重算是同步逾時的主因 */
      var pi0 = prev && prev.items && prev.items[row.id], ph0 = prev && prev.hashes && prev.hashes[row.id];
      row.same = !!(pi0 && pi0.h && ph0 && ph0.fh && ph0.h === pi0.h && JSON.stringify([pi0.f, pi0.x]) === JSON.stringify([row.f, row.x]));
      if (row.same) sameIds[row.id] = 1;
      items[row.id].h = row.same ? pi0.h : hashObj_(row.f, row.x);
    });

    /* 6. 來源缺列：沿用上一版內容 14 天，期間標示「來源已移除，待確認」 */
    var removedOk = jsonProp_('REMOVED_OK', []);
    var stillGone = removedOk.filter(function (id) { return !taken[id]; }); /* 代碼重新出現就移出名單，下次再移除仍有緩衝 */
    if (stillGone.length !== removedOk.length) { removedOk = stillGone; setJsonProp_('REMOVED_OK', removedOk); }
    var orphanNew = 0, orphanIds = [];
    var holdDays = Number(setting_('來源缺列保留天數')) || 14;
    if (prev && prev.index) prev.index.forEach(function (p) {
      if (taken[p.id] || !prev.items || !prev.items[p.id]) return;
      var o = JSON.parse(JSON.stringify(p));
      if (!o.orphan) { o.orphan = today; orphanNew++; orphanIds.push(p.id); }
      if (removedOk.indexOf(p.id) >= 0 || daysBetween_(o.orphan, today) >= holdDays) {
        if (o.status !== '已停用') { o.status = '已停用'; o.stopDate = o.stopDate || today; }
        o.orphanDone = true;
      }
      o.isNew = false;
      index.push(o);
      items[o.id] = prev.items[o.id];
      newFirst[o.id] = (firstSeen && firstSeen[o.id]) || '2000-01-01';
    });
    Object.keys(prevIdMap).forEach(function (k) { var id = prevIdMap[k]; if (!idMap[k] && items[id] && !taken[id]) idMap[k] = id; });
    var prevCount = prev && prev.index ? prev.index.filter(function (p) { return !p.orphan; }).length : 0;
    if (prevCount && orphanNew > Math.min(20, Math.ceil(prevCount * 0.05))) holds.push('本次有 ' + orphanNew + ' 個品項在來源中消失（上限 ' + Math.min(20, Math.ceil(prevCount * 0.05)) + '）；可能是匯入不完整');

    /* 7. 封存：停用超過設定天數，一般搜尋不列出，舊碼與舊連結仍可開啟 */
    var archDays = Number(setting_('停用後封存天數')) || 180;
    index.forEach(function (it) { it.archived = it.status === '已停用' && !!it.stopDate && daysBetween_(it.stopDate, today) >= archDays; });

    /* 8. 發布前把關 */
    var holdSig = holds.length ? sha_(JSON.stringify([holds, orphanIds.sort()])).slice(0, 16) : '';
    override = !!(holds.length && ov && ov.sig === holdSig && Date.now() - Number(ov.at) < 30 * 60000);
    if (holds.length && !override) {
      lock.tryLock(30000); /* HB-P10 段3 */ var meta0 = getMeta_(); meta0.held = { at: new Date().toISOString(), msg: holds.join('；'), sig: holdSig }; setMeta_(meta0);
      var hf = failSync_(t0, '未發布（沿用上一版）：' + holds.join('；') + '。請到管理頁逐項決定。', true);
      /* 內容不更新，狀態照常生效；擋住的標記保留 */
      lock.releaseLock(); try { hf.status = refreshStatus_({ keep: true, quiet: true }); } catch (eH) { console.error(eH); }
      return hf;
    }
    step.next('比對異動');

    /* 9. 異動比對（內容＋管理狀態），欄位更新日 */
    var hashes = {}, updated = (prev && prev.updated) || {}, fupd = (prev && prev.fupd) || {};
    var baseline = !(prev && prev.hashes);
    var added = 0, modified = 0, removed = 0, statusChanged = 0, changeRows = [], riskRows = [];
    index.forEach(function (it) {
      var body = items[it.id], oh = prev && prev.hashes && prev.hashes[it.id], pv = prevIds[it.id];
      var fh = oh && oh.fh && (sameIds[it.id] || it.orphan) && oh.h === body.h ? oh.fh : fieldHashes_(body.f);
      var mh = oh && oh.m && pv && statusKey_(pv) === statusKey_(it) ? oh.m : statusHash_(it);
      hashes[it.id] = { h: body.h, n: it.name, fh: fh, m: mh };
      var old = prev && prev.hashes ? prev.hashes[it.id] : null;
      var fu = fupd[it.id] || {};
      Object.keys(fh).forEach(function (k) { if (!old || !old.fh || old.fh[k] !== fh[k]) fu[k] = (baseline || !old) ? (updated[it.id] || today) : today; else if (!fu[k]) fu[k] = updated[it.id] || today; });
      fupd[it.id] = fu;
      body.fu = fu;
      if (baseline) { updated[it.id] = updated[it.id] || today; return; }
      var who = whoOf_(mg, it.codes);
      if (!old) { added++; updated[it.id] = today; changeRows.push([today, it.codes.join('、'), it.name, '新增', '', who]); return; }
      if (old.h !== body.h) {
        modified++; updated[it.id] = today;
        var fieldsChanged = diffFields_(old.fh || {}, fh);
        changeRows.push([today, it.codes.join('、'), it.name, '修正', fieldsChanged.join('、'), '']);
        var rk = fieldsChanged.filter(function (l) { return RISK_KEYS.map(labelOf_).indexOf(l) >= 0; });
        if (rk.length) riskRows.push(it.codes.join('、') + ' ' + it.name + '：' + rk.join('、'));
      }
      if (old.m && old.m !== mh) {
        statusChanged++; updated[it.id] = today;
        var pi = prevIds[it.id] || {};
        changeRows.push([today, it.codes.join('、'), it.name, '狀態', statusText_(pi) + ' → ' + statusText_(it), who]);
      }
    });
    if (!baseline && prev && prev.index) prev.index.forEach(function (p) { if (!items[p.id]) { removed++; changeRows.push([today, p.codes.join('、'), p.name, '移除', '', '']); } });
    index.forEach(function (it) { it.updated = updated[it.id] || today; it.h = String(items[it.id].h || '').slice(0, 12); });

    /* 10. 寫入同步版本（先驗證，通過後才寫異動紀錄） */
    var version = Utilities.formatDate(new Date(), 'Asia/Taipei', 'yyyyMMdd-HHmmss');
    var codeState = {};
    Object.keys(cs).forEach(function (c) { codeState[c] = { status: cs[c].raw, stopDate: cs[c].stopDate || '' }; });
    var unitTop = unitTop_(codeOwners);
    var snap = {
      version: version, syncedAt: new Date().toISOString(), index: index, items: items, hashes: hashes, updated: updated, fupd: fupd,
      extras: Object.keys(colCfg).filter(function (l) { return colCfg[l].show; }), heads: heads, idMap: idMap, aliasOf: aliasKeys,
      codeState: codeState, firstSeen: newFirst, alerts: alerts, catalog: cat.only(codeOwners), catalogAll: Object.keys(cat.map).map(function (c) { return [c, cat.map[c].n, (codeOwners[c] || [''])[0]]; }), catalogSize: cat.size,
      handbookOnly: cat.size ? Object.keys(codeOwners).filter(function (c) { return !cat.map[c]; }) : [], unitTop: unitTop
    };
    var check = verifySnapshot_(snap);
    if (check) return failSync_(t0, check, false);
    snap.diff = buildDiffs_(prev, items, hashes, today);
    snap.changes = recentChangesWith_(changeRows, 30);
    var nWarn = index.reduce(function (s, it) { return s + (it.warn || []).length; }, 0) + alerts.length;
    step.next('發布'); /* HB-P10 段4：只有換版這一下占鎖 */ if (!lock.tryLock(30000)) return failSync_(t0, '換版時系統忙碌超過 30 秒，本次未發布（沿用上一版），下一次同步會再試', false); if ((getMeta_().version || '') !== hbBaseVer || props.getProperty('SYNC_PAUSED') === '1') return failSync_(t0, '整理期間有人回復版本或暫停同步，本次未發布（沿用上一版）' + (scheduleRetry_() ? '；30 分鐘後自動重跑' : ''), false);
    publish_(snap, { lastError: '', held: null, lastSync: { added: added, modified: modified, status: statusChanged, removed: removed, warn: nWarn, orphan: orphanNew } }); props.deleteProperty('HELD_MAILED'); try { hbBlankBaseSave_(hbBlank, snap.version); } catch (eB) { console.error(eB); } /* HB-P10 段5 */
    step.next('寫紀錄', true);
    if (changeRows.length) { var chs = ensureTab_(TAB.CHANGES); chs.getRange(chs.getLastRow() + 1, 1, changeRows.length, 6).setValues(changeRows); }
    dropBig_('xdb');
    lock.releaseLock(); /* HB-P10 段6 */ step.next('撰寫檢核', true);
    try { if (Date.now() - t0 < 180000) writeLint_(index, items); } catch (e) { console.error(e); }
    try { saveDeptCounts_(index); } catch (e2) { console.error(e2); }
    step.next('清理', true);
    try { pruneSnapshots_(); adminWatch_(); } catch (e) { console.error(e); }
    var msg = (baseline ? '首次同步，建立比對基準。' : (override ? '管理者確認後發布。' : '')) + '各段秒數：' + step.text();
    ensureTab_(TAB.SYNCLOG).appendRow([new Date(), version, index.length, added, modified + statusChanged, removed, nWarn, Math.round((Date.now() - t0) / 1000), '成功', msg]);
    notifyAfterSync_(riskRows, cs, today);
    return { ok: true, version: version, items: index.length, added: added, modified: modified, status: statusChanged, removed: removed, warn: nWarn };
  } catch (err) {
    if (String(err && err.message) === 'SYNC_TIMEOUT') return timeoutSync_(t0, step.text(), info);
    console.error(err && err.stack || err);
    return failSync_(t0, String(err && err.message || err) + (step ? '（' + step.text() + '）' : ''), false);
  } finally {
    props.deleteProperty('SYNC_RUN');
    lock.releaseLock();
  }
}

function statusKey_(it) { return JSON.stringify([it.status, it.stopDate, it.pendingStop || '', it.replaceBy, it.notice, it.codeStatus, !!it.orphan]); }
function statusHash_(it) { return sha_(statusKey_(it)).slice(0, 16); }

/* 回復版本後的暫停期間：只重算狀態與高警訊裁定，內容固定為回復版，不讀來源 */
/* opt.keep＝內容版本不動，只換狀態：保留「被擋住」標記與原同步時間；沒有變動就不換版 */
function refreshStatus_(opt) {
  var keep = !!(opt && opt.keep), dirty = 0;
  var t0 = Date.now(), lock = LockService.getScriptLock();
  if (!lock.tryLock(30000)) return { ok: false, error: 'BUSY' };
  try {
    var snap = readSnapshot_(), today = Utilities.formatDate(new Date(), 'Asia/Taipei', 'yyyy-MM-dd');
    var alerts = [], rows = snap.index.map(function (it) { return { id: it.id, codes: it.codes, f: { name: it.name } }; });
    var mg = readMgmt_(rows, snap.codeState || codeStateFromIndex_(snap.index), alerts), cs = codeStates_(mg, today, alerts);
    var hiRules = readHiRules_(), removedOk = jsonProp_('REMOVED_OK', []), changeRows = [], n = 0, archDays = Number(setting_('停用後封存天數')) || 180;
    snap.index.forEach(function (it) {
      var before = statusText_(it), k0 = statusKey_(it), a0 = JSON.stringify([it.eta, it.replaces, it.swapOk, it.hi, it.hiNote, it.orphanDone, it.archived]);
      if (it.orphan && removedOk.indexOf(it.id) >= 0) { it.status = '已停用'; it.stopDate = it.stopDate || today; it.orphanDone = true; }
      else if (!it.orphanDone) {
        var m = mergeCodes_(cs, it.codes);
        it.status = m.status; it.stopDate = m.stopDate || ''; it.pendingStop = m.pendingStop || ''; it.replaceBy = m.replaceBy || ''; it.notice = m.notice || ''; it.eta = m.eta || '';
        it.replaces = m.replaces || ''; it.swapOk = !!m.swapOk; it.codeStatus = m.codeStatus;
      }
      var hi = hiOf_(snap.items[it.id].f, it.codes, hiRules); it.hi = hi.v; it.hiNote = hi.note;
      it.archived = it.status === '已停用' && !!it.stopDate && daysBetween_(it.stopDate, today) >= archDays;
      if (k0 !== statusKey_(it) || a0 !== JSON.stringify([it.eta, it.replaces, it.swapOk, it.hi, it.hiNote, it.orphanDone, it.archived])) dirty++;
      var h = snap.hashes && snap.hashes[it.id], mh = h && h.m && k0 === statusKey_(it) ? h.m : statusHash_(it);
      if (h && h.m !== mh) { n++; h.m = mh; it.updated = today; if (snap.updated) snap.updated[it.id] = today; changeRows.push([today, it.codes.join('、'), it.name, '狀態', before + ' → ' + statusText_(it), whoOf_(mg, it.codes)]); }
    });
    if (keep && !dirty && !n) return { ok: true, version: snap.version, items: snap.index.length, added: 0, modified: 0, status: 0, removed: 0, warn: 0, same: true };
    var codeState = {}; Object.keys(cs).forEach(function (c) { codeState[c] = { status: cs[c].raw, stopDate: cs[c].stopDate || '' }; });
    snap.codeState = codeState; snap.alerts = alerts;
    snap.version = Utilities.formatDate(new Date(), 'Asia/Taipei', 'yyyyMMdd-HHmmss') + (keep ? '-S' : '-R'); if (!keep) snap.syncedAt = new Date().toISOString();
    snap.changes = recentChangesWith_(changeRows, 30);
    var meta = getMeta_(); if (!keep) meta.held = null; publish_(snap, meta);
    if (changeRows.length) { var chs = ensureTab_(TAB.CHANGES); chs.getRange(chs.getLastRow() + 1, 1, changeRows.length, 6).setValues(changeRows); }
    ensureTab_(TAB.SYNCLOG).appendRow([new Date(), snap.version, snap.index.length, 0, n, 0, '', Math.round((Date.now() - t0) / 1000), '成功', keep ? '只更新狀態；內容沿用上一版，未讀來源' : '只更新狀態；內容固定為回復版' + (snap.rolledBackFrom ? ' ' + snap.rolledBackFrom : '') + '，未讀來源']);
    return { ok: true, version: snap.version, items: snap.index.length, added: 0, modified: 0, status: n, removed: 0, warn: 0, frozen: true };
  } catch (err) {
    console.error(err && err.stack || err);
    return failSync_(t0, String(err && err.message || err), false);
  } finally { lock.releaseLock(); }
}

/* ---------- 品項輔助資料（以處置代碼為鍵；只供搜尋、分類與仿單連結，不是臨床內容） ---------- */
function readAux_() {
  var sh = ensureTab_(TAB.AUX), out = {};
  if (sh.getLastRow() < 2) return out;
  var rc = colOf_(sh, '途徑');
  sh.getRange(2, 1, sh.getLastRow() - 1, Math.max(10, sh.getLastColumn())).getDisplayValues().forEach(function (r) {
    var c = String(r[0]).trim(); if (!c) return;
    var atc = String(r[3]).trim().toUpperCase();
    out[c] = { cn: String(r[1]).trim(), atc: /^[A-Z]\d\d[A-Z]{2}\d\d$/.test(atc) ? atc : '', alt: String(r[5]).trim(), lic: String(r[9]).toUpperCase() === 'TRUE' ? '' : String(r[6]).trim(), rt: rc >= 0 ? String(r[rc]).trim() : '' };
  });
  return out;
}
function auxOf_(aux, codes) {
  var o = { cn: [], atc: '', alt: [], lic: [], rt: '' };
  codes.forEach(function (c) {
    var a = aux[c]; if (!a) return;
    if (a.cn && o.cn.indexOf(a.cn) < 0) o.cn.push(a.cn);
    if (a.atc && !o.atc) o.atc = a.atc;
    if (a.rt && !o.rt) o.rt = a.rt;
    a.alt.split(/[、,\s]+/).forEach(function (x) { if (x && o.alt.indexOf(x) < 0) o.alt.push(x); });
    if (a.lic) o.lic.push([c, a.lic]);
  });
  return o;
}

/* 從雲端硬碟匯入：檔名以「品項輔助資料匯入」開頭的 CSV。依代碼更新；「藥師確認」欄有填的列不覆寫 */
function importAux() {
  var it = DriveApp.searchFiles("title contains '品項輔助資料匯入' and trashed = false and 'me' in owners"), inc = {}, n = 0;
  while (it.hasNext()) {
    var f = it.next(); if (!/\.csv$/i.test(f.getName())) continue;
    Utilities.parseCsv(f.getBlob().getDataAsString('UTF-8').replace(/^\uFEFF/, '')).forEach(function (r) { if (r.length >= 8 && r[0] && r[0] !== '處置代碼') inc[r[0].trim()] = r; });
  }
  var sh = ensureTab_(TAB.AUX), last = sh.getLastRow(), w = TAB_SPEC[TAB.AUX].head.length;
  var v = last >= 2 ? sh.getRange(2, 1, last - 1, w).getValues().filter(function (r) { return String(r[0]).trim(); }) : [], seen = {}, now = Utilities.formatDate(new Date(), 'Asia/Taipei', 'yyyy-MM-dd');
  v.forEach(function (r) {
    var c = String(r[0]).trim(), x = inc[c]; seen[c] = 1;
    if (!x || String(r[10] || '').trim()) return;
    for (var i = 1; i < 8; i++) r[i] = x[i];
    r[8] = now; n++;
  });
  Object.keys(inc).forEach(function (c) { if (!seen[c]) { var x = inc[c]; v.push([c, x[1], x[2], x[3], x[4], x[5], x[6], x[7], now, false, '', '']); n++; } });
  if (v.length) { sh.getRange(2, 10, v.length, 1).insertCheckboxes(); sh.getRange(2, 1, v.length, w).setValues(v); }
  return { ok: true, rows: n, total: v.length };
}
function menuImportAux() { var r = importAux(); SpreadsheetApp.getUi().alert('已匯入 ' + r.rows + ' 列，共 ' + r.total + ' 列。下一次同步後生效。'); }

/* ---------- 撰寫檢核：只看寫法與欄位矛盾，不判斷臨床對錯，不阻擋發布 ---------- */
var LINT_NAME = {
  R01: '類似產品的代碼不在手冊', R02: '類似產品指向已停用品項', R03: '類似產品沒有寫院內代碼',
  G03: '名稱沒有含量或規格', G04: '內文出現欄位代號', G05: '內部作業文字進到正文', G07: '正文留有待查證標記', G08: '易誤讀的劑量寫法', G09: '錯字', G10: '核心欄空白',
  F01: '適應症過長', H01: '用法用量超過 2,000 字', H02: '用法用量沒有族群段標', H03: '沒有寫最大劑量', L01: '醫護須知沒有標籤', L03: '危害藥品寫法不明確',
  N01: '交互作用沒有處置詞', N02: '交互作用沒有等級來源', N03: '查無時寫了長句', O01: '儲存條件沒有段標', O02: '冷藏註記與保存欄矛盾', O03: '註記欄未定案',
  P01: '病人欄含查核註記', P02: '病人欄含醫療縮寫', P03: '忘記用藥沒有時點', Q01: '相容性缺固定結尾句', V02: '高警訊欄不是 Y 或 N',
  Y01: '劑量調整沒有腎功能段', Y02: '劑量調整沒有肝功能段', Y03: '同時使用 CrCl 與 eGFR', Y04: '處置詞無法執行', Z01: '哺乳欄沒有結論詞'
};
var LINT_CORE = ['ind', 'dose', 'adj', 'ci', 'ddi', 'warn', 'ae', 'pregtxt', 'nurse'];
var LINT_RISK = ['dose', 'adj', 'ci', 'ddi', 'warn', 'hi'];
function lint_(f) {
  var out = [], add = function (r, lv, k, hit) { out.push([r, lv, k, String(hit || '').replace(/\s+/g, ' ').slice(0, 50)]); };
  var near = function (t, m) { return t.slice(Math.max(0, m.index - 6), m.index + m[0].length + 14); };
  var nil = function (t) { return /^(無|無資料|不適用|待資料)/.test(t); };
  if (!/\d/.test(f.name || '')) add('G03', 'C', 'name', f.name);
  var isP = function (k) { return PATIENT_KEYS.indexOf(k) >= 0; };
  Object.keys(f).forEach(function (k) {
    if (['name', 'link', 'pi', 'license', 'brand', 'route', 'appear', 'hi', 'mark'].indexOf(k) >= 0) return;
    var t = String(f[k]), m;
    if ((m = /(見|同|詳)?\s?\b[A-Z]{1,2}\s?欄/.exec(t))) add('G04', 'B', k, near(t, m));
    if ((m = /覆核讀取|簽核冊|寫入端|套回|（主檔）|主檔：/.exec(t))) add('G05', isP(k) ? 'A' : 'B', k, near(t, m));
    if ((m = /【未經查證】|【資料不足，無法確認】/.exec(t))) add('G07', isP(k) || LINT_RISK.indexOf(k) >= 0 ? 'A' : 'B', k, near(t, m));
    if ((m = /噾|搢痒|傳導阻滞|搁癢|阻滞|头|药|剂|脱水|剥離|噘心/.exec(t))) add('G09', isP(k) ? 'A' : 'B', k, near(t, m));
    if (['dose', 'adj', 'nurse'].indexOf(k) >= 0 || isP(k)) { if ((m = /(^|[^\d.,])\d+\.0\s?(mg|mcg|g|mL|units?)\b|(^|[^\d])\.\d+\s?(mg|mcg|g|mL)\b|\bQO?D\b|\d\s?U\b|[μµ]g/.exec(t))) add('G08', 'B', k, near(t, m)); }
  });
  LINT_CORE.forEach(function (k) { if (!f[k]) add('G10', 'B', k, ''); });
  var ind = f.ind || ''; if (ind.length > 80) add('F01', 'B', 'ind', ind.length + ' 字'); else if (ind.length > 40) add('F01', 'C', 'ind', ind.length + ' 字');
  var d = f.dose || '';
  if (d.length > 2000) add('H01', 'B', 'dose', d.length + ' 字');
  if (d && !nil(d) && !/Adults?|Children|Pediatric|Max(imum)? dose|成人|兒童/i.test(d)) add('H02', 'B', 'dose', '');
  if (d && !nil(d) && !/Max(imum)?|最大|上限|不超過/i.test(d)) add('H03', 'C', 'dose', '');
  var n = f.nurse || '';
  if (n && !nil(n) && !/【[^】]{1,12}】/.test(n)) add('L01', 'B', 'nurse', '');
  if (/危害/.test(n) && !/【危害[^】]*】/.test(n)) add('L03', 'C', 'nurse', '未使用【危害藥品】標籤'); else if (/未列(於)? ?NIOSH/.test(n)) add('L03', 'B', 'nurse', '寫「未列 NIOSH」');
  var x = f.ddi || '';
  var noX = /無 Risk X/.test(x) && /無 Contraindicated/.test(x);
  if (x && !nil(x) && !noX) { if (!/避免併用|禁忌|禁止|不可併用/.test(x)) add('N01', 'B', 'ddi', x.slice(0, 40)); else if (!/Lexidrug|Micromedex|仿單/i.test(x)) add('N02', 'B', 'ddi', x.slice(0, 40)); }
  if (noX || /^無[（(].{8,}/.test(x)) add('N03', 'C', 'ddi', x.slice(0, 40));
  var st = f.store || '', mk = f.mark || '';
  if (st && !nil(st) && !/【(未開封|開封後|使用中|保存)[^】]*】/.test(st)) add('O01', 'B', 'store', st.slice(0, 40));
  if (markHas_(mk, MARK_COLD_) && st && !/2\s*[–~～-]\s*8/.test(st)) add('O02', 'A', 'store', st.slice(0, 40));
  if (MARK_TBD_.test(mk)) add('O03', 'A', 'mark', mk.slice(0, 40));
  PATIENT_KEYS.forEach(function (k) {
    var t = f[k] || '', m; if (!t) return;
    if ((m = metaRe_().exec(t))) add('P01', 'A', k, near(t, m));
    if ((m = /\b(INR|IV|IM|SC|CrCl|eGFR|AST|ALT|QT|BP|HR)\b/.exec(t))) add('P02', 'C', k, near(t, m));
  });
  if (f.pt_miss && !nil(f.pt_miss) && !/\d|下次|下一次|下一餐|一半|盡快|儘快|跳過|立即|當天|隔天|依醫師/.test(f.pt_miss)) add('P03', 'C', 'pt_miss', f.pt_miss.slice(0, 40));
  if (f.compat && !nil(f.compat) && !/不可推定相容/.test(f.compat)) add('Q01', 'B', 'compat', '');
  var hi = String(f.hi || '').trim(); if (hi && hi !== 'Y' && hi !== 'N') add('V02', 'A', 'hi', hi);
  var a = f.adj || '';
  if (a && !nil(a)) {
    if (!/腎|CrCl|eGFR|透析|renal/i.test(a)) add('Y01', 'B', 'adj', '');
    if (!/肝|Child|hepat/i.test(a)) add('Y02', 'B', 'adj', '');
    if (/CrCl/i.test(a) && /eGFR/i.test(a)) add('Y03', 'B', 'adj', '');
    var y = /謹慎使用|慎用|視情況|視病況|酌予/.exec(a); if (y) add('Y04', 'B', 'adj', near(a, y));
  }
  if (f.lact && !/^\s*(可|有條件|不可|資料不足)/.test(f.lact)) add('Z01', 'B', 'lact', f.lact.slice(0, 30));
  return out;
}
function lintOf_(p) {
  var it = loadAllItems_()[String(p.id || '')]; if (!it) throw new Error('NOT_FOUND');
  return { ok: true, list: lint_(it.f).map(function (r) { return { rule: r[0], level: r[1], field: labelOf_(r[2]), name: LINT_NAME[r[0]] || r[0], hit: r[3] }; }) };
}
/* 每次同步覆寫「撰寫檢核」分頁；內容沒變就不寫 */
function writeLint_(index, items) {
  var rows = [], day = Utilities.formatDate(new Date(), 'Asia/Taipei', 'yyyy-MM-dd');
  index.forEach(function (it) { if (it.orphan || it.archived) return; lint_(items[it.id].f).forEach(function (r) { rows.push([it.codes.join('、'), it.name, labelOf_(r[2]), r[0], r[1], LINT_NAME[r[0]], r[3]]); }); });
  simLint_(index, items).forEach(function (r) { rows.push(r); });
  rows.sort(function (a, b) { return a[4] < b[4] ? -1 : a[4] > b[4] ? 1 : a[3] < b[3] ? -1 : a[3] > b[3] ? 1 : 0; });
  var props = PropertiesService.getScriptProperties(), sig = sha_(JSON.stringify(rows));
  if (props.getProperty('LINT_SIG') === sig) return rows.length;
  var sh = ensureTab_(TAB.LINT), last = sh.getLastRow();
  if (last > rows.length + 1) sh.getRange(rows.length + 2, 1, last - rows.length - 1, 8).clearContent();
  if (rows.length) sh.getRange(2, 1, rows.length, 8).setValues(rows.map(function (r) { return [day].concat(r.map(function (c) { return /^[=+@-]/.test(c) ? ' ' + c : c; })); }));
  props.setProperty('LINT_SIG', sig);
  return rows.length;
}

/* ---------- 高警訊：裁定分頁優先，其次來源欄位；互相矛盾時為「待確認」 ---------- */
function readHiRules_() {
  var sh = ensureTab_(TAB.HIRULE), out = {};
  if (sh.getLastRow() < 2) return out;
  sh.getRange(2, 1, sh.getLastRow() - 1, 4).getDisplayValues().forEach(function (r) {
    var c = String(r[0]).trim(), v = String(r[2]).trim().toUpperCase();
    if (c && ['Y', 'N', '待確認'].indexOf(v) >= 0) out[c] = { v: v, src: String(r[3]).trim() };
  });
  return out;
}
function hiOf_(f, codes, rules) {
  var raw = String(f.hi || '').trim(), txt = [f.nurse, f.warn, f.note].join(' ');
  var said = /ISMP[^。；\n]{0,8}高警訊|高警訊藥品/.test(txt) && !/非(ISMP ?)?高警訊|未列(為|入)?(ISMP ?)?高警訊|不(是|屬)高警訊/.test(txt);
  var hit = null;
  ['N', '待確認', 'Y'].forEach(function (v) { codes.forEach(function (c) { if (rules[c] && rules[c].v === v) hit = rules[c]; }); });
  if (hit) {
    if (hit.v === 'Y') return { v: 'Y', note: hit.src };
    if (hit.v === 'N') return { v: 'N', note: hit.src + (said ? '；內文記載 ISMP 列為高警訊，請依單位規定核對' : '') };
    return { v: '?', note: hit.src };
  }
  if (raw === 'Y') return { v: 'Y', note: '' };
  if (raw === 'N') return said ? { v: '?', note: '內文寫有高警訊，但高警訊欄為「N」' } : { v: 'N', note: '' };
  if (raw) return { v: '?', note: '高警訊欄不是 Y 或 N' };
  return said ? { v: '?', note: '內文寫有高警訊，但高警訊欄空白' } : { v: '', note: '' };
}

/* 註記欄判讀：逐句看，寫「待確認」「資料不足」的句子一律視為未填 */
function markHas_(mark, re) {
  if (/不適用|^無/.test(mark)) return false;
  return mark.split(/[；;。\n]/).some(function (s) { return re.test(s) && !MARK_TBD_.test(s); });
}
var MARK_TBD_ = /待|未定|無法確認|未經查證/;
var MARK_COLD_ = /(^|[^A-Za-z])D([^A-Za-z]|$)|需冷藏/;

var PEDS_P_ = '(neonates?|infants?|children|child|pediatrics?|paediatrics?|adolescents?|兒童|小兒|新生兒|嬰兒|嬰幼兒|青少年)';
var PEDS_HEAD_ = new RegExp('^' + PEDS_P_ + '(\\s*(and|or|與|及|、|/|,)\\s*' + PEDS_P_ + ')*\\s*([（(【\\[<>≥≤0-9].*)?$', 'i');
function buildIndex_(row, aliases, m, warn, hi) {
  var have = Object.keys(row.f).filter(function (k) { return k !== 'name'; });
  var tags = uniq_((String(row.f.nurse || '').match(/(^|\n)[ \t　]*【[^】\n]{1,24}】/g) || []).map(function (t) { return t.replace(/[\s　【】]/g, ''); }));
  var segs = uniq_([].concat(segHeads_(row.f.dose), segHeads_(row.f.adj)));
  var mark = String(row.f.mark || '');
  var flags = {
    insulin: markHas_(mark, /(^|[^A-Za-z])A([^A-Za-z]|$)|胰島素/),
    fall: markHas_(mark, /(^|[^A-Za-z])B([^A-Za-z]|$)|防跌/),
    lvp: markHas_(mark, /(^|[^A-Za-z])C([^A-Za-z]|$)|大量點滴/),
    cold: markHas_(mark, MARK_COLD_),
    coldTbd: !markHas_(mark, MARK_COLD_) && MARK_COLD_.test(mark) && MARK_TBD_.test(mark),
    tube: !!row.f.tube || /磨粉|管灌|剝半|鼻胃管|壓碎|打開膠囊|咀嚼/.test([row.f.nurse, row.f.note, row.f.pt_note].join(' ')),
    ddiNone: String(row.f.ddi || '').trim() === '無',
    hazard: /危害/.test(String(row.f.nurse || '')),
    hepatic: segHas_(row.f.adj, /肝功能/),
    renal: segHas_(row.f.adj, /腎功能|CrCl|eGFR|透析/),
    peds: /Child|Pediatric|Infant|Neonat|Adolescent|兒童|小兒|新生兒/i.test(String(row.f.dose || '') + String(row.f.adj || '')),
    older: /Older adult|Elderly|Geriatric|高齡/i.test(String(row.f.dose || '') + String(row.f.nurse || '') + String(row.f.adj || '')),
    pedsDose: String(row.f.dose || '').split('\n').some(function (ln) { var m = ln.match(/^([^\s•·\-–—*　\d（(【][^：:\n]{0,39})[：:]/); return !!m && PEDS_HEAD_.test(m[1].trim()); }),
    nhi: !!row.f.nhi
  };
  return {
    id: row.id, codes: row.codes, name: row.f.name || row.codes.join('、'), aliases: uniq_(aliases),
    hi: hi.v, hiNote: hi.note, flags: flags,
    status: m.status, stopDate: m.stopDate || '', pendingStop: m.pendingStop || '', replaceBy: m.replaceBy || '', notice: m.notice || '', eta: m.eta || '',
    replaces: m.replaces || '', swapOk: !!m.swapOk, codeStatus: m.codeStatus,
    ingKey: ingKey_(row.f.name || ''), ingr: String(row.f.ingr || '').slice(0, 160), moa: String(row.f.moa || '').split(/。/)[0].slice(0, 200),
    have: have, tags: tags, segs: segs, warn: warn,
    noPrint: PATIENT_KEYS.filter(function (k) { return row.f[k] && metaRe_().test(row.f[k]); })
  };
}

function statusText_(it) {
  if (!it || !it.status) return '（無）';
  var s = it.status + (it.stopDate && it.status === '已停用' ? '（' + it.stopDate + '）' : '') + (it.pendingStop ? '（預定 ' + it.pendingStop + ' 停用）' : '');
  if (it.codeStatus && it.codeStatus.length > 1) s += '｜' + it.codeStatus.map(function (c) { return c.c + ' ' + c.s; }).join('、');
  if (it.orphan) s += '｜來源已移除';
  return s;
}

function failSync_(t0, msg, held) {
  try { ensureTab_(TAB.SYNCLOG).appendRow([new Date(), '', '', '', '', '', '', Math.round((Date.now() - t0) / 1000), held ? '未發布（沿用上一版）' : '失敗（沿用上一版）', msg]); } catch (e) {}
  var meta = getMeta_(); meta.lastError = msg; setMeta_(meta);
  /* 被擋住：同一原因只寄一次，發布成功後重新計 */
  var hk = held ? sha_(msg).slice(0, 12) : '', pp = PropertiesService.getScriptProperties();
  if (!held || pp.getProperty('HELD_MAILED') !== hk) { mailAdmins_('【藥物資訊查詢｜' + (held ? '同步未發布' : '同步失敗') + '】', msg + '\n\n內容沿用上一版；缺藥、停用等狀態不受影響，照常生效。\n處理：https://7110er.github.io/drug-info/#/admin'); if (held) pp.setProperty('HELD_MAILED', hk); }
  return { ok: false, error: held ? 'SYNC_HELD' : 'SYNC_FAILED', message: msg };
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

function daysBetween_(a, b) {
  var t = function (s) { return new Date(String(s).slice(0, 10) + 'T00:00:00Z').getTime(); };
  return Math.round((t(b) - t(a)) / 86400000);
}

function jsonProp_(k, def) {
  try { var s = PropertiesService.getScriptProperties().getProperty(k); return s ? JSON.parse(s) : def; } catch (e) { return def; }
}
function setJsonProp_(k, v) { PropertiesService.getScriptProperties().setProperty(k, JSON.stringify(v)); }

function whoOf_(mg, codes) {
  for (var i = 0; i < codes.length; i++) { var m = mg[codes[i]]; if (m && m.by) return m.by; }
  return '';
}

function recentChangesWith_(newRows, days) {
  var old = recentChanges_(days);
  var add = newRows.map(function (r) { return { date: r[0], code: r[1], name: r[2], type: r[3], fields: r[4] }; }).reverse();
  return add.concat(old).slice(0, 300);
}

/* ---------- 品項管理分頁（逐碼） ---------- */
var MGMT_HEAD = ['處置代碼', '名稱（同步時自動更新）', '狀態', '停用日', '替代品項代碼', '公告文字', '別名（商品名、中文名，以、分隔）', '取代哪個品項（換廠時填舊代碼）', '換廠已確認', '備註', '預計恢復日（缺藥時選填）', '最後異動者', '最後異動時間'];

function readMgmt_(rows, prevState, alerts) {
  var sh = ensureTab_(TAB.ITEMS);
  var last = sh.getLastRow();
  var v = last >= 2 ? sh.getRange(2, 1, last - 1, MGMT_HEAD.length).getValues() : [];
  var map = {}, rowOf = {};
  v.forEach(function (r, i) {
    var c = String(r[0]).trim(); if (!c) return;
    rowOf[c] = i + 2;
    var st = String(r[2] || '').trim();
    var valid = STATUS_LIST.indexOf(st) >= 0;
    if (!valid) {
      var ps = prevState[c] && prevState[c].status;
      alerts.push({ t: 'M2', code: c, msg: '「狀態」填的是「' + (st || '空白') + '」，不在選單內；已沿用上一版狀態「' + (ps || '啟用') + '」。請在品項管理第 ' + (i + 2) + ' 列改回選單值。' });
      st = ps || '啟用';
    }
    map[c] = { status: st, stopDate: r[3] ? fmtDate_(r[3]) : '', replaceBy: String(r[4] || '').trim(), notice: String(r[5] || '').trim(), alias: String(r[6] || '').trim(), replaces: String(r[7] || '').trim(), swapOk: r[8] === true || String(r[8]).toUpperCase() === 'TRUE', eta: r[10] ? fmtDate_(r[10]) : '', by: String(r[11] || '').trim(), row: i + 2 };
  });
  var add = [], nameUpd = [], seen = {};
  rows.forEach(function (row) {
    row.codes.forEach(function (c) {
      if (seen[c]) return; seen[c] = 1;
      var nm = row.f.name || '';
      if (!rowOf[c]) {
        var ps = prevState[c];
        var st = ps && ps.status ? ps.status : '啟用';
        if (ps && ps.status) alerts.push({ t: 'M1', code: c, msg: '品項管理缺少 ' + c + ' 這一列，已依上一版狀態「' + st + '」重建。' });
        add.push([c, nm, st, ps && ps.stopDate ? ps.stopDate : '', '', '', '', '', false, ps && ps.status ? '系統重建（' + Utilities.formatDate(new Date(), 'Asia/Taipei', 'yyyy-MM-dd') + '）' : '', '', '', '']);
        map[c] = { status: st, stopDate: ps && ps.stopDate || '' };
      } else nameUpd.push([rowOf[c], nm]);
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

/* 每碼的有效狀態：未來停用日先預告、替代碼驗證 */
function codeStates_(mg, today, alerts) {
  var out = {};
  Object.keys(mg).forEach(function (c) {
    var m = mg[c], o = { raw: m.status, s: m.status, stopDate: m.stopDate || '', notice: m.notice || '', eta: m.eta || '', alias: m.alias || '', replaces: m.replaces || '', swapOk: !!m.swapOk, replaceBy: m.replaceBy || '' };
    if (m.status === '已停用' && m.stopDate && m.stopDate > today) { o.s = '啟用'; o.pendingStop = m.stopDate; }
    out[c] = o;
  });
  Object.keys(out).forEach(function (c) {
    var o = out[c]; if (!o.replaceBy) return;
    var ok = o.replaceBy.split(/[、,，;；\s]+/).filter(String).filter(function (t) {
      var bad = '';
      if (t === c) bad = '指向自己';
      else if (!out[t]) bad = '代碼不存在';
      else if (out[t].s === '已停用') bad = '替代品項也已停用';
      else if ((out[t].replaceBy || '').split(/[、,，;；\s]+/).indexOf(c) >= 0) bad = '兩碼互相指為替代';
      if (bad) alerts.push({ t: 'M3', code: c, msg: c + ' 的替代品項「' + t + '」' + bad + '，網頁不顯示這個替代關係。' });
      return !bad;
    });
    o.replaceBy = ok.join('、');
  });
  return out;
}

function mergeCodes_(cs, codes) {
  var list = codes.map(function (c) { return { c: c, o: cs[c] || { s: '啟用' } }; });
  var active = list.filter(function (x) { return x.o.s !== '已停用'; });
  var out = { codeStatus: list.map(function (x) {
    var e = { c: x.c, s: x.o.s };
    if (x.o.stopDate && x.o.s === '已停用') e.d = x.o.stopDate;
    if (x.o.pendingStop) e.p = x.o.pendingStop;
    if (x.o.replaceBy) e.r = x.o.replaceBy;
    if (x.o.notice) e.n = x.o.notice;
    if (x.o.eta) e.e = x.o.eta;
    return e;
  }) };
  if (!active.length) {
    out.status = '已停用';
    out.stopDate = list.map(function (x) { return x.o.stopDate || ''; }).sort().pop();
  } else if (active.some(function (x) { return x.o.s === '暫時缺藥'; })) out.status = '暫時缺藥';
  else if (active.every(function (x) { return x.o.s === '待上架'; })) out.status = '待上架';
  else out.status = '啟用';
  var pend = active.filter(function (x) { return x.o.pendingStop; });
  if (pend.length === active.length && pend.length) out.pendingStop = pend.map(function (x) { return x.o.pendingStop; }).sort()[0];
  ['replaceBy', 'notice', 'replaces', 'eta'].forEach(function (k) { list.forEach(function (x) { if (x.o[k] && !out[k]) out[k] = x.o[k]; }); });
  if (out.status === '啟用' && !pend.length) out.notice = list.filter(function (x) { return x.o.s !== '已停用'; }).map(function (x) { return x.o.notice; }).filter(String)[0] || '';
  out.alias = list.map(function (x) { return x.o.alias; }).filter(String).join('、');
  out.swapOk = list.some(function (x) { return x.o.swapOk; });
  return out;
}

function codeStateFromIndex_(index) {
  var o = {};
  (index || []).forEach(function (it) { it.codes.forEach(function (c) { o[c] = { status: it.status, stopDate: it.stopDate || '' }; }); });
  return o;
}

/* ---------- 欄位顯示設定（來源新增欄位預設不顯示） ---------- */
function colConfig_(prevExtras) {
  var sh = ensureTab_(TAB.COLS);
  var o = {};
  if (sh.getLastRow() < 2 && prevExtras && prevExtras.length) {
    var seed = prevExtras.map(function (l) { return [l, true, '藥品資料與來源', '沿用 v1.0 顯示']; });
    sh.getRange(2, 1, seed.length, 4).setValues(seed);
    sh.getRange(2, 2, seed.length, 1).insertCheckboxes();
  }
  if (sh.getLastRow() >= 2) sh.getRange(2, 1, sh.getLastRow() - 1, 3).getValues().forEach(function (r) {
    var l = String(r[0]).trim(); if (!l) return;
    o[l] = { show: r[1] === true || String(r[1]).toUpperCase() === 'TRUE', sec: SECTION_NAMES.indexOf(String(r[2]).trim()) >= 0 ? String(r[2]).trim() : '藥品資料與來源' };
  });
  return o;
}
function addColConfig_(labels, today) {
  var sh = ensureTab_(TAB.COLS);
  var rows = labels.map(function (l) { return [l, false, '藥品資料與來源', '新欄位，首次出現 ' + today + '；勾選後下次同步顯示']; });
  var start = sh.getLastRow() + 1;
  sh.getRange(start, 1, rows.length, 4).setValues(rows);
  sh.getRange(start, 2, rows.length, 1).insertCheckboxes();
}

/* ---------- 院內品項總表 ---------- */
function readCatalog_() {
  var out = { map: {}, size: 0, only: function () { return []; } };
  var sh = ss_().getSheetByName(TAB.CATALOG);
  if (!sh || sh.getLastRow() < 2) return out;
  var v = sh.getRange(2, 1, sh.getLastRow() - 1, 3).getDisplayValues();
  v.forEach(function (r) {
    var c = String(r[0]).trim(); if (!c || /^#|處置代碼/.test(c)) return;
    out.map[c] = { n: String(r[1]).replace(/\s+/g, ' ').trim(), tube: String(r[2] || '').trim() };
  });
  out.size = Object.keys(out.map).length;
  out.only = function (owners) { return Object.keys(out.map).filter(function (c) { return !owners[c]; }).map(function (c) { return [c, out.map[c].n]; }); };
  return out;
}

/* ---------- 各單位常查（近 90 日，不含個人） ---------- */
function unitTop_(codeOwners) {
  var sh = ss_().getSheetByName(TAB.USAGE);
  var out = {};
  if (!sh || sh.getLastRow() < 2) return out;
  var start = Math.max(2, sh.getLastRow() - 20000);
  var cut = Utilities.formatDate(new Date(Date.now() - 90 * 86400000), 'Asia/Taipei', 'yyyy-MM-dd');
  var agg = {}, tot = {};
  sh.getRange(start, 1, sh.getLastRow() - start + 1, 6).getDisplayValues().forEach(function (r) {
    if (r[0] < cut || !r[1] || !r[3] || /^nil:/.test(r[4])) return;
    var id = (codeOwners[r[3]] || [r[3]])[0], n = Number(r[5]) || 1;
    agg[r[1]] = agg[r[1]] || {}; agg[r[1]][id] = (agg[r[1]][id] || 0) + n; tot[r[1]] = (tot[r[1]] || 0) + n;
  });
  Object.keys(agg).forEach(function (u) {
    if (tot[u] < 30) return;
    out[u] = Object.keys(agg[u]).sort(function (a, b) { return agg[u][b] - agg[u][a]; }).slice(0, 20);
  });
  return out;
}

/* ---------- 通知 ---------- */
function mailAdmins_(subject, body) {
  try {
    var to = uniq_(adminList_().concat(String(setting_('立即危害通知信箱') || '').split(/[,，、\s]+/).map(function (s) { return s.trim().toLowerCase(); }))).filter(function (s) { return /@/.test(s); });
    /* 2026-12-25 停止一般通知信，只留立即危害回報與「被擋住」（使用者 2026-12-25 裁決恢復後者）；還原見備份檔 */ if (to.length && /立即危害|同步未發布/.test(subject)) MailApp.sendEmail(to.join(','), subject, body);
  } catch (e) { console.error(e); }
}

function notifyAfterSync_(riskRows, cs, today) {
  if (riskRows.length) mailAdmins_('【藥物資訊查詢｜重要欄位異動 ' + riskRows.length + ' 項】', '以下品項的用法用量、劑量調整、禁忌、禁忌併用、警語或高警訊有異動，已上線：\n\n' + riskRows.join('\n') + '\n\n如非預期，可到管理頁「回復版本」或在「暫停顯示」分頁撤下。');
  var mailed = jsonProp_('ETA_MAILED', {}), due = [];
  Object.keys(cs).forEach(function (c) {
    var o = cs[c];
    if (o.s === '暫時缺藥' && o.eta && o.eta <= today && mailed[c] !== o.eta) { due.push(c + '（預計恢復日 ' + o.eta + '）'); mailed[c] = o.eta; }
  });
  if (due.length) { mailAdmins_('【藥物資訊查詢｜缺藥到期確認】', '下列品項已到預計恢復日，仍顯示「暫時缺藥」。已到貨請到管理頁按「恢復供應」；尚未到貨請更新預計恢復日。\n\n' + due.join('\n')); setJsonProp_('ETA_MAILED', mailed); }
}



/* ---------- 資料檢查 C3–C9（只標示，不阻擋） ---------- */
function metaRe_() { return /依據：|Last Updated|覆核讀取|Lexi-Drugs|【Lexidrug】|【台灣仿單】|UpToDate|Micromedex|DynaMed/; }

function checks_(row, codeOwners, m, hi) {
  var w = [], f = row.f;
  row.codes.forEach(function (c) {
    if ((codeOwners[c] || []).length > 1) w.push({ c: 'C3', m: '處置代碼 ' + c + ' 同時對應 ' + codeOwners[c].length + ' 個品項' });
  });
  Object.keys(f).forEach(function (k) {
    if (/筆不同內容/.test(f[k])) w.push({ c: 'C4', f: k, m: labelOf_(k) + '有兩版內容待確認' });
  });
  if (hi.v === '?') w.push({ c: 'C5', f: 'hi', m: hi.note });
  PATIENT_KEYS.forEach(function (k) {
    if (f[k] && metaRe_().test(f[k])) w.push({ c: 'C7', f: k, m: labelOf_(k) + '含查核註記，暫不提供病人版列印' });
  });
  var mark = String(f.mark || ''), store = String(f.store || '');
  var cold = markHas_(mark, MARK_COLD_);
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

/* 同成分鍵：鹽類字只在不是第一個字時移除；電解質與輸液不列同成分（濃度不同風險不同） */
function ingKey_(name) {
  var s = String(name).replace(/[（(].*$/, '').split(/\s\d|\d/)[0].trim();
  if (/^(sodium|potassium|calcium|magnesium|ammonium|zinc)\s+(chloride|bicarbonate|phosphate|sulfate|gluconate|acetate|lactate)\b/i.test(s)) return '';
  if (/^(dextrose|glucose|ringer|lactated|hartmann|normal saline|water for|sterile water|electrolyte|taita|kcl|nacl)/i.test(s)) return '';
  var m = s.match(/^\S+/); if (!m) return '';
  var rest = s.slice(m[0].length).replace(/\b(tab|tablet|tablets|cap|capsule|capsules|inj|injection|for|film-coated|f\.c\.|sr|er|oral|solution|sustained-release|controlled-release|hydrochloride|hcl|sodium|potassium|mesylate|maleate|sulfate|citrate|tartrate|besylate|acetate|calcium)\b\.?/gi, ' ');
  return (m[0] + ' ' + rest).replace(/\s+/g, ' ').trim().toLowerCase();
}

/* ---------- 品項管理分頁 ---------- */

function suspendedList_() {
  return cached_('sus', 30, function () {
    var sh = ss_().getSheetByName(TAB.SUSPEND);
    if (!sh || sh.getLastRow() < 2) return [];
    return sh.getRange(2, 1, sh.getLastRow() - 1, 7).getValues()
      .filter(function (r) { return r[2] === true && String(r[0]).trim(); })
      .map(function (r) { return { code: String(r[0]).trim(), section: String(r[1] || '全部').trim() || '全部', reason: String(r[3] || '').trim(), id: String(r[6] || '').trim() }; });
  });
}

/* ---------- 科別、場域、意圖詞 ---------- */
/* 選填欄位以標題文字尋找，團隊沒有加欄時照舊運作 */
function colOf_(sh, start) {
  var h = sh.getRange(1, 1, 1, sh.getLastColumn()).getDisplayValues()[0];
  for (var i = 0; i < h.length; i++) if (String(h[i]).trim().indexOf(start) === 0) return i;
  return -1;
}
var RANGE_CONDS_ = ['兒童劑量', '高齡'];
/* 選填分頁「ATC 共用組」：組名、範圍。組名「不主動列出」＝比較時不自動列為同類的 ATC 5 碼 */
function atcSets_() {
  var sh = ss_().getSheetByName('ATC 共用組'), out = {};
  if (!sh || sh.getLastRow() < 2) return out;
  sh.getRange(2, 1, sh.getLastRow() - 1, 2).getDisplayValues().forEach(function (r) { var k = String(r[0]).trim(); if (k) out[k] = String(r[1]); });
  return out;
}
/* 範圍寫法：前綴 1–7 碼；「－M03A」排除；「@組名」引用共用組；「條件：兒童劑量」 */
function parseRange_(text, sets, depth) {
  var o = { atc: [], ex: [], cond: [], bad: [] };
  var add = function (arr, x) { if (arr.indexOf(x) < 0) arr.push(x); };
  String(text || '').replace(/(條件|沿用)\s*[：:]\s*/g, '$1：').split(/[、,，;；\s]+/).filter(String).forEach(function (t) {
    var m;
    if ((m = /^條件：(.+)$/.exec(t))) { if (RANGE_CONDS_.indexOf(m[1]) >= 0) add(o.cond, m[1]); else o.bad.push(t); return; }
    if (/^沿用：/.test(t)) return;
    if ((m = /^[@＠](.+)$/.exec(t))) {
      if ((depth || 0) > 2 || sets[m[1]] === undefined) { o.bad.push(t); return; }
      var g = parseRange_(sets[m[1]], sets, (depth || 0) + 1);
      ['atc', 'ex', 'cond', 'bad'].forEach(function (k) { g[k].forEach(function (x) { add(o[k], x); }); });
      return;
    }
    var neg = /^[－\-−–]/.test(t), p = t.replace(/^[－\-−–]/, '').toUpperCase();
    if (!/^[A-Z](\d(\d([A-Z]([A-Z](\d\d?)?)?)?)?)?$/.test(p)) { o.bad.push(t); return; }
    add(neg ? o.ex : o.atc, p);
  });
  return o;
}
function deptConfig_() {
  return cached_('depts15', 300, function () {
    var sh = ss_().getSheetByName(TAB.DEPTS);
    if (!sh || sh.getLastRow() < 2) return [];
    var w = Math.max(8, sh.getLastColumn()), cv = colOf_(sh, '沿用科別'), cs = colOf_(sh, '範圍狀態'), sets = atcSets_();
    var list = sh.getRange(2, 1, sh.getLastRow() - 1, w).getDisplayValues().filter(function (r) { return String(r[1]).trim(); }).map(function (r) {
      var rg = parseRange_(r[7], sets), via = cv >= 0 ? String(r[cv]).trim() : '', m = /沿用\s*[：:]\s*([^、,，;；\s]+)/.exec(String(r[7]));
      return { type: String(r[0]).trim(), name: String(r[1]).trim(), group: String(r[2]).trim(), lenses: String(r[3]).split(/[、,，\s]+/).filter(String), first: String(r[4]).trim(),
        kw: String(r[5]).split(/[、,，]/).map(function (s) { return s.trim(); }).filter(String), atc: rg.atc, ex: rg.ex, cond: rg.cond, bad: rg.bad, via: via || (m ? m[1] : ''), state: cs >= 0 ? String(r[cs]).trim() : '',
        pin: String(r[6] || '').split(/[、,，\s]+/).map(function (s) { return s.trim(); }).filter(String).slice(0, 30) };
    });
    list.forEach(function (d) {
      if (!d.via) return;
      var o = list.filter(function (x) { return x.name === d.via; })[0];
      if (!o || o === d || o.via) { d.bad.push('沿用：' + d.via); d.via = ''; return; }
      d.kw = o.kw; d.atc = o.atc; d.ex = o.ex; d.cond = o.cond; if (!d.pin.length) d.pin = o.pin;
    });
    return list;
  });
}
/* 科別比對：與前端 deptMatch 同規則 */
function kwHit_(k, hay) {
  if (/[\u4e00-\u9fff]/.test(k)) return hay.indexOf(k.toLowerCase()) >= 0;
  return new RegExp('(^|[^a-z0-9])' + k.toLowerCase().replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '(e?s)?($|[^a-z0-9])').test(hay);
}
function hasRange_(d) { return !!((d.atc && d.atc.length) || (d.cond && d.cond.length)); }
function condHit_(c, it) { return c === '兒童劑量' ? !!it.flags.pedsDose : c === '高齡' ? !!it.flags.older : false; }
function deptMatch_(d, it) {
  if (hasRange_(d)) {
    if (!it.atc || d.ex.some(function (p) { return it.atc.indexOf(p) === 0; })) return false;
    return d.atc.some(function (p) { return it.atc.indexOf(p) === 0; }) || d.cond.some(function (c) { return condHit_(c, it); });
  }
  if (!d.kw.length) return false;
  if (d.kw.indexOf('全部') >= 0) return true;
  var hay = (it.moa + ' ' + it.name).toLowerCase();
  return d.kw.some(function (k) { return kwHit_(k, hay); });
}
/* 每次同步記下各科項數，供管理頁顯示增減；只存數字 */
function saveDeptCounts_(index) {
  CacheService.getScriptCache().remove('c:depts15');
  var live = index.filter(function (it) { return it.status !== '已停用' && !it.archived; }), old = jsonProp_('DEPT_N', {}), cur = {};
  deptConfig_().forEach(function (d) { cur[d.name] = live.filter(function (it) { return deptMatch_(d, it); }).length; });
  setJsonProp_('DEPT_N', { cur: cur, prev: old.cur || {} });
}
function deptCheck_() {
  var n = jsonProp_('DEPT_N', {});
  return deptConfig_().map(function (d) { return { name: d.name, bad: d.bad, cur: (n.cur || {})[d.name], prev: (n.prev || {})[d.name] }; });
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


var TAB_SPEC = {};
TAB_SPEC[TAB.ITEMS] = { head: MGMT_HEAD, widths: [110, 320, 90, 90, 110, 220, 260, 160, 90, 160, 110, 180, 140] };
TAB_SPEC[TAB.USERS] = { head: ['Gmail（一列一個；刪除該列即停權）'], widths: [320], seed: [['7110er@gmail.com'], ['215sean@gmail.com']] };
TAB_SPEC[TAB.PROFILE] = { head: ['Gmail', '姓名', '職類', '單位', '首次登入', '最近登入', '常用藥（處置代碼）', '最近查詢（處置代碼）'], widths: [240, 100, 90, 140, 150, 150, 220, 220] };
TAB_SPEC[TAB.SUSPEND] = { head: ['處置代碼', '資訊區（留空＝整個品項）', '暫停顯示（勾選即生效）', '原因', '設定人', '設定時間'], widths: [120, 160, 150, 300, 140, 150] };
TAB_SPEC[TAB.REPORT] = { head: ['時間', '回報者', '職類', '處置代碼', '名稱', '資訊區', '類別', '內容', '資料版本', '狀態', '處理人', '處理回覆', '處理時間', '案件編號'], widths: [140, 200, 70, 100, 260, 100, 80, 360, 120, 70, 160, 260, 140, 110] };
TAB_SPEC[TAB.CGROUP] = { head: ['群組名稱', '成員（處置代碼或 ATC 前綴，以、分隔）', '類型（可替換／同適應症／同類）', '比較重點（藥師撰寫；顯示在比較畫面最上方，可留空）', '狀態（啟用／停用）', '建立者', '建立日', '備註'], widths: [200, 320, 150, 480, 110, 200, 100, 200] };
TAB_SPEC[TAB.CKEYS] = { head: ['組合名稱', '適用職類（醫師／藥師／護理師／全部）', '項目（以、分隔；可用名稱見管理頁）', '順序', '啟用'], widths: [160, 200, 520, 70, 70],
  seed: [['醫師預設', '醫師', '適應症、用法用量、腎功能、肝功能、禁忌、懷孕、哺乳、健保規定', 1, true], ['藥師預設', '藥師', '適應症、用法用量、腎功能、肝功能、禁忌併用、磨粉與管灌、健保規定、儲存', 2, true], ['護理師預設', '護理師', '醫護用藥須知、相容性、磨粉與管灌、儲存、警語', 3, true],
    ['缺藥找替代', '全部', '適應症、用法用量、健保規定、禁忌', 4, true], ['懷孕與哺乳', '全部', '懷孕、哺乳、禁忌', 5, true], ['管灌與吞嚥困難', '全部', '磨粉與管灌、用法用量', 6, true]] };
TAB_SPEC[TAB.SETTINGS] = { head: ['項目', '值', '說明'], widths: [220, 420, 420] };
TAB_SPEC[TAB.DEPTS] = { head: ['類型', '名稱', '分類', '任務鏡頭（T01–T14，以、分隔）', '首展資訊區', '作用關鍵字（比對藥品「作用」欄，以、分隔；「全部」＝所有品項）'], widths: [60, 200, 160, 200, 120, 520] };
TAB_SPEC[TAB.INTENTS] = { head: ['搜尋詞（以、分隔）', '跳到的欄位代號', '段落關鍵字（選填）'], widths: [320, 140, 220] };
TAB_SPEC[TAB.SYNCLOG] = { head: ['時間', '版本', '品項數', '新增', '修正', '移除', '資料檢查提醒', '耗時（秒）', '結果', '說明'], widths: [150, 130, 70, 60, 60, 60, 100, 80, 120, 400] };
TAB_SPEC[TAB.CHANGES] = { head: ['日期', '處置代碼', '名稱', '類型', '異動欄位', '操作者'], widths: [100, 140, 320, 70, 320, 200] };
TAB_SPEC[TAB.MISS] = { head: ['時間', '查無結果的字詞（6 碼以上數字已遮蔽）'], widths: [150, 260] };
TAB_SPEC[TAB.COLS] = { head: ['來源欄名', '顯示（勾選後下次同步生效）', '放在哪一區', '說明'], widths: [260, 160, 160, 360] };
TAB_SPEC[TAB.CATALOG] = { head: ['處置代碼', '名稱', '磨粉管灌提示'], widths: [120, 420, 360] };
TAB_SPEC[TAB.USAGE] = { head: ['日期', '單位', '職類', '處置代碼', '欄位或動作', '次數'], widths: [100, 160, 80, 120, 120, 60] };
TAB_SPEC[TAB.NEED] = { head: ['時間', '處置代碼', '名稱', '職類', '單位'], widths: [150, 120, 360, 80, 160] };
TAB_SPEC[TAB.AUX] = { head: ['處置代碼', '中文商品名', '中文名來源', 'ATC', 'ATC 來源', '院內檢索碼', '許可證字號', '許可證來源', '最後匯入日', '待重核（換廠後勾選，仿單連結先隱藏）', '藥師確認（有填則匯入時不覆寫）', '備註'], widths: [110, 260, 150, 90, 170, 150, 220, 200, 100, 130, 130, 200] };
TAB_SPEC[TAB.XDB] = { head: ['ATC 或處置代碼', '名稱包含（選填；同一 ATC 有不同成分或途徑時用）', '查詢用英文名', 'Lexidrug 編號', 'Lexidrug 標題', 'Micromedex 編號', 'Micromedex 標題', 'UpToDate 網址名稱', 'UpToDate 段落代號', '狀態（已核對／待確認／停用）', '核對方式', '核對日', '藥師確認（有填才對全院直達）', '備註'], widths: [120, 170, 200, 110, 240, 120, 220, 180, 300, 110, 220, 100, 200, 220] };
TAB_SPEC[TAB.XMAP] = { head: ['本站欄位代號', '顯示名稱', '適用（全部／注射／口服）', 'Lexidrug 段落', 'Micromedex 段落（主題/子題）', 'Micromedex 搜尋字', 'UpToDate 代號鍵', 'UpToDate 搜尋字'], widths: [120, 150, 150, 150, 330, 160, 130, 180], seed: [
  ['ind', '適應症', '全部', 'use', 'dosingInformationSection/fdaUsesSection', 'indications', 'use', 'indications'],
  ['dose', '成人劑量', '全部', 'doa', 'dosingInformationSection/adultDosageSection', 'adult dosing', 'adult', 'dosing'],
  ['dose', '兒童劑量', '全部', 'dop', 'dosingInformationSection/pediatricDosageSection', 'pediatric dosing', 'peds', 'pediatric dosing'],
  ['adj', '腎功能', '全部', 'dora', '', '', 'renal', 'kidney impairment'],
  ['adj', '肝功能', '全部', 'doha', '', '', 'liver', 'liver impairment'],
  ['adj', '高齡', '全部', 'doe', '', '', 'older', 'older adult'],
  ['adj', '腎肝功能與其他調整', '全部', '', 'dosingInformationSection/dosageAdjustmentsSection', 'dose adjustments', '', ''],
  ['ci', '禁忌', '全部', 'coi', 'cautionsSection/contraindicationsSection', 'contraindications', 'ci', 'contraindications'],
  ['warn', '警語與注意事項', '全部', 'war', '', 'boxed warning', 'warn', 'warnings'],
  ['ddi', '交互作用', '全部', 'dri', 'cautionsSection/drugInteractionsSection', 'drug interactions', 'ddi', 'drug interactions'],
  ['ae', '副作用', '全部', 'adr', 'cautionsSection/adverseEffectsSection', 'adverse effects', 'ae', 'adverse reactions'],
  ['pregtxt', '懷孕', '全部', 'pri', 'cautionsSection/pregnancyCategorySection', 'pregnancy', 'preg', 'pregnancy'],
  ['lact', '哺乳', '全部', 'brc', 'cautionsSection/pregnancyCategorySection', 'pregnancy', 'bf', 'breastfeeding'],
  ['nurse', '靜脈給藥', '注射', 'aiv', 'administrationMonitoringSection/administrationSection', 'administration', 'admin', 'administration'],
  ['nurse', '配製', '注射', 'str', '', '', '', ''],
  ['nurse', '外滲', '注射', 'ves', '', '', '', ''],
  ['nurse', '口服給藥', '口服', 'aor', 'administrationMonitoringSection/administrationSection', 'administration', 'admin', 'administration'],
  ['nurse', '監測', '全部', 'mop', 'cautionsSection/monitoringSection', 'monitoring', '', ''],
  ['store', '儲存', '全部', 'sts', '', '', '', ''],
  ['compat', '針劑相容性', '注射', 'iv_compatibility', '', 'iv compatibility', '', ''],
  ['moa', '作用機轉', '全部', 'pha', 'mechanismOfActionSection/mechanismOfActionSection', 'mechanism of action', 'moa', 'mechanism of action']
] };
TAB_SPEC[TAB.LINT] = { head: ['檢查日', '處置代碼', '名稱', '欄', '規則', '等級', '問題', '命中文字'], widths: [100, 130, 320, 170, 60, 60, 200, 380] };
TAB_SPEC[TAB.HIRULE] = { head: ['處置代碼', '名稱', '裁定（Y／N／待確認）', '依據', '裁定者', '裁定日', '備註'], widths: [110, 320, 110, 340, 120, 100, 260] };
TAB_SPEC[TAB.HELP] = { head: ['要做的事', '怎麼做', '多久生效'], widths: [180, 640, 200], seed: [
  ['新增品項', '在來源表「新手冊」加一列（處置代碼、名稱與內容）。網頁標示「新進品項」30 天。', '次日 05:00，或管理頁按「立即同步」'],
  ['修改內容', '在來源表「新手冊」直接改該格。用法用量、劑量調整、禁忌、禁忌併用、警語、高警訊有異動時，可在異動公告看修改前後對照。', '次日 05:00，或「立即同步」'],
  ['停用', '手機開網頁 › 選單「管理」› 搜尋品項 › 停用 › 填停用日（可填未來日期）與替代品項。多碼品項只停所選代碼。', '按下後約 30 秒'],
  ['暫時缺藥／恢復供應', '管理頁 › 搜尋品項 › 暫時缺藥（可填預計恢復日；到期會列在管理頁，不會自動恢復）；到貨後按「恢復供應」。', '按下後約 30 秒'],
  ['刪除', '在來源表刪列即可。網頁沿用最後內容 14 天並標示「來源已移除，待確認」，到期自動轉為已停用；要立即生效到管理頁按「確認移除」。一次刪超過 20 列會被擋下，需在管理頁確認後才發布。', '依上述'],
  ['換廠', '先在來源表加新品項一列並同步 › 管理頁 › 搜尋舊品項 › 換廠 › 輸入新代碼與舊品停用日。舊代碼搜尋仍先看到舊品，並提示核對手上包裝。', '按下後約 30 秒'],
  ['撤下錯誤內容', '管理頁 › 搜尋品項 › 撤下內容 › 選全部或某一區並寫原因。也可在「暫停顯示」分頁勾選。已開啟的頁面 1 分鐘內隱藏，複製與列印也會被擋。', '立即'],
  ['回復前一版', '管理頁 › 回復版本 › 選日期。只回復內容，停用、缺藥、撤下維持目前設定；回復後自動同步會暫停，確認後按「恢復自動同步」。', '立即'],
  ['開通帳號', '在「名單」分頁 A 欄貼上 Gmail（一列一個）。刪除該列即停權，1 分鐘內生效。', '1 分鐘內'],
  ['新增來源欄位', '來源表新增欄位後，會出現在「欄位顯示」分頁且預設不顯示；勾選並選擇放在哪一區後才會出現在網頁。', '下次同步'],
  ['每週要看的', '每週一 08:00 會收到管理週報；沒有待處理事項時只有一行。', '']
] };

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
    sh.getRange('D2:D').setNumberFormat('yyyy-mm-dd'); sh.getRange('K2:K').setNumberFormat('yyyy-mm-dd');
  }
  if (name === TAB.SUSPEND) {
    sh.getRange('B2:B').setDataValidation(SpreadsheetApp.newDataValidation().requireValueInList(['全部'].concat(SECTION_NAMES.slice(0, 5)), true).build());
    sh.getRange('C2:C200').insertCheckboxes();
  }
  if (name === TAB.REPORT) {
    sh.getRange('J2:J').setDataValidation(SpreadsheetApp.newDataValidation().requireValueInList(['待處理', '處理中', '已處理', '不處理'], true).build());
  }
  if (name === TAB.CGROUP) {
    sh.getRange('C2:C').setDataValidation(SpreadsheetApp.newDataValidation().requireValueInList(CMP_TYPES, true).build());
    sh.getRange('E2:E').setDataValidation(SpreadsheetApp.newDataValidation().requireValueInList(['啟用', '停用'], true).build());
  }
  if (name === TAB.CKEYS) sh.getRange('E2:E30').insertCheckboxes();
  if (name === TAB.SETTINGS) seedSettings_(sh);
  if (name === TAB.DEPTS) seedDepts_(sh);
  if (name === TAB.INTENTS) seedIntents_(sh);
  if (name === TAB.CHANGES && sh.getLastColumn() < 6) sh.getRange(1, 6).setValue('操作者').setFontWeight('bold').setBackground('#e8eef5');
  if (name === TAB.HIRULE) sh.getRange('C2:C').setDataValidation(SpreadsheetApp.newDataValidation().requireValueInList(['Y', 'N', '待確認'], true).build());
  if (name === TAB.COLS) sh.getRange('C2:C').setDataValidation(SpreadsheetApp.newDataValidation().requireValueInList(SECTION_NAMES.slice(0, 5), true).build());
  if ([TAB.PROFILE, TAB.SYNCLOG, TAB.CHANGES, TAB.MISS, TAB.USAGE, TAB.NEED, TAB.CATALOG, TAB.LINT].indexOf(name) >= 0) {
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

 /* ================================================================= * HB-P10 防空白（測試版 2026-12-25） * 基準＝上一次成功發布的快照（readSnapshot_／loadPrev_ 讀到的那份），只有發布成功才會換； * 「HB_BLANK_BASE」只存摘要與版本號供稽核（指令碼屬性單值上限約 9 KB，存不下 3,900 個代碼的逐碼基準）。 * 空白＝CONTENT_KEYS 全部無字。上一版就空白的代碼、已停用、待上架、來源已移除者不列入第 1 項。 * ================================================================= */ var HB_BLANK_RATIO = 0.20, HB_TEXT_DROP = 0.10, HB_BLANK_LIST_MAX = 40; /* tube（磨粉管灌）不計：線上 1b 步驟（1481–1486 行）會用院內品項總表補 row.f.tube，上一版快照含補值、本段在補值前計算，計入會把原本空白的代碼誤判為變空白 */ function hbContentN_(f) { var n = 0; if (f) CONTENT_KEYS.forEach(function (k) { if (k !== 'tube' && f[k]) n++; }); return n; } function hbBlankCheck_(rows, prev) { var out = { holds: [], codes: [], stat: null }; var cur = {}, base = {}, name = {}, off = {}; rows.forEach(function (r) { var n = hbContentN_(r.f); (r.codes || []).forEach(function (c) { if (cur[c] === undefined || n > cur[c]) cur[c] = n; }); }); var nCur = 0, nBlank = 0, curCells = 0; Object.keys(cur).forEach(function (c) { nCur++; curCells += cur[c]; }); if (!prev || !prev.index || !prev.items) { out.stat = { codes: nCur, blank: 0, cells: curCells, baseCells: 0, lost: 0 }; return out; } prev.index.forEach(function (p) { if (p.orphan) return; var it = prev.items[p.id]; if (!it) return; var n = hbContentN_(it.f); (p.codes || []).forEach(function (c) { if (base[c] === undefined || n > base[c]) base[c] = n; if (!name[c]) name[c] = String(p.name || ''); if (p.status === '已停用' || p.status === '待上架') off[c] = 1; }); }); var baseCells = 0, lost = []; Object.keys(base).forEach(function (c) { baseCells += base[c]; }); Object.keys(cur).forEach(function (c) { if (!cur[c] && !off[c]) nBlank++; }); Object.keys(base).sort().forEach(function (c) { if (!base[c] || off[c]) return; if (cur[c] === undefined) lost.push({ c: c, why: '工作表1 已無此代碼' }); else if (!cur[c]) lost.push({ c: c, why: '整列空白' }); }); if (lost.length) { var show = lost.slice(0, HB_BLANK_LIST_MAX).map(function (x) { return x.c + (name[x.c] ? ' ' + name[x.c].slice(0, 24) : '') + '（' + x.why + '）'; }); out.holds.push('防空白：下列 ' + lost.length + ' 個代碼上一版有內容，這次在工作表1 整列空白或已不在：' + show.join('、') + (lost.length > HB_BLANK_LIST_MAX ? ' 等' : '') + '。若確定要停用或刪除，請到管理頁按「確認後發布」'); } if (nCur && nBlank / nCur > HB_BLANK_RATIO) out.holds.push('防空白：工作表1 有 ' + nBlank + '／' + nCur + ' 個代碼內容整列空白（超過 20%），可能匯入不完整'); if (baseCells && curCells < baseCells * (1 - HB_TEXT_DROP)) out.holds.push('防空白：有內容的欄位數由上一版 ' + baseCells + ' 降到 ' + curCells + '（減少超過 10%），可能匯入不完整'); out.codes = lost.map(function (x) { return x.c; }); out.stat = { prevVer: prev.version || '', codes: nCur, blank: nBlank, cells: curCells, baseCells: baseCells, lost: lost.length }; try { PropertiesService.getScriptProperties().setProperty('HB_BLANK_LAST', JSON.stringify({ at: new Date().toISOString(), stat: out.stat, lost: lost.slice(0, 150) }).slice(0, 8500)); } catch (e) {} return out; } function hbBlankBaseSave_(hb, version) { if (!hb || !hb.stat) return; PropertiesService.getScriptProperties().setProperty('HB_BLANK_BASE', JSON.stringify({ at: new Date().toISOString(), version: version, codes: hb.stat.codes, blank: hb.stat.blank, cells: hb.stat.cells })); } function withLock_(fn) {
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
function isDate_(d) { return Object.prototype.toString.call(d) === '[object Date]' && !isNaN(d.getTime()); }
function fmt_(d) { return isDate_(d) ? Utilities.formatDate(d, 'Asia/Taipei', 'yyyy-MM-dd HH:mm') : String(d || ''); }
function fmtDate_(d) { return isDate_(d) ? Utilities.formatDate(d, 'Asia/Taipei', 'yyyy-MM-dd') : String(d || ''); }
