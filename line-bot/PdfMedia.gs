// 影片總結分成「影片／圖文」（2026-12-22 彥彬指示「PDF 小莫有分成 影片跟圖文 重新整理分類」）
// 只改試算表與主頁顯示的分類名稱，不搬、不刪雲端檔案。判斷順序：
//   1. 雲端「影片總結媒體類型對照.json」：{ "類型": { "<檔案ID>": "影片|圖文|其他" } }，人工核對過的
//   2. 小莫的「影片總結新資料回流.json」：資料[].標題＋媒體類型（影片內容／圖文內容／待分類），用標題對檔名
//   3. PDF 內文的「媒體類型：影片內容」這一行
//   0. 檔名是「影片總結日報」「每日彙整」的整批報表，一律放「其他」，不是單篇
//   都沒有就放「待確認」，不猜。小莫補好標註後，下一次同步會自動歸位。
// 對照檔含私人內容的標題，只放雲端，不寫進公開的 GitHub 倉庫。
const PDM_CAT_RE_ = /^14-影片總結/;
const PDM_DAILY_RE_ = /影片總結日報|每日彙整/;
const PDM_MAP_NAME_ = '影片總結媒體類型對照.json';
const PDM_MUSE_NAME_ = '影片總結新資料回流.json';
const PDM_CATS_ = { '影片': '14-1 影片總結', '圖文': '14-2 圖文總結', '待確認': '14-3 總結待確認', '其他': '14-4 日報舊版其他' };

// 同名檔可能有好幾份（舊的還沒丟）：只讀自己擁有、最新改過的那一份；找不到回傳 null
function pdmReadJson_(name) {
  const r = Drive.Files.list({ q: "name = '" + name + "' and trashed = false and 'me' in owners", orderBy: 'modifiedTime desc', pageSize: 1, fields: 'files(id)' });
  const f = (r.files || [])[0];
  if (!f) return null;
  return JSON.parse(DriveApp.getFileById(f.id).getBlob().getDataAsString('UTF-8').replace(/^\uFEFF/, ''));
}

// 標題與檔名只比文字：去掉副檔名、標點、空白、表情符號
function pdmKey_(s) {
  return String(s || '').replace(/\.pdf$/i, '').normalize('NFKC').replace(/[^\p{L}\p{N}]+/gu, '').toLowerCase();
}

function pdmType_(s) {
  const m = /^\s*(影片|圖文)/.exec(String(s || ''));
  return m ? m[1] : '';
}

// 讀兩份對照。任何一份讀不到就丟出錯誤，由 pdmApply_ 沿用上次的分類，不會整類變成待確認。
function pdmLoad_() {
  const own = pdmReadJson_(PDM_MAP_NAME_), muse = pdmReadJson_(PDM_MUSE_NAME_);
  if (!own || !own['類型']) throw new Error('找不到「' + PDM_MAP_NAME_ + '」');
  if (!muse || !Array.isArray(muse['資料'])) throw new Error('找不到「' + PDM_MUSE_NAME_ + '」');
  const byTitle = {};
  muse['資料'].forEach(x => {
    const k = pdmKey_(x['標題']), t = pdmType_(x['媒體類型']);
    if (!k || !t) return;
    byTitle[k] = byTitle[k] && byTitle[k] !== t ? '衝突' : t;   // 同標題卻有兩種標註：不採用
  });
  return { byId: own['類型'], byTitle: byTitle };
}

function pdmClassify_(file, text, maps) {
  const own = maps.byId[file.id];
  if (own && PDM_CATS_[own]) return own;
  if (PDM_DAILY_RE_.test(file.name)) return '其他';
  const k = pdmKey_(file.name);
  const t = maps.byTitle[k] || maps.byTitle[k.replace(/^\d{1,3}/, '').replace(/20\d{6}$/, '')];   // 檔名可能帶編號與日期
  if (t === '影片' || t === '圖文') return t;
  return pdmType_((/媒體類型\s*[：:]\s*(影片|圖文)/.exec(String(text || '')) || [])[1]) || '待確認';
}

// 改寫影片總結各檔的分類；old 是試算表上次的列（以檔案 ID 為鍵）
function pdmApply_(files, old) {
  const mine = files.filter(f => PDM_CAT_RE_.test(f.cat));
  if (!mine.length) return;
  let maps = null;
  try { maps = pdmLoad_(); } catch (e) { console.error('影片／圖文對照讀取失敗，沿用上次分類：' + e); }
  mine.forEach(f => {
    const o = old[f.id];
    if (maps) f.cat = PDM_CATS_[pdmClassify_(f, o && o[6], maps)];
    else f.cat = o && /^14-[1-4] /.test(String(o[0])) ? String(o[0]) : PDM_CATS_['待確認'];
  });
}
