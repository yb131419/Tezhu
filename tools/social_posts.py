# 每集劇本最下面的「各平台貼文」（2026-12-07 使用者指示）：IG 情緒開場短句分行、FB 情境與感受、Threads 主串一句＋回覆放網址。
# 內容全部從該集的影片說明來源取（開場問句、這段對話想告訴你、本集重點），不另外編故事，所以不會有新的承諾或數字。
# 用法：python3 tools/social_posts.py   （把神對話 9:16 劇本最下面的「六、各平台貼文」重寫一次，可重複執行）
import glob, json, os, re

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..'))
SHEN = os.path.join(ROOT, 'shen', '9x16')
MARK = '## 六、各平台貼文'
PL = 'https://youtube.com/playlist?list=PLNKdwy1idVEM'
BAD = re.compile(r'佛|菩薩|成佛|菩提心|利他')


def split_lines(s):
    """把一句話按標點切成短句（IG 用）。"""
    parts = [p.strip() for p in re.split(r'[；;，,。]', s) if p.strip()]
    return parts


def build(hook, theme, bullets, closing, tags, playlist_line):
    """回傳 IG、FB、Threads 主串、Threads 回覆、TikTok 五段文字。
    2026-12-09 依各平台演算法（演算法 PDF）調整：
    - IG：排名看「傳送（sends）」與觀看，結尾加一句「可以傳給誰」的問題，標籤最多 5 個。
    - FB：連結貼文觸及與互動都低，貼文本文不放網址，播放清單改放在「第一則留言」；結尾問一個能留言的問題。
    - Threads：回覆是主要訊號，主串結尾留一句能接話的問題，網址與補充放回覆。
    - TikTok：前三秒要有鉤子（開頭一句），標籤 3 到 4 個，不放網址。
    """
    tag_line = ' '.join(tags[:5])
    ask = '這句話，你會想傳給誰？'
    ig_lines = [hook, ''] + split_lines(theme) + [''] + ['・' + b for b in bullets]
    if closing:
        ig_lines += ['', closing]
    ig = '\n'.join(ig_lines + ['', ask, '', tag_line])
    fb_lines = [hook, '', theme, '', '這一集我們聊到：'] + ['・' + b for b in bullets]
    if closing:
        fb_lines += ['', closing, '']
    else:
        fb_lines += ['', '你身邊有沒有這樣的人或時刻？留言說說看。', '']
    fb = '\n'.join(fb_lines + [tag_line])
    th = '\n'.join([hook, '', '你會怎麼回應？'])
    thr = '\n'.join(['這段對話想告訴你：' + theme, '', playlist_line])
    first = re.split(r'[；。]', theme)[0].strip()
    tk = '\n'.join([hook, first, '', ' '.join(tags[:4])])
    for name, t in (('IG', ig), ('FB', fb), ('Threads', th), ('Threads 回覆', thr), ('TikTok', tk)):
        assert not BAD.search(t), name
    return ig, fb, th, thr, tk


def fb_comment(playlist_line):
    """FB 第一則留言（連結不放在貼文本文）。"""
    return playlist_line


def xhs_copy(hook, theme, bullets, tags, invite=False, ask=None):
    """小紅書文案（2026-12-19 使用者指示「直接加入到劇本，複製給我」）：標題（20 字內）、內文、最多 5 個標籤。
    不放網址（小紅書外部連結會被降觸及），不提佛、不新增數字或承諾。
    2026-12-23 使用者指示「取消留言跟我說說」：未上架集數不寫這句；invite=True 只給已上架的舊集數保留原文。"""
    title = hook if len(hook) <= 20 else re.split(r'[；。，,]', theme)[0].strip()[:20]
    body = [theme, ''] + ['・' + b for b in bullets] + ['', ask or ('你最近有沒有這樣的時刻？' + ('留言跟我說說。' if invite else ''))]
    tag_line = ' '.join(t if t.startswith('#') else '#' + t for t in tags[:5])
    out = '\n'.join([title, ''] + body + ['', tag_line])
    assert not BAD.search(out), '小紅書'
    return out

