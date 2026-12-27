# -*- coding: utf-8 -*-
"""一念之間長影片產生器（2026-12-23 彥彬選「確認修改」：一部講一個故事，不再把單集照順序接起來）。
來源：shen/yinian/第N部.txt。產出：shen/long/一念之間 第N部.md（不要直接改 .md，改 .txt 再執行）。
  python3 tools/build_yinian.py           產生全部
  python3 tools/build_yinian.py --check   只檢查規則與 .md 是否最新，有問題結束碼 1
每句一行：「Y 台詞｜說話者動作｜聽的人反應」，Y＝彥彬、F＝佛祖；Y5 這樣寫就是指定 5 秒，不寫就依字數算。
長度（2026-12-23 彥彬指示「每一段 不要太長 合計3:00～3:30 就好」）：每句最多 15 字、5 秒；整部含片名卡和片尾 3:00 到 3:30。
一念之間和單集短劇各自獨立：台詞可以取材自單集，但改單集不會動到這裡。
場景（同日彥彬選「確認修改」）：四成水墨、六成真實；單集維持寫實（tools/shen_prompt.py 的 SCENE）。
"""
import glob, math, os, re, sys
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.path.join(ROOT, "tools"))
from shen_prompt import (YANBIN, FOZU, FRAME_MID, FRAME_NEAR, LAYOUT, CLOSE, NEAR, MID, STILL, PUSH, LEFT, LEFT_NEAR, PULL, _cam)
from shen_times import mmss, speak_sec
import script_full
SRC, OUT = os.path.join(ROOT, "shen", "yinian"), os.path.join(ROOT, "shen", "long")
WHO = {"Y": "彥彬", "F": "佛祖"}
# 佛祖常用左手帶出畫面感（翻掌、數手指），所以左手寫成照動作；其餘人物設定和單集同一份
FOZU_YN = FOZU.replace("左手自然放於膝上", "左手平時放於膝上、手勢照本段動作")
assert FOZU_YN != FOZU
SCENE = ("晨霧竹林蓮池，畫面六成真實、四成水墨，由近到遠慢慢從真實轉成水墨。"
         "真實的部分是近景與中景：左側長滿青苔的岸邊有一塊低矮寬平的石座，石座右側緊貼一個圓形草編蒲團，石座後方有小石階，"
         "青苔、蕨類與岸石有真實質感，左右岸邊各立著點亮暖光的石燈籠，右側平靜的水面浮著粉白蓮花與圓形荷葉、映著倒影，一隻白鷺立在淺水邊，"
         "左右前方是真實的翠綠竹幹，竹葉間透下數道淡金色晨光。"
         "水墨的部分只在遠景：遠山、山谷薄霧、天空與遠處竹林，像水墨畫一樣墨色濃淡暈開、留白柔和，兩隻白鷺從薄霧前飛過。"
         "彥彬、佛祖、石座與蒲團完全真實，不帶水墨筆觸，不是插畫；真實與水墨之間自然銜接，沒有明顯分界。色調清透淡雅，全片相同")
PUSH_NEAR = _cam("緩慢推近", "小幅推近，兩人的臉與手始終在畫面內", "慢速", "佛祖的神情", "帶出專注與內觀")
STILL_F = _cam("固定鏡頭", "不移動", "靜止", "佛祖的神情", "讓安靜與冥想感被放大")
# 每段畫面裡的小變化，同一部裡輪流用，不連續重複
ENV = ["一片竹葉慢慢飄落在青苔上", "薄霧從水面上輕輕移過", "白鷺在淺水邊低頭理了理羽毛", "一道晨光移到兩人之間", "蓮葉上的水珠滾了一下",
       "遠山的墨色在霧裡淡了一些", "石燈籠的暖光輕輕晃動", "水面盪開一圈細細的漣漪", "竹梢被微風帶得輕輕點頭", "兩隻白鷺從遠處薄霧前飛過",
       "一片荷葉慢慢轉了半圈", "蕨葉尖端的露水滴下來", "晨光穿過竹葉，落在草編蒲團邊", "山谷的薄霧慢慢往上散開", "一朵蓮花在水面上輕輕晃了晃",
       "竹影在石座上緩緩移動", "白鷺抬起一隻腳，站得很靜", "一小片花瓣落在水面上", "遠處的竹林在霧裡若隱若現", "水面映著的燈籠光微微散開",
       "幾粒細小的光塵在晨光裡浮動", "青苔上的露水閃了一下", "一根竹枝輕輕彈起", "薄霧繞過遠山，留出一片淡淡的白"]
