/* ============ 一念之間長影片：自動上傳成私人，彥彬按「公開」才公開（2026-12-23 彥彬卡片「確認修改」）============
   放片：雲端硬碟「全平台自動上傳／一念之間」，檔名寫第幾部，例如「一念之間 第1部.mp4」。
   上傳：走 YtUpload.gs 同一套分段續傳，標題、說明、標記、置頂留言讀 GitHub 的 shen/long/一念之間 第N部.md。
   和短劇不同：不排公開時間、不發 IG／Threads／FB／TikTok／小紅書；上傳好先給彥彬看私人連結（晚上 10 點後留到早上 8 點）。
   按「公開一念之間第N部」：改成公開並讀回確認 → 加入播放清單 → 頻道留言。
   每部的狀態各存一個指令碼屬性 YN_PART_N：{ vid, title, pin, up, told, tries, pub }，pub＝公開時間。 */
const YN_CAT_ = '一念之間';
const YN_PRE_ = 'YN_PART_';
const YN_LIST_CMD_ = '一念之間待公開';

// 檔名 → 第幾部（0＝看不出來）。資料夾裡只寫「第1部」「1」也認得；「第一集」是已上架的舊版，不算
function ynPartOf_(name) {
  const s = String(name || '').replace(/\.[A-Za-z0-9]{2,4}$/, '').replace(/[０-９]/g, c => String.fromCharCode(c.charCodeAt(0) - 0xFEE0));
  const m = s.match(/第\s*(\d{1,3}|[一二三四五六七八九十]{1,3})\s*部/) || s.match(/^\s*(?:一念之間)?[\s_\-]*(\d{1,3})\s*$/);
  if (!m) return 0;
  if (/^\d+$/.test(m[1])) return parseInt(m[1], 10);
  const D = '一二三四五六七八九', z = m[1].split('十');
  if (z.length > 2) return 0;
  if (z.length === 1) return z[0].length === 1 ? D.indexOf(z[0]) + 1 : 0;
  return (z[0] ? D.indexOf(z[0]) + 1 : 1) * 10 + (z[1] ? D.indexOf(z[1]) + 1 : 0);
}
function ynName_(n) { return YN_CAT_ + '第' + n + '部'; }

