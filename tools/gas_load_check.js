// Apps Script 載入試跑（離線，不呼叫任何真實服務，不發送訊息）。
// 目的：抓出「載入時就出錯」的問題，例如頂層程式用到還沒宣告的 const（2026-12-20 小乖停擺）。
// 做法：依 Apps Script 的方式，把 line-bot/ 的 .gs 檔依序放進同一個全域環境執行一次（只跑頂層程式，不跑函式內容）。
// Google 服務（PropertiesService、UrlFetchApp…）換成空的假物件，什麼都不做。
// 用法：node tools/gas_load_check.js [資料夾，預設 line-bot]
// 結束碼 0 = 全部通過；1 = 有檔案載入失敗，GitHub Actions 會擋下部署。
'use strict';
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const dir = process.argv[2] || path.join(__dirname, '..', 'line-bot');
const gsFiles = fs.readdirSync(dir).filter(f => f.endsWith('.gs')).sort();
if (!gsFiles.length) { console.error('找不到 .gs 檔：' + dir); process.exit(1); }

// 假物件：任何屬性、呼叫、new 都回傳自己，不做任何事。
function makeStub() {
  const target = function () {};
  const p = new Proxy(target, {
    get(t, k) {
      if (k === Symbol.toPrimitive) return () => '';
      if (k === 'then') return undefined;               // 不被當成 Promise
      if (k === Symbol.iterator) return function* () {};
      if (k === 'prototype') return undefined;
      return p;
    },
    apply() { return p; },
    construct() { return p; },
  });
  return p;
}

// Apps Script 的內建服務與進階服務名稱（只要名稱存在即可，不會真的呼叫）。
const SERVICE_NAMES = [
  'Logger', 'Utilities', 'PropertiesService', 'CacheService', 'LockService', 'SpreadsheetApp',
  'DriveApp', 'UrlFetchApp', 'ScriptApp', 'HtmlService', 'ContentService', 'Session', 'MailApp',
  'GmailApp', 'CalendarApp', 'SlidesApp', 'DocumentApp', 'FormApp', 'XmlService', 'Browser',
  'Maps', 'Drive', 'Slides', 'Sheets', 'YouTubeAnalytics', 'Calendar', 'Gmail', 'Docs',
  'Charts', 'Tasks', 'Utilities', 'ScriptProperties', 'Address',
];

// 每個檔案用同一個環境、依序執行：和 Apps Script 相同，前面的檔案宣告的東西後面的檔案看得到。
function loadInOrder(order) {
  const sandbox = { console: makeStub() };
  for (const name of SERVICE_NAMES) sandbox[name] = makeStub();
  const ctx = vm.createContext(sandbox);
  const errors = [];
  for (const file of order) {
    const src = fs.readFileSync(path.join(dir, file), 'utf8');
    try {
      new vm.Script(src, { filename: file }).runInContext(ctx, { timeout: 5000 });
    } catch (e) {
      errors.push({ file, name: e && e.name, message: e && e.message });
    }
  }
  return errors;
}

// 三種順序都要能載入：字母順序、Code.gs 先載入、字母倒序。
const orders = {
  '字母順序': gsFiles,
  'Code.gs 先載入': [...gsFiles.filter(f => f === 'Code.gs'), ...gsFiles.filter(f => f !== 'Code.gs')],
  '字母倒序': [...gsFiles].reverse(),
};

// appsscript.json 也要是合法 JSON。
let failed = false;
const manifest = path.join(dir, 'appsscript.json');
if (fs.existsSync(manifest)) {
  try { JSON.parse(fs.readFileSync(manifest, 'utf8')); }
  catch (e) { console.error('✗ appsscript.json 不是合法 JSON：' + e.message); failed = true; }
}

for (const [label, order] of Object.entries(orders)) {
  const errors = loadInOrder(order);
  if (errors.length) {
    failed = true;
    console.error(`✗ ${label}：${errors.length} 個檔案載入失敗`);
    for (const er of errors) console.error(`   - ${er.file}：${er.name}: ${er.message}`);
  } else {
    console.log(`✓ ${label}：${order.length} 個檔案全部載入成功`);
  }
}

if (failed) { console.error('載入試跑未通過，已擋下部署。'); process.exit(1); }
console.log('載入試跑通過。');
