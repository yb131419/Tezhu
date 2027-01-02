// 2027-01-02 彥彬選「程式換」：封面改用影片裡「沒有字」的畫面，依 Drive 檔案 ID 換（不靠檔名，不會有同名混淆）。
// 做法：每集換之前，先把 YouTube 目前的封面存一份到雲端「封面備份」資料夾；換完下一輪讀回比對，確認真的變了才記為完成。
// 每輪最多 YT_FRAME_BATCH_ 集；每集只換一次，讀回沒變最多重試 YT_FRAME_MAX_TRIES_ 次，之後留紀錄並通知。
// 20:30–21:30（台北）不換，避開上傳。舊的封面檔（雲端與 YouTube）都不動。
// 要加集數：在 YT_FRAME_OVERRIDE_ 加「系列:EPnn」→ 雲端檔案 ID；已完成的不會重做。
const YT_FRAME_OVERRIDE_ = {
  // 第一批（EP54、EP55）已確認換上
  'shen:EP54': '1woYKIRtavEU6RfhRiv40XVL7tMf6Evb_',   // shen-EP54-oar3.jpg
  'shen:EP55': '11xg5MieZqgF5k6DMfwJUEgqR0LFwTDlj',   // shen-EP55-oar3.jpg
  // 第二批（2027-01-02 逐張看過，沒有字）。shen EP24 三張都有字，不在這批，要另外找畫面。
  'shen:EP02': '1Hqg9srniNDZVzon0g8Q7_Q0Hoz-f2d8n',   // oar1（沒有字，已看過）
  'shen:EP08': '19j93-lQhKzreNuClI-nSAcrlYG9esAmh',   // oar3（沒有字，已看過）
  'shen:EP14': '1aZnMyDEc1leY0TA1IH17zP-pnZOKmtH4',   // oar2（沒有字，已看過）
  'shen:EP15': '1EXZ97haUFAjm8nClx_3iAej9leaf5bIt',   // oar2（沒有字，已看過）
  'shen:EP22': '1NVgSZVc6497GQKV4_eS2_mX-WwB4j9hk',   // oar3（沒有字，已看過）
  'shen:EP25': '1XVbVpIaYr-zhJ6BMFdv1YQN1Jc0UNLj4',   // oar3（沒有字，已看過）
  'shen:EP28': '119tBnOZGoibrz0L8ciAln1uxPbVj98mN',   // oar2（沒有字，已看過）
  'shen:EP30': '1_i0rItRgrmyNPnYJ-DpcP7YLz9Bre-se',   // oar1（沒有字，已看過）
  'shen:EP32': '1oZNvlBG3GsOoOB7OTrB5u1eFJmjJNK4d',   // oar2（沒有字，已看過）
  'shen:EP33': '1J2NqiU8hXp_db5lesxy-wJvPlyaP1Nbd',   // oar1（沒有字，已看過）
  'shen:EP36': '10yUsB9WaH2cwbFGiDBpJ-_QlZ11DUP8y',   // oar3（沒有字，已看過）
  'shen:EP38': '1n9zri7_4jCTEACudR7AF54d00s1GwL3I',   // oar1（沒有字，已看過）
  'shen:EP40': '13kEeSuJhcFj2bpCHhGOa9tn5JQcATBr3',   // oar1（沒有字，已看過）
  'shen:EP41': '1IDYpmJLK_tBd3q49K6Bd7YHtHfhSFg8K',   // oar2（沒有字，已看過）
  'shen:EP44': '1bRQSk2HpzjGfKjMpeIGG8zl3tbvrPWhP',   // oar1（沒有字，已看過）
  'shen:EP46': '1pbxrQMeph9ClG14oja1IwbIEOdK6al8p',   // oar1（沒有字，已看過）
  'shen:EP50': '17-iuTaRJYkRLR9rxnwLHdtIKzNTUlprQ',   // oar2（沒有字，已看過）
  'shen:EP51': '1JJm__Vy5YStwS-Npu4vkiEkWvIXXuNvi',   // oar2（沒有字，已看過）
  'shen:EP52': '1POgxslcMMkFeeJC94o4PmvDSGNKvjgwW',   // oar2（沒有字，已看過）
  'shen:EP53': '1aAtm3c7uJXxw02pM-dBJibyM1BZ0ZfD3',   // oar3（沒有字，已看過）
  'shen:EP59': '1dL2xmSUBeYNxogsrJXIJE5rmt29XxaOQ',   // oar3（沒有字，已看過）
  'shen:EP60': '17HL7ME0VQVpRnz6ou3lzWCUmxCwccgty',   // oar2（沒有字，已看過）
  'zhenchen:EP03': '1KLEQwKUNS10xRchnJSkO8sbr2_AloyE3',   // oar3（沒有字，已看過）
  'zhenchen:EP05': '1p2s4ANw_7gcxiLS7eXpOxCveQjEt_TRd',   // oar3（沒有字，已看過）
  'zhenchen:EP06': '1T-VJ5KGvWjqA7b5nbQC8YBk6A3tkwX8l',   // oar3（沒有字，已看過）
  'zhenchen:EP08': '12KYuP0MzyJPq0LNGMgnolO92tGQ7qbDK',   // oar3（沒有字，已看過）
};
const YT_FRAME_BATCH_ = 2;
const YT_FRAME_MAX_TRIES_ = 3;
const YT_FRAME_BACKUP_FOLDER_ = '封面備份';
const YT_FRAME_PROP_ = 'FRAME_OVERRIDE_STATE';

