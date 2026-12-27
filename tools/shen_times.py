# -*- coding: utf-8 -*-
"""神對話劇本分段標題的時間：python3 tools/shen_times.py [--check]
分段標題統一寫成「### 段號｜開始–結束（秒數）｜景別」，時間用 分:秒，例如「### 1｜0:00–0:04（4 秒）｜近景」。
（2026-11-30 使用者指示，原本是「### 1｜0–4 秒｜近景」。）
2026-12-18 使用者指示「在劇本近景/中景後面加上影片比例」：景別後面再加影片比例，
9:16 劇本寫「### 1｜0:00–0:04（4 秒）｜近景｜9:16」，16:9 寫「｜16:9」，由這個工具自動補上。
9:16、16:9 每集從 0:00 起算；一念之間長影片的時間由 tools/build_yinian.py 產生，不經過這裡。
每段的秒數照標題原本的長度，開始與結束時間由這個工具依序重新計算，新增或搬動段落後再執行一次即可。
舊寫法也看得懂，會直接換成新寫法。--check：只檢查，需要更新時結束碼 1。
"""
import re, glob, os, sys
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
R = os.path.join(ROOT, "shen")
OLD = re.compile(r"^### ([^｜\n]+)｜(\d+)–(\d+) 秒｜(.+)$", re.M)
NEW = re.compile(r"^### ([^｜\n]+)｜(\d+):(\d\d)–(\d+):(\d\d)（(\d+) 秒）｜(.+)$", re.M)
ANY = re.compile(OLD.pattern + "|" + NEW.pattern, re.M)

def mmss(t): return f"{t // 60}:{t % 60:02d}"

# 唸得完才算數（2026-12-27 彥彬貼出「三句在 4 秒內唸不完」並指示「劇本也要用此標準去設計」）：字數不超過秒數 3 倍（4 秒最多 12 字），
# 而且連停頓一起算也要唸得完。語速每秒 3.5 字、逗號句號停 0.25 秒、刪節號停 0.5 秒，是 Claude 估的，不是實測。
def speak_sec(line):
    """這一句連停頓大約要唸幾秒。一段只放一個人的一句話，回憶段的旁白也照這個算。"""
    b = re.sub(r"^「|」$", "", line.strip())
    return len(re.sub(r"\W", "", b)) / 3.5 + .25 * len(re.findall(r"[，。？！、；：]", b[:-1])) + .5 * len(re.findall(r"…+", b))
def too_long(line, sec): return len(re.sub(r"\W", "", line)) > 3 * sec or speak_sec(line) > sec

RATIO = re.compile(r"｜(?:9:16|16:9)$")

def head(label, a, d, shot, ratio): return f"### {label}｜{mmss(a)}–{mmss(a + d)}（{d} 秒）｜{RATIO.sub('', shot)}｜{ratio}"

def ratio_of(path): return "9:16" if os.sep + "9x16" + os.sep in path else "16:9"

def retime(text, ratio="9:16"):
    clock = [0]
    def sub(m):
        if m[1] is not None: label, d, shot = m[1], int(m[3]) - int(m[2]), m[4]
        else: label, d, shot = m[5], int(m[10]), m[11]
        a = clock[0]; clock[0] += d
        return head(label, a, d, shot, ratio)
    return ANY.sub(sub, text)

def files():
    return (sorted(glob.glob(os.path.join(R, "9x16", "Ep*.md"))) + sorted(glob.glob(os.path.join(R, "16x9", "Ep*.md"))))

def main():
    check = "--check" in sys.argv; todo = []
    for p in files():
        t = open(p, encoding="utf-8").read(); n = retime(t, ratio_of(p))
        if n != t:
            todo.append(os.path.relpath(p, ROOT))
            if not check: open(p, "w", encoding="utf-8").write(n)
    if check:
        for x in todo: print("需要更新分段時間：", x)
        return 1 if todo else 0
    print(f"已更新 {len(todo)} 個檔案的分段時間。")
    return 0

if __name__ == "__main__":
    sys.exit(main())