// 劇本檔 → { title, desc, tags, pin }；沒有這一部回傳 null。連線失敗丟例外，下一輪再試（不會誤報成沒有劇本）
function ynMeta_(n) {
  const path = encodeURI('shen/long/一念之間 第' + n + '部.md');
  const res = netFetch_('https://raw.githubusercontent.com/yb131419/Tezhu/' + gitMainSha_() + '/' + path, { muteHttpExceptions: true });
  if (res.getResponseCode() === 404) return null;
  if (res.getResponseCode() !== 200) throw new Error('讀取' + ynName_(n) + '劇本失敗（HTTP ' + res.getResponseCode() + '）');
  return ynParse_(res.getContentText('UTF-8'));
}
function ynParse_(md) {
  md = String(md || '').replace(/\r/g, '');
  const block = label => { const m = md.match(new RegExp('\\*\\*' + label + '\\*\\*[^\\n]*\\n```\\n([\\s\\S]*?)\\n```')); return m ? m[1].trim() : ''; };
  const title = block('影片標題'), desc = block('影片說明');
  if (!title || !desc) return null;
  const tags = (title.match(/#[^\s#]+/g) || []).map(x => x.slice(1));
  const m = ytFitMeta_(title, desc, tags);   // 說明一樣加「本影片使用 AI 生成」
  m.pin = block('置頂留言');
  return m;
}

function ynLoad_(n) { try { return JSON.parse(prop_(YN_PRE_ + n) || 'null'); } catch (e) { return null; } }
function ynSave_(n, r) { setProp_(YN_PRE_ + n, JSON.stringify(r)); }
function ynParts_() {
  return PropertiesService.getScriptProperties().getKeys().filter(k => k.indexOf(YN_PRE_) === 0)
    .map(k => parseInt(k.slice(YN_PRE_.length), 10)).sort((a, b) => a - b);
}

// 上傳完成（ytStep_ 呼叫）：記下等彥彬確認。同一部重新上傳，就以最新這支為準
function ynUploaded_(st) {
  const old = ynLoad_(st.part);
  if (old && old.vid === st.videoId) return;
  ynSave_(st.part, { vid: st.videoId, title: st.title, pin: st.pin || '', up: Date.now(), told: 0, tries: 0, pub: 0, old: old ? old.vid : '' });
}

// 每 15 分鐘：把還沒通知的請彥彬確認；晚上 10 點到早上 8 點先不吵，送不出去下一輪再試
function ynTell_() {
  const h = Number(Utilities.formatDate(new Date(), 'Asia/Taipei', 'H'));
  if (h >= 22 || h < 8) return;
  ynParts_().forEach(n => {
    const r = ynLoad_(n);
    if (!r || r.told || r.pub || r.tries >= 4) return;
    const card = ynCard_(n, r);
    let ok = false;
    const uid = prop_('OWNER_USER_ID'), tg = prop_('TG_OWNER_CHAT_ID');
    try {
      if (uid) ok = lineApi_('push', { to: uid, messages: withQuick_([{ type: 'flex', altText: card.alt, contents: card.flex }], card.buttons) }, { noFallback: true, allow: true, tier: 'must' }) === 200;
    } catch (e) { console.error('一念之間 LINE 通知失敗：' + e); }
    try { if (tg && tgSend_(tg, { text: card.text, buttons: card.buttons })) ok = true; } catch (e) { console.error('一念之間 Telegram 通知失敗：' + e); }
    const now = ynLoad_(n);   // 送出期間彥彬可能已經按了公開，重新讀一次再記
    if (!now || now.vid !== r.vid) return;
    if (ok) now.told = Date.now(); else now.tries = (now.tries || 0) + 1;
    ynSave_(n, now);
  });
}
function ynTitle_(r) { return String(r.title || '').replace(/\s*#.*$/, ''); }
function ynCard_(n, r) {
  const url = 'https://youtu.be/' + r.vid, yes = '公開' + ynName_(n), no = '先不公開' + ynName_(n);
  const after = '按公開後會立刻公開，加入「一念之間」播放清單，並由頻道留言：' + (r.pin || '（劇本沒有留言）');
  const again = r.old ? '\n這一部之前上傳過，舊的那支沒有動：https://youtu.be/' + r.old : '';
  const line = (t, o) => Object.assign({ type: 'text', text: t, size: 'sm', color: CHCARD_.INK, wrap: true }, o || {});
  const body = [{ type: 'box', layout: 'vertical', paddingStart: '22px', paddingEnd: '22px', paddingBottom: '12px', spacing: 'md',
    contents: [line(ynTitle_(r), { weight: 'bold' }), line(after + again, { size: 'xs', color: CHCARD_.SOFT })] }];
  const btn = (label, action) => ({ type: 'button', height: 'sm', action: Object.assign({ label: label }, action) });
  return {
    text: '🎬 ' + ynName_(n) + ' 已上傳，目前是私人\n' + ynTitle_(r) + '\n\n先看影片（用頻道的帳號開）：' + url + '\n\n' + after + again,
    alt: '🎬 ' + ynName_(n) + ' 已上傳，要公開嗎？',
    flex: chanBubble_(chanHead_('小乖 · 一念之間', '第 ' + n + ' 部要公開嗎？', '已上傳，目前是私人，只有你看得到'), body, [
      btn('▶️ 先看影片', { type: 'uri', uri: url }),
      Object.assign(btn('公開這一部', { type: 'message', text: yes }), { style: 'primary' }),
      btn('先不公開', { type: 'message', text: no }),
    ]),
    buttons: [[yes, no]],
  };
}

// 按鈕與文字指令（answer_ 呼叫）；不是這裡的指令回傳 null
function ynAsk_(text) {
  const t = String(text || '').replace(/\s+/g, '');
  if (t === YN_LIST_CMD_) return chanSafe_(ynList_);
  const m = t.match(/^(先不)?公開一念之間第(\d{1,3})部$/);
  if (!m) return null;
  const n = parseInt(m[2], 10);
  if (m[1]) {
    const r = ynLoad_(n);
    if (r && r.pub) return { text: ynName_(n) + '已經公開了：https://youtu.be/' + r.vid, buttons: [[CHAN_BTN, MENU_BTN]] };
    return { text: '好，' + ynName_(n) + '維持私人。想公開時打「' + YN_LIST_CMD_ + '」就會再出現按鈕。', buttons: [[YN_LIST_CMD_, MENU_BTN]] };
  }
  if (VOICE_IN_) return '公開影片只能按卡片上的按鈕，不能用語音。';
  return chanSafe_(() => ynPublish_(n));
}
function ynList_() {
  const wait = ynParts_().map(n => ({ n: n, r: ynLoad_(n) })).filter(x => x.r && !x.r.pub);
  if (!wait.length) return { text: '一念之間目前沒有等公開的影片。', buttons: [[CHAN_BTN, MENU_BTN]] };
  if (wait.length === 1) return ynCard_(wait[0].n, wait[0].r);
  return { text: '🎬 一念之間等公開的影片\n' + wait.map(x => '・第' + x.n + '部　' + ynTitle_(x.r) + '\n　https://youtu.be/' + x.r.vid).join('\n'),
    buttons: wait.slice(0, 10).map(x => ['公開' + ynName_(x.n)]).concat([[MENU_BTN]]) };
}

function ynStatus_(vid) {
  const res = netFetch_('https://www.googleapis.com/youtube/v3/videos?part=status&id=' + vid, { muteHttpExceptions: true, headers: { Authorization: 'Bearer ' + ScriptApp.getOAuthToken() } });
  if (res.getResponseCode() !== 200) throw new Error('查詢影片狀態失敗：' + ytUpErr_(res));
  const it = (netJson_(res).items || [])[0];
  return it ? it.status || {} : null;
}
function ynPublish_(n) {
  const btns = [[CHAN_BTN, MENU_BTN]], r = ynLoad_(n);
  if (!r) return { text: ynName_(n) + '還沒有上傳，沒有可以公開的影片。', buttons: btns };
  const url = 'https://youtu.be/' + r.vid;
  if (r.pub) return { text: ynName_(n) + '已經公開了：' + url, buttons: btns };
  const cache = CacheService.getScriptCache(), k = 'ynpub' + n;   // 連按兩下只做一次，避免重複留言
  if (cache.get(k)) return { text: ynName_(n) + '正在公開中，請稍等一下。', buttons: btns };
  cache.put(k, '1', 120);
  try {
    const s = ynStatus_(r.vid);
    if (!s) return { text: '⚠️ 頻道上找不到' + ynName_(n) + '這支影片，可能已經刪除：' + url, buttons: btns };
    if (s.privacyStatus !== 'public') {
      const keep = { privacyStatus: 'public' };   // 其他設定照原本的送回去，沒送的 YouTube 會改回預設
      ['license', 'embeddable', 'publicStatsViewable', 'selfDeclaredMadeForKids', 'containsSyntheticMedia'].forEach(x => { if (s[x] != null) keep[x] = s[x]; });
      const res = netFetch_('https://www.googleapis.com/youtube/v3/videos?part=status', {
        method: 'put', contentType: 'application/json; charset=UTF-8', muteHttpExceptions: true,
        headers: { Authorization: 'Bearer ' + ScriptApp.getOAuthToken() }, payload: JSON.stringify({ id: r.vid, status: keep }),
      });
      if (res.getResponseCode() !== 200) throw new Error('改成公開失敗：' + ytUpErr_(res));
      const back = ynStatus_(r.vid) || {};
      if (back.privacyStatus !== 'public') throw new Error('YouTube 沒有改成公開，目前是「' + back.privacyStatus + '」');
    }
  } catch (e) {
    cache.remove(k);
    return { text: '⚠️ ' + ynName_(n) + '沒有公開成功：' + netSafe_(e && e.message || e).slice(0, 200) + '\n可以再按一次試試。', buttons: [['公開' + ynName_(n), MENU_BTN]] };
  }
  r.pub = Date.now(); ynSave_(n, r);
  socLog_('yt', ynName_(n), 'ok', socHm_(r.pub) + ' 已公開');
  const lines = ['✅ ' + ynName_(n) + '已公開', ynTitle_(r), url, ''];
  try { ynAddToList_(r.vid); lines.push('・已加入「一念之間」播放清單'); }
  catch (e) { lines.push('・⚠️ 沒有加入播放清單：' + netSafe_(e && e.message || e).slice(0, 120)); }
  if (r.pin) {
    try { ytPinPost_(r.vid, r.pin); lines.push('・頻道已留言，記得到 YouTube 按置頂'); }
    catch (e) { lines.push('・⚠️ 留言沒有成功，請手動貼：' + r.pin); }
  }
  return { text: lines.join('\n'), buttons: btns };
}
// 播放清單第一次公開時才建立（公開）；頻道上已有名稱含「一念之間」的清單就用那個，它原本的說明不改
function ynAddToList_(vid) {
  const cat = YT_UP_CATS_[YN_CAT_], key = 'YT_PL_' + YN_CAT_;
  let id = ytPlaylistId_(YN_CAT_, cat.playlist), info = ytPlaylistInfo_(id);
  if (!info && prop_(key)) {   // 記下的清單可能被刪掉：重新找或建立一次（剛建立的偶爾還查不到，直接用）
    PropertiesService.getScriptProperties().deleteProperty(key);
    id = ytPlaylistId_(YN_CAT_, cat.playlist); info = ytPlaylistInfo_(id);
  }
  ytAddToPlaylist_(id, vid);
  if (info && !info.desc) { try { ytPlaylistSetDesc_(id, info.title, cat.desc); } catch (e) { console.error('一念之間播放清單說明寫入失敗：' + e); } }
}