function ytFrameState_() {
  try { return JSON.parse(prop_(YT_FRAME_PROP_) || '{}') || {}; } catch (e) { return {}; }
}
function ytFrameStateSave_(st) { setProp_(YT_FRAME_PROP_, JSON.stringify(st)); }

// 找出這些集數目前在頻道上的影片 ID（標題用和 ytSetCoversExisting 相同的規則）
function ytFrameFindVideos_(keys) {
  const auth = { Authorization: 'Bearer ' + ScriptApp.getOAuthToken() };
  const want = {};
  keys.forEach(k => { want[k] = true; });
  const found = {};
  let token = '';
  for (let i = 0; i < 8; i++) {
    const url = 'https://www.googleapis.com/youtube/v3/search?part=snippet&forMine=true&type=video&order=date&maxResults=50' + (token ? '&pageToken=' + token : '');
    const sr = UrlFetchApp.fetch(url, { muteHttpExceptions: true, headers: auth });
    if (sr.getResponseCode() !== 200) throw new Error('查詢影片失敗：' + ytUpErr_(sr));
    const j = JSON.parse(sr.getContentText() || '{}');
    const ids = (j.items || []).map(x => x.id && x.id.videoId).filter(Boolean);
    if (ids.length) {
      const vr = UrlFetchApp.fetch('https://www.googleapis.com/youtube/v3/videos?part=snippet&id=' + ids.join(','), { muteHttpExceptions: true, headers: auth });
      if (vr.getResponseCode() !== 200) throw new Error('查詢影片標題失敗：' + ytUpErr_(vr));
      (JSON.parse(vr.getContentText() || '{}').items || []).forEach(v => {
        const title = String((v.snippet && v.snippet.title) || '');
        const m = title.match(/EP\s*(\d{1,2})/i);
        const series = /#真誠同行/.test(title) ? 'zhenchen' : /#與神對話/.test(title) ? 'shen' : '';
        if (!m || !series) return;
        const key = series + ':EP' + ('0' + m[1]).slice(-2);
        if (want[key] && !found[key]) found[key] = v.id;
      });
    }
    token = j.nextPageToken || '';
    if (!token) break;
    if (Object.keys(found).length === keys.length) break;
  }
  return found;
}

