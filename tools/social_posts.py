# 每集劇本最下面的「各平台貼文」（2026-12-07 使用者指示）：IG 情緒開場短句分行、FB 情境與感受、Threads 主串一句＋回覆放網址。
# 內容全部從該集的影片說明來源取（開場問句、這段對話想告訴你、本集重點），不另外編故事，所以不會有新的承諾或數字。
# 用法：python3 tools/social_posts.py   （把神對話 9:16 劇本最下面的「六、各平台貼文」重寫一次，可重複執行）
import glob, os, re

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
    """回傳 IG、FB、Threads 主串、Threads 回覆四段文字。"""
    tag_line = ' '.join(tags[:5])
    ig_lines = [hook, ''] + split_lines(theme) + [''] + ['・' + b for b in bullets]
    if closing:
        ig_lines += ['', closing]
    ig = '\n'.join(ig_lines + ['', tag_line])
    fb_lines = [hook, '', theme, '', '這一集我們聊到：'] + ['・' + b for b in bullets]
    fb_lines += ['', playlist_line, '']
    if closing:
        fb_lines += [closing, '']
    fb = '\n'.join(fb_lines + [tag_line])
    th = hook
    thr = '\n'.join(['這段對話想告訴你：' + theme, '', playlist_line])
    first = re.split(r'[；。]', theme)[0].strip()
    tk = '\n'.join([hook, first, '', ' '.join(tags[:4])])
    for name, t in (('IG', ig), ('FB', fb), ('Threads', th), ('Threads 回覆', thr), ('TikTok', tk)):
        assert not BAD.search(t), name
    return ig, fb, th, thr, tk


def section(ig, fb, th, thr, tk):
    return '\n'.join([MARK, '', '每一集都有四個平台各自的寫法，發文時直接複製。', '',
        '### Instagram', '```', ig, '```', '',
        '### Facebook', '```', fb, '```', '',
        '### Threads（主串）', '```', th, '```', '',
        '### Threads（第一則回覆）', '```', thr, '```', '',
        '### TikTok', '```', tk, '```', ''])


def parse_desc(text):
    lines = text.split('\n')
    i = next(k for k, l in enumerate(lines) if l.startswith('關注頻道，每天一則神對話。'))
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


def main():
    n = 0
    for f in sorted(glob.glob(os.path.join(SHEN, 'Ep*劇本.md'))):
        text = open(f, encoding='utf-8').read()
        head = text.split(MARK)[0].rstrip() + '\n'
        hook, theme, bullets, closing, tags, pl_line = parse_desc(head)
        ig, fb, th, thr, tk = build(hook, theme, bullets, closing, tags, pl_line)
        open(f, 'w', encoding='utf-8').write(head + '\n---\n\n' + section(ig, fb, th, thr, tk))
        n += 1
    print('神對話各平台貼文：', n, '集')


if __name__ == '__main__':
    main()
