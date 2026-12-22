// 社群成效（2026-12-22 彥彬「仔細檢查流程有沒有什麼漏掉跟可以優化的地方」）
// 每天把 IG、Threads、FB 粉專最近 14 天每則貼文的成效記進試算表「社群成效」分頁，給每日劇本迭代和 YouTube 一起比較。只讀取，不發文。
// ytUploadNow 每 15 分鐘呼叫 ssSync_()：每次只做一個平台（避免超過執行時間），每個平台一天一次。失敗的當天最多試 3 次，原因寫在狀態列。
// TikTok 的上傳權限讀不到成效，由每日排程從 Windsor 抄進「TikTok成效」分頁（B2 更新時間），這裡只檢查有沒有更新。
// 版面：第 1 列標題與版本；第 2～5 列各平台狀態；第 7 列欄名；第 8 列起是資料，新的一批插在最上面。
const SS_SHEET_ = '社群成效';
const SS_VER_ = '版本 v2 · 2026-12-23';
const SS_TK_SHEET_ = 'TikTok成效';
const SS_FIRST_ROW_ = 8;
const SS_COLS_ = ['紀錄時間', '平台', '系列', '集數', '發布時間', '觀看', '讚', '留言', '分享', '收藏', '平均觀看秒數', '觸及', '內容開頭', '貼文ID'];
const SS_DAYS_ = 14;
const SS_KEEP_ROWS_ = 3000;   // 約兩個月，超過的從最舊的刪
const SS_RUN_MS_ = 100000;    // 一次最多跑多久，沒查完的貼文留空並寫在狀態
const SS_PLATS_ = [
  { key: 'ig', name: 'IG', row: 2, load: () => ssIg_() },
  { key: 'fb', name: 'FB', row: 4, load: () => ssFb_() },
  { key: 'th', name: 'Threads', row: 3, load: () => ssTh_() },   // 排最後：影片串文沒有標籤，要用前兩個平台的開頭句對集數
];

function ssSheet_() {
  const ss = ss_();
  let sh = ss.getSheetByName(SS_SHEET_);
  if (!sh) {
    sh = ss.insertSheet(SS_SHEET_);
    sh.getRange(1, 1).setValue('社群成效（每天自動記錄，最新一批在最上面）');
    sh.getRange(2, 1, 4, 2).setValues([['IG', '還沒跑過'], ['Threads', '還沒跑過'], ['FB', '還沒跑過'], ['TikTok', '還沒跑過']]);
    sh.getRange(SS_FIRST_ROW_ - 1, 1, 1, SS_COLS_.length).setValues([SS_COLS_]);
    sh.setFrozenRows(SS_FIRST_ROW_ - 1);
  }
  return sh;
}

function ssDate_(t) { return Utilities.formatDate(new Date(t), 'Asia/Taipei', 'yyyy-MM-dd HH:mm'); }
function ssErr_(e) { return String((e && e.message) || e).slice(0, 140); }

// insights 回傳的 [{name, values:[{value}]}] 或 total_value 轉成 {name: 數字}
function ssMetrics_(j) {
  const o = {};
  ((j && j.data) || []).forEach(d => {
    const v = d.total_value ? d.total_value.value : d.values && d.values.length ? d.values[d.values.length - 1].value : null;
    if (typeof v === 'number') o[d.name] = v;
  });
  return o;
}

// 依序試幾組指標，記住第一組能用的；全部不行就回 null，原因放 st.note
function ssInsights_(st, call) {
  while (st.i < st.sets.length) {
    try { return ssMetrics_(call(st.sets[st.i])); } catch (e) {
      st.note = ssErr_(e);
      if (st.ok || /次數到上限|連線失敗/.test(st.note)) return null;   // 已經成功過：這一則自己的問題，不換指標
      st.i++;
    }
  }
  return null;
}

// 最近 14 天的貼文，逐則查成效。list：貼文；one：一則 → 一列（不含紀錄時間與平台）
function ssEach_(list, one) {
  const since = Date.now() - SS_DAYS_ * 86400000, start = Date.now();
  let skipped = 0;
  const rows = [];
  list.filter(x => x.at >= since).forEach(x => {
    if (Date.now() - start > SS_RUN_MS_) { skipped++; return; }
    const r = one(x);
    rows.push({ at: x.at, text: String(x.text || ''), id: x.id, views: r.views, likes: r.likes, comments: r.comments, shares: r.shares, saves: r.saves, avg: r.avg, reach: r.reach });
  });
  return { rows: rows, skipped: skipped };
}

