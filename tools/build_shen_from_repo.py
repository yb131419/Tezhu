# 神劇本頁自動產生：來源是 repo 內的劇本檔（shen/）與程式的標題、說明清單（line-bot/Code.gs）。
# 每次 Code.gs 或劇本檔更新，GitHub Actions（.github/workflows/shen-page.yml）會重新跑這支程式，
# 把最新的標題、影片說明（開頭含邀約句）與神對話播放清單連結（不帶 si）寫進 ShenScripts.html。
# 用法：python3 tools/build_shen_from_repo.py   （在 repo 根目錄執行）
import glob, html, json, os, re, subprocess, sys, tempfile
import build_jiexinjie
import build_shen_boards
import build_yinian

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..'))
CODE = os.path.join(ROOT, 'line-bot', 'Code.gs')
SI_RE = re.compile(r'[&?]si=[A-Za-z0-9_-]+')   # 去掉播放清單的 si 參數


def load_plans(code_text):
    """從 Code.gs 讀出最新的標題與說明：TITLE_PLAN_ / TITLE_EP_PLAN_ / DESC_PLAN_。"""
    titles = {}
    for m in re.finditer(r"\['[^']+', '((EP\d{2,3})｜[^']*)'\]", code_text):
        titles[m.group(2)] = m.group(1)
    for m in re.finditer(r"'(EP\d{2,3})': '((EP\d{2,3})｜[^']*)'", code_text):
        titles[m.group(1)] = m.group(2)
    descs = {}
    block = code_text[code_text.index('const DESC_PLAN_ = {'):]
    block = block[:block.index('\n};')]
    for m in re.finditer(r'^  "(EP\d{2,3}|LONG)": (".*?")(?:,)?$', block, re.M):
        descs[m.group(1)] = json.loads(m.group(2))
    return titles, descs


def fill_script(text, key, titles, descs):
    """把劇本檔裡的「影片標題」「影片說明」換成最新內容；去掉 si 參數。"""
    if key in titles:
        # 影片標題區塊，以及封面說明裡「影片標題（完整標題…）：EPxx｜…」那一行，都換成最新標題（含標記）
        text = re.sub(r'(\*\*影片標題\*\*[^\n]*\n```\n)(.*?)(\n```)',
                      lambda m: m.group(1) + titles[key] + m.group(3), text, count=1, flags=re.S)
        text = re.sub(re.escape(key) + r'｜[^\n]*', lambda m: titles[key], text)
    if key in descs:
        text = re.sub(r'(\*\*影片說明\*\*[^\n]*\n```\n)(.*?)(\n```)',
                      lambda m: m.group(1) + descs[key] + m.group(3), text, count=1, flags=re.S)
    # 2026-12-18 使用者指示「上架的標題拿掉、只從 EP 開始」：劇本頁的影片標題照劇本檔「EPxx｜…」，不再補「與神對話 」
    return SI_RE.sub('', text)


def title_renames(titles):
    """舊標題（劇本檔裡原本的）→ 新標題，只取「EPxx」後面的主文字，用來更新劇情裡「EP23 ……」這類提到其他集的地方。"""
    ren = {}
    for p in glob.glob(os.path.join(ROOT, 'shen', '9x16', 'Ep*.md')):
        key = 'EP' + re.match(r'Ep(\d{2,3})', os.path.basename(p)).group(1)
        if key not in titles:
            continue
        with open(p, encoding='utf-8') as f:
            m = re.search(r'\*\*影片標題\*\*[^\n]*\n```\n(.*?)\n```', f.read(), re.S)
        if not m:
            continue
        old_main = m.group(1).split('｜', 1)[1].split(' #')[0].strip()
        new_main = titles[key].split('｜', 1)[1].split(' #')[0].strip()
        if old_main and old_main != new_main:
            for sep in (' ', '｜', '：'):
                ren[key + sep + old_main] = key + sep + new_main
                # 劇情裡常省略問號，例如「EP24 猜心猜到累、」
                ren[key + sep + old_main.rstrip('？?')] = key + sep + new_main.rstrip('？?')
    return ren


