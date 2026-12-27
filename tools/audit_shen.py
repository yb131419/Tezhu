# -*- coding: utf-8 -*-
"""神對話劇本自動檢查：python3 tools/audit_shen.py
檢查 shen/9x16、shen/16x9、shen/long 的格式、字數、角色與場景是否一致。
有問題時列出並以結束碼 1 結束；全部通過結束碼 0。
規則來源：分段標題「段號｜分:秒–分:秒（秒數）｜景別」、每段至少 4 秒、台詞字數不超過秒數 3 倍、標題主文字連同標點最多 9 字、封面大字 4 到 8 字、
標籤最多 5 個且含 #與神對話、9:16 為準（16:9 的提示詞與台詞要一致）。
一念之間長影片自成一套（shen/yinian/*.txt → tools/build_yinian.py），不跟單集比對。
已上架集數的 Code.gs 說明與標記要跟劇本一致，GS 檔版本短碼要是最新（tools/stamp_gas.py），shen-plans.json 要跟 Code.gs 一致（tools/export_plans.py）。
"""
import re, glob, os, sys, json, subprocess
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.path.join(ROOT, "tools"))
from shen_prompt import shell
import shen_flash, script_full
from shen_times import speak_sec
R = os.path.join(ROOT, "shen")
# 2026-12-24 使用者指示「從ep59開始…劇本 不要超過一分鐘 字數 也不要太多」：全片最多 50 秒（留接段與字幕卡的時間），台詞合計最多 120 字
MAX_SEC, MAX_WORDS = 50, 120
# 2026-12-28 彥彬指示「太少了、延伸到55秒 從ep62開始」：EP62 起每集約 55 秒，用新增的對話或回憶情節延伸，不是只把每段拉長；EP59 到 EP61 維持 50 秒、120 字。
# 可以差幾秒（53 到 58 秒）、台詞最多 150 字、8 到 13 段，是 Claude 定的。
LONG_FROM, LONG_DONE = 62, 80  # LONG_DONE：已經延伸到第幾集
def limits(ep):
    """這一集的（最少秒數, 最多秒數, 最多字數, 最少段數, 最多段數）。"""
    return (53, 58, 150, 8, 13) if LONG_FROM <= ep <= LONG_DONE else (0, MAX_SEC, MAX_WORDS, 6, 10)
# 2026-12-26 彥彬選「確認修改」：還沒產片的劇本，結構改成輪換，不要每集同一個模子。EP60 起段數 6 到 10 段，誰先開口、誰收尾都可以換，
# 和前兩集不可以是同一種結構，秒數也不可以和前五集完全一樣；同一人最多連說兩段。EP59 以前影片已做好，維持 10 段一人一句。
ROTATE_FROM = 60
PUN = set("，。？！、；：「」『』（）…—～·．,.?!;: 　")
STD_Y = "彥彬，約35歲，短髮，圓框銀色眼鏡，白色長袍，淡金色披肩，左手腕戴紅棕木雕佛珠手串"
STD_Y44 = "彥彬，約35歲，短髮，圓框銀色眼鏡，自然膚質有血色與細微毛孔紋路，白色長袍有真實織紋與自然皺褶，淡金色披肩，左手腕戴紅棕木雕佛珠手串"  # 2026-12-09 起 EP44 以後（PDF 公版寫法）
ONE = "畫面中只有一位彥彬與一位佛祖，各只出現一次。"
TAIL = "聲音乾淨，沒有背景雜音，沒有背景音樂，只有人聲。"
BAN_PROMPT = ["寶殿", "木桌", "燭光", "禪房", "木窗", "風鈴", "木造小殿", "手中一張", "卡片二字", "茶杯",
              "雙手輕合", "合掌", "合十", "淨瓶", "細框眼鏡", "高級長袍"]
