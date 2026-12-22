/* ============ 微軟台灣女聲「曉臻」（Azure 語音服務） ============
   2026-12-22 使用者選：小乖語音改用溫柔、清秀的台灣女聲（跟 Reels 配音同一個聲音 zh-TW-HsiaoChenNeural）。
   有設定 Azure 金鑰就用曉臻；沒設定或出錯時，照舊用 OpenAI 的語音。
   免費方案（F0）每個月 50 萬字。金鑰設定：看 setAzureSpeech 上方的步驟。 */

const AZURE_VOICE_ = 'zh-TW-HsiaoChenNeural';

// 金鑰不寫進倉庫：這兩行的引號保持原樣就好（GitHub 上是空的）。
const AZURE_KEY_ONCE_ = '貼在這裡';
const AZURE_REGION_ONCE_ = '貼在這裡';

/* 設定微軟語音金鑰（只要做一次）
   1. 在 Apps Script 編輯器左側打開 AzureTts.gs，找到上面兩行：
      AZURE_KEY_ONCE_ 的引號裡貼「金鑰 1」，AZURE_REGION_ONCE_ 的引號裡貼「位置／區域」（例如 eastasia）。
   2. 編輯器上方的函式選單選 setAzureSpeech，按「執行」。
   3. 看到「微軟語音金鑰已儲存，試念成功」就完成，之後不用再做。
   金鑰存進指令碼屬性 AZURE_TTS_KEY、AZURE_TTS_REGION。 */
function setAzureSpeech() {
  const k = String(AZURE_KEY_ONCE_ || '').trim();
  const r = String(AZURE_REGION_ONCE_ || '').trim().toLowerCase().replace(/\s+/g, '');
  if (!k || k === '貼在這裡') throw new Error('金鑰還沒貼上：請把「金鑰 1」貼進 AZURE_KEY_ONCE_ 的引號裡，再執行一次。');
  if (!r || r === '貼在這裡') throw new Error('區域還沒填：請把「位置／區域」（例如 eastasia）貼進 AZURE_REGION_ONCE_ 的引號裡，再執行一次。');
  setProp_('AZURE_TTS_KEY', k);
  setProp_('AZURE_TTS_REGION', r);
  const blob = ttsAzure_('你好，我是小乖。', 'mp3');
  Logger.log('微軟語音金鑰已儲存，試念成功（' + blob.getBytes().length + ' 位元組）');
}

function azureReady_() { return !!(prop_('AZURE_TTS_KEY') && prop_('AZURE_TTS_REGION')); }

function azureEsc_(s) {
  return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&apos;');
}

// format：'mp3'（LINE、Telegram）或其他＝ogg opus
function ttsAzure_(text, format, voice) {
  const mp3 = format === 'mp3';
  const ssml = "<speak version='1.0' xmlns='http://www.w3.org/2001/10/synthesis' xml:lang='zh-TW'>"
    + "<voice name='" + (voice || prop_('AZURE_VOICE') || AZURE_VOICE_) + "'><prosody rate='-4%'>" + azureEsc_(text) + '</prosody></voice></speak>';
  const res = UrlFetchApp.fetch('https://' + prop_('AZURE_TTS_REGION') + '.tts.speech.microsoft.com/cognitiveservices/v1', {
    method: 'post', muteHttpExceptions: true, contentType: 'application/ssml+xml',
    headers: {
      'Ocp-Apim-Subscription-Key': prop_('AZURE_TTS_KEY'),
      'X-Microsoft-OutputFormat': mp3 ? 'audio-24khz-48kbitrate-mono-mp3' : 'ogg-24khz-16bit-mono-opus',
      'User-Agent': 'xiaoguai',
    },
    payload: ssml,
  });
  const code = res.getResponseCode();
  if (code !== 200) throw new Error('微軟語音失敗（' + code + '）' + (code === 401 ? '：金鑰或區域不對' : code === 429 ? '：免費額度用完或太頻繁' : ''));
  usageAdd_('語音合成', '微軟語音字數', String(text).length);
  return Utilities.newBlob(res.getBlob().getBytes(), mp3 ? 'audio/mpeg' : 'audio/ogg', 'xiaoguai.' + (mp3 ? 'mp3' : 'ogg'));
}