function ssIg_() {
  if (!SOC.ig.ok()) throw new Error('IG 金鑰沒有設定');
  const list = (igCall_('get', prop_('IG_USER') + '/media', { fields: 'id,caption,timestamp,like_count,comments_count', limit: 50 }).data || [])
    .map(x => ({ id: x.id, text: x.caption, at: Date.parse(x.timestamp), likes: x.like_count, comments: x.comments_count }));
  const st = { i: 0, sets: ['views,reach,saved,shares,ig_reels_avg_watch_time', 'views,reach,saved,shares', 'reach,saved'] };
  const out = ssEach_(list, x => {
    const m = ssInsights_(st, s => { const j = igCall_('get', x.id + '/insights', { metric: s }); st.ok = true; return j; }) || {};
    return { views: m.views, likes: x.likes, comments: x.comments, shares: m.shares, saves: m.saved, reach: m.reach,
      avg: m.ig_reels_avg_watch_time === undefined ? undefined : Math.round(m.ig_reels_avg_watch_time / 100) / 10 };   // 毫秒
  });
  out.note = st.note;
  // 查得到的貼文全都在 14 天內：可能是帳號新、也可能是舊貼文讀不到，寫明範圍
  if (list.length && list.every(x => x.at >= Date.now() - SS_DAYS_ * 86400000)) out.range = '這個帳號只查得到 ' + list.length + ' 則，最早 ' + ssDate_(Math.min.apply(null, list.map(x => x.at)));
  return out;
}

function ssTh_() {
  if (!SOC.th.ok()) throw new Error('Threads 金鑰沒有設定');
  const list = (thCall_('get', 'me/threads', { fields: 'id,text,timestamp,media_type', limit: 100 }).data || [])
    .filter(x => x.media_type !== 'REPOST_FACADE')   // 轉發別人的，沒有成效
    .map(x => ({ id: x.id, text: x.text, at: Date.parse(x.timestamp) }));
  const st = { i: 0, sets: ['views,likes,replies,reposts,quotes,shares', 'views,likes,replies'] };
  const out = ssEach_(list, x => {
    const m = ssInsights_(st, s => { const j = thCall_('get', x.id + '/insights', { metric: s }); st.ok = true; return j; }) || {};
    const share = [m.reposts, m.quotes, m.shares].filter(v => v !== undefined);
    return { views: m.views, likes: m.likes, comments: m.replies, shares: share.length ? share.reduce((a, b) => a + b, 0) : undefined };
  });
  out.note = st.note;
  return out;
}

function ssFb_() {
  if (!SOC.fb.ok()) throw new Error('FB 金鑰沒有設定');
  const seen = {}, list = [];
  const fails = [];
  ['video_reels', 'videos'].forEach(edge => {
    let d = null, err = '';
    ['id,description,created_time,likes.limit(0).summary(true),comments.limit(0).summary(true)', 'id,description,created_time'].some(f => {
      try { d = fbCall_('get', prop_('FB_PAGE') + '/' + edge, { fields: f, limit: 40 }).data || []; return true; } catch (e) { err = ssErr_(e); return false; }
    });
    if (!d) { fails.push(edge + '：' + err); return; }
    const sum = x => x && x.summary ? x.summary.total_count : undefined;
    d.forEach(x => { if (!seen[x.id]) { seen[x.id] = true; list.push({ id: x.id, text: x.description, at: Date.parse(x.created_time), likes: sum(x.likes), comments: sum(x.comments) }); } });
  });
  if (fails.length === 2) throw new Error(fails.join('；'));
  // 不帶 metric 會回預設的一組；帶到停用的指標會整個失敗
  const st = { i: 0, sets: [''] };
  const out = ssEach_(list, x => {
    const m = ssInsights_(st, () => { const j = fbCall_('get', x.id + '/video_insights', {}); st.ok = true; return j; }) || {};
    const pick = names => { const n = names.find(k => m[k] !== undefined); return n ? m[n] : undefined; };
    const ms = m.post_video_avg_time_watched;
    return { views: pick(['blue_reels_play_count', 'fb_reels_total_plays', 'total_video_views']), likes: x.likes, comments: x.comments,
      reach: pick(['post_impressions_unique', 'post_total_media_view_unique', 'total_video_impressions_unique']), avg: ms === undefined ? undefined : Math.round(ms / 100) / 10 };
  });
  out.note = st.note || fails[0];
  return out;
}