// 目前 YouTube 上的封面圖（最高畫質，沒有就退而求其次）
function ytFrameCurrentThumb_(videoId) {
  const auth = { Authorization: 'Bearer ' + ScriptApp.getOAuthToken() };
  const vr = UrlFetchApp.fetch('https://www.googleapis.com/youtube/v3/videos?part=snippet&id=' + videoId, { muteHttpExceptions: true, headers: auth });
  if (vr.getResponseCode() !== 200) throw new Error('讀不到影片封面網址：' + ytUpErr_(vr));
  const sn = ((JSON.parse(vr.getContentText() || '{}').items || [])[0] || {}).snippet || {};
  const t = sn.thumbnails || {};
  const th = t.maxres || t.standard || t.high || t.medium || t.default;
  if (!th || !th.url) throw new Error('讀不到目前的封面網址');
  const r = UrlFetchApp.fetch(th.url, { muteHttpExceptions: true });
  if (r.getResponseCode() !== 200) throw new Error('下載目前封面失敗 HTTP ' + r.getResponseCode());
  return r.getContent();
}

function ytFrameBackupFolder_() {
  const it = DriveApp.getFoldersByName(YT_FRAME_BACKUP_FOLDER_);
  return it.hasNext() ? it.next() : DriveApp.createFolder(YT_FRAME_BACKUP_FOLDER_);
}

// 換之前先備份；備份失敗就不換
function ytFrameBackup_(key, videoId) {
  const bytes = ytFrameCurrentThumb_(videoId);
  const name = key.replace(':', '-') + '-' + videoId + '-換前封面.jpg';
  const file = ytFrameBackupFolder_().createFile(Utilities.newBlob(bytes, 'image/jpeg', name));
  return file.getId();
}

// 留下證據：換後的封面存到「封面備份」（…-換後封面.jpg），並在試算表「改回影片畫面」寫一列（時間、系列、集數、結果）
function ytFrameLog_(key, result) {
  try {
    const sh = SpreadsheetApp.openById(COVER_EXPORT_SHEET_ID_).getSheetByName('改回影片畫面');
    const p = key.split(':');
    const t = Utilities.formatDate(new Date(), 'Asia/Taipei', 'yyyy-MM-dd HH:mm');
    if (sh) sh.appendRow([t, p[0], p[1].toUpperCase(), result]);
  } catch (e) { console.error('寫入改回影片畫面紀錄失敗：' + e); }
}
function ytFrameSaveAfter_(key, videoId, bytes) {
  try {
    const name = key.replace(':', '-') + '-' + videoId + '-換後封面.jpg';
    ytFrameBackupFolder_().createFile(Utilities.newBlob(bytes, 'image/jpeg', name));
  } catch (e) { console.error('存換後封面失敗：' + e); }
}

// 已標為完成、但還沒留下證據的集數（早期版本沒記錄）：補做一次讀回，存換後封面、寫一列紀錄。
// 讀回跟換前一樣＝其實還沒換上，改回待處理，下一輪重送。
function ytFrameEvidence_(st) {
  let changed = false;
  Object.keys(YT_FRAME_OVERRIDE_).forEach(key => {
    const cur = st[key];
    if (!cur || cur.status !== 'done' || cur.logged || !cur.backupId) return;
    try {
      const now = ytFrameCurrentThumb_(cur.videoId);
      const before = DriveApp.getFileById(cur.backupId).getBlob().getBytes();
      const same = now.length === before.length && Utilities.base64Encode(now) === Utilities.base64Encode(before);
      ytFrameSaveAfter_(key, cur.videoId, now);
      if (same) {
        st[key] = Object.assign({}, cur, { status: 'pending' });
        ytFrameLog_(key, '補檢查：與換前相同（還沒換上），改回待處理，下一輪重送｜影片 ' + cur.videoId);
      } else {
        st[key] = Object.assign({}, cur, { logged: true });
        ytFrameLog_(key, '成功：讀回與換前不同（已換上）｜影片 ' + cur.videoId + ' ｜ 補記錄');
      }
      changed = true;
    } catch (e) {
      ytFrameLog_(key, '補檢查失敗：' + String((e && e.message) || e).slice(0, 150));
    }
  });
  if (changed) ytFrameStateSave_(st);
}

