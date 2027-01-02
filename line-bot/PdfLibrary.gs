// 彥彬PDF總整理（2026-12-21 彥彬指示「新增一個 彥彬PDF總整理，整理完的內容分類顯示，並整理到小乖主頁的介面，分類給我」）
// 來源：雲端硬碟「彥彬PDF總整理」資料夾（名稱查找，不寫死 ID），依子資料夾分類（根目錄的 PDF 歸「根目錄」）。
// 每份 PDF 的文字用 Drive 轉成文件再匯出純文字：
//   ・全文存成雲端「PDF全文文字檔」資料夾裡的 <檔案ID>.txt（給「看全文」、全文搜尋、小乖問答讀）
//   ・試算表「PDF總整理」只留前 2500 字當預覽，加上分類、檔名、重點
// 內容含個人資訊，所以只經小乖後台（需同步密碼）給主頁讀，不寫進公開的 GitHub 倉庫。
// 2026-12-23 省執行時間：ytUploadNow 每小時呼叫 pdlCheck_()，只問雲端「這段時間有沒有 PDF 變動」（一次查詢，不列出全部檔案）；
// 有變動才裝一個 5 分鐘觸發器 pdlTick 去列出、抽取、寫重點，全部做完自動移除。沒有新檔就什麼都不做。
// 抽取與重點改成多份同時處理；內容相同（md5 一樣）只是修改時間變了的檔案不重做。
const PDL_FOLDER_NAME_ = '彥彬PDF總整理';
const PDL_TEXT_FOLDER_NAME_ = 'PDF全文文字檔';
const PDL_SHEET_ = 'PDF總整理';
const PDL_VER_ = '版本 v8 · 2027-01-02 Gemini 額度用完就等重置，不用 OpenAI';
const PDL_TEXT_MAX_ = 2500;          // 試算表預覽的字數
const PDL_TEXT_CAP_ = 1000000;       // 單份全文的上限（字）
const PDL_RECHECK_BYTES_ = 15000;    // 2026-12-22 以前抽的全文檔可能只到第 80 頁：大於這個大小、又沒有頁數紀錄的，補查一次頁數
const PDL_MIN_TEXT_ = 20;               // 全文少於這個字數視為沒有文字：不存、不產生重點
const PDL_SUMMARY_IN_ = 40000;       // 產生重點時最多送進 AI 的字數
const PDL_BUDGET_MS_ = 3 * 60 * 1000;
const PDL_SUMMARY_MS_ = 90 * 1000;   // 重點產生的時間上限（與抽取分開計算）
const PDL_CHECK_EVERY_MS_ = 60 * 60 * 1000; // 每小時問一次雲端有沒有 PDF 變動
const PDL_FULL_EVERY_MS_ = 6 * 60 * 60 * 1000;   // 保險：就算沒偵測到變動，每 6 小時也完整列出一次
const PDL_PAR_ = 10;                 // 同時轉換幾份 PDF
const PDL_PAR_BYTES_ = 4 * 1024 * 1024;   // 超過這個大小的 PDF 不同時轉，照舊一份一份來
const PDL_SUM_PAR_ = 16;             // 同時產生幾份重點
const PDL_EXTRACT_DEADLINE_ = 200 * 1000;   // 從同步開始算，抽取最晚停在這裡（含列出檔案）
const PDL_SUMMARY_DEADLINE_ = 260 * 1000;   // 從同步開始算，重點最晚停在這裡，之後還要寫回試算表（GAS 上限 6 分鐘）
const PDL_SEARCH_MS_ = 40 * 1000;    // 全文搜尋的時間上限（超過就回傳部分結果）
const PDL_ASK_MS_ = 30 * 1000;       // 問答讀全文的時間上限
const PDL_FAIL_TAG_ = '·v2';         // 失敗標記的版本；改抽取方式時加一版，讓舊的失敗自動重抽
const PDL_SIDE_TAG_ = '・同名文字檔'; // 狀態裡的記號：已看過同名 .txt，不再重抽
const PDL_TICK = 'pdlTick';          // 觸發器要叫的函式名稱（必須跟下面的 function pdlTick 一樣）
const PDL_ORPHAN_GRACE_MS_ = 24 * 60 * 60 * 1000;   // 孤兒全文檔要連續這麼久都找不到才移到垃圾桶
const PDL_SELFTEST_TAG_ = 'selftest-2026-12-22';    // 自我測試的版本標記：改這個字串，下一次同步就會再跑一次
const PDL_SELFTEST_Q_ = '封面標題怎麼寫';

// 第一次找不到的時間紀錄（{ '<檔案ID>.txt': 毫秒 }），存在指令碼屬性裡，只有程式讀寫
function pdlLoadMissing_() {
  try { return JSON.parse(prop_('PDL_MISSING') || '{}') || {}; }
  catch (e) { return {}; }
}
function pdlSaveMissing_(obj) {
  setProp_('PDL_MISSING', JSON.stringify(obj));   // 份數多會超過一格的上限，setProp_ 會自動分段
}

// 部署後自動跑一次「搜全文」與「問小乖」，結果寫在試算表 K 欄（K1 是版本標記，K2 是結果），方便查證
function pdlSelfTestOnce_(sh) {
  try {
    if (String(sh.getRange(1, 11).getValue()) === PDL_SELFTEST_TAG_) return;
    sh.getRange(1, 11).setValue(PDL_SELFTEST_TAG_);
    const at = Utilities.formatDate(new Date(), TZ, 'yyyy-MM-dd HH:mm:ss');
    const t0 = Date.now();
    let search = '搜全文：未跑', ask = '問小乖：未跑';
    try {
      const s = pdlSearch_('封面');
      search = '搜全文：成功，找到 ' + (s.total || 0) + ' 份' + (s.hits && s.hits[0] ? '，第一份《' + s.hits[0].name + '》' : '');
    } catch (e) { search = '搜全文：失敗（' + String(e && e.message || e).slice(0, 120) + '）'; }
    try {
      const a = pdlAsk_(PDL_SELFTEST_Q_);
      const src = (a.sources || []).slice(0, 3).map(x => '[' + x.n + '] ' + x.name).join('；');
      ask = '問小乖：成功，出處 ' + (src || '無') + '，回答：' + String(a.answer || '').replace(/\s+/g, ' ').slice(0, 100);
    } catch (e) { ask = '問小乖：失敗（' + String(e && e.message || e).slice(0, 120) + '）'; }
    sh.getRange(2, 11).setValue('自我測試 ' + at + '（耗時 ' + Math.round((Date.now() - t0) / 1000) + ' 秒）・' + search + '・' + ask);
  } catch (e) { console.error('pdl 自我測試失敗：' + e); }
}

