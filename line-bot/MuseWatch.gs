/* ============ 小莫交接：每 5 分鐘檢查「回報」資料夾，有新回報就通知彥彬 ============ */
// 小莫（原 Muse）把回報存進雲端硬碟「Muse交接（任務單與回報）／回報」後，小乖每 5 分鐘看一次，
// 發現新檔案就用 LINE 與 Telegram 通知彥彬。驗收仍要在對話裡由 Claude 做（GAS 不做判斷）。
// 第一次安裝時只記下「現在」，不會把舊回報全部通知一遍。
const MUSE_REPORT_FOLDER_NAME_ = '回報';

function museWatchInstall() {
  ScriptApp.getProjectTriggers().filter(t => t.getHandlerFunction() === 'museWatch').forEach(t => ScriptApp.deleteTrigger(t));
  ScriptApp.newTrigger('museWatch').timeBased().everyMinutes(5).create();
  if (!prop_('MUSE_REPORT_SEEN')) setProp_('MUSE_REPORT_SEEN', String(Date.now()));
  console.log('小莫回報監看已安裝（每 5 分鐘）');
  return '小莫回報監看已安裝（每 5 分鐘）';
}

// 9:30 的每日回報會順便確認這個監看還在（沒有就自動裝），不用手動裝也能慢慢回復
function museEnsureTrigger_() {
  if (ScriptApp.getProjectTriggers().some(t => t.getHandlerFunction() === 'museWatch')) return;
  museWatchInstall();
}

// 2027-01-01 一次性更正：解心結 EP01 的 TikTok、小紅書其實都已公開（TikTok 由 Windsor 查到，小紅書由彥彬確認），
// 之前被「已排定：否」誤記成失敗。以最新結論補記「已公開」，之後的 22:00 與 9:30 圖卡就會顯示正確。只跑一次。
function socFixEp01Once_() {
  if (prop_('SOC_FIX_EP01_V1') === 'done') return;
  socLog_('tk', '解心結 EP01', 'ok', '已公開');
  socLog_('xhs', '解心結 EP01', 'ok', '已公開');
  setProp_('SOC_FIX_EP01_V1', 'done');
}

function museWatch_body() {
  try { socFixEp01Once_(); } catch (e) { console.error('解心結 EP01 紀錄更正失敗：' + e); }
  try { lineQuotaCache_(); usageSyncLineQuota_(); } catch (e) { console.error('LINE 用量同步失敗：' + e); }   // 2026-12-22 每 5 分鐘順便寫一次官方額度（每小時實際寫入一次）
  // 2026-12-22 彥彬指示「放單後多久沒接就提醒」：先查有沒有放了太久沒回報的任務單（只提醒一次）
  try { schedPart_('museWatch', '寫用量分頁', () => schedSync_()); } catch (e) { console.error('排程用量同步失敗：' + e); }
  // 2026-12-22 未接單檢查改每 15 分鐘（新回報仍每 5 分鐘看）
  if (Date.now() - Number(prop_('MUSE_STALE_AT') || 0) >= 15 * 60000) { setProp_('MUSE_STALE_AT', String(Date.now())); try { schedPart_('museWatch', '未接單檢查', () => museStaleCheck_()); } catch (e) { console.error('小莫未接單檢查失敗：' + e); } }
  // 2026-12-22 節流：掃描回報資料夾每 15 分鐘一次（小莫回報最多晚 15 分鐘被看到，不會漏）。2026-12-23：還沒到時間就不碰雲端硬碟
  if (!throttleDue_('museRepScan', 15 * 60000)) return 'scan_skipped';
  const seen = Number(prop_('MUSE_REPORT_SEEN') || 0);
  const repId = smFolderId_(MUSE_REPORT_FOLDER_NAME_, MUSE_HANDOFF_FOLDER_ID_);
  if (!repId) { console.error('找不到小莫的「回報」資料夾'); return 'no_folder'; }
  // 2027-01-01 漏看修正：小莫原地更新檔案時，雲端修改時間可能保留他本機的舊時間，用 modifiedTime 比對會漏掉。
  // 改成列出整個資料夾（一次查詢），和「檔案內容雜湊」比對，狀態記在「小莫回報狀態」分頁。第一次沒有狀態時，沿用舊的修改時間規則。
  const listed = schedPart_('museWatch', '找新回報', () => pdlKids_([repId], "mimeType != 'application/vnd.google-apps.folder'", 'id,name,md5Checksum,modifiedTime'));
  const state = museStateLoad_();
  const changed = listed.filter(x => state ? museStateSig_(x) !== state[x.id] : Date.parse(x.modifiedTime) > seen);
  museStateSave_(listed);
  const newOnes = changed.map(x => DriveApp.getFileById(x.id));
  try { museTrackSync_(listed, Date.now()); } catch (e) { console.error('小莫任務追蹤失敗：' + e); }
  try { socLogSheetSync_(); } catch (e) { console.error('發布紀錄寫入失敗：' + e); }
  try { museXhsBackfillOnce(); } catch (e) { console.error('小紅書補登失敗：' + e); }
  if (!newOnes.length) return 'nothing_new';
  try { socXhsFromMuse_(newOnes); } catch (e) { console.error('小紅書狀態讀取失敗：' + e); }
  newOnes.sort((a, b) => a.getLastUpdated() - b.getLastUpdated());
  const latest = newOnes[newOnes.length - 1].getLastUpdated().getTime();
  // 2026-12-20 彥彬確認：同一則回報只推一次。以「檔名＋內容雜湊」去重，內容沒變就不重推。
  const pushed = museSentKeys_();
  const fresh = newOnes.filter(f => pushed.indexOf(museKey_(f)) < 0);
  if (!fresh.length) { setProp_('MUSE_REPORT_SEEN', String(latest)); return 'duplicate_skipped'; }
  newOnes.length = 0; fresh.forEach(f => newOnes.push(f));
  // 2026-12-20 彥彬指示「回報訊息太頻繁」：不再即時推 LINE／Telegram，只記錄；內容整理在小乖主頁「小莫回報」與每日回報
  setProp_('MUSE_REPORT_SEEN', String(latest));
  museRememberKeys_(newOnes.map(museKey_));
  return 'recorded';
}