PL_LINE = '心經播放清單：' + PL


def section(ig, fb, th, thr, tk, xhs=''):
    return '\n'.join([MARK, '', '每一集都有各平台各自的寫法，發文時直接複製。', '',
        '### Instagram', '```', ig, '```', '',
        '### Facebook', '```', fb, '```', '',
        '### Facebook（第一則留言，貼出後立刻留）', '```', fb_comment(PL_LINE), '```', '',
        '### Threads（主串）', '```', th, '```', '',
        '### Threads（第一則回覆）', '```', thr, '```', '',
        '### TikTok', '```', tk, '```', '',
        '### 小紅書', '```', xhs, '```', ''])


def parse_desc(text):
    lines = text.split('\n')
    i = next(k for k, l in enumerate(lines) if l.startswith('關注頻道，每天一則與神對話。'))
    j = next(k for k in range(i, len(lines)) if lines[k].startswith('#與神對話') or lines[k].startswith('#'))
    blk = lines[i:j + 1]
    hook = blk[2].strip()
    theme = blk[3].split('：', 1)[1].strip() if '：' in blk[3] else blk[3].strip()
    bullets = [l[1:].strip() for l in blk if l.startswith('・')]
    pl = next((l for l in blk if l.startswith('心經播放清單')), '心經播放清單：' + PL)
    pl_line = '心經播放清單：' + PL
    closing = ''
    for k, l in enumerate(blk):
        if l.startswith('喜歡這一集'):
            closing = blk[k + 1].strip() if k + 1 < len(blk) else ''
    tags = blk[-1].split()
    return hook, theme, bullets, closing, tags, pl_line


# 2027-01-01 彥彬「所有全平台 參考雲端手冊」：未上架的集數改用 build_v2（依 02、04、17、18、31 手冊與 01 寫作風格，
# 每個平台寫法不同、不整段複製貼上）。已上架的集數（神對話 EP01–62、真誠同行 EP01–08）仍用 build()，不重寫。
V2_FROM = {'神對話': 63, '真誠同行': 9}
COPY = json.load(open(os.path.join(os.path.dirname(os.path.abspath(__file__)), 'copy_v2.json'), encoding='utf-8'))


def build_v2(series, ep, hook, theme, bullets, closing, tags, playlist_line):
    """未上架集數的各平台文案。IG、FB 的正文逐集寫在 tools/copy_v2.json（2027-01-01 彥彬指示「每集要自己的寫法」），
    這裡只加上該集的問句（closing）與標籤；Threads 主串只放開場一句；回覆放主題一句與播放清單（影片發文時不會送出回覆）；
    TikTok：鉤子＋一句重點＋標籤。"""
    c = COPY[f'{series}{ep:02d}']
    tag5 = ' '.join(tags[:5])
    tag4 = ' '.join(tags[:4])
    sents = [x.strip() for x in re.split(r'[；;。]', theme) if x.strip()]
    first = sents[0] if sents else theme
    tail = ([closing, ''] if closing else []) + [tag5]
    ig = '\n'.join([c['ig'], ''] + tail)
    fb = '\n'.join([c['fb'], ''] + tail)
    th = c.get('th', hook)   # 2027-01-01 驗收第二輪：Threads 主串用該集具體的一句，沒有才用搜尋句
    thr = '\n'.join([first, '', playlist_line])
    tk = '\n'.join([hook, first, '', tag4])
    for name, t in (('IG', ig), ('FB', fb), ('Threads', th), ('Threads 回覆', thr), ('TikTok', tk)):
        assert not BAD.search(t), name
    return ig, fb, th, thr, tk