function pdlSheet_() {
  const ss = ss_();
  let sh = ss.getSheetByName(PDL_SHEET_);
  if (!sh) {
    sh = ss.insertSheet(PDL_SHEET_);
    sh.getRange(1, 1).setValue('彥彬PDF總整理（每 15 分鐘檢查，文字逐份抽取；只給小乖主頁讀）');
    sh.getRange(2, 1, 1, 9).setValues([['分類', '檔名', '修改時間', '連結', '檔案ID', '修改時戳', '內容（前2500字）', '狀態', '重點']]);
  }
  return sh;
}

function pdlAuthHeader_() { return { Authorization: 'Bearer ' + ScriptApp.getOAuthToken() }; }

// 全文文字檔所在的資料夾（在「彥彬PDF總整理」底下；找不到就建立）
function pdlTextFolderId_() {
  const rootId = smFolderId_(PDL_FOLDER_NAME_, '');
  if (!rootId) throw new Error('找不到雲端「' + PDL_FOLDER_NAME_ + '」資料夾');
  let id = smFolderId_(PDL_TEXT_FOLDER_NAME_, rootId);
  if (!id) id = DriveApp.getFolderById(rootId).createFolder(PDL_TEXT_FOLDER_NAME_).getId();
  return id;
}

// 資料夾裡的全文檔：{ '<檔案ID>.txt': Drive 檔案ID }
function pdlTextMap_(textFolderId, zeroOut, sizes) {
  const map = {};
  let token = null;
  do {
    const r = Drive.Files.list({ q: "'" + textFolderId + "' in parents and trashed = false", pageSize: 1000,
      pageToken: token || undefined, fields: 'nextPageToken,files(id,name,size)', supportsAllDrives: true, includeItemsFromAllDrives: true });
    (r.files || []).forEach(f => { map[f.name] = f.id; if (zeroOut && Number(f.size || 0) === 0) zeroOut[f.name] = true; if (sizes) sizes[f.name] = Number(f.size || 0); });   // 0 位元組的全文檔視為沒有全文（2026-12-22 測試檔被存成 0 位元組）
    token = r.nextPageToken;
  } while (token);
  return map;
}

// 存全文：有舊檔就覆蓋，沒有就新建
function pdlSaveText_(textFolderId, fileId, text, map) {
  const name = fileId + '.txt';
  if (!String(text || '').trim()) { console.error('pdl 全文為空，不覆寫舊全文檔：' + fileId); return; }   // 空字串不能蓋掉已存的全文（2026-12-22 測試檔的全文檔被存成 0 位元組）
  if (map[name]) {
    DriveApp.getFileById(map[name]).setContent(text);
  } else {
    const f = DriveApp.getFolderById(textFolderId).createFile(name, text, 'text/plain');
    map[name] = f.getId();
  }
}

// 好幾份新的全文一起存；存成功的在結果上標 saved，沒成功的由 pdlSaveText_ 照舊存一次
function pdlSaveMany_(textFolderId, ids, res, map) {
  const list = ids.filter(id => !map[id + '.txt'] && res[id].text.length >= PDL_MIN_TEXT_);
  if (list.length < 2) return;
  try {
    const B = 'pdl' + Utilities.getUuid().replace(/-/g, '');
    UrlFetchApp.fetchAll(list.map(id => ({
      url: 'https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&supportsAllDrives=true&fields=id', method: 'post', headers: pdlAuthHeader_(), muteHttpExceptions: true,
      contentType: 'multipart/related; boundary=' + B,
      payload: Utilities.newBlob('--' + B + '\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n' + JSON.stringify({ name: id + '.txt', parents: [textFolderId], mimeType: 'text/plain' }) +
        '\r\n--' + B + '\r\nContent-Type: text/plain; charset=UTF-8\r\n\r\n' + res[id].text + '\r\n--' + B + '--').getBytes(),
    }))).forEach((r, i) => {
      if (r.getResponseCode() !== 200) { console.error('pdl 同時存全文失敗（' + list[i] + '）：HTTP ' + r.getResponseCode()); return; }
      map[list[i] + '.txt'] = JSON.parse(r.getContentText()).id;
      res[list[i]].saved = true;
    });
  } catch (e) { console.error('pdl 同時存全文失敗，改成一份一份存：' + e); }
}

// 有些 PDF 的中文是畫上去的字形，轉不出文字（2026-12-22 小莫那批 99 份）：改讀同資料夾的同名 .txt
function pdlHan_(t) { return (String(t || '').match(/\p{Script=Han}/gu) || []).length; }
function pdlReadBest_(f, pre) {
  const x = pre || pdlRead_(f.id);   // pre：已經和別份一起轉好的結果
  if (!f.side || pdlHan_(x.text) >= PDL_MIN_TEXT_) return x;
  const t = pdlClean_(DriveApp.getFileById(f.side).getBlob().getDataAsString('UTF-8'));
  return pdlHan_(t) >= PDL_MIN_TEXT_ ? { text: t, pages: x.pages, side: true } : x;
}

// 一次查好幾個資料夾底下的檔案（以前一個資料夾查一次，幾十個資料夾要等將近一分鐘）
function pdlKids_(ids, typeQ, fields) {
  const out = [];
  for (let i = 0; i < ids.length; i += 40) {
    const q = '(' + ids.slice(i, i + 40).map(id => "'" + id + "' in parents").join(' or ') + ') and trashed = false and (' + typeQ + ')';
    let token = null;
    do {
      const r = Drive.Files.list({ q: q, pageSize: 1000, pageToken: token || undefined, fields: 'nextPageToken,files(' + fields + ')', supportsAllDrives: true, includeItemsFromAllDrives: true });
      (r.files || []).forEach(f => out.push(f));
      token = r.nextPageToken;
    } while (token);
  }
  return out;
}

// 列出資料夾裡的 PDF 與子資料夾（最多兩層）
function pdlCollect_() {
  const rootId = smFolderId_(PDL_FOLDER_NAME_, '');
  if (!rootId) return null;
  const DIR = "mimeType = 'application/vnd.google-apps.folder'";
  const cat = {};   // 資料夾 ID → 分類
  cat[rootId] = '根目錄';
  const lv1 = pdlKids_([rootId], DIR, 'id,name').filter(d => d.name !== PDL_TEXT_FOLDER_NAME_);   // 全文文字檔資料夾不是分類
  lv1.forEach(d => { cat[d.id] = d.name; });
  if (lv1.length) pdlKids_(lv1.map(d => d.id), DIR, 'id,name,parents').forEach(d => { cat[d.id] = cat[(d.parents || [])[0]] || '根目錄'; });   // 子資料夾裡的再下一層，分類仍用第一層名稱
  const ids = Object.keys(cat);
  setProp_('PDL_FOLDERS', ids.length <= 200 ? ids.join(',') : '');   // 給 pdlChanged_ 判斷變動的檔案是不是在這裡面
  const out = [], side = {};   // side：同資料夾的文字檔 { 資料夾ID|不含副檔名的檔名: 檔案ID }
  pdlKids_(ids, "mimeType = 'application/pdf' or mimeType = 'text/plain'", 'id,name,mimeType,modifiedTime,webViewLink,md5Checksum,size,parents').forEach(f => {
    const dir = (f.parents || [])[0] || '';
    if (f.mimeType === 'text/plain') { side[dir + '|' + f.name.replace(/\.txt$/i, '')] = f.id; return; }
    out.push({ id: f.id, name: f.name, cat: cat[dir] || '根目錄', dir: dir, mod: f.modifiedTime, md5: f.md5Checksum || '', size: Number(f.size || 0),
      url: f.webViewLink || ('https://drive.google.com/file/d/' + f.id + '/view') });
  });
  out.forEach(f => { f.side = side[f.dir + '|' + f.name.replace(/\.pdf$/i, '')] || ''; });
  return out;
}

