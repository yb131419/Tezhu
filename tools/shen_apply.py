# -*- coding: utf-8 -*-
"""把一集與神對話的台詞與動作寫進 9:16、16:9 劇本檔。
2026-12-26 彥彬選「確認修改」：還沒產片的劇本，結構改成輪換，不要每集同一個模子（段數、秒數、開場、結尾輪換；角色和場景不變）。
用法：from shen_apply import apply
     apply(61, [("彥彬", "台詞", (說話者動作, 另一人反應, 場景小變化)), …], card="片尾字幕卡")
     EP60 起有回憶畫面的段落（shen/full/flash.txt）會自動換成回憶提示詞，那一段的動作寫 None 就可以；load(61) 可以讀出現有的 segs。
     改了句數或段落，先把 shen/full/shen.txt（重點、段號）和 flash.txt 改好，再執行。
會一起更新：每段標題與秒數、提示詞、台詞、「全部台詞」、劇情、格式那一行、片尾字幕卡，以及下一集備註引用的結尾。
秒數由 seconds() 照台詞長短算，不套固定的秒數表。標題、封面大字、說明不動。
"""
import re, pathlib, math, sys
sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent))
import shen_prompt as sp
import shen_flash as sf
import script_full
from audit_shen import clen, segs as read_segs, limits
from shen_times import mmss
R = pathlib.Path(__file__).resolve().parent.parent / "shen"
FADE = "，畫面緩緩拉遠，兩人融入竹林薄霧"

def path(ep, wide): return R / ("16x9" if wide else "9x16") / f"Ep{ep:02d} 劇本{' 16x9' if wide else ''}.md"

def seconds(lines, ep):
    """每段秒數：台詞字數 ÷ 2.6 進位、最少 4 秒；最後一段多留 1 秒。超過上限時從最寬鬆的段落扣，仍守字數 ≤ 秒數×3。
    EP62 起約 55 秒：差 3 秒以內才補在話最滿的段落，差更多代表內容太少，要加對話或回憶情節。"""
    least, most = limits(ep)[:2]
    if least: least, most = 54, 56
    n = [clen(x) for x in lines]
    d = [max(4, math.ceil(c / 2.6)) for c in n]; d[-1] += 1
    assert sum(d) >= least - 3, f"EP{ep} 只有 {sum(d)} 秒，內容太少，請加對話或回憶情節"
    while sum(d) < least: d[max(range(len(d)), key=lambda i: n[i] / d[i])] += 1
    while sum(d) > most:
        ok = [i for i in range(len(d)) if d[i] > 4 and n[i] <= 3 * (d[i] - 1)]
        assert ok, f"台詞太長，{sum(d)} 秒放不進 {most} 秒"
        d[max(ok, key=lambda i: 3 * d[i] - n[i])] -= 1
    return d

def sub1(rx, new, t, flags=re.M):
    t2, c = re.subn(rx, lambda m: new, t, count=1, flags=flags)
    assert c == 1, rx
    return t2

PLAIN = ("神情平和", "靜靜聽著", "薄霧從水面上輕輕移過")

def flash_words(t, ep, flash):
    """基本資料與備註裡講場景的句子，寫明回憶段例外。"""
    ks = "、".join(map(str, sorted(flash)))
    t = re.sub(r"，全集相同(?:，第 [\d、]+ 段是回憶畫面，另有場景)?。$", f"，全集相同，第 {ks} 段是回憶畫面，另有場景。", t, count=1, flags=re.M)
    t = t.replace("完整的角色設定（彥彬與佛祖）", "完整的角色設定（蓮池是彥彬與佛祖，回憶段是回憶裡的人物）")
    t = re.sub(r"^\*\*回憶畫面\*\*：.*\n", "", t, flags=re.M)
    after = "敘事框架" if "\n**敘事框架**：" in t else "畫面風格"  # EP60 沒有指定框架
    t, c = re.subn(rf"^\*\*{after}\*\*：.*\n", lambda m: m[0] + f"**回憶畫面**：第 {ks} 段，{sf.load()[ep]['event']}\n", t, count=1, flags=re.M)
    assert c == 1, (ep, "找不到可以放「回憶畫面」的位置")
    return t

