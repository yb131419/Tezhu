// 網頁圖片上傳代理（2027-01-02）：網頁不再放圖床金鑰，改把圖片送到這裡，由 Apps Script 代為上傳。
// 金鑰存在指令碼屬性 IMGBB_KEY；設定方式見 setImgbbKey（一次性）。
// 限制：只收圖片、網頁先縮圖（base64 約 8MB 內）、每天最多 200 張，避免變成任何人都能用的公開上傳入口。

const IMG_UP_DAILY_MAX = 200;
const IMG_UP_MAX_B64 = 8 * 1024 * 1024;   // base64 約 8MB；網頁先縮到 2048px 的 JPEG，通常 1–2MB

function imgUploadHandle_(body) {
  const b64 = String(body.image || '').replace(/^data:image\/[a-z+]+;base64,/, '');
  const mime = String(body.mime || '');
  if (!/^image\/(jpeg|png|gif|webp)$/.test(mime)) return json_({ ok: false, error: '只接受圖片' });
  if (!b64 || b64.length > IMG_UP_MAX_B64) return json_({ ok: false, error: '圖片太大（網頁會自動縮圖，請重試）' });

  const key = prop_('IMGBB_KEY');
  if (!key) return json_({ ok: false, error: '上傳功能尚未設定' });

  const day = Utilities.formatDate(new Date(), 'Asia/Taipei', 'yyyyMMdd');
  const cache = CacheService.getScriptCache();
  const cacheKey = 'imgup_' + day;
  const used = Number(cache.get(cacheKey) || 0);
  if (used >= IMG_UP_DAILY_MAX) return json_({ ok: false, error: '今天的上傳次數已到上限' });
  cache.put(cacheKey, String(used + 1), 21600);

  const res = UrlFetchApp.fetch('https://api.imgbb.com/1/upload', {
    method: 'post',
    payload: { key: key, image: b64 },
    muteHttpExceptions: true,
  });
  let data = {};
  try { data = JSON.parse(res.getContentText()); } catch (err) { data = {}; }
  if (data.success && data.data && data.data.url) return json_({ ok: true, url: data.data.url });
  return json_({ ok: false, error: '圖片上傳失敗，請稍後再試' });
}

// 一次性設定（不要改函式名，要保留無底線才會出現在選單）：
// 1. 在下一行引號裡貼上金鑰，執行一次 setImgbbKey，看到「已設定」即可。
// 2. 執行完後把引號裡的值刪掉，改回空字串再存檔。
function setImgbbKey() {
  const v = '';
  if (!v) throw new Error('請先把金鑰貼在 setImgbbKey 裡的引號中');
  PropertiesService.getScriptProperties().setProperty('IMGBB_KEY', v);
  Logger.log('已設定');
}
