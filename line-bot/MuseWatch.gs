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

function museWatch() {
  const root = DriveApp.getFolderById(MUSE_HANDOFF_FOLDER_ID_);
  const it = root.getFoldersByName(MUSE_REPORT_FOLDER_NAME_);
  if (!it.hasNext()) { console.error('找不到小莫的「回報」資料夾'); return 'no_folder'; }
  const seen = Number(prop_('MUSE_REPORT_SEEN') || 0);
  const newOnes = [];
  const fi = it.next().getFiles();
  while (fi.hasNext()) {
    const f = fi.next();
    if (f.getLastUpdated().getTime() > seen) newOnes.push(f);
  }
  if (!newOnes.length) return 'nothing_new';
  try { socXhsFromMuse_(newOnes); } catch (e) { console.error('小紅書狀態讀取失敗：' + e); }
  newOnes.sort((a, b) => a.getLastUpdated() - b.getLastUpdated());
  const latest = newOnes[newOnes.length - 1].getLastUpdated().getTime();
  // 2026-12-20 彥彬指示：通知直接附上每個檔案的重點摘要，不用再去雲端硬碟開檔
  const lines = newOnes.slice(0, 5).map(f => '・' + f.getName() + '\n' + museSummaryLines_(f).map(s => '　' + s).join('\n')).join('\n');
  const text = '📥 小莫交來新回報（' + newOnes.length + ' 件）：\n' + lines +
    '\n\n請到雲端硬碟「回報」資料夾看內容；需要驗收時，把檔名告訴小乖。';
  const owner = prop_('OWNER_USER_ID'), tgOwner = prop_('TG_OWNER_CHAT_ID');
  let sent = false;
  if (owner) { try { shenLinePush_(owner, [{ type: 'text', text: text }]); sent = true; } catch (e) { console.error('小莫回報 LINE 失敗：' + e); } }
  if (tgOwner) { try { tgApi_('sendMessage', { chat_id: tgOwner, text: text }); sent = true; } catch (e) { console.error('小莫回報 Telegram 失敗：' + e); } }
  // 有送出才往前記；都沒送出（沒設定或失敗）就保留，下一輪再試
  if (sent) setProp_('MUSE_REPORT_SEEN', String(latest));
  return sent ? 'notified' : 'send_failed';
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
// 草稿（含「草稿」）＝已存草稿（成功）；含「失敗」＝失敗；其餘＝待小莫處理
function socXhsFromMuse_(files) {   // 2026-12-19 也讀小莫的 TikTok 回報（TikTok 同樣由小莫存草稿）
  files.forEach(f => {
    let body = '';
    try { body = f.getBlob().getDataAsString('UTF-8'); } catch (e) { body = ''; }
    const name = f.getName();
    const isXhs = name.indexOf('小紅書') >= 0 || body.indexOf('小紅書') >= 0;
    const isTk = /tiktok/i.test(name) || /tiktok/i.test(body);
    if (!isXhs && !isTk) return;
    const p = isXhs ? 'xhs' : 'tk';
    const s = /失敗|fail/i.test(body) ? 'fail' : /草稿/.test(body) ? 'ok' : 'wait';
    socLog_(p, name, s, s === 'ok' ? '已存草稿' : s === 'fail' ? '沒成功' : '待小莫處理');
  });
}