BAN = re.compile(r"佛|菩薩|菩提|利他|業力|輪迴|六道|般若|回向|迴向|功德|因果|引果|無常|執念|解脫|布施|忍辱|精進|呼吸|吸氣|吐氣|深吸"
                 r"|[一二三四五六七八九十兩\d]+點(?:了|半|多|鐘)|\d{1,2}:\d{2}")
MAX_LINE, TOTAL = 15, (180, 210)   # 每句最多字數；整部秒數範圍（含片名卡 4 秒、片尾 5 秒）
BAN_ACT = ["客廳", "沙發", "床", "書桌", "桌面", "窗", "椅", "辦公室", "手機", "水杯", "合掌", "合十", "淨瓶", "站起", "呼吸"]
# 「像拍一床被子」這類比喻可以寫；真的把場景搬到室內不行
OK_ACT = ["像拍一床被子"]
INVITE = "關注頻道，每天一則與神對話。\n覺得有幫助，就分享給需要的朋友，順手按個讚。"
LIST = "心經播放清單：\nhttps://youtube.com/playlist?list=PLNKdwy1idVEM"
ZH = "一二三四五六七八九十"

def clen(s): return len(re.sub(r"\W", "", s))

def secs(w, line):
    """最少 4 秒、每秒 3 字以內。"""
    return max(4, math.ceil(clen(line) / 3))

def load(path):
    p = {"n": int(re.search(r"第(\d+)部", os.path.basename(path))[1]), "segs": []}
    for ln in open(path, encoding="utf-8").read().split("\n"):
        if not ln.strip(): continue
        if ln.startswith("## "): p["segs"].append((ln[3:].strip(), [])); continue
        m = re.match(r"^([YF])(\d*) (.+?)｜(.+?)｜(.+)$", ln)
        if m:
            w = WHO[m[1]]
            p["segs"][-1][1].append(dict(who=w, line=m[3], d=int(m[2]) if m[2] else secs(w, m[3]), act=m[4], re=m[5]))
        else:
            k, v = ln.split("：", 1); p[k] = v.strip()
    return p

def shot(x, first, last, i):
    """只用近景與中景（彥彬指示）。第一句、停頓句（……開頭）和最短的句子用近景看清楚神情，其餘交替。"""
    if last: return MID, PULL
    near = first or x["line"].startswith("……") or clen(x["line"]) <= 6 or i % 5 == 0
    if x["who"] == "佛祖": return (NEAR, PUSH_NEAR if i % 4 else STILL_F) if near else (MID, PUSH)
    return (NEAR, STILL if i % 4 else LEFT_NEAR) if near else (MID, LEFT if i % 3 == 0 else STILL)

def prompt(x, first, last, i, off):
    sh, cam = shot(x, first, last, i)
    other = "佛祖" if x["who"] == "彥彬" else "彥彬"
    env = ENV[(i * 5 + off) % len(ENV)]
    return (f"16:9 橫式，景別：{sh}，運鏡：{cam}，無字幕、無文字、無對白字幕、無水印，紀錄片隨手拍風格，膠片顆粒感，色彩克制偏自然，固定場景與光線：{SCENE}，"
            f"{x['who']}{x['act']}；{other}{x['re']}；{env}；本段只有{x['who']}開口說話，{other}閉口聆聽、嘴唇不動。"
            f"{YANBIN}。{FOZU_YN}。{FRAME_NEAR if sh == NEAR else FRAME_MID}{LAYOUT}{CLOSE}")