def parse_desc_v2(text):
    """2027-01-01 起未上架集數：影片說明第一行是邀約句，第二行才是觀眾會搜的開場句（hook）。"""
    lines = text.split('\n')
    i = next(k for k, l in enumerate(lines) if l.startswith('關注頻道'))
    hook = lines[i + 1].strip()
    j = next(k for k in range(i, len(lines)) if lines[k].startswith('#'))
    blk = lines[i:j + 1]
    th_line = next(l for l in blk if l.startswith('與神對話 EP') or l.startswith('真誠同行 EP'))
    theme = th_line.split('：', 1)[1].strip() if '：' in th_line else th_line.strip()
    bullets = [l[1:].strip() for l in blk if l.startswith('・')]
    pl_line = '心經播放清單：' + PL   # 連結在劇本裡可能換行，統一用固定播放清單網址
    closing = ''
    for k, l in enumerate(blk):
        if l.startswith('喜歡這一集'):
            closing = blk[k + 1].strip() if k + 1 < len(blk) else ''
    tags = blk[-1].split()
    return hook, theme, bullets, closing, tags, pl_line


# 2027-01-01 彥彬「所有全平台 參考雲端手冊」：未上架的集數改用 build_v2（依 02、04、17、18、31 手冊與 01 寫作風格，
# 每個平台寫法不同、不整段複製貼上）。已上架的集數（神對話 EP01–62、真誠同行 EP01–08）仍用 build()，不重寫。
V2_FROM = {'神對話': 63, '真誠同行': 9}


def build_for(series, ep, hook, theme, bullets, closing, tags, playlist_line):
    """依系列與集數號回傳 (ig, fb, th, thr, tk)：未上架用 build_v2，已上架照舊用 build。"""
    if ep >= V2_FROM[series]:
        return build_v2(series, ep, hook, theme, bullets, closing, tags, playlist_line)
    return build(hook, theme, bullets, closing, tags, playlist_line)


def xhs_for(series, ep, hook, theme, bullets, tags, closing):
    """小紅書文案。未上架集數照 17 手冊：標題、三點編號、該集的問句、標籤（不跟 FB 的內文一樣）；已上架集數照舊。"""
    if ep >= V2_FROM[series]:
        c = COPY.get(f'{series}{ep:02d}', {})
        if c.get('xhs'):   # 2027-01-01 驗收第二輪：小紅書改敘事短句，不編號；標題與內文寫在 copy_v2.json
            assert len(c['xt']) <= 20, c['xt']
            out = '\n'.join([c['xt'], '', c['xhs'], '', ' '.join(t if t.startswith('#') else '#' + t for t in tags[:5])])
            assert not BAD.search(out), '小紅書'
            return out
        title = hook if len(hook) <= 20 else re.split(r'[；。，,]', theme)[0].strip()[:20]
        body = [str(i + 1) + '. ' + x for i, x in enumerate(bullets[:3])]
        tag_line = ' '.join(t if t.startswith('#') else '#' + t for t in tags[:5])
        out = '\n'.join([title, ''] + body + [''] + ([closing, ''] if closing else []) + [tag_line])
        assert not BAD.search(out), '小紅書'
        return out
    return xhs_copy(hook, theme, bullets, tags, invite=ep <= (54 if series == '神對話' else 8))


def main():
    n = 0
    for f in sorted(glob.glob(os.path.join(SHEN, 'Ep*劇本.md'))):
        ep = int(re.search(r'Ep(\d+)', os.path.basename(f))[1])
        if ep < V2_FROM['神對話']:
            continue   # 已上架的集數不重寫（2027-01-01）
        text = open(f, encoding='utf-8').read()
        # 拿掉區塊前的分隔線再重寫，重複執行才不會越疊越多條「---」
        head = re.sub(r'(\s*\n---)+\s*\Z', '', text.split(MARK)[0]).rstrip() + '\n'
        hook, theme, bullets, closing, tags, pl_line = parse_desc_v2(head) if ep >= V2_FROM['神對話'] else parse_desc(head)
        ig, fb, th, thr, tk = build_for('神對話', ep, hook, theme, bullets, closing, tags, pl_line)
        xhs = xhs_for('神對話', ep, hook, theme, bullets, tags, closing)
        open(f, 'w', encoding='utf-8').write(head + '\n---\n\n' + section(ig, fb, th, thr, tk, xhs))
        n += 1
    print('神對話各平台貼文：', n, '集')


if __name__ == '__main__':
    main()