// 回報檔的「內容簽章」：雜湊優先，Google 文件沒有雜湊時用修改時間
const MUSE_STATE_SHEET_ = '小莫回報狀態';
function museStateSig_(f) { return f.md5Checksum || ('t' + f.modifiedTime); }
// 讀出上次記下的 檔案ID→簽章；還沒記過（第一次）回傳 null
function museStateLoad_() {
  if (prop_('MUSE_STATE_SEEDED') !== 'v1') return null;
  const sh = ss_().getSheetByName(MUSE_STATE_SHEET_);
  if (!sh || sh.getLastRow() < 1) return null;
  const m = {};
  sh.getRange(1, 1, sh.getLastRow(), 2).getValues().forEach(r => { if (r[0]) m[String(r[0])] = String(r[1]); });
  return m;
}
// 把整個資料夾目前的簽章寫回分頁（資料夾約幾百個檔，一次寫入）
function museStateSave_(listed) {
  const book = ss_();
  const sh = book.getSheetByName(MUSE_STATE_SHEET_) || book.insertSheet(MUSE_STATE_SHEET_);
  sh.clearContents();
  if (listed.length) sh.getRange(1, 1, listed.length, 2).setValues(listed.map(x => [x.id, museStateSig_(x)]));
  setProp_('MUSE_STATE_SEEDED', 'v1');
}

// 2026-12-20 小莫回報格式：先給整體整理的重點（各件摘要合併去重，最多 6 行）；不附 Google 文件連結，改指向小乖主頁「📥 小莫回報」
const MUSE_LINK_MAX_FILES_ = 5;
function museLinkMsg_(items, total) {
  const seen = {};
  const summary = [];
  items.forEach(f => f.lines.slice(0, 2).forEach(s => {
    if (!seen[s] && summary.length < 6) { seen[s] = true; summary.push('・' + s); }
  }));
  const head = '📥 小莫交來新回報（' + total + ' 件）';
  const body = summary.length ? summary.join('\n') : '（各件沒有可摘要的文字）';
  const names = items.map(f => '・' + f.name).join('\n');
  const more = total > items.length ? '\n（另有 ' + (total - items.length) + ' 件）' : '';
  return head + '\n\n' + body + '\n\n📄 檔案：\n' + names + more + '\n\n完整內容請到小乖主頁「📥 小莫回報」看：\n' + TALK_PAGE + '\n\n需要驗收時，把檔名告訴小乖。';
}

// 2026-12-20 去重用：記下已推送的「檔名|內容雜湊」，只留最近 80 筆（指令碼屬性上限約 9KB）
function museKey_(f) {
  let h = '';
  try { h = f.getMd5Checksum(); } catch (e) { h = 't' + f.getLastUpdated().getTime(); } // Google 文件等沒有雜湊時退回更新時間
  return f.getName() + '|' + h;
}
function museSentKeys_() {
  try { const a = JSON.parse(prop_('MUSE_REPORT_SENT') || '[]'); return Array.isArray(a) ? a : []; } catch (e) { return []; }
}
function museRememberKeys_(keys) {
  const all = museSentKeys_().concat(keys);
  const uniq = all.filter((k, i) => all.indexOf(k) === i);
  setProp_('MUSE_REPORT_SENT', JSON.stringify(uniq.slice(-80)));
}

