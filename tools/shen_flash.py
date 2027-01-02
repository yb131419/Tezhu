# -*- coding: utf-8 -*-
"""與神對話的回憶畫面（2026-12-27 彥彬選卡片「EP61 起每集都加」；2026-12-28 選「確認修改」，EP60 也加）。
每集加 1 到 2 段（EP62 起片長約 55 秒，最多 3 段）真實生活的回憶畫面，一集只演一件往事，再回到蓮池對話；其他段落仍固定在竹林蓮池。
同日彥彬選卡片「用原創的臉，跟你的 PDF 一樣」：回憶裡的男主是原創的臉，每集同一位；彥彬的臉只在蓮池出現。
內容寫在 shen/full/flash.txt：## 集數｜那件往事／場景／人物／「段號＋中或近：動作｜看：誰>看哪裡；誰>看哪裡｜對：台詞裡的詞=動作或道具」。
看、對（2026-12-28 彥彬「視線和台詞要先寫進九宮格」「回憶的畫面有問題」）：GRID_FROM 起每段都要寫，做法在 tools/grid9.py。台詞不變，回憶段的台詞是蓮池裡那個人的旁白。
真誠同行 EP09 起也一樣（2026-12-28 彥彬選卡片「EP09 起都加」），寫在 shen/full/flash_zhenchen.txt，函式加 series="zhenchen"，由 tools/build_recruit.py 套用。
用法：load() 讀全部；prompt(集數, 段號, 誰的旁白) 回傳 9:16 提示詞。tools/shen_apply.py 寫檔時會自動套用，audit_shen.py 會檢查。
"""
import os, re, sys, functools
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import grid9
import shen_prompt as sp
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SRC = {"shen": os.path.join(ROOT, "shen", "full", "flash.txt"), "zhenchen": os.path.join(ROOT, "shen", "full", "flash_zhenchen.txt")}
FLASH_FROM = {"shen": 60, "zhenchen": 9}
GRID_FROM = {"shen": 62, "zhenchen": 9}   # EP60、EP61 已產片，不加
HOME = {"shen": "蓮池", "zhenchen": "天台"}   # 回憶演完要回到的場景
# 角色固定提示詞：同一個角色每集都用同一段文字，臉和衣服才會一致
_MAN = "台灣男性，五官立體清爽，俐落中長黑髮，不戴眼鏡，臉上沒有痣"
CAST = {
    "男主": f"男主，約25到27歲，{_MAN}，深藍色素面上衣配卡其長褲",
    "剛進公司的男主": f"剛進公司的男主，約22歲，{_MAN}，全新的白襯衫配深色長褲",
    "學生時代的男主": f"學生時代的男主，約15歲，台灣男生，五官清爽，不戴眼鏡，臉上沒有痣，短一點的學生髮型，白色短袖制服襯衫配深藍長褲",
    "伴侶": "伴侶，約25到27歲的台灣女性，長直黑髮，清秀自然的淡妝，米白色針織上衣配深色長褲",
    "相親對象": "相親對象，約28歲的台灣女性，及肩黑髮，笑容溫暖，淺灰色毛衣",
    "孩子": "孩子，約六歲的台灣男孩，黑色短髮，圓圓的臉，黃色短袖上衣配深色短褲",
    "大孩子": "大孩子，約八歲的台灣男孩，黑色短髮，國小運動服，藍色書包",
    "爸爸": "爸爸，約六十歲的台灣男性，灰黑短髮，臉上有皺紋，淺色格子襯衫",
    "年輕時的爸爸": "年輕時的爸爸，約四十歲的台灣男性，黑色短髮，淺色格子襯衫，長相和灰髮的爸爸是同一個人",
    "年輕時的媽媽": "年輕時的媽媽，約35歲的台灣女性，黑色微捲短髮，碎花上衣",
    "媽媽": "媽媽，約六十歲的台灣女性，微捲短髮，笑起來眼角有細紋，碎花上衣",
    "阿嬤": "阿嬤，約八十歲的台灣女性，銀白短髮往後梳，滿臉慈祥的皺紋，深紫色碎花上衣",
    "弟弟": "弟弟，約22歲的台灣男性，黑色短髮，長得和男主有點像，灰色帽T",
    "朋友": "朋友，約26歲的台灣男性，微捲短黑髮，皮膚曬得健康，墨綠色上衣",
    "學生時代的朋友": "學生時代的朋友，約15歲的台灣男生，微捲短黑髮，白色短袖制服襯衫配深藍長褲",
    "同事": "同事，約30歲的台灣上班族，淺色襯衫，黑色短髮",
    "新同事": "新同事，約22歲的台灣男性，黑色短髮，表情有點緊張，淺藍色襯衫",
    "主管": "主管，約45歲的台灣男性，整齊短髮，灰色西裝外套，神情和氣",
    "外送員": "外送員，約35歲的台灣男性，黑色短髮被雨淋濕，深色雨衣",
    "小時候的男主": "小時候的男主，約六歲，台灣男孩，五官清爽，不戴眼鏡，臉上沒有痣，黑色短髮，白色短袖上衣配深藍短褲",
    "阿公": "阿公，約七十歲的台灣男性，銀灰短髮，滿臉慈祥的皺紋，深棕色舊外套，深色長褲",
    "鄰居伯伯": "鄰居伯伯，約七十歲的台灣男性，稀疏的白短髮，笑起來很和氣，米色短袖襯衫，深灰長褲",
    "老搭檔": "老搭檔，約六十歲的台灣男性，灰白短髮梳得整齊，圓圓的臉，深藍色西裝外套，神情溫和",
    "同學的媽媽": "同學的媽媽，約38歲的台灣女性，及肩黑髮綁在後面，淺綠色圍裙，笑容親切",
    "學走路的孩子": "學走路的孩子，約一歲的台灣幼兒，細軟短黑髮，圓圓的臉，淺黃色連身衣",
    "小妹妹": "小妹妹，約八歲的台灣女孩，黑髮綁成馬尾，淺藍色運動服",
    "店員": "店員，約22歲的台灣男性，黑色短髮，白色上衣配淺棕色圍裙",
    "老狗": "老狗，一隻中型的台灣土狗，淺棕色短毛，嘴巴旁邊的毛已經變白，眼神溫和",
}
SHOTS = {"中": ("中景（交代人物與空間的關係）", "緩慢推近（移動方式：小幅推近，人物的臉始終完整入鏡，速度：慢速，角度：平視）"),
         "近": ("近景（呈現人物的手與神情，拉近與觀眾的距離）", "固定鏡頭（移動方式：不移動，速度：靜止，角度：平視）")}