// 上次問過之後，資料夾裡的 PDF（或同名文字檔、子資料夾）有沒有新增、修改、搬入、丟到垃圾桶。只問雲端的變動紀錄，很快。
// 查不到或出錯就回傳 true，照舊完整列出一次，不會漏掉新檔。
function pdlChanged_() {
  try {
    const saved = prop_('PDL_CHG_TOKEN');
    if (!saved) { setProp_('PDL_CHG_TOKEN', Drive.Changes.getStartPageToken().startPageToken); return true; }
    const dirs = prop_('PDL_FOLDERS').split(',').filter(Boolean);
    let token = saved, hit = !dirs.length, next = '';
    for (let i = 0; i < 10 && token; i++) {
      const r = Drive.Changes.list(token, { pageSize: 1000, includeRemoved: false, fields: 'nextPageToken,newStartPageToken,changes(file(name,mimeType,parents))' });
      (r.changes || []).forEach(c => {
        const f = c.file;
        if (hit || !f || ['application/pdf', 'text/plain', 'application/vnd.google-apps.folder'].indexOf(f.mimeType) < 0) return;
        if ((f.parents || []).some(p => dirs.indexOf(p) >= 0) && f.name !== PDL_TEXT_FOLDER_NAME_) hit = true;
      });
      next = r.newStartPageToken || r.nextPageToken || next;
      token = r.nextPageToken;
    }
    if (next) setProp_('PDL_CHG_TOKEN', next);
    return hit || !!token;   // 變動多到還沒看完：當成有變動
  } catch (e) {
    console.error('PDF 變動查詢失敗，改成完整列出：' + e);
    PropertiesService.getScriptProperties().deleteProperty('PDL_CHG_TOKEN');
    return true;
  }
}

// 同時轉換好幾份 PDF，回傳 { 檔案ID: { text, pages } }。做法和 pdlRead_ 一樣，只是一起送出。
// 超過 80 頁、檔案太大、或哪一步失敗的，不放進結果，由呼叫的地方照舊一份一份來。
function pdlReadMany_(files) {
  const out = {}, api = 'https://www.googleapis.com/drive/v3/files/', auth = pdlAuthHeader_();
  const list = files.filter(f => f.size && f.size <= PDL_PAR_BYTES_);
  if (list.length < 2) return out;
  const tmp = [];
  try {
    const jobs = [];
    UrlFetchApp.fetchAll(list.map(f => ({ url: api + f.id + '?alt=media', headers: auth, muteHttpExceptions: true }))).forEach((r, i) => {
      if (r.getResponseCode() !== 200) return;
      const raw = r.getBlob().getDataAsString('ISO-8859-1');
      let pages = '頁數未知';
      try { pages = pdsParse_(raw).pages.length; } catch (e) { console.error('pdl 讀不出頁數（' + list[i].id + '）：' + e); }
      if (pages !== '頁數未知' && pages > PDS_PAGES_) return;
      jobs.push({ id: list[i].id, raw: raw, pages: pages });
    });
    if (!jobs.length) return out;
    const B = 'pdl' + Utilities.getUuid().replace(/-/g, '');
    UrlFetchApp.fetchAll(jobs.map(j => ({
      url: 'https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id', method: 'post', headers: auth, muteHttpExceptions: true,
      contentType: 'multipart/related; boundary=' + B,
      payload: Utilities.newBlob('').setDataFromString('--' + B + '\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n' +
        JSON.stringify({ name: 'pdl-tmp-' + j.id, mimeType: 'application/vnd.google-apps.document' }) +
        '\r\n--' + B + '\r\nContent-Type: application/pdf\r\n\r\n' + j.raw + '\r\n--' + B + '--', 'ISO-8859-1').getBytes(),
    }))).forEach((r, i) => {
      if (r.getResponseCode() !== 200) { console.error('pdl 同時轉換失敗（' + jobs[i].id + '）：HTTP ' + r.getResponseCode()); return; }
      jobs[i].tmp = JSON.parse(r.getContentText()).id;
      tmp.push(jobs[i].tmp);
    });
    const ready = jobs.filter(j => j.tmp);
    if (ready.length) UrlFetchApp.fetchAll(ready.map(j => ({ url: api + j.tmp + '/export?mimeType=text%2Fplain', headers: auth, muteHttpExceptions: true }))).forEach((r, i) => {
      if (r.getResponseCode() === 200) out[ready[i].id] = { text: pdlClean_(r.getContentText('UTF-8')), pages: ready[i].pages };
    });
  } catch (e) {
    console.error('pdl 同時轉換失敗，改成一份一份來：' + e);
  } finally {
    if (tmp.length) {
      try { UrlFetchApp.fetchAll(tmp.map(id => ({ url: api + id, method: 'delete', headers: auth, muteHttpExceptions: true }))); }
      catch (e) { console.error('pdl 暫存刪除失敗：' + e); }
    }
  }
  return out;
}

// 抽取一份 PDF 的全文：轉成 Google 文件（會做 OCR）→ 匯出純文字 → 刪掉暫存文件
// Google 雲端只轉前 80 頁，超過的分段轉再接起來（PdfSplit.gs，2026-12-22）。
// 回傳 { text, pages }；看不懂的 PDF 格式照舊整份轉一次，pages 是 '頁數未知'。
// onlyIfLong 為 true 時（補查舊檔），80 頁以內就不轉換，text 是 null。
function pdlRead_(fileId, onlyIfLong) {
  const pdf = netFetch_('https://www.googleapis.com/drive/v3/files/' + fileId + '?alt=media', { headers: pdlAuthHeader_(), muteHttpExceptions: true });
  if (pdf.getResponseCode() !== 200) throw new Error('下載失敗 ' + pdf.getResponseCode());
  const blob = pdf.getBlob().setContentType('application/pdf');
  let raw = '', p = null;
  try { raw = blob.getDataAsString('ISO-8859-1'); p = pdsParse_(raw); }
  catch (e) { console.error('pdl 讀不出頁數（' + fileId + '）：' + e); }
  if (onlyIfLong && (!p || p.pages.length <= PDS_PAGES_)) return { text: null, pages: p ? p.pages.length : '頁數未知' };
  if (!p || p.pages.length <= PDS_PAGES_) return { text: pdlClean_(pdlConvert_(blob, fileId)), pages: p ? p.pages.length : '頁數未知' };
  const parts = [];
  for (let i = 0; i < p.pages.length; i += PDS_PAGES_) {
    const part = Utilities.newBlob('', 'application/pdf', 'part.pdf').setDataFromString(pdsSlice_(raw, p, i, i + PDS_PAGES_), 'ISO-8859-1').setContentType('application/pdf');
    const t = pdlConvert_(part, fileId);
    if (!t.trim()) throw new Error('第 ' + (i + 1) + ' 頁起沒有轉出文字');
    parts.push(t);
  }
  return { text: pdlClean_(parts.join('\n')), pages: p.pages.length };
}

