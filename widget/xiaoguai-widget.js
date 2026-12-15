// 小乖桌面小工具（Scriptable 免費 App）
// 版面參考：深藍紫漸層卡片、大數字、狀態圓圖示、三格計數、最新紀錄清單。
// 內容是小乖「系統辦公室」各部門的最新狀態；點小工具打開小乖主頁。
// 網址與同步密碼第一次會問你，只存在這支手機的鑰匙圈，不寫進公開倉庫。

const PAGE = "https://yb131419.github.io/Tezhu/Assistant.html";
const WHITE = new Color("#FFFFFF");
const SOFT = new Color("#C9D2F0");
const DIM = new Color("#9AA5D6");
const ORANGE = new Color("#FFB347");
const GREEN = new Color("#6EE7A8");
const BLUE = new Color("#7FB2FF");
const GOLD = new Color("#F1DFB4");

async function getConfig() {
  if (Keychain.contains("xg_api") && Keychain.contains("xg_key")) {
    return { api: Keychain.get("xg_api"), key: Keychain.get("xg_key") };
  }
  const a = new Alert();
  a.title = "設定小乖小工具";
  a.message = "貼上小乖的 Apps Script 網址（…/exec）與同步密碼。只會存在這支手機。";
  a.addTextField("網址（…/exec）", "");
  a.addSecureTextField("同步密碼", "");
  a.addAction("儲存");
  a.addCancelAction("取消");
  const r = await a.presentAlert();
  if (r !== 0) return null;
  const api = a.textFieldValue(0).trim();
  const key = a.textFieldValue(1).trim();
  if (!api || !key) return null;
  Keychain.set("xg_api", api);
  Keychain.set("xg_key", key);
  return { api, key };
}

async function load(cfg) {
  const req = new Request(cfg.api);
  req.method = "POST";
  req.headers = { "Content-Type": "text/plain" };
  req.body = JSON.stringify({ action: "officeReport", key: cfg.key });
  const data = await req.loadJSON();
  if (!data || !data.ok) throw new Error((data && data.error) || "連線失敗");
  return data;
}

// 狀態圓圖示：待處理（橘鈴鐺）、需留意（藍循環）、正常（綠勾）
function statusOf(d) {
  if (d.warn) return { sym: "bell.fill", color: ORANGE, label: "待處理" };
  const text = (d.lines || []).join(" ");
  if (/進行中|處理中|待辦|提醒/.test(text)) return { sym: "arrow.triangle.2.circlepath", color: BLUE, label: "進行中" };
  return { sym: "checkmark.circle.fill", color: GREEN, label: "完成" };
}

function circle(stack, sym, color, size) {
  const img = SFSymbol.named(sym);
  img.applyFont(Font.systemFont(size));
  const ic = stack.addImage(img.image);
  ic.imageSize = new Size(size + 4, size + 4);
  ic.tintColor = color;
  return ic;
}

function pill(stack, num, label, color) {
  const p = stack.addStack();
  p.layoutVertically();
  p.centerAlignContent();
  p.cornerRadius = 12;
  p.backgroundColor = new Color("#FFFFFF", 0.14);
  p.setPadding(6, 8, 6, 8);
  const n = p.addText(String(num));
  n.font = Font.boldSystemFont(16);
  n.textColor = color;
  const l = p.addText(label);
  l.font = Font.systemFont(10);
  l.textColor = SOFT;
  return p;
}