function ytFrameRun_() {
  if (Object.keys(YT_FRAME_OVERRIDE_).every(k => { const x = ytFrameState_()[k]; return x && x.status === 'done' && x.logged; })) return '';   // 全部完成並有紀錄：直接停，不再空跑
  const hm = Number(Utilities.formatDate(new Date(), 'Asia/Taipei', 'HHmm'));
  if ((hm >= 1130 && hm < 1300) || (hm >= 2030 && hm < 2200)) return '';   // 11:30–13:00、20:30–22:00 不換，避開上傳
  const st = ytFrameState_();
  ytFrameEvidence_(st);
  const keys = Object.keys(YT_FRAME_OVERRIDE_);
  const todo = keys.filter(k => !(st[k] && st[k].status === 'done') && !(st[k] && st[k].tries >= YT_FRAME_MAX_TRIES_));
  if (!todo.length) return '';
  const batch = todo.slice(0, YT_FRAME_BATCH_);
  const vids = ytFrameFindVideos_(batch);
  const lines = [];
  let ok = 0, fail = 0;
  batch.forEach(key => {
    const videoId = vids[key];
    if (!videoId) { fail++; lines.push('❌ ' + key + '：頻道上找不到這一集的影片'); return; }
    const cur = st[key] || { tries: 0 };
    try {
      // 已經換過一次：先讀回比對。跟換之前的備份不同＝換上去了
      if (cur.status === 'set' && cur.backupId) {
        const now = ytFrameCurrentThumb_(videoId);
        const before = DriveApp.getFileById(cur.backupId).getBlob().getBytes();
        if (now.length !== before.length || Utilities.base64Encode(now) !== Utilities.base64Encode(before)) {
          st[key] = { status: 'done', videoId: videoId, tries: cur.tries, backupId: cur.backupId, logged: true, at: new Date().toISOString() };
          ytFrameStateSave_(st);
          ytFrameSaveAfter_(key, videoId, now);
          ytFrameLog_(key, '成功：讀回與換前不同（已換上）｜來源 ' + YT_FRAME_OVERRIDE_[key] + ' ｜ 影片 ' + videoId);
          ok++;
          lines.push('✅ ' + key + ' 讀回確認已換上');
          return;
        }
      }
      if (cur.status === 'set') ytFrameLog_(key, '讀回未變（還沒換上），第 ' + (cur.tries || 0) + ' 次，將重送');
      // 還沒換過，或讀回沒變：先備份（只在還沒有備份時做），再換
      const backupId = cur.backupId || ytFrameBackup_(key, videoId);
      const bytes = DriveApp.getFileById(YT_FRAME_OVERRIDE_[key]).getBlob().getBytes();
      ytSetThumb_(videoId, bytes);
      st[key] = { status: 'set', videoId: videoId, tries: (cur.tries || 0) + 1, backupId: backupId, at: new Date().toISOString() };
      ytFrameStateSave_(st);
      ytFrameLog_(key, '已送出換封面（第 ' + st[key].tries + ' 次）｜來源 ' + YT_FRAME_OVERRIDE_[key] + ' ｜ 換前備份 ' + backupId);
      lines.push('… ' + key + ' 已送出換封面，下一輪讀回確認');
    } catch (e) {
      fail++;
      const tries = (cur.tries || 0) + 1;
      st[key] = Object.assign({}, cur, { tries: tries, lastError: String((e && e.message) || e).slice(0, 150) });
      ytFrameStateSave_(st);
      ytFrameLog_(key, '失敗（第 ' + tries + ' 次）：' + st[key].lastError);
      lines.push('❌ ' + key + '（第 ' + tries + ' 次）：' + st[key].lastError);
      if (tries >= YT_FRAME_MAX_TRIES_) lines.push('⚠️ ' + key + ' 重試已到上限，停止自動重試');
    }
  });
  const text = '🖼️ 沒字畫面換封面：' + lines.join('\n');
  if (fail) ytNotify_(text);
  else console.log(text);
  return text;
}
