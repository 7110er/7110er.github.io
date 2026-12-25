/* 院內藥物資訊查詢系統｜more 模組 3.0.0；需由 app.js 載入 */
window.DIM = window.DIM || {};
window.DIM.more = window.DIM.more || function (X) {
  'use strict';
  if (window.DIM.more._x === X) return window.DIM.more._e;
  var $ = X.$, $$ = X.$$, S = X.S, F = X.F, api = X.api, badges = X.badges, changesList = X.changesList, closeModal = X.closeModal, codeTx = X.codeTx, contact = X.contact, daysAgo = X.daysAgo, errText = X.errText, esc = X.esc, feat = X.feat, fresh = X.fresh, hiText = X.hiText, isSuspended = X.isSuspended, modal = X.modal, openReport = X.openReport, replLinks = X.replLinks, route = X.route, routeChip = X.routeChip, sameGroups = X.sameGroups, setMain = X.setMain, tagText = X.tagText, toast = X.toast, track = X.track, ui = X.ui;
  function openCompare(it) {
    var rows = [it].concat(sameGroups(it).same);
    var keys = ['dose', 'adj', 'nhi', 'store'];
    var cell = function (o, k) { var b = S.items[o.id]; var t = b && b.f ? b.f[k] : ''; return t ? '<div class="clip">' + codeTx(t, k, o.id) + '</div>' : '<span class="muted small">' + (b ? '手冊未記載' : '載入中') + '</span>'; };
    modal('同成分品項並排比較', '<p class="muted small">文字照原文呈現，不代表可互換；開立或給藥前請核對手上品項。</p><div class="cmp"><table class="t"><thead><tr><th></th>' + rows.map(function (o) { return '<th><a href="#/item/' + encodeURIComponent(o.id) + '" data-close>' + esc(o.name) + '</a><div class="muted small">' + esc(o.codes.join('、')) + '</div></th>'; }).join('') + '</tr></thead><tbody>' +
      '<tr><td>狀態</td>' + rows.map(function (o) { return '<td>' + esc(o.status) + ' ' + badges(o, true) + '</td>'; }).join('') + '</tr>' +
      keys.map(function (k) { return '<tr><td>' + esc(F[k]) + '</td>' + rows.map(function (o) { return '<td>' + cell(o, k) + '</td>'; }).join('') + '</tr>'; }).join('') +
      '</tbody></table></div><div class="actions"><button type="button" class="btn" data-close>關閉</button></div>');
  }
  function printPatient(it) {
    fresh(it).then(function (body) {
      var f = body.f || {};
      var keys = ['pt_note', 'pt_miss', 'pt_ae', 'pt_aeact'];
      var titles = { pt_note: '怎麼用、要注意什麼', pt_miss: '忘記用藥時', pt_ae: '可能的副作用', pt_aeact: '出現副作用怎麼辦、何時要就醫' };
      if (isSuspended(it, '病人衛教') || isSuspended(it, '全部')) { $('#printArea').innerHTML = ''; toast('病人衛教目前暫停顯示，不提供列印'); route(true); return; }
      var ok = keys.filter(function (k) { return f[k] && it.noPrint.indexOf(k) < 0; });
      var held = keys.filter(function (k) { return f[k] && it.noPrint.indexOf(k) >= 0; });
      if (!ok.length) { toast(held.length ? '衛教內容整理中，暫不提供列印' : '手冊未記載此品項的病人衛教內容'); return; }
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
      modal('給藥前核對｜' + it.name, '<p class="muted small">摘自本品項原文；欄位空白代表手冊未記載，不代表不需要核對。</p><div class="big">' + rows.map(function (r) {
        return '<div class="pc"><h3>' + esc(r[0]) + '</h3><p' + (r[1] ? '' : ' class="muted"') + '>' + (r[1] ? codeTx(r[1], 'nurse', it.id) : '手冊未記載') + '</p></div>';
      }).join('') + '</div><div class="actions"><button type="button" class="btn" data-close>關閉</button></div>');
      track(it.codes[0], 'precheck');
    }).catch(function (e) { toast(errText(e)); });
  }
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
  /* ---------- 缺藥看板 ---------- */
  function board() {
    var on = function (it) { return !it.archived && !it.orphanDone; }, st = function (it, s) { return (it.codeStatus || []).filter(function (c) { return c.s === s; }); };
    var sh = S.index.filter(function (it) { return on(it) && (it.status === '暫時缺藥' || st(it, '暫時缺藥').length); }).sort(function (a, b) { return (a.eta || '9') < (b.eta || '9') ? -1 : 1; });
    var pd = S.index.filter(function (it) { return on(it) && it.pendingStop; }).sort(function (a, b) { return a.pendingStop < b.pendingStop ? -1 : 1; });
    var rs = S.index.filter(function (it) { return on(it) && it.status === '已停用' && it.stopDate && daysAgo(it.stopDate) <= 30; });
    var row = function (it, big, sub) {
      var part = it.codes.length > 1 ? st(it, '暫時缺藥').map(function (c) { return c.c; }) : [];
      return '<li><div class="sb"><b>' + esc(big) + '</b><small>' + esc(sub) + '</small></div><div><a href="#/item/' + encodeURIComponent(it.id) + '">' + esc(it.name) + '</a><div class="rmeta"><span class="code">' + esc((part.length && part.length < it.codes.length ? part : it.codes).join('、')) + '</span>' + routeChip(it) + '</div>' +
        (it.notice ? '<p>' + esc(it.notice) + '</p>' : '') + (it.replaceBy ? '<p><span class="muted small">管理者填寫的替代品項</span><br>' + replLinks(it.replaceBy) + '</p>' : feat('cmp') ? '<p><a class="small" href="#/item/' + encodeURIComponent(it.id) + '/items">看同類品項</a></p>' : '') + '</div></li>';
    };
    var md = function (d) { return d ? d.slice(5).replace('-', '/') : '未定'; };
    setMain('<h1 class="page">缺藥看板</h1>' + (sh.length ? '<ul class="board">' + sh.map(function (it) { return row(it, md(it.eta), it.eta ? (daysAgo(it.eta) > 0 ? '預計恢復日已過' : '預計恢復') : '恢復日'); }).join('') + '</ul>' : '<div class="empty-state">目前沒有登記缺藥的品項。</div>') +
      (pd.length ? '<h2 class="sec">即將停用</h2><ul class="board">' + pd.map(function (it) { return row(it, md(it.pendingStop), '停用'); }).join('') + '</ul>' : '') +
      (rs.length ? '<h2 class="sec">近 30 日停用</h2><ul class="board">' + rs.map(function (it) { return row(it, md(it.stopDate), '已停用'); }).join('') + '</ul>' : '') +
      '<p class="muted small">由藥劑科登記。替代品項不代表可以直接互換，開立前請核對適應症、劑量與途徑。</p>', '缺藥看板'); ui('board');
  }

  /* ---------- 看改了什麼：修改前後逐字對照 ---------- */
  function toks(t) { return t.match(/[A-Za-z0-9.,%\/\-]+|\s|[^A-Za-z0-9.,%\/\-\s]/g) || []; }
  function lcs(a, b) {
    var n = a.length, m = b.length, w = m + 1, d = new Uint16Array((n + 1) * w), i, j, o = [];
    for (i = n - 1; i >= 0; i--) for (j = m - 1; j >= 0; j--) d[i * w + j] = a[i] === b[j] ? d[(i + 1) * w + j + 1] + 1 : Math.max(d[(i + 1) * w + j], d[i * w + j + 1]);
    for (i = 0, j = 0; i < n || j < m;) {
      if (i < n && j < m && a[i] === b[j]) { o.push([0, a[i]]); i++; j++; }
      else if (i < n && (j >= m || d[(i + 1) * w + j] >= d[i * w + j + 1])) { o.push([-1, a[i]]); i++; }
      else { o.push([1, b[j]]); j++; }
    }
    return o;
  }
  /* 回傳 [[-1 刪除｜0 相同｜1 新增, 文字]]；太長時改逐行比對 */
  function diffParts(x, y) {
    var a = toks(x), b = toks(y), p = 0, q = 0;
    while (p < a.length && p < b.length && a[p] === b[p]) p++;
    while (q < a.length - p && q < b.length - p && a[a.length - 1 - q] === b[b.length - 1 - q]) q++;
    var ma = a.slice(p, a.length - q), mb = b.slice(p, b.length - q), mid;
    if (ma.length * mb.length > 4e6) { ma = ma.join('').split(/(?<=\n)/); mb = mb.join('').split(/(?<=\n)/); mid = ma.length * mb.length > 4e6 ? [[-1, ma.join('')], [1, mb.join('')]] : lcs(ma, mb); }
    else mid = lcs(ma, mb);
    var o = [[0, a.slice(0, p).join('')]].concat(mid, [[0, q ? a.slice(a.length - q).join('') : '']]), r = [];
    o.forEach(function (z) { if (!z[1]) return; var l = r[r.length - 1]; if (l && l[0] === z[0]) l[1] += z[1]; else r.push(z.slice()); });
    return r;
  }
  function diffHtml(was, now) {
    return diffParts(was, now).map(function (z, i, all) {
      var t = z[1]; if (z[0] < 0) return '<del>' + esc(t) + '</del>'; if (z[0] > 0) return '<ins>' + esc(t) + '</ins>';
      if (t.length > 160) { var h = i ? t.slice(0, 60) : '', e = i < all.length - 1 ? t.slice(-60) : ''; return esc(h) + '<span class="cutx">（中間 ' + (t.length - h.length - e.length) + ' 字未變動）</span>' + esc(e); }
      return esc(t);
    }).join('');
  }
  function diff(id, k) {
    var it = S.byId[id]; if (!it) return;
    api('diff', { id: id }).then(function (r) {
      var ks = Object.keys(r.d || {}).filter(function (x) { return !k || x === k; }).sort(function (a, b) { return r.d[a].at < r.d[b].at ? 1 : -1; });
      if (!ks.length) return toast('沒有可對照的舊文字（只保留 30 日，暫停顯示的段落不提供）');
      modal('看改了什麼', '<p class="muted small">' + esc(it.name) + '</p><p class="dleg"><del>刪去的字</del><ins>新增的字</ins></p>' + ks.map(function (x) { var d = r.d[x]; return '<section class="dsec"><h3>' + esc(F[x] || d.l) + '<span class="fdate">' + esc(d.at) + '</span></h3><div class="dbody">' + (d.was ? diffHtml(d.was, d.now) : '<span class="muted small">原本沒有內容</span>\n<ins>' + esc(d.now) + '</ins>') + '</div></section>'; }).join('') + '<div class="actions"><button type="button" class="btn" data-close>關閉</button></div>'); ui('diff');
    }).catch(function (e) { toast(errText(e)); });
  }

  window.DIM.more._x = X;
  return (window.DIM.more._e = { board: board, diff: diff, diffParts: diffParts, openCompare: openCompare, printPatient: printPatient, preCheck: preCheck, viewChanges: viewChanges, viewMiss: viewMiss });
};