function pdlClean_(t) {
  return t.replace(/\uFEFF/g, '').replace(/[ \t\u3000]+/g, ' ').replace(/\n{3,}/g, '\n\n').trim().slice(0, PDL_TEXT_CAP_);
}

function pdlConvert_(blob, fileId) {
  let tmpId = '';
  try {
    const tmp = Drive.Files.create({ name: 'pdl-tmp-' + fileId, mimeType: 'application/vnd.google-apps.document' }, blob, {});   // 不指定 OCR 語言（Drive 只接受 ISO 639-1 且 zh-TW 被拒）；文字型 PDF 直接轉換
    tmpId = tmp.id;
    const ex = netFetch_('https://www.googleapis.com/drive/v3/files/' + tmpId + '/export?mimeType=text%2Fplain',
      { headers: pdlAuthHeader_(), muteHttpExceptions: true });
    if (ex.getResponseCode() !== 200) throw new Error('匯出失敗 ' + ex.getResponseCode());
    return ex.getContentText('UTF-8');
  } finally {
    if (tmpId) { try { Drive.Files.remove(tmpId); } catch (e) { console.error('pdl 暫存刪除失敗：' + e); } }
  }
}

// 試算表的預覽：全部空白收成一行、只留前 2500 字；開頭是 = + - @ 的加單引號，免得被當公式
function pdlPreview_(t) {
  const p = String(t || '').replace(/\s+/g, ' ').trim().slice(0, PDL_TEXT_MAX_);
  return /^[=+\-@]/.test(p) ? "'" + p : p;
}

const PDL_SUM_SYS_ = '你是整理助手。請用繁體中文（台灣用語）把內容整理成 3 到 5 個重點，每點一行，以「•」開頭，每點不超過 60 字。只根據內容，不要捏造，不要加開場白。';
const PDL_SUM_OPT_ = { maxTokens: 500, feature: 'PDF總整理' };
function pdlSummaryFmt_(out) {
  const t = String(out || '').replace(/\s+$/, '').slice(0, 800);
  return /^[=+\-@]/.test(t) ? "'" + t : t || '（沒有產生重點，請看全文）';
}

// 2026-12-25 省 OpenAI 額度（彥彬選「改用Gemini」）：重點先用 Gemini（金鑰同影片總結的 GEMINI_API_KEY），
// Gemini 失敗（額度用完、忙碌、沒回內容）或還沒設 Gemini 金鑰時，才退回原本的 OpenAI。
const PDL_GEM_MAX_OUT_ = 4096;   // Gemini 回覆上限（含思考），重點本身只要幾百字
// 2027-01-02（彥彬選「照建議修」，OpenAI 不加值）：Gemini 回 429（每天額度用完）時不再改用 OpenAI，
// 記下暫停到 Gemini 額度重置（太平洋時間午夜，台北約 16:00），重點先留空，重置後由 pdlCheck_ 補寫。
const PDL_GEM_PAUSE_ = 'PDL_GEM_PAUSE_UNTIL';   // 指令碼屬性：暫停到這個時間（毫秒）
const PDL_SUM_WAIT_ = 'PDL_SUM_WAITING';        // 指令碼屬性：有重點因暫停還沒寫

// 下一次太平洋時間午夜（Gemini 每天額度重置），會跟著夏令時間變
function pdlGemReset_(now) {
  now = now || new Date();
  const d = Utilities.formatDate(now, 'America/Los_Angeles', 'yyyy-MM-dd');
  const off = Utilities.formatDate(now, 'America/Los_Angeles', 'Z');   // 例如 -0800
  const mid = Date.parse(d + 'T00:00:00' + off.slice(0, 3) + ':' + off.slice(3));
  return mid + 24 * 60 * 60 * 1000 + 5 * 60 * 1000;   // 隔天午夜再多等 5 分鐘
}
function pdlGemPaused_() { return Number(prop_(PDL_GEM_PAUSE_) || 0) > Date.now(); }
// day 為 true（每天額度用完）暫停到重置；否則（每分鐘限制）只暫停 10 分鐘
function pdlGemPause_(day) {
  if (pdlGemPaused_()) return;
  setProp_(PDL_GEM_PAUSE_, String(day ? pdlGemReset_() : Date.now() + 10 * 60 * 1000));
  usageAdd_(PDL_SUM_OPT_.feature, day ? 'Gemini額度用完' : 'Gemini每分鐘限制', 1);
}

function pdlGeminiReq_(text, model) {
  return {
    url: 'https://generativelanguage.googleapis.com/v1beta/models/' + model + ':generateContent',
    method: 'post', contentType: 'application/json', muteHttpExceptions: true,
    headers: { 'x-goog-api-key': prop_('GEMINI_API_KEY') },
    payload: JSON.stringify({
      systemInstruction: { parts: [{ text: PDL_SUM_SYS_ }] },
      contents: [{ role: 'user', parts: [{ text: String(text || '') }] }],
      generationConfig: { temperature: 0.2, maxOutputTokens: PDL_GEM_MAX_OUT_ },
    }),
  };
}

// 讀 Gemini 回應：成功回傳 { text, tokens }，額度用完（429）回傳 { quota: true }，其他失敗回傳 null
function pdlGeminiParse_(res) {
  if (res.getResponseCode() === 429) {   // 額度或速度限制：內容提到 PerDay 才算每天額度用完
    const b = res.getContentText();
    console.error('PDF 重點 Gemini 429：' + b.slice(0, 200));
    return { quota: true, day: /PerDay/i.test(b) };
  }
  if (res.getResponseCode() !== 200) { console.error('PDF 重點 Gemini HTTP ' + res.getResponseCode() + '：' + res.getContentText().slice(0, 200)); return null; }
  let j; try { j = JSON.parse(res.getContentText()); } catch (e) { return null; }
  const ps = (j.candidates && j.candidates[0] && j.candidates[0].content && j.candidates[0].content.parts) || [];
  const text = ps.filter(p => !p.thought).map(p => p.text || '').join('').trim();
  if (!text) return null;
  return { text: text, tokens: (j.usageMetadata && j.usageMetadata.totalTokenCount) || 0 };
}

