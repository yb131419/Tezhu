// 2026-12-19 使用者指示「整理雲端硬碟，小乖的資料全部放在一起」：一次性把小乖相關的資料夾與檔案
// 移進「彥彬｜特助小乖」。只改位置（moveTo），不刪除、不改名、不改 ID，所以排程找檔不受影響。
// 掛在 ytUploadNow 每 15 分鐘的排程裡，只跑一次（用 ORG_ONCE_DONE 記號），跑完通知。
const XG_ORG_TAG_ = 'organize-2026-12-19';
const XG_ORG_NAME_ = '彥彬｜特助小乖';
const XG_ORG_IDS_ = [
  '1o5EB9QcGXtc2gNDYfOFy3w2Ymb81FfkN', // 全平台自動上傳
  '1ApqCxLX3XWz6xA9bjGEsNHrjsMh38zyI', // 劇本優化日報
  '1w-edtSOabZOforPdWvP6peZgc2QIPr11', // 小乖主頁
  '1L4byIij6arwoXNa_qPFcgb-b_Q9l4Dsp', // 小乖試算報表
  '1XK4aNAlZxzJQmvMxJExPl4TKsVWRmuae', // 小乖IG發文
  '1eR07LDA6mibWmy3sqalf5anzeX_5TXD-', // 小乖案例庫
  '15aSWMX_gt44kwuPKqMDiZsVjEIvSSrnB', // 小乖軍師圖卡
  '1IIDU03pmW0nicw0-JQNLAQpucdQT07jF', // 小乖軍師PDF
  '1gWfAatxRcooBYAZfPPdsnUQnS_3RCbCC', // 小乖語音回覆
  '1QTvuoCKHLFKtc2uiMbmSKruvD9JMa60M', // Muse交接（任務單與回報）
  '1SUDSmq_wZcLG67HsK9WgYm620hj224lGkFQY1GCP9Cw', // 彥彬特助小乖（試算表）
  '1w9VdDEj4XBiHCk3gzvD-XKEocxVBTHsXu0Yh7nNevjE'  // 彥彬｜Muse 邀請追蹤表
];
function organizeXgOnce_() {
  if (prop_('ORG_ONCE_DONE') === XG_ORG_TAG_) return;
  let parent;
  const it = DriveApp.getFoldersByName(XG_ORG_NAME_);
  parent = it.hasNext() ? it.next() : DriveApp.createFolder(XG_ORG_NAME_);
  const ok = [], fail = [];
  XG_ORG_IDS_.forEach(id => {
    try {
      let item;
      try { item = DriveApp.getFolderById(id); } catch (e) { item = DriveApp.getFileById(id); }
      item.moveTo(parent);
      ok.push(item.getName());
    } catch (e) {
      fail.push(id + '：' + String((e && e.message) || e).slice(0, 120));
    }
  });
  setProp_('ORG_ONCE_DONE', XG_ORG_TAG_);
  console.log('🗂️ 雲端硬碟整理完成，已移入「' + XG_ORG_NAME_ + '」：' + ok.length + ' 項。' +
    (fail.length ? '\n⚠️ 失敗 ' + fail.length + ' 項：\n' + fail.join('\n') : ''));
}