// 系列看標籤；集數先看文字裡的 EPxx，沒有就用 YouTube 同系列同一天上架的那集對
function ssEpMap_() {
  const sh = ss_().getSheetByName(CHAN_LOG_SHEET), map = {};
  if (!sh || sh.getLastRow() < 2) return map;
  const n = Math.min(400, sh.getLastRow() - 1);
  sh.getRange(sh.getLastRow() - n + 1, 3, n, 2).getDisplayValues().forEach(r => {
    const ep = (/EP\d{2,3}/.exec(r[0]) || [])[0], day = (/^\d{4}-\d\d-\d\d/.exec(r[1]) || [])[0];
    if (ep && day) map[ssSeries_(r[0]) + '|' + day] = ep;
  });
  return map;
}
// 貼文開頭第一句（到第一個？或。為止，去掉空白），同一集在各平台都一樣
function ssKey_(t) {
  const s = String(t || '').trim().split('\n')[0].replace(/\s+/g, ''), m = /^.{4,38}?[？?。]/.exec(s);
  return m ? m[0].replace(/[？?。]$/, '') : '';
}
// 開頭句 → [系列, 集數]：先收表上之前記過的（真誠同行靠這個），再用與神對話計畫表的說明蓋過去
function ssKeyMap_(sh) {
  const map = {}, n = Math.min(600, sh.getLastRow() - SS_FIRST_ROW_ + 1);
  if (n > 0) sh.getRange(SS_FIRST_ROW_, 3, n, 11).getDisplayValues().forEach(r => {
    const k = ssKey_(r[10]);
    if (k && r[0] && r[1] && !map[k]) map[k] = [r[0], r[1]];
  });
  try {
    const d = titlePlans_().desc;
    Object.keys(d).forEach(ep => String(d[ep]).split('\n').slice(0, 5).forEach(l => { if (/[？?]$/.test(l.trim())) { const k = ssKey_(l); if (k) map[k] = ['與神對話', ep]; } }));
  } catch (e) { console.error('社群成效讀計畫表失敗：' + e); }
  return map;
}
function ssSeries_(t) { return /真誠同行|外星人/.test(t) ? '真誠同行' : /與神對話/.test(t) ? '與神對話' : ''; }

function ssSync_() {
  try { ssIgDiagOnce_(); } catch (e) { console.error('IG 查原因失敗：' + e); }
  const now = Date.now(), day = ssDate_(now).slice(0, 10);
  let done = {};
  try { done = JSON.parse(prop_('SS_DONE') || '{}'); } catch (e) { done = {}; }
  if (done.day !== day || done.ver !== SS_VER_) done = { day: day, ver: SS_VER_ };
  const p = SS_PLATS_.find(x => done[x.key] !== 'ok' && (Number(done[x.key]) || 0) < 3);
  if (!p) return '今天都記過了';
  const sh = ssSheet_();
  sh.getRange(1, 5).setValue(SS_VER_);
  sh.getRange(5, 1, 1, 2).setValues([['TikTok', ssTkStatus_(now)]]);
  let r;
  try { r = p.load(); } catch (e) {
    done[p.key] = (Number(done[p.key]) || 0) + 1;
    setProp_('SS_DONE', JSON.stringify(done));
    sh.getRange(p.row, 1, 1, 2).setValues([[p.name, '⚠️ 讀不到（' + ssDate_(now) + '，今天第 ' + done[p.key] + ' 次）：' + ssErr_(e)]]);
    return p.name + ' 失敗';
  }
  const eps = ssEpMap_(), keys = ssKeyMap_(sh), blank = v => v === undefined || v === null ? '' : v;
  // 沒有文字也沒有觀看的是系統產生的空貼文，不記
  const rows = r.rows.filter(x => x.text.trim() || x.views).sort((a, b) => b.at - a.at).map(x => {
    const at = ssDate_(x.at), hit = keys[ssKey_(x.text)] || [], series = ssSeries_(x.text) || hit[0] || '';
    const ep = (/EP\d{2,3}/.exec(x.text) || [])[0] || (hit[0] === series && hit[1]) || (series && eps[series + '|' + at.slice(0, 10)]) || '';
    return [ssDate_(now), p.name, series, ep, at, blank(x.views), blank(x.likes), blank(x.comments), blank(x.shares), blank(x.saves), blank(x.avg), blank(x.reach),
      "'" + x.text.replace(/\s+/g, ' ').slice(0, 40), "'" + x.id];
  });
  if (rows.length) {
    sh.insertRowsBefore(SS_FIRST_ROW_, rows.length);
    sh.getRange(SS_FIRST_ROW_, 1, rows.length, SS_COLS_.length).setValues(rows);
    const extra = sh.getLastRow() - SS_FIRST_ROW_ + 1 - SS_KEEP_ROWS_;
    if (extra > 0) sh.deleteRows(SS_FIRST_ROW_ + SS_KEEP_ROWS_, extra);
  }
  const noView = rows.filter(x => x[5] === '').length;
  const bad = noView || r.skipped || !rows.length;
  sh.getRange(p.row, 1, 1, 2).setValues([[p.name, (bad ? '⚠️ ' : '正常：') + '已記錄 ' + rows.length + ' 則（' + ssDate_(now) + '）' +
    (noView ? '；' + noView + ' 則沒有觀看數' + (r.note ? '，原因：' + r.note : '') : '') + (r.skipped ? '；時間不夠，' + r.skipped + ' 則沒查' : '') + (r.range ? '；' + r.range : '')]]);
  done[p.key] = 'ok';
  setProp_('SS_DONE', JSON.stringify(done));
  return p.name + ' ' + rows.length + ' 則';
}