// 一份用 Gemini（依序試 GEMINI_MODELS_ 的型號）；回傳 { text }，或 { quota, day }（有型號被限制、其他型號也沒成功；day＝每個型號都是每天額度用完），或 {}（其他失敗）
function pdlSummaryGemini_(text) {
  if (!prop_('GEMINI_API_KEY')) return {};
  let quota = 0, day = false;
  for (const model of GEMINI_MODELS_) {
    try {
      const req = pdlGeminiReq_(text, model), url = req.url;
      delete req.url;
      const g = pdlGeminiParse_(UrlFetchApp.fetch(url, req));
      if (g && g.quota) { quota++; day = day || g.day; continue; }
      if (g) {
        usageAdd_(PDL_SUM_OPT_.feature, 'Gemini次數', 1);
        if (g.tokens) usageAdd_(PDL_SUM_OPT_.feature, 'Gemini tokens', g.tokens);
        return { text: pdlSummaryFmt_(g.text) };
      }
    } catch (e) { console.error('PDF 重點 Gemini（' + model + '）失敗：' + e); }
  }
  return quota ? { quota: true, day: day && quota === GEMINI_MODELS_.length } : {};
}

// 一份：先 Gemini。Gemini 額度用完（或暫停中）就回傳 ''，等額度重置再補寫，不用 OpenAI；
// 沒有 Gemini 金鑰、或 Gemini 其他原因失敗時才用 OpenAI。都失敗就回傳一個標記，不會一直重試。
function pdlSummary_(text) {
  if (prop_('GEMINI_API_KEY')) {
    if (pdlGemPaused_()) return '';
    const g = pdlSummaryGemini_(text);
    if (g.text) return g.text;
    if (g.quota) { pdlGemPause_(g.day); return ''; }   // 被限制就先不寫、也不改用 OpenAI，等下一輪
  }
  try {
    return pdlSummaryFmt_(callOpenAI_(PDL_SUM_SYS_, [{ role: 'user', content: text }], false, null, PDL_SUM_OPT_));
  } catch (e) {
    console.error('PDF 重點產生失敗：' + e);
    return '（重點產生失敗，請看全文）';
  }
}

// 好幾份一起產生重點，回傳與 texts 同順序的陣列；同時送出的用 Gemini 第一個型號，
// 個別失敗的改用 pdlSummary_ 單獨再試（換 Gemini 其他型號，最後才用 OpenAI）
function pdlSummaryMany_(texts) {
  const out = texts.map(() => '');
  if (prop_('GEMINI_API_KEY') && pdlGemPaused_()) return out;   // Gemini 額度用完暫停中：先不寫，等重置
  if (texts.length > 1 && prop_('GEMINI_API_KEY')) {
    try {
      let n = 0, tk = 0;
      UrlFetchApp.fetchAll(texts.map(t => pdlGeminiReq_(t, GEMINI_MODELS_[0]))).forEach((r, i) => {
        const g = pdlGeminiParse_(r);
        if (!g || g.quota) return;
        n++; tk += g.tokens;
        out[i] = pdlSummaryFmt_(g.text);
      });
      if (n) usageAdd_(PDL_SUM_OPT_.feature, 'Gemini次數', n);
      if (tk) usageAdd_(PDL_SUM_OPT_.feature, 'Gemini tokens', tk);
    } catch (e) { console.error('PDF 重點 Gemini 同時產生失敗，改成一份一份來：' + e); }
  }
  return out.map((s, i) => s || pdlSummary_(texts[i]));
}