# 台詞要一聽就懂、緊扣主題（2026-12-07 使用者指示「劇本都要圍繞主題 對話避免讓人看不懂在說什麼」）：
# 不用沒解釋的術語（也包含不提佛的字），改用生活白話
BAN_BREATH = ["呼吸", "吸氣", "吐氣", "吸一口氣", "深吸"]
POS_OLD = "石座右前方"
POS_NEW = ("緊貼石座右側、與石座同一排", "離鏡頭一樣遠", "彥彬不可比佛祖更靠近鏡頭", "與佛祖在同一深度並排")
# 台詞不寫具體時刻（2026-12-15 使用者指示「三點了 這種時間 不要出現」）：EP47 起擋
BAN_CLOCK = re.compile(r"[一二三四五六七八九十兩0-9０-９]+點(?:了|半|多|鐘)|(?:凌晨|半夜|早上|晚上|下午|中午|清晨)[一二三四五六七八九十兩0-9０-９]+點|[0-9]{1,2}:[0-9]{2}")  # 「有一點累」「快一點」不算
OFF_SCENE = ["客廳", "沙發", "床", "書桌", "桌前", "桌面", "窗", "椅", "辦公室", "手機", "水杯", "杯緣", "轉著筆", "存摺", "彥彬站"]
BAN_LINE = ["鏡像神經元", "佛", "菩薩", "菩提", "利他", "業力", "輪迴", "六道", "般若", "迴向", "回向", "根器",
            "隨喜", "禪定", "分別心", "功德", "因果", "引果", "精進", "忍辱", "布施", "無常", "執念", "解脫"]
# 分段標題（2026-11-30）：### 段號｜分:秒–分:秒（秒數）｜景別，時間由 tools/shen_times.py 計算
# 2026-12-18 使用者指示「在劇本近景/中景後面加上影片比例」：景別後面再加「｜9:16」或「｜16:9」
SEG = re.compile(r"^### (?:EP(\d+)-)?(\d+)｜(\d+):(\d\d)–(\d+):(\d\d)（(\d+) 秒）｜([^｜\s]+)(?:｜(9:16|16:9))?\n+```\n(.*?)\n```\n+台詞：(彥彬|佛祖)：「(.*?)」", re.S | re.M)

# 2026-12-27 彥彬「Ep61 開始 每集使用不同得」：EP61 起每集指定一個敘事框架，照 TELL、SIP、HIC 輪流，相鄰兩集不同；寫在基本資料「敘事框架」那一行。
FRAME_FROM = 61
FRAMES = ("TELL（觸發、經歷、教訓、學習）", "SIP（情況、洞察、回報）", "HIC（鉤子、洞察、結論）")
def frame(ep): return FRAMES[(ep - FRAME_FROM) % 3]

def pr_shot(pr):
    m = re.search(r"景別：([^（，]+)", pr); return m[1] if m else ""

def clen(s): return sum(1 for c in s if c not in PUN)

def segs(text):
    return [dict(ep=m[1], k=int(m[2]), a=int(m[3]) * 60 + int(m[4]), b=int(m[5]) * 60 + int(m[6]), d=int(m[7]), shot=m[8],
                 ratio=m[9], prompt=m[10], who=m[11], line=m[12]) for m in SEG.finditer(text)]

def yt_titles():
    """Code.gs 裡已上架集數的標題（YouTube 用的標題）。"""
    gs = os.path.join(ROOT, "line-bot", "Code.gs")
    js = ("const fs=require('fs');const t=fs.readFileSync(process.argv[1],'utf8');"
          "const g=(n)=>{const i=t.indexOf('const '+n+' = ');if(i<0)return null;const s=t.indexOf('=',i)+1;let d=0,j=s;"
          "for(;j<t.length;j++){const c=t[j];if(c==='['||c==='{')d++;else if(c===']'||c==='}'){d--;if(d===0){j++;break;}}}"
          "return eval('('+t.slice(s,j).trim()+')');};const o={};(g('TITLE_PLAN_')||[]).forEach(([i,x])=>{const m=x.match(/^EP(\\d+)｜/);if(m)o[+m[1]]=x;});"
          "Object.values(g('TITLE_EP_PLAN_')||{}).forEach(x=>{const m=x.match(/^EP(\\d+)｜/);if(m)o[+m[1]]=x;});console.log(JSON.stringify(o));")
    try:
        out = subprocess.run(["node", "-e", js, gs], capture_output=True, text=True, timeout=30).stdout
        return {int(k): v for k, v in json.loads(out).items()}
    except Exception:
        return {}