def card(desc):
    return (f"16:9 橫式，固定鏡頭不移動，無字幕、無文字、無對白字幕、無水印，紀錄片隨手拍風格，膠片顆粒感，色彩克制偏自然，固定場景與光線：{SCENE}，"
            f"{desc}，沒有人物、沒有對白。聲音乾淨，沒有背景音樂。")

def render(p):
    n, t, k, chapters, body, script, rows = p["n"], 0, 0, [], [], [], []
    total = sum(len(ls) for _, ls in p["segs"])
    for s, (name, ls) in enumerate(p["segs"]):
        if s == 1:
            body.append(f"## 片名卡\n\n### 片名卡｜{mmss(t)}–{mmss(t + 4)}（4 秒）｜中景｜16:9\n\n```\n{card('空的石座與草編蒲團並排在岸邊，晨光慢慢亮起，畫面上方留白給後製放片名')}\n```\n\n**後製文字**：一念之間　{p['標題']}\n")
            t += 4
        chapters.append((t, name))
        body.append(f"## {'開場' if s == 0 else ZH[s - 1] + '、' + name}\n")
        script.append(f"**{name}**")
        for x in ls:
            k += 1
            body.append(f"### {k}｜{mmss(t)}–{mmss(t + x['d'])}（{x['d']} 秒）｜{'近景' if shot(x, k == 1, k == total, k)[0] == NEAR else '中景'}｜16:9\n\n"
                        f"```\n{prompt(x, k == 1, k == total, k, n * 7)}\n```\n\n台詞：{x['who']}：「{x['line']}」\n\n{script_full.beat('yinian', n, k, total)}\n")
            rows.append(dict(who=x["who"], line=x["line"], a=t, b=t + x["d"]))
            script.append(f"{x['who']}：{x['line']}"); t += x["d"]
        script.append("")
    body.append(f"## 片尾字幕卡\n\n### 片尾｜{mmss(t)}–{mmss(t + 5)}（5 秒）｜中景｜16:9\n\n```\n{card('空的石座與草編蒲團並排在岸邊，兩座石燈籠的暖光還亮著，薄霧慢慢蓋過遠山，畫面中央留白給後製放字')}\n```\n\n**後製文字**：{p['片尾']}\n")
    t += 5
    tags = p["標籤"].split()
    title = f"一念之間｜{p['標題']} " + " ".join("#" + x for x in ["與神對話", "一念之間"] + tags)
    desc = "\n".join([INVITE, p["提問"], p["摘要"], "", "本集重點："] + ["・" + x for x in p["重點"].split("／")] +
                     ["", "時間軸："] + [f"{mmss(a)} {c}" for a, c in chapters] +
                     ["", LIST, "", "喜歡這一集，請訂閱並分享給需要的朋友。", p["結尾提問"] + "留言告訴我。", "", " ".join(title.split()[1:])])
    cover = card("石座與蒲團靠左，右側水面與遠山留白給後製放封面大字")
    full = script_full.markdown(script_full.sections("yinian", n, rows, p["封面"]))
    return "\n".join([
        f"# 一念之間 第 {n} 部：{p['標題']}\n",
        f"**片長**：{mmss(t)}，{total} 句台詞，16:9 橫式，無字幕（字幕由後製加上）。",
        f"**劇情**：{p['摘要']}", f"**取材**：{p['取材']}（重新寫成一個故事，單集短劇不受影響）",
        "**結構**：開場先放衝突和懸念，片名卡在後面，最後一段回答懸念，片尾接得回開場。",
        "**場景**：四成水墨、六成真實。人物和近景是真實的，遠山、薄霧、天空和遠處竹林是水墨。\n", "---\n", full, "---\n",
        "## 全部台詞\n", "\n".join(script), "---\n", "\n".join(body), "---\n", "## YouTube 發布內容\n",
        f"**影片標題**（複製下面這一行）\n```\n{title}\n```\n", f"**影片說明**（複製下面整段）\n```\n{desc}\n```\n",
        f"**置頂留言**（發布後手動留言並置頂）\n```\n{p['置頂']}\n```\n", f"**封面大字**：{p['封面']}\n",
        f"封面底圖提示詞（文字由後製加上）\n```\n{cover}\n```\n"])