FACE = "人物都是正面或四分之三正面面對鏡頭，雙眼看得到，臉比背景亮，不拍背影，不拍後腦勺，不只拍手"
# 2026-12-28 彥彬「回憶的畫面有問題」：原本要求臉都朝鏡頭，兩個人就不會看對方。有寫「看」的段落改用這一句，EP60、EP61 已產片，維持原本的
FACE_LOOK = "鏡頭在人物的側前方，人物是四分之三側面，眼睛看著這一段指定的人或東西，不看鏡頭；雙眼看得到，臉比背景亮，不拍背影，不拍後腦勺，不只拍手"
CLOSE = ("人物為真人質感，皮膚有自然毛孔與血色，衣服有真實織紋，無字幕、無對白字幕、無任何畫面文字、無水印。"
         "對白一律為中文發音，聲音乾淨，沒有背景雜音，沒有背景音樂，只有人聲。")

@functools.lru_cache(None)
def load(series="shen"):
    out = {}
    for b in re.split(r"^## ", open(SRC[series], encoding="utf-8").read(), flags=re.M)[1:]:
        rows = [x for x in b.strip().split("\n") if x]
        ep, event = rows[0].split("｜")
        d = dict(event=event, segs={}, look={}, match={})
        for r in rows[1:]:
            k, v = r.split("：", 1)
            if k == "場景": d["place"] = v
            elif k == "人物": d["cast"] = v.split("、")
            else:
                act, *more = v.split("｜"); n = int(k[:-1]); more = dict(m.split("：", 1) for m in more)
                d["segs"][n] = (k[-1], act)
                if "看" in more: d["look"][n], d["match"][n] = grid9.look(more["看"]), grid9.match(more.get("對", ""))
        out[int(ep)] = d
    return out

def cast_in(d, act):
    """這一段動作裡有出現的角色，照寫到的先後排。"""
    hit = [(act.index(c), c) for c in d["cast"] if c in act]
    return [c for _i, c in sorted(hit)]

def shot(ep, k): return SHOTS[load()[ep]["segs"][k][0]][0].split("（")[0]

def cell(ep, k, who, line, series="shen"):
    """回憶段在九宮格裡的一格。"""
    d = load(series)[ep]
    return dict(place="回憶", at="回憶", home=False, act=d["segs"][k][1], look=d["look"][k], match=d["match"][k], voice="旁白", says=[(who, line)], sound="", card=False)

