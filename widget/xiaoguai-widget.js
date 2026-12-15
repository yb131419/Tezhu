// 小乖桌面小工具（Scriptable 免費 App）
// 網址與同步密碼第一次會問你，只存在這支手機的鑰匙圈，不寫進公開倉庫。
// 內容來自小乖「系統辦公室」的開會回報（各部門最新一筆），點小工具會打開小乖主頁。

const PAGE = "https://yb131419.github.io/Tezhu/Assistant.html";
const GOLD = new Color("#C9A56A");
const GOLD2 = new Color("#F1DFB4");
const INK = new Color("#F3EBDD");
const SOFT = new Color("#A89B84");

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

function build(data) {
  const w = new ListWidget();
  const g = new LinearGradient();
  g.colors = [new Color("#25211B"), new Color("#12100D")];
  g.locations = [0, 1];
  w.backgroundGradient = g;
  w.url = PAGE;
  w.setPadding(14, 16, 12, 16);

  const head = w.addStack();
  head.centerAlignContent();
  const title = head.addText("小乖");
  title.font = Font.boldSystemFont(17);
  title.textColor = GOLD2;
  head.addSpacer();
  const tag = head.addText("系統辦公室");
  tag.font = Font.systemFont(10);
  tag.textColor = SOFT;

  w.addSpacer(6);
  const depts = (data.depts || []).slice(0, 5);
  for (const d of depts) {
    const row = w.addStack();
    row.layoutVertically();
    row.spacing = 1;
    row.setPadding(4, 0, 4, 0);
    const name = row.addText(d.n || "");
    name.font = Font.semiboldSystemFont(11);
    name.textColor = GOLD;
    const line = row.addText((d.lines && d.lines[0]) || "未提供");
    line.font = Font.systemFont(12);
    line.textColor = d.warn ? SOFT : INK;
    line.minimumScaleFactor = 0.7;
    line.lineLimit = 1;
  }

  w.addSpacer();
  const foot = w.addText("更新於 " + (data.at || ""));
  foot.font = Font.systemFont(9);
  foot.textColor = SOFT;
  return w;
}

function errorWidget(msg) {
  const w = new ListWidget();
  w.backgroundColor = new Color("#12100D");
  w.url = PAGE;
  w.setPadding(14, 16, 12, 16);
  const t = w.addText("小乖");
  t.font = Font.boldSystemFont(17);
  t.textColor = GOLD2;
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
    if (!cfg) {
      widget = errorWidget("尚未設定，請在 App 內執行一次");
    } else {
      widget = build(await load(cfg));
    }
  } catch (e) {
    widget = errorWidget("連線失敗：" + (e && e.message ? e.message : e));
  }
  if (config.runsInWidget) {
    Script.setWidget(widget);
  } else {
    await widget.presentMedium();
  }
  Script.complete();
}

run();