def check(parts):
    bad, seen = [], {}
    for p in parts:
        w = f"一念之間第{p['n']}部"
        bad += [f"{w}：{x}" for x in script_full.problems("yinian", p["n"], sum(len(ls) for _, ls in p["segs"]))]  # 完整整理（2026-12-27）
        for k in ("標題", "封面", "片尾", "標籤", "提問", "摘要", "重點", "結尾提問", "置頂", "取材"):
            if not p.get(k): bad.append(f"{w}：缺「{k}」")
            elif k != "取材" and BAN.search(p[k]): bad.append(f"{w}：「{k}」有禁用詞：{BAN.search(p[k])[0]}")
        if not 4 <= clen(p["封面"]) <= 8: bad.append(f"{w}：封面大字要 4 到 8 字：{p['封面']}")
        if re.search(r"留言|告訴我", p["置頂"]): bad.append(f"{w}：置頂留言只留一段話，不邀人留言")
        prev, acts = None, set()
        sec = 9 + sum(x["d"] for _, ls in p["segs"] for x in ls)
        if not TOTAL[0] <= sec <= TOTAL[1]: bad.append(f"{w}：片長 {mmss(sec)}，要在 3:00 到 3:30")
        for name, ls in p["segs"]:
            for x in ls:
                l = x["line"]
                if x["d"] < 4 or clen(l) > x["d"] * 3: bad.append(f"{w}：{clen(l)} 字配 {x['d']} 秒：{l}")
                if speak_sec(l) > x["d"]: bad.append(f"{w}：連停頓約要 {speak_sec(l):.1f} 秒，{x['d']} 秒內唸不完：{l}")
                if clen(l) > MAX_LINE or x["d"] > 5: bad.append(f"{w}：這句太長（{clen(l)} 字、{x['d']} 秒）：{l}")
                if BAN.search(l): bad.append(f"{w}：台詞有禁用詞「{BAN.search(l)[0]}」：{l}")
                if x["who"] == prev: bad.append(f"{w}：同一人連說兩句：{l}")
                if l in seen: bad.append(f"{w}：台詞和{seen[l]}重複：{l}")
                if x["act"] in acts: bad.append(f"{w}：動作重複：{x['act']}")
                a = x["act"] + "；" + x["re"]
                for o in OK_ACT: a = a.replace(o, "")
                hit = [b for b in BAN_ACT if b in a]
                if hit: bad.append(f"{w}：動作不符合固定場景（{'、'.join(hit)}）：{l}")
                seen[l] = w; acts.add(x["act"]); prev = x["who"]
    return bad

def main():
    parts = sorted((load(f) for f in glob.glob(os.path.join(SRC, "第*部.txt"))), key=lambda p: p["n"])
    bad, only = check(parts), "--check" in sys.argv
    miss = [x for x in bad if "shen/full" in x or "段號不對" in x]
    if miss:   # 完整整理的資料沒寫齊，先列出來，不產生
        for x in miss: print("✗", x)
        return 1
    want = {}
    for p in parts: want[f"一念之間 第{p['n']}部.md"] = render(p)
    for name, text in want.items():
        path = os.path.join(OUT, name)
        if only:
            if not os.path.exists(path) or open(path, encoding="utf-8").read() != text: bad.append(f"{name} 不是最新，請執行 python3 tools/build_yinian.py")
        else: open(path, "w", encoding="utf-8").write(text)
    for f in glob.glob(os.path.join(OUT, "*.md")):
        if os.path.basename(f) not in want: bad.append(f"shen/long/{os.path.basename(f)} 沒有對應的來源檔")
    for x in bad: print("✗", x)
    if not only:
        for p in parts: print(p["n"], p["標題"], re.search(r"\*\*片長\*\*：(.*?)，16", want[f"一念之間 第{p['n']}部.md"])[1])
    return 1 if bad else 0

if __name__ == "__main__":
    sys.exit(main())