def load(ep):
    """讀出一集現有的 segs，可以改幾句再交給 apply()。回憶段的動作是 None。"""
    out = []
    for x in read_segs(path(ep, False).read_text(encoding="utf-8")):
        m = re.search(r"全片相同，(.*?)；本段只有.{2}開口說話", x["prompt"], re.S)
        out.append((x["who"], x["line"], tuple(m[1].split("；")) if m else None))
    return out

def apply(ep, segs, card=None, near=None):
    whos, lines = [s[0] for s in segs], [s[1] for s in segs]
    acts = []
    flash = set(sf.load()[ep]["segs"]) if ep in sf.load() else set()
    for i, (w, _l, a) in enumerate(segs):
        if a is None:
            assert i + 1 in flash, (ep, i + 1, "不是回憶段，要寫動作")
            a = (w + PLAIN[0], ("佛祖" if w == "彥彬" else "彥彬") + PLAIN[1], PLAIN[2])
        assert a[0].startswith(w), (ep, i + 1, "動作和說話的人不一致")
        c = re.sub(r"，?畫面緩緩拉遠，兩人融入竹林(薄霧)?$", "", a[2])
        acts.append((a[0], a[1], c + (FADE if i == len(segs) - 1 else "")))
    assert sum(map(clen, lines)) <= limits(ep)[2], (ep, "台詞太多")
    near = set(sp.default_near(whos) if near is None else near) - flash
    d, prompts = seconds(lines, ep), sp.build(acts, near, ep)
    shots = [s.split("（")[0] for s, _c in sp.cams(whos, near)]
    for k in flash: prompts[k - 1], shots[k - 1] = sf.prompt(ep, k, whos[k - 1], lines[k - 1]), sf.shot(ep, k) + "（回憶）"
    for wide in (False,):   # 2027-01-01 與神對話取消 16:9
        p = path(ep, wide); t = p.read_text(encoding="utf-8"); ratio = "16:9" if wide else "9:16"
        out, clock = [], 0
        for i, w in enumerate(whos):
            pr = prompts[i].replace("9:16 直式", "16:9 橫式", 1) if wide else prompts[i]
            out.append(f"### {i + 1}｜{mmss(clock)}–{mmss(clock + d[i])}（{d[i]} 秒）｜{shots[i]}｜{ratio}\n\n```\n{pr}\n```\n\n台詞：{w}：「{lines[i]}」\n\n")
            clock += d[i]
        t = sub1(r"^### 1｜.*?(?=^---\n)", "".join(out), t, re.S | re.M)
        if not wide:
            t = sub1(r"(?<=^## 全部台詞\n\n).*?(?=\n\n---)", sf.dialogue(ep, whos, lines), t, re.S | re.M)
        plot = f"接續 EP{ep - 1:02d}，" + "；".join(f"{w}說「{l.removesuffix('。')}」" for w, l in zip(whos, lines)) + "。"
        t = sub1(r"(?<=^\*\*劇情\*\*：).*$", plot, t)
        t = sub1(r"約 \d+ 秒，\d+ 段", f"約 {clock} 秒，{len(segs)} 段", t)
        t = sub1(r"；第 2 句直接點破、第 8 句打動人、第 10 句接回開場方便循環|；本集 \d+ 段、由.{2}先開口、由.{2}收尾", f"；本集 {len(segs)} 段、由{whos[0]}先開口、由{whos[-1]}收尾", t)
        if flash: t = flash_words(t, ep, flash)
        if card: t = sub1(r"(?<=^\*\*片尾字幕卡\*\*：).*$", card, t)
        p.write_text(t, encoding="utf-8")
        q = path(ep + 1, wide)
        if q.exists():
            u = q.read_text(encoding="utf-8")
            q.write_text(sub1(rf"本集接續 EP0?{ep} 的結尾「.*?」；", f"本集接續 EP{ep:02d} 的結尾「{lines[-1]}」；", u), encoding="utf-8")
    if ep >= script_full.FROM["shen"]: script_full.write_shen(ep)
    return whos, d