def build_input_html(titles, descs):
    parts = []
    renames = title_renames(titles)
    def items(paths, key_of):
        out = []
        for p in paths:
            name = os.path.basename(p)
            key = key_of(name)
            with open(p, encoding='utf-8') as f:
                text = fill_script(f.read(), key, titles, descs)
            for a, b in renames.items():
                text = text.replace(a, b)
            out.append('<details><summary>%s</summary><pre>%s</pre></details>' % (
                html.escape(name, quote=False), html.escape(text, quote=False)))
        return out
    ep_of = lambda n: (re.match(r'Ep(\d{2,3})', n).group(1) and 'EP' + re.match(r'Ep(\d{2,3})', n).group(1))
    p916 = sorted(glob.glob(os.path.join(ROOT, 'shen', '9x16', 'Ep*.md')), key=lambda p: (int(re.search(r'Ep(\d+)', os.path.basename(p))[1]), p), reverse=True)
    p169 = sorted(glob.glob(os.path.join(ROOT, 'shen', '16x9', 'Ep*.md')), key=lambda p: (int(re.search(r'Ep(\d+)', os.path.basename(p))[1]), p), reverse=True)
    # 定裝板（2026-12-31 彥彬「把與神對話的劇本提示詞也加上 包含人物跟場景」）：放在最上面，內容由 build_shen_boards.py 產生
    board = lambda n, t: '<details><summary>%s</summary><pre>%s</pre></details>' % (html.escape(n, quote=False), html.escape(t, quote=False))
    parts.append('<h2>定裝板</h2>' + board('與神對話 人物定裝板.md', build_shen_boards.people_text()) + board('與神對話 場景定裝板.md', build_shen_boards.scenes_text()))
    parts.append('<h2>直式 9:16（EP26 到 EP01）</h2>')
    parts += items(p916, ep_of)
    parts.append('<h2>橫式 16:9（EP26 到 EP01）</h2>')
    parts += items(p169, ep_of)
    return '<!doctype html><html><body>' + '\n'.join(parts) + '</body></html>'


def build_page(src, out_name):
    with tempfile.NamedTemporaryFile('w', suffix='.html', encoding='utf-8', delete=False) as tmp:
        tmp.write(src)
        tmp_path = tmp.name
    try:
        subprocess.run([sys.executable, os.path.join(ROOT, 'tools', 'build_shen_scripts.py'), tmp_path,
                        os.path.join(ROOT, out_name)], check=True, cwd=ROOT)
    finally:
        os.unlink(tmp_path)


def main():
    with open(CODE, encoding='utf-8') as f:
        titles, descs = load_plans(f.read())
    build_page(build_input_html(titles, descs), 'ShenScripts.html')
    # 《解心結》（2026-12-29 彥彬「劇本頁 要在 與神對話旁邊新增」）：自己一頁，不套用與神對話的標題與說明
    one = lambda n, t: '<details><summary>%s</summary><pre>%s</pre></details>' % (html.escape(n, quote=False), html.escape(t, quote=False))
    # 《一念之間》（2026-12-31 彥彬「把一念之間也分開區分，加上定裝版的提示詞 人物/場景，排版跟解心結一樣」）：自己一頁
    parts = build_yinian.parts_all()
    long_paths = sorted(glob.glob(os.path.join(ROOT, 'shen', 'long', '一念之間 第*部.md')), key=lambda p: int(re.search(r'第(\d+)部', p)[1]), reverse=True)
    build_page('<h2>定裝板</h2>' + one('一念之間 人物定裝板.md', build_yinian.people_text(parts)) + one('一念之間 場景定裝板.md', build_yinian.scenes_text(parts))
               + '<h2>一念之間長影片</h2>' + ''.join(one(os.path.basename(f), open(f, encoding='utf-8').read()) for f in long_paths), 'YiNianZhiJian.html')
    build_page('<h2>定裝板</h2>' + one('解心結 人物定裝板.md', build_jiexinjie.board(build_jiexinjie.scenes()))
               + one('解心結 場景定裝板.md', build_jiexinjie.scene_board()) + '<h2>直式 9:16</h2>' + ''.join(one(n, t) for n, t in build_jiexinjie.episodes()), 'JieXinJie.html')
    print('titles:', len(titles), 'descriptions:', len(descs))


if __name__ == '__main__':
    main()
