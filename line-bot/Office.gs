// 小乖主頁「🏢 系統辦公室」的開會回報（2026-12-15 使用者指示「開會回報要回報各部門的進度，並且集中開會」）。
// 每個部門只讀現有的資料（試算表、指令碼屬性、雲端硬碟、GitHub），讀不到就寫「未提供」，不捏造數字。
// 每個部門各自 try/catch：一個部門出錯不影響其他部門。
// 回傳：{ ok, at, depts: [{ k, n, lines: [..], warn }] }

function officeReport_() {
  // 2026-12-15 手機上出現 Load failed：結果快取 5 分鐘，並記錄每個部門花的時間（執行紀錄看得到）
  const cache = CacheService.getScriptCache();
  const hit = cache.get('officeReport');
  if (hit) { try { return JSON.parse(hit); } catch (e) {} }
  const t0 = Date.now();
  const depts = [];
  const add = (k, n, fn) => {
    let lines = [], warn = false;
    const t1 = Date.now();
    try {
      const r = fn() || {};
      lines = (r.lines || []).filter(Boolean).map(s => String(s).replace(/\s+/g, ' ').trim()).filter(Boolean);
      warn = !!r.warn;
    } catch (e) {
      console.error('開會回報（' + n + '）讀取失敗：' + e);
      lines = ['未提供（讀取失敗：' + String(e && e.message || e).slice(0, 40) + '）'];
      warn = true;
    }
    console.log('開會回報（' + n + '）' + (Date.now() - t1) + ' ms');
    if (!lines.length) lines = ['未提供'];
    depts.push({ k: k, n: n, lines: lines.slice(0, 3), warn: warn });
  };

  const today = Utilities.formatDate(new Date(), TZ, 'yyyy-MM-dd');

  // 行程部：今天與接下來的行程、提醒、待辦
  add('sched', '行程部', () => {
    const d = readAll_();
    const del = d.deleted || {};
    const live = a => (a || []).filter(x => x && !del[x.id]);
    const ev = live(d.events).filter(e => String(e.date || '') >= today && !e.done)
      .sort((a, b) => (String(a.date) + String(a.time || '')).localeCompare(String(b.date) + String(b.time || '')));
    const evToday = ev.filter(e => e.date === today);
    const rm = live(d.reminders).filter(r => !r.fired);
    const td = live(d.todos).filter(t => !t.done);
    const next = ev[0];
    return { lines: [
      '今天行程 ' + evToday.length + ' 個｜接下來 ' + ev.length + ' 個',
      next ? '下一個：' + (next.date === today ? '今天' : String(next.date).slice(5).replace('-', '/')) + ' ' + (next.time || '') + ' ' + (next.title || '') : '接下來沒有行程',
      '提醒 ' + rm.length + ' 個｜待辦 ' + td.length + ' 件',
    ] };
  });

  // 交易部：持倉數（紙上模式不查 IG）
  add('trade', '交易部', () => {
    const paper = typeof tradeMode_ === 'function' && tradeMode_() === 'paper';
    const virt = typeof tradeVirtOpen_ === 'function' ? tradeVirtOpen_() : [];
    return { lines: [(paper ? '紙上模式' : '模擬／真實帳戶') + '｜虛擬持倉 ' + virt.length + ' 筆', 'IG 持倉請點交易部查看'] };
  });

  // 與神對話：最新一次每日迭代摘要
  add('shen', '與神對話', () => {
    const sh = ss_().getSheetByName(SHEN_DAILY_SHEET);
    if (!sh || sh.getLastRow() < 2) return { lines: ['還沒有每日迭代紀錄'] };
    const r = sh.getRange(sh.getLastRow(), 1, 1, 4).getValues()[0];
    const date = r[0] instanceof Date ? Utilities.formatDate(r[0], TZ, 'yyyy-MM-dd') : String(r[0]).slice(0, 10);
    const body = String(r[1] || '').split('\n').map(s => s.replace(/^[\s・\-•\d.、①-⑨【】]+/, '').trim()).filter(s => s && !/^https?:/.test(s));
    return { lines: [
      '最新迭代：' + (date === today ? '今天' : date.slice(5).replace('-', '/')) + (String(r[3] || '').trim() ? '（已推送）' : '（待推送）'),
      body[0] ? body[0].slice(0, 40) : '',
    ], warn: date !== today };
  });

  // 真誠同行：待上傳與已上架
  add('zhen', '真誠同行', () => ({ lines: typeof zhenchenStatus_ === 'function' ? zhenchenStatus_().map(s => s.slice(0, 50)) : [] }));

  // 社群行銷：Threads 海巡＋小乖自己的串文
  add('social', '社群行銷', () => {
    const tp = typeof threadsPatrolStatus_ === 'function' ? threadsPatrolStatus_() : { items: [] };
    const own = typeof thDailyStatusLines_ === 'function' ? thDailyStatusLines_() : [];
    const lines = (tp.items || []).concat(own).map(s => s.slice(0, 60));
    return { lines: lines, warn: lines.some(s => /未批准\s*[1-9]|限流：(?!無|未記錄|否)/.test(s)) };
  });

  // YT 頻道部：今天 9:15 的頻道數據
  add('yt', 'YT 頻道部', () => {
    const cm = JSON.parse(prop_('CHAN_DAILY_MSG') || 'null');
    if (!cm || cm.d !== today || !cm.st) return { lines: ['今天的頻道數據還沒更新' + (cm && cm.d ? '（最近 ' + String(cm.d).slice(5).replace('-', '/') + '）' : '')], warn: true };
    return { lines: ['訂閱 ' + cm.st.subs + '｜平均觀看 ' + cm.st.avg + '｜留存 ' + cm.st.pct] };
  });

  // 剪輯室：雲端硬碟「全平台自動上傳」各系列待上傳的影片
  add('clip', '剪輯室', () => {
    const root = ytFolder_();
    const it = root.getFolders();
    const parts = [];
    while (it.hasNext()) {
      const f = it.next();
      let n = 0; const fi = f.getFiles();
      while (fi.hasNext()) { if (/\.(mp4|mov)$/i.test(fi.next().getName())) n++; }
      parts.push(f.getName() + ' ' + n + ' 支');
    }
    return { lines: [parts.length ? '待上傳：' + parts.join('｜') : '沒有待上傳的資料夾'] };
  });

  // 技術部：最近 24 小時 GAS 更動、主頁版本
  add('tech', '技術部', () => {
    const ch = typeof gasRecentChanges_ === 'function' ? gasRecentChanges_() : null;
    return { lines: [
      ch === null ? 'GAS 更動：未提供' : 'GAS 最近 24 小時更動 ' + ch.length + ' 次',
      ch && ch.length ? '最近：' + ch[ch.length - 1].slice(0, 34) : '',
    ] };
  });

  const out = { ok: true, at: Utilities.formatDate(new Date(), TZ, 'yyyy-MM-dd HH:mm'), depts: depts };
  console.log('開會回報共 ' + (Date.now() - t0) + ' ms');
  try { cache.put('officeReport', JSON.stringify(out), 300); } catch (e) {}
  return out;
}