// 同步：列出 PDF → 合併舊的抽取結果 → 抽取還沒有內容的、補存缺少的全文（有時間預算）→ 寫回試算表。
// 抽取失敗的記下來、不會一直重試（檔案改過才會再抽）。budgetMs 為 0 時只列出與合併，不抽取。
function pdlSync_(budgetMs) {
  const started = Date.now();
  const files = pdlCollect_();
  if (files === null) return { ok: false, error: '找不到雲端「' + PDL_FOLDER_NAME_ + '」資料夾', pending: 0 };
  PropertiesService.getScriptProperties().setProperty('PDL_LAST_LIST', String(Date.now()));
  const sh = pdlSheet_();
  sh.getRange(1, 9).setValue(PDL_VER_);
  const textFid = pdlTextFolderId_();
  const txtZero = {}, txtSize = {};
  const txtMap = pdlTextMap_(textFid, txtZero, txtSize);
  sh.getRange(2, 10).setValue('頁數');
  sh.getRange(2, 12).setValue('內容指紋');   // L 欄：檔案內容的 md5，修改時間變了但內容一樣就不重做
  const old = {};
  if (sh.getLastRow() >= 3) {
    sh.getRange(3, 1, sh.getLastRow() - 2, 12).getValues().forEach(r => { if (r[4]) old[String(r[4])] = r; });
  }
  pdmApply_(files, old);   // 影片總結分成影片／圖文（PdfMedia.gs）
  const rows = files.map(f => {
    const o = old[f.id];
    const sameMod = o && (String(o[5]) === String(Date.parse(f.mod)) || (!!f.md5 && String(o[11]) === f.md5));
    const garbled = o && f.side && pdlHan_(o[6]) < PDL_MIN_TEXT_ && String(o[7]).indexOf(PDL_SIDE_TAG_) < 0;   // 之前抽不到中文、又有同名文字檔：重抽一次
    const okKeep = sameMod && !garbled && o[6] && String(o[7]).indexOf('已整理') === 0;
    const failKeep = sameMod && !garbled && String(o[7]).indexOf('抽取失敗' + PDL_FAIL_TAG_) === 0;   // 舊版的失敗標記不算，會重抽
    const pages = (okKeep || failKeep) ? String(o[9] === undefined ? '' : o[9]) : '';
    return { f: f, pages: pages,
      recheck: !!okKeep && (!pages || pages.indexOf('重試') === 0) && (txtSize[f.id + '.txt'] || 0) > PDL_RECHECK_BYTES_,   // 舊的長全文：補查是不是只抽到第 80 頁
      text: okKeep ? String(o[6]) : '', full: '', ok: !!okKeep, failed: !!failKeep,
      status: (okKeep || failKeep) ? String(o[7]) : '', keptFromSheet: !!okKeep,
      summary: okKeep ? String(o[8] || '') : '',
      needText: !!okKeep && (!txtMap[f.id + '.txt'] || !!txtZero[f.id + '.txt']) };   // 已整理但還沒有全文檔：補抽補存
  });
  rows.sort((a, b) => a.f.cat.localeCompare(b.f.cat) || a.f.name.localeCompare(b.f.name));
  const now = Utilities.formatDate(new Date(), TZ, 'yyyy-MM-dd HH:mm');
  // 抽取用自己的時間（不含列出檔案的時間）：2026-12-22 查出，列出檔案就吃掉 4 分鐘，新檔永遠排不到。
  // 同時設硬性上限（GAS 單次最多 6 分鐘），超過就停，寫回試算表才不會整次白跑。
  const extStart = Date.now();
  const listSecs = Math.round((extStart - started) / 1000);
  const todo = rows.filter(r => !r.ok && !r.failed), pre = {};
  let attempted = 0, extracted = 0, exFailed = 0, summaries = 0, checked = 0, refilled = 0;
  for (const r of rows) {
    if ((r.ok && !r.needText && !r.recheck) || r.failed) continue;
    if (!budgetMs || Date.now() - extStart > budgetMs || Date.now() > started + PDL_EXTRACT_DEADLINE_) break;
    if (r.ok && !r.needText) {   // 補查頁數：超過 80 頁的重抽完整全文，預覽與重點沿用
      checked++;
      try {
        const x = pdlRead_(r.f.id, true);
        if (x.text !== null) { pdlSaveText_(textFid, r.f.id, x.text, txtMap); refilled++; }
        r.pages = String(x.pages); r.recheck = false;
      } catch (e) {   // 失敗最多試 3 次，之後標記下來，不會一直重跑
        console.error('pdl 補查頁數失敗（' + r.f.name + '）：' + e);
        const n = Number((/^重試(\d)/.exec(r.pages) || [])[1] || 0) + 1;
        r.pages = n < 3 ? '重試' + n : '補查失敗（' + String(e && e.message || e).slice(0, 60) + '）';
        if (n >= 3) r.recheck = false;
      }
      continue;
    }
    if (!r.ok && !pre[r.f.id] && !r.tried) {   // 接下來幾份還沒抽的一起轉；沒轉成的留給下面一份一份來
      const group = todo.filter(x => !x.ok && !x.failed && !x.tried).slice(0, PDL_PAR_);
      group.forEach(x => { x.tried = true; });
      Object.assign(pre, pdlReadMany_(group.map(x => x.f)));
      pdlSaveMany_(textFid, group.map(x => x.f.id).filter(id => pre[id]), pre, txtMap);
    }
    attempted++;
    if (r.ok) {   // 只缺全文：重抽一次存全文，預覽與重點沿用原來的
      try { const x = pdlReadBest_(r.f), t = x.text; r.pages = String(x.pages); try { pdlSaveText_(textFid, r.f.id, t, txtMap); } catch (e) { console.error('pdl 全文存檔失敗（' + r.f.name + '）：' + e); } }
      catch (e) { console.error('pdl 補全文失敗（' + r.f.name + '）：' + e); }
      r.needText = false;
      continue;
    }
    try {
      const x = pdlReadBest_(r.f, pre[r.f.id]), t = x.text;
      delete pre[r.f.id];
      r.pages = String(x.pages);
      // 抽到的是空字串：不能當成「已整理」（下一輪會被判成沒抽過，一直重抽、狀態又被改回待抽取）。記成失敗，檔案改過才會再抽。
      if (String(t || '').trim().length < PDL_MIN_TEXT_) throw new Error('沒有文字（可能是掃描檔，或 Drive 無法辨識）');
      if (!x.saved) { try { pdlSaveText_(textFid, r.f.id, t, txtMap); } catch (e) { console.error('pdl 全文存檔失敗（' + r.f.name + '）：' + e); } }
      r.full = t; r.text = pdlPreview_(t); r.ok = true; r.needText = false; r.status = '已整理（' + now + (r.f.side && pdlHan_(r.text) < PDL_MIN_TEXT_ || x.side ? PDL_SIDE_TAG_ : '') + '）';
      extracted++;
    } catch (e) {
      console.error('PDF 抽取失敗（' + r.f.name + '）：' + e);
      r.failed = true; exFailed++; r.status = '抽取失敗' + PDL_FAIL_TAG_ + (r.f.side ? PDL_SIDE_TAG_ : '') + '（' + String(e && e.message || e).slice(0, 60) + '）';
    }
  }
  // 重點：已抽到文字但還沒有重點的，逐份產生。原本和抽取共用同一段時間，抽取一拖長重點就永遠排不到（2026-12-22 查出）。
  // 現在用自己的時間預算（PDL_SUMMARY_MS_），總時間仍在 GAS 6 分鐘內；15 分鐘檢查（budgetMs 0）不產生重點，由觸發器做。
  const sumStart = Date.now();
  const sumTodo = [];
  for (const r of rows) {
    if (!r.ok || r.summary) continue;
    // 內文太短或是空的，不交給 AI 產生重點（否則會編出看起來不相干的內容）
    if (String(r.full || r.text || '').trim().length < PDL_MIN_TEXT_) { r.summary = '（沒有文字，無法產生重點）'; continue; }
    sumTodo.push(r);
  }
  for (let i = 0; i < sumTodo.length; i += PDL_SUM_PAR_) {
    if (!budgetMs || Date.now() - sumStart > PDL_SUMMARY_MS_ || Date.now() > started + PDL_SUMMARY_DEADLINE_) break;
    const group = sumTodo.slice(i, i + PDL_SUM_PAR_);
    const res = pdlSummaryMany_(group.map(r => (r.full || r.text).slice(0, PDL_SUMMARY_IN_)));
    group.forEach((r, k) => { r.summary = res[k]; if (res[k]) summaries++; });
  }
  // Gemini 額度用完暫停中、還有重點沒寫：記下來，這些不算待辦（5 分鐘觸發器可以先移除），重置後 pdlCheck_ 會再叫起來補寫
  const sumWait = prop_('GEMINI_API_KEY') && pdlGemPaused_() ? rows.filter(r => r.ok && !r.summary).length : 0;
  if (sumWait) setProp_(PDL_SUM_WAIT_, String(sumWait));
  else if (budgetMs > 0 && prop_(PDL_SUM_WAIT_)) PropertiesService.getScriptProperties().deleteProperty(PDL_SUM_WAIT_);
  // 孤兒全文檔：PDF 不在資料夾（可能是小莫搬檔時暫時不在）→ 先記下第一次找不到的時間，連續一天都找不到才移到垃圾桶
  // 只有列出的 PDF 不是空的才做，避免清單異常時誤刪
  if (files.length) {
    const missing = pdlLoadMissing_();
    const live = {};
    files.forEach(f => { live[f.id + '.txt'] = true; });
    Object.keys(txtMap).forEach(name => {
      if (live[name]) { delete missing[name]; return; }
      if (!missing[name]) { missing[name] = Date.now(); return; }
      if (Date.now() - missing[name] >= PDL_ORPHAN_GRACE_MS_) {
        try { DriveApp.getFileById(txtMap[name]).setTrashed(true); delete missing[name]; }
        catch (e) { console.error('pdl 孤兒全文移除失敗（' + name + '）：' + e); }
      }
    });
    pdlSaveMissing_(missing);
  }
  const kept = rows.filter(r => r.ok && r.keptFromSheet).length;
  const fresh = rows.filter(r => r.ok && !r.keptFromSheet).length;
  const okN = rows.filter(r => r.ok).length;
  const fullN = rows.filter(r => r.ok && txtMap[r.f.id + '.txt']).length;   // 已有全文檔的份數
  sh.getRange(1, 2).setValue('保留 ' + kept + ' 份・本次新抽 ' + fresh + ' 份・待抽 ' + rows.filter(r => !r.ok && !r.failed).length + ' 份・全文已存 ' + fullN + ' 份、缺 ' + (okN - fullN) + ' 份・更新於 ' + now);
  // 開頭是 = + - @ 的文字要補單引號，不然寫回去會變成公式。讀出來時單引號會不見，所以沿用的舊列每次也要補（2026-12-24）
  const plain = t => /^[=+\-@]/.test(String(t)) ? "'" + t : t;
  const values = rows.map(r => [plain(r.f.cat), plain(r.f.name), Utilities.formatDate(new Date(Date.parse(r.f.mod)), TZ, 'yyyy-MM-dd HH:mm'), r.f.url, r.f.id,
    String(Date.parse(r.f.mod)), plain(r.text), r.status || '待抽取', plain(r.summary || ''), r.pages]);
  const last = Math.max(sh.getLastRow(), 3);
  // 不先清空整張表：直接覆蓋要寫的範圍，多出來的舊列才清掉（避免中途失敗時內容整片消失）
  if (last - 2 > values.length) sh.getRange(3 + values.length, 1, last - 2 - values.length, 10).clearContent();
  if (last - 2 > values.length) sh.getRange(3 + values.length, 12, last - 2 - values.length, 1).clearContent();
  if (values.length) {
    if (sh.getMaxRows() < 2 + values.length) sh.insertRowsAfter(sh.getMaxRows(), 2 + values.length - sh.getMaxRows());
    sh.getRange(3, 1, values.length, 10).setValues(values);
    sh.getRange(3, 12, values.length, 1).setValues(rows.map(r => [r.ok || r.failed ? r.f.md5 : '']));
  }
  pdlSelfTestOnce_(sh);   // 每次部署只跑一次（改 PDL_SELFTEST_TAG_ 才會再跑）；15 分鐘檢查也會跑到，所以不會卡在沒有待抽的時候
  const pending = rows.filter(r => (!r.ok && !r.failed) || (r.ok && !r.summary && !sumWait) || r.needText || r.recheck).length;
  if (budgetMs > 0) {   // 最近一次抽取的紀錄，寫在 K4（方便查為什麼沒抽）
    const waiting = rows.filter(r => !r.ok && !r.failed).length;
    sh.getRange(4, 11).setValue('最近一次（' + now + '）：列出 ' + listSecs + ' 秒；抽取嘗試 ' + attempted + ' 份（成功 ' + extracted + '、失敗 ' + exFailed + '）；待抽 ' + waiting + ' 份；新寫重點 ' + summaries + ' 份；補查頁數 ' + checked + ' 份（補齊 ' + refilled + '）；總待辦 ' + pending + ' 份' + (sumWait ? '；Gemini 額度用完，' + sumWait + ' 份重點等重置後補寫' : '') + '；共 ' + Math.round((Date.now() - started) / 1000) + ' 秒');
  }
  return { ok: true, total: rows.length, pending: pending };
}