// 2026-12-20 回報摘要：取檔案裡「摘要／結論／重點／總結」標題底下的前幾行；沒有就取開頭幾行有字的內容。
// 最多 3 行、每行約 60 字；非文字檔（PDF、圖片等）只提示開檔看。細節仍留在檔案裡。
function museSummaryLines_(f) {
  const MAX_LINES = 3, MAX_CHARS = 60;
  const clip_ = s => s.length > MAX_CHARS ? s.slice(0, MAX_CHARS) + '…' : s;
  const clean_ = s => s.replace(/^[#>\-\*\s]+/, '').replace(/\*\*|__|`/g, '').trim();
  const usable_ = s => s && !/^[|`]/.test(s) && !/^[-=*_]{3,}$/.test(s);
  try {
    const mt = f.getMimeType() || '', name = f.getName();
    const isDoc = mt === 'application/vnd.google-apps.document';
    const isText = isDoc || /text|json/.test(mt) || /\.(md|txt|json|csv)$/i.test(name);
    if (!isText) return ['（非文字檔，請開檔看）'];
    const body = (isDoc ? f.getAs('text/plain') : f.getBlob()).getDataAsString('UTF-8').slice(0, 20000);
    const raw = body.split(/\r?\n/);
    let picked = [];
    const h = raw.findIndex(l => /^\s*#+\s*.*(摘要|結論|重點|總結|做了什麼)/.test(l));
    if (h >= 0) {
      for (let i = h + 1; i < raw.length && picked.length < MAX_LINES; i++) {
        if (/^\s*#+\s/.test(raw[i])) break;
        const s = clean_(raw[i]);
        if (usable_(s)) picked.push(clip_(s));
      }
    }
    if (!picked.length) {
      for (let i = 0; i < raw.length && picked.length < MAX_LINES; i++) {
        const s = clean_(raw[i]);
        if (usable_(s)) picked.push(clip_(s));
      }
    }
    return picked.length ? picked : ['（內容是空的，請開檔看）'];
  } catch (e) {
    console.error('小莫回報摘要失敗：' + e);
    return ['（無法讀取摘要，請開檔看）'];
  }
}

// 2026-12-19 小紅書狀態：小莫的回報若提到「小紅書」，依內容記進全平台回報圖卡
// 2026-12-20 修正：平台只看「檔名」（檔名含小紅書／TikTok 才算該平台的回報），不再看內文，
//   避免「PDF總整理_回報」這類整理檔因內文提到小紅書、失敗而被誤記成小紅書失敗。
//   成功＝內文有「已發布／發布成功／已存草稿」；失敗＝有明確「發布失敗／存草稿失敗／未成功」結論；其餘＝待小莫處理。
//   同一份回報若同時寫 TikTok 與小紅書（檔名兩者都有），兩個平台都記。
function socXhsFromMuse_(files, past) {
  files.forEach(f => {
    let body = '';
    try { body = f.getBlob().getDataAsString('UTF-8'); } catch (e) { body = ''; }
    const name = f.getName();
    const plats = [];
    if (name.indexOf('小紅書') >= 0) plats.push('xhs');
    if (/tiktok|tk/i.test(name)) plats.push('tk');
    // 2026-12-25：發布確認的檔名可能沒寫平台（「20261224-EP55發布確認_回報」），檔名有集數又寫發布或排定的，改看內文提到哪個平台
    const byBody = !plats.length && /EP\d+.*(?:發布|公開|排定)/i.test(name);
    if (byBody) { if (/小紅書/.test(body)) plats.push('xhs'); if (/tiktok/i.test(body)) plats.push('tk'); }
    if (!plats.length) return;   // 不是平台回報（例如 PDF 總整理、股市、海巡）就不記
    // 2026-12-22 起改成「排定公開」：回報格式「已排定（是／否）：是」，或「已存在」（之前就排好了）
    // 2027-01-01 修正：只有明確的失敗結論才算失敗；「已排定：否」「進行中」「未成功」等不算（小莫進行中的回報常這樣寫，之前被誤記成失敗）
    // 2027-01-02：「未排定」「已排定（是／否）：否」「未發布」「未成功」也算失敗；否則會因內文別處的「已發布」被記成 ok（EP63 21:48 誤記）
    const notDone = /已排定\s*（是[／\/]否）\s*[：:]\s*否|未排定|未發布|未成功|沒成功/.test(body);
    const fail = notDone || /發布失敗|存草稿失敗|排定失敗|結論[：:][^\n]*失敗/.test(body);
    const sched = /已排定\s*(?:（是[／/]否）)?\s*[：:]\s*是|已排定(?!\s*(?:（是|[：:]))|已存在/.test(body);
    const ok = !fail && (sched || /已發布|發布成功|已公開|已存草稿|存草稿成功/.test(body));
    const s = fail ? 'fail' : ok ? 'ok' : 'wait';
    if (s === 'wait' && (byBody || /封面|留言|檢查|截圖/.test(name))) return;   // 換封面、改留言這類回報沒寫發佈結果，不記
    // 2026-12-24：檔名沒有集數、也沒照回報格式寫結果的（例如搜集暫停、規則通知），不是發佈結果，不記
    const ep = (name.match(/EP\d+/i) || [''])[0].toUpperCase();
    if (!ep && !/已(?:存草稿|排定|發布)\s*(?:（是[／/]否）)?\s*[：:]\s*[是否]/.test(body)) return;
    // 內文寫了這集還沒到的公開時間，就是「已排定」；「已發布」可能是在講別集
    const at = s === 'ok' ? museSchedAt_(body, ep) : 0;
    const info = s === 'ok' ? (!at && /已發布|發布成功|已公開/.test(body) ? '已發布' : at || sched ? '已排定公開' : '已存草稿') : s === 'fail' ? '沒成功' : '等小莫回報';
    plats.forEach(p => socLog_(p, (ep ? (/真誠|外星人/.test(name) ? '真誠同行 ' : /神對話/.test(name) ? '與神對話 ' : '') + ep : name), s, info, at, past ? f.getLastUpdated().getTime() : 0));
  });
}

// 從小莫的回報找「排定／公開時間 2026-12-24 21:00」，回傳毫秒；只收還沒到的時間，寫到別集的那行不算，找不到回 0
function museSchedAt_(body, ep) {
  const now = Date.now();
  for (const l of String(body).split('\n')) {
    const eps = (l.match(/EP\d+/gi) || []).map(x => x.toUpperCase());
    if (eps.some(x => x !== ep)) continue;
    const m = l.match(/(?:排定|公開|定時|排程)[^\n]{0,20}?(20\d\d)-(\d\d)-(\d\d)\s*(\d\d:\d\d)/);
    const t = m ? Date.parse(m[1] + '-' + m[2] + '-' + m[3] + 'T' + m[4] + ':00+08:00') : 0;
    if (t > now) return t;
  }
  return 0;
}

// 2026-12-20 一次性補登：修正前已收到的小莫回報（例如 12/20 EP07 小紅書／TikTok）沒被記進狀態，這裡補登一次。
// 2026-12-25 再補一次：12/24 晚上 EP55 的發布確認檔名沒寫平台，沒被記到。只看 12/24 20:00 之後的回報檔，時間用檔案時間；用 prop 記住已跑過，不會重複。
function museXhsBackfillOnce() {
  if (prop_('MUSE_XHS_BACKFILL_20261220') === 'v2') return 'already_done';
  const it = DriveApp.getFolderById(MUSE_HANDOFF_FOLDER_ID_).getFoldersByName(MUSE_REPORT_FOLDER_NAME_);
  if (!it.hasNext()) return 'no_folder';
  const since = new Date('2026-12-24T20:00:00+08:00').getTime();
  const list = [];
  const fi = it.next().getFiles();
  while (fi.hasNext()) { const f = fi.next(); if (f.getLastUpdated().getTime() >= since) list.push(f); }
  socXhsFromMuse_(list, true);
  setProp_('MUSE_XHS_BACKFILL_20261220', 'v2');
  return 'backfilled_' + list.length;
}

// 2026-12-20 小乖主頁「📥 小莫回報」：回傳「回報」資料夾最新的內容，以及試算表「小莫每日PDF」的兩份每日 PDF 內容。只讀，不改檔案。
// 2026-12-25 改成和進度看板一樣分「進行中／已完成」：回 24 份，並附對應任務單的狀態（task：done＝檔名標【完成】等、open＝還沒標、空白＝找不到對應的單）
const MUSE_API_MAX_ = 24;
function museReportsApi_() {
  const NOT_DIR = "mimeType != 'application/vnd.google-apps.folder'";
  const repId = smFolderId_(MUSE_REPORT_FOLDER_NAME_, MUSE_HANDOFF_FOLDER_ID_);
  if (!repId) return { ok: false, error: '找不到小莫的「回報」資料夾' };
  const files = pdlKids_([repId], NOT_DIR, 'id,name,modifiedTime,webViewLink')
    .sort((a, b) => Date.parse(b.modifiedTime) - Date.parse(a.modifiedTime)).slice(0, MUSE_API_MAX_);
  let tasks = [];
  try {
    const tId = smFolderId_('任務單', MUSE_HANDOFF_FOLDER_ID_);
    if (tId) tasks = pdlKids_([tId], NOT_DIR, 'name').map(t => ({
      norm: museStaleNorm_(t.name), tok: museStaleToken_(t.name), done: /^【(完成|作廢|已過時)】/.test(t.name),
    }));
  } catch (e) { console.error('小莫任務單狀態讀取失敗：' + e); }
  const reports = files.map(f => {
    const norm = museStaleNorm_(f.name), tok = museStaleToken_(f.name);
    const hit = tasks.filter(t => t.norm === norm || (tok && t.tok === tok));
    return {
      name: f.name, at: museFmt_(new Date(f.modifiedTime)), text: museCachedText_(f), url: f.webViewLink || '',
      task: !hit.length ? '' : hit.every(t => t.done) ? 'done' : 'open',
    };
  });
  const daily = [];
  try {
    const sh = ss_().getSheetByName(SM_SHEET_);
    if (sh) {
      SM_KINDS_.forEach(k => {
        const name = String(sh.getRange(k.nameRow, k.nameCol).getValue() || '');
        const status = String(sh.getRange(k.statusRow, k.statusCol).getValue() || '');
        const rows = sh.getRange(SM_FIRST_ROW_, k.textCol, 400, 1).getValues().map(r => String(r[0] || '')).filter(Boolean);
        daily.push({ kind: k.name, name: name, status: status, text: rows.join('\n').slice(0, 20000) });
      });
    }
  } catch (e) { console.error('小莫每日PDF讀取失敗：' + e); }
  return { ok: true, at: museFmt_(new Date()), reports: reports, daily: daily };
}

function museFmt_(d) { return Utilities.formatDate(d, 'Asia/Taipei', 'yyyy/MM/dd HH:mm'); }

// 內文依「檔案＋修改時間」暫存 6 小時，沒改過的不用每次重讀雲端
function museCachedText_(f) {
  const cache = CacheService.getScriptCache(), k = 'museTxt_' + f.id + '_' + Date.parse(f.modifiedTime);
  const hit = cache.get(k);
  if (hit) return hit;
  let text;
  try { text = museFileText_(DriveApp.getFileById(f.id)); }
  catch (e) { console.error('小莫回報開檔失敗：' + e); return '（讀取失敗，請按「開啟原檔」看）'; }
  if (text.indexOf('（讀取失敗') !== 0) { try { cache.put(k, text, 21600); } catch (e) { console.error('小莫回報暫存失敗：' + e); } }
  return text;
}

function museFileText_(f) {
  const mt = f.getMimeType() || '', name = f.getName();
  const isDoc = mt === 'application/vnd.google-apps.document';
  const isText = isDoc || /text|json/.test(mt) || /\.(md|txt|json|csv)$/i.test(name);
  if (!isText) return '（非文字檔，請按「開啟原檔」看）';
  try {
    const body = (isDoc ? f.getAs('text/plain') : f.getBlob()).getDataAsString('UTF-8');
    const t = body.replace(/^\uFEFF/, '').trim();
    // 同一份回報會一直往下補新進度：太長時留開頭和最後面，不能只留開頭
    return (t.length > 12000 ? t.slice(0, 3000) + '\n\n（中間太長先省略，請按「開啟原檔」看）\n\n' + t.slice(-9000) : t) || '（內容是空的）';
  } catch (e) {
    console.error('小莫回報內容讀取失敗：' + e);
    return '（讀取失敗，請按「開啟原檔」看）';
  }
}

// 2026-12-22：任務單放進「任務單」超過 MUSE_STALE_MIN_ 分鐘、「回報」裡還沒有同名回報，就提醒彥彬一次（每張單只提醒一次）。
// 名稱比對：去掉【】前綴、「」與空白，去掉 .md 與 _回報／_收到／_卡點回報 後綴，再比對。
// 已完成（【完成】）、作廢（【作廢】）、已過時（【已過時】）的單不查；不是任務編號開頭（例如 00-說明）的檔也不查。
const MUSE_STALE_MIN_ = 60;
const MUSE_STALE_MAX_AGE_H_ = 48;   // 只查 48 小時內放的單，避免舊單一直提醒
// 小莫的長期任務（每 2 小時重複執行），回報檔名不會同名，不列入超時提醒；名稱以【長期】開頭的也不查
const MUSE_STALE_SKIP_TOKENS_ = ['20261221-XL-001'];
function museStaleNorm_(name) {
  return String(name).replace(/^【[^】]*】/, '').replace(/\.md$/i, '')
    .replace(/_(卡點)?(回報|驗收|收到)$/, '').replace(/[「」『』\s]/g, '');
}
// 任務編號：去掉【】前綴後，取「日期-編號」（例：20261222-008、20261222-XL-002）
function museStaleToken_(name) {
  const m = String(name).replace(/^【[^】]*】/, '').match(/^\d{8}-(?:[A-Za-z]+-)?\d+/);
  return m ? m[0] : '';
}
// 放單之後修改過的回報（最多看 30 個），內文有提到編號（或「任務 008」這種寫法）就算已接單
function museStaleMentioned_(repFiles, tok, createdMs) {
  let n = 0;
  for (let i = 0; i < repFiles.length && n < 30; i++) {
    const f = repFiles[i];
    if (f.getLastUpdated().getTime() < createdMs) continue;
    n++;
    try {
      const mt = f.getMimeType() || '';
      if (!/text|json/.test(mt) && !/\.(md|txt|json|csv)$/i.test(f.getName())) continue;
      const txt = f.getBlob().getDataAsString('UTF-8');
      const tail = tok.replace(/^\d{8}-/, '');   // 例：008、XL-002；小莫常寫成「任務 008」
      if (txt.indexOf(tok) >= 0 || txt.indexOf('任務 ' + tail) >= 0) return true;
    } catch (e) { /* 讀不到就略過 */ }
  }
  return false;
}
const MUSE_STALE_ALERT_ON_ = true;    // 2027-01-02 配對修好、以追蹤表判斷後打開（完成、暫停、已有回報不提醒）
function museStaleCheck_() {
  if (!MUSE_STALE_ALERT_ON_) return 'off';
  if (nightQuiet_()) return 'night';   // 深夜不提醒，早上 8 點後再判斷一次，還沒接才傳
  // 2026-12-23 省執行時間：先只查「48 小時內放的任務單」，沒有要追的就結束；要追的才去看回報。
  // 已經確認有回報的單記在 MUSE_STALE_DONE，下次不用再翻回報內文。
  const tId = smFolderId_('任務單', MUSE_HANDOFF_FOLDER_ID_), rId = smFolderId_(MUSE_REPORT_FOLDER_NAME_, MUSE_HANDOFF_FOLDER_ID_);
  if (!tId || !rId) return 'no_folder';
  const now = Date.now(), NOT_DIR = "mimeType != 'application/vnd.google-apps.folder'";
  const listOf = k => { try { const a = JSON.parse(prop_(k) || '[]'); return Array.isArray(a) ? a : []; } catch (e) { return []; } };
  const sent = listOf('MUSE_STALE_SENT'), done = listOf('MUSE_STALE_DONE');
  const track = museTrackStates_();   // 追蹤表的狀態：完成、暫停、已有回報的不提醒
  const wait = pdlKids_([tId], NOT_DIR + " and createdTime > '" + new Date(now - MUSE_STALE_MAX_AGE_H_ * 3600000).toISOString() + "'", 'id,name,createdTime').map(f => ({ id: f.id, name: f.name, at: Date.parse(f.createdTime) })).filter(f => {
    const n = f.name;
    if (/^【(完成|作廢|已過時)】/.test(n) || /^【長期】/.test(n) || !/^(【待執行】)?\d{8}/.test(n)) return false;
    const tr = track[n.replace(/\.md$/i, '')];
    if (tr && (tr.st === '完成' || tr.st === '暫停' || tr.rep)) return false;
    if (now - f.at < MUSE_STALE_MIN_ * 60000 || sent.indexOf(f.id) >= 0 || done.indexOf(f.id) >= 0) return false;
    return !(MUSE_STALE_SKIP_TOKENS_.indexOf(museStaleToken_(n)) >= 0 || /-XL-001/.test(n));   // 2026-12-22 例行搜集併入 9:30 每日回報，不逐次提醒
  });
  if (!wait.length) return 'all_picked_up';
  const reported = {};
  const reps = pdlKids_([rId], NOT_DIR, 'id,name,modifiedTime');
  reps.forEach(f => { reported[museStaleNorm_(f.name)] = true; });
  const oldest = Math.min.apply(null, wait.map(f => f.at));
  const repFiles = reps.filter(f => Date.parse(f.modifiedTime) >= oldest).map(f => DriveApp.getFileById(f.id));
  const late = [], got = [];
  wait.forEach(f => {
    const tok = museStaleToken_(f.name);
    // 小莫的回報檔名可能跟任務單不同，所以再看：放單後的回報裡，內文有沒有提到這張單的編號（例如 20261222-008）
    if (reported[museStaleNorm_(f.name)] || (tok && museStaleMentioned_(repFiles, tok, f.at))) { got.push(f.id); return; }
    late.push({ id: f.id, name: f.name, mins: Math.round((now - f.at) / 60000) });
  });
  if (got.length) setProp_('MUSE_STALE_DONE', JSON.stringify(done.concat(got).slice(-100)));
  if (!late.length) return 'all_picked_up';
  const lines = late.slice(0, 5).map(x => '・' + x.name.replace(/\.md$/i, '') + '（放了 ' + x.mins + ' 分鐘）').join('\n');
  const msg = '⏰ 小莫還沒回報這張任務單（超過 ' + MUSE_STALE_MIN_ + ' 分鐘）：\n' + lines +
    '\n\n要不要請小莫優先接，或改派給別的方式處理？';
  const owner = prop_('OWNER_USER_ID'), tgOwner = prop_('TG_OWNER_CHAT_ID');
  let ok = false;
  if (owner) { try { shenLinePush_(owner, [{ type: 'text', text: msg }]); ok = true; } catch (e) { console.error('未接單提醒 LINE 失敗：' + e); } }
  if (tgOwner) { try { shenTgSend_(tgOwner, { text: msg }); ok = true; } catch (e) { console.error('未接單提醒 Telegram 失敗：' + e); } }
  if (ok) {
    late.forEach(x => sent.push(x.id));
    setProp_('MUSE_STALE_SENT', JSON.stringify(sent.slice(-200)));
  }
  return ok ? 'alerted' : 'send_failed';
}

/* ============ 2027-01-01 小莫任務追蹤（協調者指示）：每張單一列，看得到送出、期限、回報、掃到、讀取與逾期 ============ */
const MUSE_TRACK_SHEET_ = '小莫任務追蹤';
const MUSE_TRACK_HEAD_ = ['任務單', '提問的討論串', '送出時間', '期限', '回報檔', '小莫存檔時間', 'GAS掃到時間', '內文讀取時間', '已轉達', '狀態'];
const MUSE_TRACK_MIN_ = 60;   // 期限：送出後 60 分鐘（與未接單提醒一致）
const SOC_LOG_SHEET_ = '發布紀錄';
function museFmtTw_(ms) { return ms ? Utilities.formatDate(new Date(ms), 'Asia/Taipei', 'yyyy-MM-dd HH:mm') : ''; }
function museParseTw_(s) { return s ? Date.parse(String(s).replace(' ', 'T') + ':00+08:00') : 0; }
function museSheet_(name, head) {
  const book = ss_();
  let sh = book.getSheetByName(name);
  if (!sh) { sh = book.insertSheet(name); sh.getRange(1, 1, 1, head.length).setValues([head]); }
  return sh;
}
// 追蹤表各列的狀態與回報檔：{ 任務單名（不含 .md）: { st, rep } }，給未接單提醒判斷用
function museTrackStates_() {
  const out = {};
  const sh = museSheet_(MUSE_TRACK_SHEET_, MUSE_TRACK_HEAD_);
  const last = sh.getLastRow();
  if (last < 2) return out;
  sh.getRange(2, 1, last - 1, MUSE_TRACK_HEAD_.length).getValues().forEach(r => { if (r[0]) out[String(r[0]).replace(/\.md$/i, '')] = { st: r[9], rep: r[4] }; });
  return out;
}
// 任務單與回報的配對：編號相同；或去掉【】、日期、_回報 後的核心文字相同或互相包含（至少 6 字）；或同系列同集（例如 解心結 EP01）
function museCore_(name) {
  return String(name).replace(/\.md$/i, '').replace(/^【[^】]*】/, '').replace(/^\d{8}-/, '').replace(/(_|-)?(卡點)?(回報|驗收|收到)$/, '').replace(/[「」『』\s_\-]/g, '');
}
// 配對分數：0 不配；3 編號相同；2 去掉【】日期後名稱相同或同一批次；1 名稱互相包含或同系列同集。平台不同（兩邊都有寫平台、且沒有交集）也不配
function museTrackScore_(taskName, repName) {
  const plat = x => { const s = new Set(); String(x).replace(/小紅書/g, () => s.add('xhs')).replace(/tiktok/gi, () => s.add('tt')).replace(/\bIG\b|instagram/gi, () => s.add('ig')).replace(/\bFB\b|facebook/gi, () => s.add('fb')).replace(/threads/gi, () => s.add('th')).replace(/youtube|\bYT\b/gi, () => s.add('yt')); return s; };
  const pt = plat(taskName), pr = plat(repName);
  if (pt.size && pr.size && ![...pt].some(p => pr.has(p))) return 0;
  const tt = museStaleToken_(taskName), rt = museStaleToken_(repName);
  if (tt && rt) return tt === rt ? 3 : 0;
  const code = x => (String(x).replace(/^(【[^】]*】)+/, '').match(/^(?:\d{8}-)?(\d{3})(?=[_\-　 ]|$)/) || [])[1] || '';
  const ct = code(taskName), cr = code(repName);
  if (ct && cr) return ct === cr ? 3 : 0;   // 例：「20270102-050-…」與「050_回報」
  const bt = x => (String(x).match(/批次\d+/) || [''])[0];
  const tc = museCore_(taskName), rc = museCore_(repName);
  if (tc && rc && tc === rc) return 2;
  if (bt(tc) && bt(tc) === bt(rc) && tc.slice(0, 3) === rc.slice(0, 3)) return 2;   // 例：「原連結整理-批次1」與「原連結_批次1_回報」
  const te = (tc.match(/EP\d+/i) || [''])[0].toUpperCase(), re = (rc.match(/EP\d+/i) || [''])[0].toUpperCase();
  const series = x => (x.match(/解心結|神對話|真誠同行|一念之間|外星人/) || [''])[0];
  if (!!te && te === re && !!series(tc) && series(tc) === series(rc)) return 1;
  if (Math.min(tc.length, rc.length) >= 6 && (tc.indexOf(rc) >= 0 || rc.indexOf(tc) >= 0)) return 1;
  return 0;
}
// 回報一對一配對：分數高的先配，同分取較新的回報；一份回報只配給一張任務單，一張任務單也只配一份回報
function museTrackPairs_(tasks, reports) {
  const cand = [];
  tasks.forEach(t => reports.forEach(f => { const s = museTrackScore_(t.name, f.name); if (s) cand.push({ t: t.name, r: f, s: s }); }));
  cand.sort((a, b) => (b.s - a.s) || (Date.parse(b.r.modifiedTime) - Date.parse(a.r.modifiedTime)));
  const byTask = {}, usedRep = {};
  cand.forEach(c => { if (byTask[c.t] || usedRep[c.r.id]) return; byTask[c.t] = c.r; usedRep[c.r.id] = true; });
  return byTask;
}
// tasks：任務單（48 小時內）；reports：回報資料夾全部（id、name、modifiedTime）。人工欄（討論串、讀取時間、已轉達）由對話填，GAS 不覆蓋
function museTrackSync_(reports, now) {
  const tId = smFolderId_('任務單', MUSE_HANDOFF_FOLDER_ID_);
  if (!tId) return 'no_task_folder';
  const NOT_DIR = "mimeType != 'application/vnd.google-apps.folder'";
  const tasks = pdlKids_([tId], NOT_DIR + " and createdTime > '" + new Date(now - MUSE_STALE_MAX_AGE_H_ * 3600000).toISOString() + "'", 'id,name,createdTime')
    .filter(t => /^(【(待執行|完成|任務)】|\d{8})/.test(t.name) && !/^【(作廢|已過時)】/.test(t.name) && !/^【長期】/.test(t.name) && t.name.indexOf('【通知】') < 0);
  const sh = museSheet_(MUSE_TRACK_SHEET_, MUSE_TRACK_HEAD_);
  const last = sh.getLastRow();
  const old = last > 1 ? sh.getRange(2, 1, last - 1, MUSE_TRACK_HEAD_.length).getValues() : [];
  const rows = {};
  old.forEach(r => { if (r[0]) rows[museStaleToken_(r[0]) || museStaleNorm_(r[0])] = r; });
  // 人工確認的列：回報檔欄寫「（人工）…」就不參與配對，狀態固定完成（例如公開頁已由彥彬確認）
  const isManual = r => String(r[4] || '').indexOf('（人工）') === 0;
  const auto = tasks.filter(t => { const r = rows[museStaleToken_(t.name) || museStaleNorm_(t.name)]; return !(r && isManual(r)); });
  const pairs = museTrackPairs_(auto, reports);
  tasks.forEach(t => {
    const key = museStaleToken_(t.name) || museStaleNorm_(t.name);
    const sentAt = Date.parse(t.createdTime);
    const r = rows[key] || ['', '', museFmtTw_(sentAt), museFmtTw_(sentAt + MUSE_TRACK_MIN_ * 60000), '', '', '', '', '', ''];
    r[0] = t.name.replace(/\.md$/i, '');
    if (isManual(r)) { r[9] = '完成'; rows[key] = r; return; }
    if (['待複核', '暫停'].indexOf(r[9]) >= 0) { rows[key] = r; return; }   // 人工標的不覆蓋（完成仍要配對，回報欄才會寫入）
    const rep = pairs[t.name];
    if (rep) {
      if (r[4] !== rep.name) { r[4] = rep.name; r[6] = museFmtTw_(now); }   // 新回報第一次掃到
      r[5] = museFmtTw_(Date.parse(rep.modifiedTime));
    } else { r[4] = ''; r[5] = ''; r[6] = ''; }   // 沒有配到回報就清空，避免留著舊的配對

    if (/^【完成】/.test(t.name) || r[7] || r[9] === '完成') r[9] = '完成';   // 檔名已標完成、已填讀取時間，或人工標完成（完成是終點）
    else if (rep) r[9] = '新回報未讀';
    else if (now > museParseTw_(r[3])) r[9] = '逾期';
    else r[9] = '等回報';
    rows[key] = r;
  });
  // 沒有對應任務單檔的列（例如人工放的測試列）：期限已過、還沒有回報就標逾期，讓每小時檢查看得到
  const taskKeys = tasks.map(t => museStaleToken_(t.name) || museStaleNorm_(t.name));
  Object.keys(rows).forEach(k => { const r = rows[k]; if (taskKeys.indexOf(k) >= 0 || ['完成', '待複核', '暫停'].indexOf(r[9]) >= 0) return; if (!r[4] && now > museParseTw_(r[3])) r[9] = '逾期'; });
  const out = Object.keys(rows).map(k => rows[k]);
  if (out.length) sh.getRange(2, 1, out.length, MUSE_TRACK_HEAD_.length).setValues(out);
  if (last > 1 + out.length) sh.getRange(2 + out.length, 1, last - 1 - out.length, MUSE_TRACK_HEAD_.length).clearContent();
  return 'synced_' + out.length;
}
// 發布紀錄：把 SOC_LOG 最近 60 筆寫成一張可讀的分頁（TikTok、小紅書 更正在這裡確認）
function socLogSheetSync_() {
  let log = []; try { log = JSON.parse(prop_(SOC_LOG_KEY_) || '[]'); } catch (e) { log = []; }
  const sh = museSheet_(SOC_LOG_SHEET_, ['時間', '平台', '集', '結果', '說明']);
  const data = log.slice(-60).map(x => [museFmtTw_(x.t), x.p, x.name, x.s, x.info]);
  sh.clearContents();
  sh.getRange(1, 1, 1, 5).setValues([['時間', '平台', '集', '結果', '說明']]);
  if (data.length) sh.getRange(2, 1, data.length, 5).setValues(data);
}