function ssTkStatus_(now) {
  const sh = ss_().getSheetByName(SS_TK_SHEET_);
  if (!sh) return '⚠️ 還沒有「' + SS_TK_SHEET_ + '」分頁';
  const at = String(sh.getRange(2, 2).getDisplayValue() || '');
  return (at.slice(0, 10) >= ssDate_(now - 86400000).slice(0, 10) ? '正常：' : '⚠️ 超過一天沒更新：') + '見「' + SS_TK_SHEET_ + '」分頁，更新於 ' + (at || '沒有時間');
}

// 2026-12-23 一次性查原因：IG 14 天內只讀到 12/19 後的 6 則，但發佈紀錄 12/14～12/19 都寫成功。只讀取，結果寫進「社群發佈紀錄」。
const SS_IGDIAG_TAG_ = 'ig-diag-2026-12-23a';
function ssIgDiagOnce_() {
  if (prop_('SS_IGDIAG') === SS_IGDIAG_TAG_ || !SOC.ig.ok()) return;
  setProp_('SS_IGDIAG', SS_IGDIAG_TAG_);
  const out = (k, f) => { let v; try { v = f(); } catch (e) { v = '讀不到：' + ssErr_(e); } socSheetLog_('ig', 'IG 查原因：' + k, 0, v); };
  const u = prop_('IG_USER');
  out('目前帳號', () => { const j = igCall_('get', u, { fields: 'username,media_count' }); return '@' + j.username + '，共 ' + j.media_count + ' 則；設定於 ' + ssDate_(Number(prop_('IG_TOKEN_AT')) || 0) + '；連線 ' + prop_('IG_API'); });
  out('貼文日期', () => {
    let after = '', all = [];
    for (let i = 0; i < 4; i++) {
      const j = igCall_('get', u + '/media', Object.assign({ fields: 'timestamp,media_product_type', limit: 50 }, after ? { after: after } : {}));
      all = all.concat(j.data || []);
      after = j.paging && j.paging.next && j.paging.cursors ? j.paging.cursors.after : '';
      if (!after) break;
    }
    return '列表 ' + all.length + ' 則：' + all.slice(0, 22).map(x => ssDate_(x.timestamp).slice(5) + (x.media_product_type === 'REELS' ? 'R' : '')).join('、');
  });
  out('粉專綁定的 IG', () => { const j = fbCall_('get', prop_('FB_PAGE'), { fields: 'name,instagram_business_account{username,media_count},connected_instagram_account{username}' }); return j.name + '｜' + JSON.stringify([j.instagram_business_account, j.connected_instagram_account].map(x => x && [x.username, x.media_count])); });
}

// 手動執行用（編輯器下拉選單）：接著做今天還沒記的平台
function syncSocialStats() { return ssSync_(); }