// 5 分鐘觸發器：一直抽到沒有待抽為止，然後自己移除
function pdlTick_body() {
  // 2027-01-02：每日排程執行時間上限（約 90 分鐘）會擋住影片上傳觸發器；PDF 整理今天已超過 20 分鐘就先停，明天再接著做
  try { const st = JSON.parse(prop_('SCHED_STATS') || '{}'); if (st.day === usageToday_() && ((st.t || {}).pdlTick || 0) > 1200) return '今天 PDF 整理已超過 20 分鐘，先停，讓影片上傳用完排程額度。'; } catch (e) { console.error('PDF 用量檢查失敗：' + e); }
  const r = pdlSync_(PDL_BUDGET_MS_);   // 抽取與重點都在這裡做
  try { pdlLinksStep_(); } catch (e) { console.error('原連結抽取略過：' + e); }   // 2027-01-01 原連結抽取（PdfLinks.gs）：只讀全文、失敗不影響其他流程
  const triggers = ScriptApp.getProjectTriggers().filter(t => t.getHandlerFunction() === PDL_TICK);
  if ((r.ok && r.pending > 0) || pdlLinksPending_()) {   // 原連結還沒抽完也保留 5 分鐘觸發器
    if (!triggers.length) ScriptApp.newTrigger(PDL_TICK).timeBased().everyMinutes(5).create();
  } else {
    triggers.forEach(t => ScriptApp.deleteTrigger(t));
  }
  return r;
}

// 定時檢查（ytUploadNow 呼叫）：每小時一次，只問雲端有沒有變動；有才裝 5 分鐘觸發器去做
function pdlCheck_() {
  try {
    if (!throttleDue_('pdlCheck', PDL_CHECK_EVERY_MS_)) return;
    if (ScriptApp.getProjectTriggers().some(t => t.getHandlerFunction() === PDL_TICK)) return;   // 還在處理上一批，做完再看
    const changed = pdlChanged_();
    const last = Number(prop_('PDL_LAST_LIST') || 0);
    const sumDue = !!prop_(PDL_SUM_WAIT_) && !pdlGemPaused_();   // Gemini 額度重置了、還有重點沒寫：叫起來補寫
    if (!changed && !sumDue && Date.now() - last < PDL_FULL_EVERY_MS_) return;
    ScriptApp.newTrigger(PDL_TICK).timeBased().everyMinutes(5).create();
  } catch (e) { console.error('PDF 總整理失敗：' + e); }
}

// 小乖主頁讀取（只讀試算表，不呼叫 Drive，很快）
function pdlApi_() {
  const sh = pdlSheet_();
  const items = sh.getLastRow() >= 3 ? sh.getRange(3, 1, sh.getLastRow() - 2, 9).getValues() : [];
  const cats = {}, order = [];
  items.forEach(r => {
    const c = String(r[0] || '根目錄');
    if (!cats[c]) { cats[c] = []; order.push(c); }
    cats[c].push({ id: String(r[4]), name: String(r[1]), mod: String(r[2]), url: String(r[3]), text: String(r[6] || ''), summary: String(r[8] || ''), ready: String(r[7]).indexOf('已整理') === 0 });
  });
  return { ok: true, at: Utilities.formatDate(new Date(), TZ, 'yyyy-MM-dd HH:mm'), total: items.length,
    pending: items.filter(r => String(r[7]).indexOf('已整理') !== 0).length,
    cats: order.map(c => ({ name: c, items: cats[c] })) };
}

// ===== 全文：看全文、全文搜尋、小乖問 PDF（讀 <檔案ID>.txt）=====