function build(data, family) {
  const depts = data.depts || [];
  const states = depts.map(d => ({ d, s: statusOf(d) }));
  const nPending = states.filter(x => x.s.label === "待處理").length;
  const nBusy = states.filter(x => x.s.label === "進行中").length;
  const nDone = states.filter(x => x.s.label === "完成").length;

  const w = new ListWidget();
  const g = new LinearGradient();
  g.colors = [new Color("#1E2A6B"), new Color("#3B2A7A"), new Color("#2A1E5C")];
  g.locations = [0, 0.55, 1];
  g.startPoint = new Point(0, 0);
  g.endPoint = new Point(1, 1);
  w.backgroundGradient = g;
  w.url = PAGE;
  w.setPadding(14, 16, 12, 16);

  // 標題列：左小字標題，右上刷新示意圖示（小工件無法按鈕，改用時間）
  const top = w.addStack();
  top.centerAlignContent();
  const t = top.addText("小乖 · 系統辦公室");
  t.font = Font.semiboldSystemFont(11);
  t.textColor = SOFT;
  top.addSpacer();
  circle(top, "arrow.clockwise", DIM, 10);

  // 大數字：待處理事項數
  w.addSpacer(2);
  const big = w.addStack();
  big.bottomAlignContent();
  const num = big.addText(String(nPending));
  num.font = Font.boldSystemFont(40);
  num.textColor = WHITE;
  big.addSpacer(4);
  const unit = big.addText("個待處理");
  unit.font = Font.semiboldSystemFont(13);
  unit.textColor = SOFT;
  unit.lineLimit = 1;
  big.addSpacer();

  // 三格計數膠囊
  w.addSpacer(6);
  const pills = w.addStack();
  pills.spacing = 6;
  pill(pills, nPending, "待處理", ORANGE);
  pill(pills, nBusy, "進行中", BLUE);
  pill(pills, nDone, "已完成", GREEN);

  // 最新紀錄清單
  w.addSpacer(8);
  const head = w.addText("最新紀錄");
  head.font = Font.semiboldSystemFont(11);
  head.textColor = DIM;
  w.addSpacer(3);
  const maxRows = family === "large" ? 7 : family === "small" ? 2 : 3;
  for (const x of states.slice(0, maxRows)) {
    const row = w.addStack();
    row.centerAlignContent();
    row.spacing = 8;
    row.setPadding(3, 0, 3, 0);
    circle(row, x.s.sym, x.s.color, 14);
    const col = row.addStack();
    col.layoutVertically();
    const nm = col.addStack();
    nm.centerAlignContent();
    const name = nm.addText(x.d.n || "");
    name.font = Font.semiboldSystemFont(12);
    name.textColor = WHITE;
    nm.addSpacer(4);
    const st = nm.addText(x.s.label);
    st.font = Font.systemFont(10);
    st.textColor = x.s.color;
    const desc = col.addText((x.d.lines && x.d.lines[0]) || "未提供");
    desc.font = Font.systemFont(10);
    desc.textColor = SOFT;
    desc.lineLimit = 1;
    desc.minimumScaleFactor = 0.7;
    row.addSpacer();
  }

  w.addSpacer();
  const foot = w.addText("更新於 " + (data.at || ""));
  foot.font = Font.systemFont(9);
  foot.textColor = DIM;
  return w;
}

function errorWidget(msg) {
  const w = new ListWidget();
  const g = new LinearGradient();
  g.colors = [new Color("#1E2A6B"), new Color("#2A1E5C")];
  g.locations = [0, 1];
  w.backgroundGradient = g;
  w.url = PAGE;
  w.setPadding(14, 16, 12, 16);
  const t = w.addText("小乖");
  t.font = Font.boldSystemFont(17);
  t.textColor = GOLD;
  w.addSpacer(6);
  const m = w.addText(msg);
  m.font = Font.systemFont(12);
  m.textColor = SOFT;
  m.minimumScaleFactor = 0.7;
  return w;
}

async function run() {
  let widget;
  try {
    const cfg = await getConfig();
    widget = cfg ? build(await load(cfg), config.widgetFamily) : errorWidget("尚未設定，請在 App 內執行一次");
  } catch (e) {
    widget = errorWidget("連線失敗：" + (e && e.message ? e.message : e));
  }
  if (config.runsInWidget) {
    Script.setWidget(widget);
  } else {
    await widget.presentLarge();
  }
  Script.complete();
}

run();
