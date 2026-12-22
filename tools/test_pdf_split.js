// 離線測試長 PDF 分段：node tools/test_pdf_split.js <PDF 檔> [輸出資料夾]
// 印出總頁數；有給輸出資料夾就寫出每一段（part-1.pdf、part-2.pdf…）供檢查。
'use strict';
const fs = require('fs'), path = require('path'), vm = require('vm');
const ctx = vm.createContext({});
vm.runInContext(fs.readFileSync(path.join(__dirname, '..', 'line-bot', 'PdfSplit.gs'), 'utf8') +
  '\nthis.api = { parse: pdsParse_, slice: pdsSlice_, step: PDS_PAGES_ };', ctx);
const s = fs.readFileSync(process.argv[2]).toString('latin1');
const p = ctx.api.parse(s);
console.log('總頁數 ' + p.pages.length);
if (process.argv[3]) {
  fs.mkdirSync(process.argv[3], { recursive: true });
  for (let i = 0, k = 1; i < p.pages.length; i += ctx.api.step, k++)
    fs.writeFileSync(path.join(process.argv[3], 'part-' + k + '.pdf'), Buffer.from(ctx.api.slice(s, p, i, i + ctx.api.step), 'latin1'));
}