// 讀所有已整理的文件的全文（平行抓取，超過時間就停，回傳已讀到的部分）
function pdlDocs_(budgetMs) {
  const started = Date.now();
  const sh = pdlSheet_();
  const rows = sh.getLastRow() >= 3 ? sh.getRange(3, 1, sh.getLastRow() - 2, 9).getValues() : [];
  const map = pdlTextMap_(pdlTextFolderId_());
  const docs = [], need = [];
  rows.forEach(r => {
    if (String(r[7]).indexOf('已整理') !== 0) return;
    const d = { id: String(r[4]), name: String(r[1]), cat: String(r[0]), url: String(r[3]), mod: String(r[2]), text: String(r[6] || '') };
    docs.push(d);
    const fid = map[d.id + '.txt'];
    if (fid) need.push({ d: d, fid: fid, got: false });
  });
  for (let i = 0; i < need.length; i += 20) {
    if (Date.now() - started > budgetMs) break;
    const batch = need.slice(i, i + 20);
    const res = UrlFetchApp.fetchAll(batch.map(x => ({ url: 'https://www.googleapis.com/drive/v3/files/' + x.fid + '?alt=media', headers: pdlAuthHeader_(), muteHttpExceptions: true })));
    res.forEach((resp, j) => { if (resp.getResponseCode() === 200) { batch[j].d.text = resp.getContentText('UTF-8'); batch[j].got = true; } });
  }
  return { docs: docs, partial: need.some(x => !x.got) };
}

// 看全文：有全文檔就給全文，沒有就給試算表的預覽
function pdlTextApi_(id) {
  if (!/^[A-Za-z0-9_-]{10,}$/.test(id)) return { ok: false, error: '檔案編號不對' };
  const map = pdlTextMap_(pdlTextFolderId_());
  const fid = map[id + '.txt'];
  if (fid) {
    const r = UrlFetchApp.fetch('https://www.googleapis.com/drive/v3/files/' + fid + '?alt=media', { headers: pdlAuthHeader_(), muteHttpExceptions: true });
    if (r.getResponseCode() === 200) return { ok: true, text: r.getContentText('UTF-8'), full: true };
  }
  const sh = pdlSheet_();
  const rows = sh.getLastRow() >= 3 ? sh.getRange(3, 1, sh.getLastRow() - 2, 9).getValues() : [];
  const hit = rows.find(r => String(r[4]) === id);
  return { ok: true, text: hit ? String(hit[6] || '') : '', full: false };
}

// 全文搜尋：每個詞都要出現在檔名或內容裡（不分大小寫）
function pdlSearch_(q) {
  q = String(q || '').trim().slice(0, 100);
  if (!q) return { ok: true, hits: [], partial: false };
  const terms = q.toLowerCase().split(/\s+/).filter(Boolean);
  const r = pdlDocs_(PDL_SEARCH_MS_);
  const hits = [];
  r.docs.forEach(d => {
    const hay = (d.name + '\n' + d.text).toLowerCase();
    if (!terms.every(t => hay.indexOf(t) >= 0)) return;
    const at = d.text.toLowerCase().indexOf(terms[0]);
    const snip = at >= 0
      ? (at > 40 ? '…' : '') + d.text.slice(Math.max(0, at - 40), at + terms[0].length + 80).replace(/\s+/g, ' ') + '…'
      : d.text.slice(0, 120).replace(/\s+/g, ' ');
    hits.push({ id: d.id, name: d.name, cat: d.cat, url: d.url, mod: d.mod, snippet: snip });
  });
  return { ok: true, hits: hits.slice(0, 50), total: hits.length, partial: r.partial };
}

// 問題拆成「雙字詞」（中文沒有空白，雙字比較準），去掉常見的虛詞
function pdlGrams_(q) {
  const STOP = ['怎麼', '什麼', '如何', '請問', '可以', '這個', '那個', '哪些', '有沒', '沒有', '一下', '告訴', '還是', '麼寫', '嗎我'];
  const clean = String(q).toLowerCase().replace(/[\s，。？?！!、：:；;「」『』（）()\-“”"'《》]+/g, '');
  const set = {};
  for (let i = 0; i + 1 < clean.length; i++) {
    const g = clean.slice(i, i + 2);
    if (STOP.indexOf(g) < 0) set[g] = true;
  }
  return Object.keys(set).slice(0, 40);
}

// 問小乖：找出最相關的段落（附出處），只根據這些段落用 AI 回答
function pdlAsk_(q) {
  q = String(q || '').trim().slice(0, 300);
  if (!q) return { ok: false, error: '請輸入問題' };
  const grams = pdlGrams_(q);
  if (!grams.length) return { ok: true, answer: '請把問題說得更具體一點，例如「封面標題怎麼寫」。', sources: [], partial: false };
  const r = pdlDocs_(PDL_ASK_MS_);
  const chunks = [];
  const need = Math.min(2, grams.length);
  r.docs.forEach(d => {
    const t = d.text;
    for (let i = 0; i < t.length; i += 500) {
      const piece = t.slice(i, i + 700);
      const low = piece.toLowerCase();
      let score = 0;
      grams.forEach(g => { if (low.indexOf(g) >= 0) score++; });
      if (score >= need) chunks.push({ d: d, piece: piece, score: score });
    }
  });
  chunks.sort((a, b) => b.score - a.score);
  const top = chunks.slice(0, 6);
  if (!top.length) return { ok: true, answer: '在 PDF 總整理裡找不到和這個問題相關的內容。可以換個關鍵字再問。', sources: [], partial: r.partial };
  const ctx = top.map((c, i) => '[' + (i + 1) + ']（檔名：' + c.d.name + '）\n' + c.piece).join('\n\n');
  const ans = callOpenAI_('你是「彥彬」的特助小乖。只能根據下面的 PDF 摘錄回答，用繁體中文（台灣用語）。先給結論，再補說明。摘錄裡沒有寫到的，就直接說「PDF 裡沒有寫到」，不要猜，也不要補充摘錄以外的內容。引用時在句末用 [1]、[2] 標出摘錄編號。',
    [{ role: 'user', content: '問題：' + q + '\n\nPDF 摘錄：\n\n' + ctx }], false, null, { maxTokens: 900, temperature: 0.2, feature: '小乖問PDF' });
  return {
    ok: true,
    answer: String(ans || '').trim() || '小乖這次沒有回答出來，請再問一次。',
    sources: top.map((c, i) => ({ n: i + 1, name: c.d.name, cat: c.d.cat, url: c.d.url, snippet: c.piece.replace(/\s+/g, ' ').slice(0, 120) })),
    partial: r.partial
  };
}

// Code.gs 的入口（pdfText、pdfSearch、pdfAsk；呼叫前已檢查同步密碼）
function pdlRoute_(body) {
  if (body.action === 'pdfText') return pdlTextApi_(String(body.id || ''));
  if (body.action === 'pdfSearch') return pdlSearch_(body.q);
  if (body.action === 'pdfAsk') return pdlAsk_(body.q);
  return { ok: false, error: '未知的操作' };
}

// 手動執行用（編輯器下拉選單）：列出＋抽取（有時間預算，抽不完就由觸發器接著做）
function syncPdfLibrary() { return pdlTick(); }
