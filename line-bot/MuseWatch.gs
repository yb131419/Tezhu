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
  // 2026-12-20 彥彬確認：同一則回報只推一次。以「檔名＋內容雜湊」去重，內容沒變就不重推。
  const pushed = museSentKeys_();
  const fresh = newOnes.filter(f => pushed.indexOf(museKey_(f)) < 0);
  if (!fresh.length) { setProp_('MUSE_REPORT_SEEN', String(latest)); return 'duplicate_skipped'; }
  newOnes.length = 0; fresh.forEach(f => newOnes.push(f));
  // 2026-12-20 彥彬指示：通知改成質感圖卡（沿用每日回報的米白金框樣式），附上每個檔案的重點摘要
  const items = newOnes.slice(0, MUSE_CARD_MAX_FILES_).map(f => ({ name: f.getName(), lines: museSummaryLines_(f) }));
  const owner = prop_('OWNER_USER_ID'), tgOwner = prop_('TG_OWNER_CHAT_ID');
  const cards = museCardPngs_(items, newOnes.length);   // 圖卡失敗回傳 null，改送文字
  let sent = false;
  if (owner) {
    try {
      if (cards) shenLinePush_(owner, [museCarousel_(cards.map(shenCardUrl_))]);
      else shenLinePush_(owner, [{ type: 'text', text: museTextMsg_(items, newOnes.length) }]);
      sent = true;
    } catch (e) { console.error('小莫回報 LINE 失敗：' + e); }
  }
  if (tgOwner) {
    try {
      if (cards) {
        const caption = museCaption_(newOnes.length);
        if (cards.length > 1) { try { shenTgAlbum_(tgOwner, cards, caption); } catch (e) { cards.forEach(p => shenTgSend_(tgOwner, { text: caption, png: p })); } }
        else shenTgSend_(tgOwner, { text: caption, png: cards[0] });
      } else {
        shenTgSend_(tgOwner, { text: museTextMsg_(items, newOnes.length) });
      }
      sent = true;
    } catch (e) { console.error('小莫回報 Telegram 失敗：' + e); }
  }
  // 有送出才往前記；都沒送出（沒設定或失敗）就保留，下一輪再試
  if (sent) {
    setProp_('MUSE_REPORT_SEEN', String(latest));
    museRememberKeys_(newOnes.map(museKey_));
  }
  return sent ? 'notified' : 'send_failed';
}

// 2026-12-20 小莫回報圖卡：沿用每日回報的米白底、金色細框與字級（SC_ 配色、shenCardPage_ 外框）
// 每張圖卡 3 件回報，每件顯示檔名＋重點摘要；最多 30 件（10 張圖卡），超過的請到雲端硬碟看
const MUSE_CARD_PER_PAGE_ = 3;
const MUSE_CARD_MAX_FILES_ = 30;

function museCardPngs_(items, total) {
  try {
    const pages = [];
    for (let i = 0; i < items.length; i += MUSE_CARD_PER_PAGE_) pages.push(items.slice(i, i + MUSE_CARD_PER_PAGE_));
    if (!pages.length) return null;
    const stamp = Utilities.formatDate(new Date(), 'Asia/Taipei', 'yyyyMMdd_HHmmss');
    const pngs = pages.map((files, i) => layoutPng_(museCardLayout_(files, i + 1, pages.length, total),
      '小莫回報_' + stamp + '_' + (i + 1) + '.png')).filter(Boolean);
    return pngs.length === pages.length ? pngs : null;
  } catch (e) { console.error('小莫回報圖卡失敗：' + e); return null; }
}

function museCardLayout_(files, index, pages, total) {
  const W = SC_PW, H = SC_PH, IN_PAD = 28, INNER_W = W - SC_PAD * 2 - IN_PAD * 2;
  const dateLine = Utilities.formatDate(new Date(), 'Asia/Taipei', 'yyyy 年 M 月 d 日') + ' ・ 共 ' + total + ' 件';
  return shenCardPage_(W, H, d => {
    const pg = pages > 1 ? '　' + index + ' / ' + pages : '';
    d.text(40, 50, W - 80, 40, 'XIAOGUAI · 小莫回報' + pg, { font: 'Noto Sans TC', size: 26, bold: true, color: SC_.BRAND });
    d.text(40, 100, W - 80, 110, '小莫回報', { font: 'Noto Serif TC', size: 72, bold: true, color: SC_.INK, middle: true });
    d.text(40, 212, W - 80, 50, dateLine, { font: 'Noto Sans TC', size: 30, color: SC_.SOFT });
    d.rect(SC_PAD, 276, W - SC_PAD * 2, 1, SC_.GOLD, null);
    let y = 306;
    files.forEach((f, fi) => {
      const nameH = scLines_(f.name, 30, INNER_W) * 46;
      const sumText = f.lines.map(s => '・' + s).join('\n');
      const sumH = f.lines.reduce((n, s) => n + scLines_('・' + s, 26, INNER_W), 0) * 40 + 8;
      const boxH = 24 + nameH + 10 + sumH + 24;
      d.rect(SC_PAD, y, W - SC_PAD * 2, boxH, SC_.BOX, SC_.FRAME);
      d.text(SC_PAD + IN_PAD, y + 24, INNER_W, nameH, f.name, { font: 'Noto Sans TC', size: 30, bold: true, color: SC_.BRAND, align: 'START' });
      d.text(SC_PAD + IN_PAD, y + 24 + nameH + 10, INNER_W, sumH, sumText, { font: 'Noto Sans TC', size: 26, color: SC_.INK, align: 'START' });
      y += boxH + (fi < files.length - 1 ? 20 : 0);
    });
    d.text(40, H - 110, W - 80, 40, '請到雲端硬碟「回報」資料夾看內容', { font: 'Noto Sans TC', size: 22, color: SC_.MUTE });
  });
}

function museCarousel_(urls) {
  const c = shenCarousel_(urls);
  c.altText = '小莫回報（' + urls.length + ' 頁，左右滑動）';
  return c;
}

function museCaption_(total) {
  return '📥 小莫交來新回報（' + total + ' 件）\n請到雲端硬碟「回報」資料夾看內容；需要驗收時，把檔名告訴小乖。';
}

// 圖卡送不出去時的文字備援（與改版前相同的格式）
function museTextMsg_(items, total) {
  const lines = items.slice(0, 5).map(f => '・' + f.name + '\n' + f.lines.map(s => '　' + s).join('\n')).join('\n');
  return '📥 小莫交來新回報（' + total + ' 件）：\n' + lines + '\n\n請到雲端硬碟「回報」資料夾看內容；需要驗收時，把檔名告訴小乖。';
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