def main():
    problems = []
    def bad(where, msg): problems.append(f"{where}：{msg}")
    yt = yt_titles()
    canon, acts_seen = {}, {}
    files9 = sorted(glob.glob(os.path.join(R, "9x16", "Ep*.md")), key=lambda p: (int(re.search(r"Ep(\d+)", os.path.basename(p))[1]), p))
    for p in files9:
        ep = int(re.search(r"Ep(\d+)", p)[1]); w = f"EP{ep:02d} 9:16"
        t = open(p, encoding="utf-8").read(); s = segs(t); canon[ep] = s
        whos = [x["who"] for x in s]
        if ep < ROTATE_FROM:
            if len(s) != 10: bad(w, f"段數 {len(s)}，應為 10")
        else:
            lo, hi = limits(ep)[3:]
            if not lo <= len(s) <= hi: bad(w, f"段數 {len(s)}，應為 {lo} 到 {hi}")
            if any(len(set(whos[i:i + 3])) == 1 for i in range(len(whos) - 2)): bad(w, "同一個人連說三段")
            if len(set(whos)) != 2: bad(w, "彥彬與佛祖都要說話")
            for e in (ep - 1, ep - 2):
                if e in canon and [x["who"] for x in canon[e]] == whos: bad(w, f"結構（{len(s)} 段、說話順序）和 EP{e:02d} 一樣，要換一種")
            for e in range(ep - 5, ep):
                if e in canon and [x["d"] for x in canon[e]] == [x["d"] for x in s]: bad(w, f"每段秒數和 EP{e:02d} 完全一樣，照台詞長短重算")
        if ep >= ROTATE_FROM and len(re.findall(r"^台詞：", t, re.M)) != len(s): bad(w, "每一段只能放一個人的一句台詞，兩個人說話要拆成兩段")
        if ep >= 59 and s:
            total, words = s[-1]["b"], sum(clen(x["line"]) for x in s)
            least, most, most_words = limits(ep)[:3]
            if total > most: bad(w, f"全片 {total} 秒，這一集最多 {most} 秒")
            if total < least: bad(w, f"全片 {total} 秒，EP{LONG_FROM} 起要約 55 秒（最少 {least} 秒），請加對話或回憶情節")
            if words > most_words: bad(w, f"台詞合計 {words} 字，這一集最多 {most_words} 字")
        if ep >= FRAME_FROM:
            for tag, q in (("9:16", p), ("16:9", os.path.join(R, "16x9", f"Ep{ep:02d} 劇本 16x9.md"))):
                if os.path.exists(q) and f"\n**敘事框架**：{frame(ep)}\n" not in open(q, encoding="utf-8").read(): bad(f"EP{ep:02d} {tag}", f"敘事框架要寫「{frame(ep)}」")
            for x in shen_flash.check(ep, len(s)): bad(w, x)
            if ep in shen_flash.load() and {x["k"] for x in s if "（回憶）" in x["shot"]} != set(shen_flash.load()[ep]["segs"]): bad(w, "回憶段的段號和 shen/full/flash.txt 不同，請用 shen_apply.apply() 重寫")
        # 2026-12-27 彥彬「參考這個 劇本得完整度 去完善每一次的劇本」：EP60 起每集都要有完整整理，每段都有重點與情緒
        if ep >= script_full.FROM["shen"]:
            for x in script_full.check_shen(ep): bad(w, x)
        if any(x["ratio"] != "9:16" for x in s): bad(w, "分段標題景別後面要加「｜9:16」")
        for i, x in enumerate(s):
            d = x["b"] - x["a"]
            if i and x["a"] != s[i - 1]["b"]: bad(w, f"第 {x['k']} 段時間沒有接續")
            if d < 4: bad(w, f"第 {x['k']} 段只有 {d} 秒（最少 4 秒）")
            if d != x["d"]: bad(w, f"第 {x['k']} 段標題寫 {x['d']} 秒，時間卻是 {d} 秒")
            if x["shot"].split("（")[0] != pr_shot(x["prompt"]): bad(w, f"第 {x['k']} 段標題景別「{x['shot']}」與提示詞不一致")
            # 2026-12-13 使用者指示「神對話劇本改成中景、近景就好」：景別只用中景、近景（遠景、全景、特寫都不用）
            if x["shot"].split("（")[0] not in ("中景", "近景"): bad(w, f"第 {x['k']} 段景別「{x['shot']}」，只能用中景或近景")
            if re.search(r"遠景|全景|特寫|廣角", x["prompt"]): bad(w, f"第 {x['k']} 段提示詞出現遠景／全景／特寫，只能用中景或近景")
            if ep >= ROTATE_FROM and speak_sec(x["line"]) > d: bad(w, f"第 {x['k']} 段連停頓約要 {speak_sec(x['line']):.1f} 秒，{d} 秒內唸不完：{x['line']}")
            if clen(x["line"]) > 3 * d: bad(w, f"第 {x['k']} 段台詞 {clen(x['line'])} 字，超過 {3*d} 字：{x['line']}")
            if ep < ROTATE_FROM and (x["k"] % 2 == 1) != (x["who"] == "彥彬"): bad(w, f"第 {x['k']} 段說話者順序不對")
            pr = x["prompt"]
            if not pr.startswith("9:16 直式，"): bad(w, f"第 {x['k']} 段提示詞開頭不是 9:16 直式")
            if not pr.rstrip().endswith(TAIL): bad(w, f"第 {x['k']} 段提示詞結尾缺聲音指示")
            # 2026-12-27 彥彬選「EP61 起每集都加」：回憶段是真實生活場景、原創男主，不套蓮池的人物與場景規則，改和 tools/shen_flash.py 逐字比對
            if "（回憶）" in x["shot"]:
                if ep not in shen_flash.load() or x["k"] not in shen_flash.load()[ep]["segs"]: bad(w, f"第 {x['k']} 段標成回憶，shen/full/flash.txt 卻沒有這一段")
                elif pr != shen_flash.prompt(ep, x["k"], x["who"]): bad(w, f"第 {x['k']} 段回憶提示詞和 shen/full/flash.txt 不同，請用 shen_apply.apply() 重寫")
            elif STD_Y not in pr and (ep < 44 or STD_Y44 not in pr): bad(w, f"第 {x['k']} 段彥彬外型不是標準版")
            if ONE not in pr and "（回憶）" not in x["shot"]: bad(w, f"第 {x['k']} 段缺「{ONE}」")
            for b in BAN_PROMPT:
                if b in pr: bad(w, f"第 {x['k']} 段提示詞含「{b}」")
            for b in BAN_LINE:
                if b in x["line"]: bad(w, f"第 {x['k']} 段台詞含術語「{b}」，改用一聽就懂的白話")
            # 不提呼吸（2026-12-08 使用者指示「神對話劇本不要再提呼吸」「可以提靜心」）：未上架集數的台詞與動作描述都不提呼吸，改用靜心
            # 2026-12-18 使用者給兩張圖「修正劇本 不要像圖一，一樣離很遠」：EP49 起兩人並排同一深度、離鏡頭一樣遠，不可一前一後
            if ep >= 49 and "（回憶）" not in x["shot"] and (POS_OLD in pr or not all(k in pr for k in POS_NEW)): bad(w, f"第 {x['k']} 段提示詞的人物位置要改成兩人並排、離鏡頭一樣遠（{POS_NEW[0]}）")
            if ep >= 47 and BAN_CLOCK.search(x["line"]): bad(w, f"第 {x['k']} 段台詞寫了具體時間「{BAN_CLOCK.search(x['line'])[0]}」，不寫幾點")
            if ep >= 40:  # EP39 以前已上架，影片不動
                for b in BAN_BREATH:
                    if b in x["line"]: bad(w, f"第 {x['k']} 段台詞提到「{b}」，不提呼吸，改用靜心")
                    if b in pr.replace("有真實的呼吸起伏", "").replace("隨呼吸自然微動", ""): bad(w, f"第 {x['k']} 段提示詞提到「{b}」，不提呼吸，改用靜心")
        m = re.search(r"## 全部台詞\n+(.*?)\n---", t, re.S)
        if not m: bad(w, "缺「全部台詞」列表")
        elif [y[1] for y in re.findall(r"^\d+\. (彥彬|佛祖)(?:（回憶畫面・旁白）)?：「(.*?)」", m[1], re.M)] != [x["line"] for x in s]:
            bad(w, "「全部台詞」列表與各段台詞不一致")
        elif ep in shen_flash.load() and m[1].strip() != shen_flash.dialogue(ep, [x["who"] for x in s], [x["line"] for x in s]):
            bad(w, "「全部台詞」沒有標清楚回憶畫面，請用 shen_apply.apply() 重寫")
        tm = re.search(rf"(EP{ep:02d}｜([^ \n#`]+) (#[^\n`]*))", t)
        if not tm: bad(w, "缺影片標題")
        else:
            full, main_, tags = tm[1].strip(), tm[2].strip(), tm[3].split()
            if len(main_) > 9: bad(w, f"標題主文字 {len(main_)} 字，超過 9 字：{main_}")
            if len(tags) > 5: bad(w, f"標籤 {len(tags)} 個，超過 5 個")
            if "#與神對話" not in tags: bad(w, "標題缺 #與神對話")
            if ep in yt and yt[ep] != full: bad(w, f"標題與 YouTube 不一致：劇本「{full}」／YouTube「{yt[ep]}」")
        # 說話的人和動作要一致、動作不離開固定場景（2026-12-22）：EP57–70 第 3、7 段曾把彥彬的台詞配成佛祖的動作，
        # EP62–70 曾寫到客廳、床邊；EP44 起的場景固定在竹林蓮池，彥彬空手坐蒲團
        if ep >= 55:
            for x in s:
                if "（回憶）" in x["shot"]: continue
                am = re.search(r"全片相同，(.*?)。彥彬，約35歲", x["prompt"], re.S)
                if not am: bad(w, f"第 {x['k']} 段讀不到動作描述"); continue
                if not am[1].startswith(x["who"]): bad(w, f"第 {x['k']} 段是{x['who']}說話，動作卻寫「{am[1][:12]}」")
                hit = [k for k in OFF_SCENE if k in am[1]]
                if hit: bad(w, f"第 {x['k']} 段動作不符合固定場景：{'、'.join(hit)}")
        # 提示詞標準組法（2026-12-22 使用者指示「重點在於 優化劇本 提示詞、人物、場景」）：EP56 起人物、場景、構圖用 tools/shen_prompt.py 的同一份文字，
        # 每段寫清楚只有誰開口；動作不可三集以上照抄同一句，避免每集佛祖都是同一套動作
        if ep >= 56:
            near = {x["k"] for x in s if x["shot"] == "近景"}
            for x in s:
                if "（回憶）" in x["shot"]: continue
                head, tail = shell(x["k"], whos, near); who, other = x["who"], "佛祖" if x["who"] == "彥彬" else "彥彬"
                if not (x["prompt"].startswith(head) and x["prompt"].endswith(tail)): bad(w, f"第 {x['k']} 段的人物、場景或運鏡文字和 tools/shen_prompt.py 不同，請用 build() 產生")
                elif f"只有{who}開口說話，{other}閉口聆聽" not in x["prompt"]: bad(w, f"第 {x['k']} 段沒有寫明只有{who}開口")
                else: acts_seen.setdefault(x["prompt"][len(head):-len(tail)].split("；")[0], []).append(ep)
        if ep >= 44 and "## 六、各平台貼文" not in t: bad(w, "缺「六、各平台貼文」，請執行 python3 tools/social_posts.py")
        if re.search(r"(?<!與)#神對話", t): bad(w, "仍有舊標籤 #神對話")
        cm = re.search(r"\*\*封面大字\*\*：(.*)", t)
        if not cm or not 4 <= clen(cm[1]) <= 8: bad(w, f"封面大字要 4 到 8 字：{cm[1] if cm else '缺'}")
        # 2026-12-23 使用者指示「置頂留言 取消留言跟我說說 只要一段話就可以」：EP55 起置頂留言只留一段話，不邀人留言
        pm = re.search(r"^\*\*置頂留言\*\*：(.+)$", t, re.M)
        if ep >= 55 and (not pm or re.search(r"留言|寫下|告訴我|跟我說說", pm[1])): bad(w, f"置頂留言只留一段話，不要邀人留言：{pm[1] if pm else '缺'}")
        if "關注頻道，每天一則與神對話。" not in t: bad(w, "影片說明缺邀約句")
        # 2026-12-13 使用者指示系列全面改名「與神對話」（PR #822）：劇本裡不再出現單獨的「神對話」
        if re.search(r"(?<!與)神對話", t): bad(w, "系列名稱要寫「與神對話」，不要寫「神對話」")
        # 16:9
        p16 = os.path.join(R, "16x9", f"Ep{ep:02d} 劇本 16x9.md")
        if not os.path.exists(p16): bad(f"EP{ep:02d} 16:9", "缺檔案"); continue
        t16 = open(p16, encoding="utf-8").read(); s16 = segs(t16)
        if any(x["ratio"] != "16:9" for x in s16): bad(f"EP{ep:02d} 16:9", "分段標題景別後面要加「｜16:9」")
        if [(x["a"], x["b"], x["line"]) for x in s16] != [(x["a"], x["b"], x["line"]) for x in s]:
            bad(f"EP{ep:02d} 16:9", "秒數或台詞與 9:16 不一致")
        if [x["prompt"] for x in s16] != [x["prompt"].replace("9:16 直式", "16:9 橫式", 1) for x in s]:
            bad(f"EP{ep:02d} 16:9", "提示詞（場景、角色、動作）與 9:16 不一致")
        if re.search(r"(?<!與)#神對話", t16): bad(f"EP{ep:02d} 16:9", "仍有舊標籤 #神對話")
        if re.search(r"(?<!與)神對話", t16): bad(f"EP{ep:02d} 16:9", "系列名稱要寫「與神對話」，不要寫「神對話」")
    for a, eps in acts_seen.items():
        if len(eps) >= 3: bad("動作重複", f"{'、'.join(f'EP{e}' for e in eps)} 說話者動作完全一樣：「{a[:24]}…」，要照台詞寫各自的動作")
    # 一念之間長影片（2026-12-23 彥彬選「確認修改」）：一部講一個故事，和單集各自獨立，不再比對單集台詞；規則與最新版由 tools/build_yinian.py 檢查
    yn = subprocess.run([sys.executable, os.path.join(ROOT, "tools", "build_yinian.py"), "--check"], capture_output=True, text=True)
    if yn.returncode: problems.extend([x.lstrip("✗ ") for x in (yn.stdout or yn.stderr).strip().split("\n") if x])
    # 跨集：最近三集的結尾不要太像
    lasts = [canon[e][-1]["line"] for e in sorted(canon)[-3:] if canon[e]]
    for k in ["自在", "放下", "放手"]:
        if len(lasts) == 3 and all(k in x for x in lasts): bad("最近三集", f"結尾都用「{k}」，建議換不同收尾")
    # 開場提醒（不算錯誤，列為建議）
    # GAS 同步（2026-11-27）：已上架的集數（Code.gs 有標題），Code.gs 的說明與標記要跟劇本一致；GS 檔短碼要是最新
    code = open(os.path.join(ROOT, "line-bot", "Code.gs"), encoding="utf-8").read()
    try:
        sys.path.insert(0, os.path.join(ROOT, "tools"))
        from build_shen_from_repo import load_plans
        _, descs = load_plans(code)
        tm = re.search(r"const TAG_PLAN_ = (\{.*?\});", code)
        tagp = json.loads(tm[1]) if tm else {}
        tpath = os.path.join(ROOT, "shen-tags.json")
        if os.path.exists(tpath): tagp.update(json.load(open(tpath, encoding="utf-8")))
    except Exception as e:
        descs, tagp = {}, {}; bad("Code.gs", f"讀不到說明或標記清單：{e}")
    SI = re.compile(r"[&?]si=[A-Za-z0-9_-]+")
    for ep in sorted(yt):
        k = f"EP{ep:02d}"; p9 = os.path.join(R, "9x16", f"Ep{ep:02d} 劇本.md")
        if not os.path.exists(p9): continue
        m = re.search(r"\*\*影片說明\*\*[^\n]*\n```\n(.*?)\n```", open(p9, encoding="utf-8").read(), re.S)
        if k not in descs: bad("Code.gs", f"{k} 已上架，DESC_PLAN_ 缺這集的說明（從劇本補上）")
        elif m and SI.sub("", m[1]).strip() != descs[k].strip(): bad("Code.gs", f"{k} 的 DESC_PLAN_ 說明與劇本不一致")
        tg = tagp.get(k)
        if not tg: bad("Code.gs", f"{k} 已上架，TAG_PLAN_ 缺這集的標記")
        elif "與神對話" not in tg or "神對話" in tg: bad("Code.gs", f"{k} 的 TAG_PLAN_ 要用「與神對話」，不要「神對話」")
    # 標記（2026-12-04）：要符合影片內容；不提佛（標記不出現佛、菩薩、菩提、利他）；總長不超過 450 字
    for k, tg in sorted(tagp.items()):
        hit = [t for t in tg if re.search(r"佛|菩薩|菩提|利他", t)]
        if hit: bad("標記", f"{k} 有不提佛的禁用詞：{'、'.join(hit)}")
        if len(",".join(tg)) > 450: bad("標記", f"{k} 標記總長超過 450 字")
    st = subprocess.run([sys.executable, os.path.join(ROOT, "tools", "stamp_gas.py"), "--check"], capture_output=True, text=True)
    if st.returncode: bad("GS 檔", "版本短碼過期，請執行 python3 tools/stamp_gas.py")
    tt = subprocess.run([sys.executable, os.path.join(ROOT, "tools", "shen_times.py"), "--check"], capture_output=True, text=True)
    if tt.returncode: bad("分段時間", "分段標題的時間要更新，請執行 python3 tools/shen_times.py")
    ex = subprocess.run([sys.executable, os.path.join(ROOT, "tools", "export_plans.py"), "--check"], capture_output=True, text=True)
    if ex.returncode: bad("shen-plans.json", "跟 Code.gs 的計畫表不一致，請執行 python3 tools/export_plans.py")
    tips = [f"EP{e:02d} 開場是定義式問句：{canon[e][0]['line']}" for e in sorted(canon)
            if canon[e] and re.search(r"^[^，]{1,4}，(是|是不是|就是).*嗎？$", canon[e][0]["line"])]
    for x in problems: print("✗", x)
    for x in tips: print("・建議", x)
    print(f"檢查完成：{len(files9)} 集，{len(problems)} 個問題，{len(tips)} 個建議。")
    return 1 if problems else 0

if __name__ == "__main__":
    sys.exit(main())