def guide(ep, k, who, line, series="shen"):
    """回憶提示詞裡的站位、視線、嘴型、台詞對動作、開頭視線；沒有寫「看」的舊集數回傳空字串。"""
    d = load(series)[ep]
    if k not in d["look"]: return ""
    side = grid9.sides(cast_in(d, d["segs"][k][1]))
    prev = cell(ep, k - 1, who, "", series) if k - 1 in d["look"] else dict(home=True, look=[])
    return (side + "。" if side else "") + grid9.lines(prev, cell(ep, k, who, line, series))

def prompt(ep, k, who, line=""):
    d = load()[ep]; s, act = d["segs"][k]; sh, cam = SHOTS[s]; cast = cast_in(d, act); g = guide(ep, k, who, line)
    return (f"9:16 直式，回憶畫面，景別：{sh}，運鏡：{cam}，無字幕、無文字、無對白字幕、無水印，紀錄片隨手拍風格，膠片顆粒感，色彩自然、明亮偏暖，"
            f"場景與光線：{d['place']}，本集回憶段落都是同一個場景與同一套衣服。{act}。"
            f"{'。'.join(CAST[c] for c in cast)}。主要人物只有{'、'.join(cast)}，各只出現一次。{FACE_LOOK if k in d['look'] else FACE}。"
            f"{g + '。' if g else ''}"
            f"本段只聽得到{who}的旁白，說旁白的人不在畫面裡；畫面裡的人只演動作，聽不到他們的聲音。{(sp.craft(k, 0, who, scene=False)[1:] + chr(0x3002)) if ep >= 64 else ''}{CLOSE}")

def intro(ep, series="shen"):
    d = load(series)[ep]
    return f"第 {'、'.join(map(str, sorted(d['segs'])))} 段是回憶畫面，演「{d['event']}」；其他段落在{HOME[series]}對話。"

def dialogue(ep, whos, lines, series="shen"):
    """「全部台詞」的內容。回憶段標「回憶畫面・旁白」並寫出演什麼（2026-12-28 彥彬看不出 EP61 有改，所以標在最前面）。"""
    d = load(series).get(ep); seg = d["segs"] if d else {}
    out = []
    if d: out += [intro(ep, series), ""]
    for i, (w, l) in enumerate(zip(whos, lines), 1):
        out.append(f"{i}. {w}{'（回憶畫面・旁白）' if i in seg else ''}：「{l}」")
        if i in seg: out.append(f"　　畫面：{seg[i][1]}")
    return "\n".join(out)

def check(ep, n, series="shen"):
    """這一集的回憶畫面有沒有照規則寫；n 是全集段數。回傳問題清單。"""
    d = load(series).get(ep)
    most = 3 if series == "shen" and ep >= 62 else 2  # 2026-12-28 彥彬「延伸到55秒 從ep62開始」：片長變長，與神對話 EP62 起最多 3 段，仍只演一件往事
    if not d: return [f"EP{FLASH_FROM[series]:02d} 起每集要有 1 到 {most} 段回憶畫面，寫在 {os.path.relpath(SRC[series], ROOT)}"]
    bad = []
    if not 1 <= len(d["segs"]) <= most: bad.append(f"回憶畫面有 {len(d['segs'])} 段，應為 1 到 {most} 段")
    if any(k < 1 or k >= n for k in d["segs"]): bad.append(f"最後一段要回到{HOME[series]}，不可以是回憶畫面")
    for c in d["cast"]:
        if c not in CAST: bad.append(f"回憶角色「{c}」沒有固定提示詞，先寫進 tools/shen_flash.py 的 CAST")
        elif not any(c in a for _s, a in d["segs"].values()): bad.append(f"回憶角色「{c}」沒有出現在動作裡")
    for k, (_s, a) in d["segs"].items():
        hit = [w for w in ("彥彬", "外星人", "佛", "蓮", "呼吸", "背對", "字幕", "低頭") if w in a]
        if hit: bad.append(f"第 {k} 段回憶動作不可以寫：{'、'.join(hit)}")
        if ep >= GRID_FROM[series] and k not in d["look"]: bad.append(f"第 {k} 段回憶要寫「看：誰>看哪裡」和「對：台詞裡的詞=動作」")
        if not cast_in(d, a): bad.append(f"第 {k} 段回憶動作沒有寫到角色")
    return bad

if __name__ == "__main__":
    for ep, d in load().items():
        if ep < 200: print(ep, d["event"], sorted(d["segs"]), check(ep, 99) or "")
