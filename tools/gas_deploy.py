#!/usr/bin/env python3
"""GitHub Actions 自動部署：把 main 的 line-bot/ 更新到使用者的 Apps Script，並把網頁部署切到新版本（網址不變）。

需要的 GitHub Secrets（沒設定就直接略過，不會失敗）：
- CLASP_RC_JSON：clasp login 產生的 .clasprc.json 全文（用來換取存取權杖）
- GAS_SCRIPT_ID：Apps Script 專案的指令碼 ID
- GAS_DEPLOY_ID：要切換的網頁部署 ID（助理小乖007）
- GAS_ALERT_KEY（選填）：版本數超過 100 時通知小乖用的金鑰，與 Apps Script 的 VERSION_ALERT_KEY 相同

安全做法：只更新 GitHub 上有的 .gs；專案裡只存在於 Apps Script、不在 GitHub 的檔案原樣保留；
appsscript.json 只加入 GitHub 版有、專案裡沒有的權限與進階服務，不刪既有項目。
"""
import json, os, pathlib, re, sys, urllib.error, urllib.parse, urllib.request

ROOT = pathlib.Path(__file__).resolve().parent.parent / 'line-bot'
API = 'https://script.googleapis.com/v1/projects/'


def http(method, url, token=None, body=None, form=None):
    headers, data = {}, None
    if token:
        headers['Authorization'] = 'Bearer ' + token
    if form is not None:
        data = urllib.parse.urlencode(form).encode()
        headers['Content-Type'] = 'application/x-www-form-urlencoded'
    elif body is not None:
        data = json.dumps(body).encode()
        headers['Content-Type'] = 'application/json'
    req = urllib.request.Request(url, data=data, method=method, headers=headers)
    try:
        with urllib.request.urlopen(req, timeout=90) as r:
            raw = r.read().decode('utf-8')
            return json.loads(raw) if raw else {}
    except urllib.error.HTTPError as e:
        raise SystemExit(f'{method} {url.split("?")[0]} 回應 {e.code}：{e.read().decode("utf-8", "replace")[:500]}')


def merge_manifest(cur_text, repo_text):
    cur = json.loads(cur_text or '{}')
    rep = json.loads(repo_text or '{}')
    cur['oauthScopes'] = list(dict.fromkeys((cur.get('oauthScopes') or []) + (rep.get('oauthScopes') or [])))
    deps = cur.setdefault('dependencies', {})
    svc = deps.get('enabledAdvancedServices') or []
    for s in (rep.get('dependencies') or {}).get('enabledAdvancedServices') or []:
        if not any(x.get('serviceId') == s.get('serviceId') for x in svc):
            svc.append(s)
    deps['enabledAdvancedServices'] = svc
    return json.dumps(cur, ensure_ascii=False, indent=2)


def main():
    rc_text = os.environ.get('CLASP_RC_JSON', '').strip()
    sid = os.environ.get('GAS_SCRIPT_ID', '').strip()
    did = os.environ.get('GAS_DEPLOY_ID', '').strip()
    if not (rc_text and sid and did):
        print('尚未設定 CLASP_RC_JSON／GAS_SCRIPT_ID／GAS_DEPLOY_ID，略過自動部署。')
        return
    t = json.loads(rc_text)['tokens']['default']
    tok = http('POST', 'https://oauth2.googleapis.com/token', form={
        'client_id': t['client_id'], 'client_secret': t['client_secret'],
        'refresh_token': t['refresh_token'], 'grant_type': 'refresh_token'})['access_token']

    base = API + sid
    manifest_repo = (ROOT / 'appsscript.json').read_text('utf-8')
    repo = {p.stem: p.read_text('utf-8') for p in sorted(ROOT.glob('*.gs'))}
    if 'Code' not in repo:
        raise SystemExit('GitHub 上找不到 Code.gs，已取消部署')

    remote = http('GET', base + '/content', tok).get('files', [])
    # 編輯器裡的 Code.gs 叫「程式碼」。以前的自動部署誤建了一個叫「Code」的重複檔，這裡會移除它（內容以 GitHub 的 Code.gs 為準）
    remote_names = {f['name'] for f in remote}
    code_name = '程式碼' if '程式碼' in remote_names else 'Code'
    names, files = set(), []
    for f in remote:
        n = f['name']
        if n == 'Code' and code_name != 'Code':
            continue
        names.add(n)
        if n == 'appsscript':
            files.append({'name': n, 'type': 'JSON', 'source': merge_manifest(f.get('source', ''), manifest_repo)})
        elif n == code_name or n in repo:
            src = repo['Code'] if n == code_name else repo[n]
            files.append({'name': n, 'type': f.get('type', 'SERVER_JS'), 'source': src})
        else:   # 只在專案裡的檔案：原樣保留
            files.append({'name': n, 'type': f.get('type', 'SERVER_JS'), 'source': f.get('source', '')})
    for n, src in repo.items():
        target = code_name if n == 'Code' else n
        if target not in names:
            files.append({'name': target, 'type': 'SERVER_JS', 'source': src})

    # 安全檢查：同一個頂層 const／let／var 名稱若出現在兩個檔案，Apps Script 載入時會 SyntaxError，會讓線上小乖整個壞掉，所以先擋下來
    decl = {}
    for f in files:
        for m in re.finditer(r'^(?:const|let|var)\s+([A-Za-z_$][\w$]*)', f.get('source', ''), re.M):
            decl.setdefault(m.group(1), []).append(f['name'])
    dups = {k: v for k, v in decl.items() if len(v) > 1}
    print('專案裡的檔案：' + '、'.join(f['name'] for f in files))
    if dups:
        raise SystemExit('取消部署：下列名稱在多個檔案重複宣告，請先到編輯器刪掉多餘的檔案（例如舊的副本）：' + '；'.join(f'{k}（{"、".join(v)}）' for k, v in dups.items()))

    # 2026-12-19：版本數上限是 200，滿了就建立不了新版本（PR 部署會卡住）。先檢查：接近上限就警告，滿了就停在這裡說清楚。
    # 2027-01-01：版本滿 200 時不再中止。程式碼照樣推送（時間觸發直接跑最新版），只略過建立版本與切換網頁部署，
    # 並以警告寫明「程式碼已更新、網頁端未更新」，等清掉舊版本後再部署一次即可讓網頁端更新。
    full = False
    try:
        nver = count_versions(base, tok)
        if nver >= 150: print(f'::warning::Apps Script 版本已有 {nver} 個（上限 200），請盡快到「專案歷程」清理舊版本。')
        full = nver >= 200
    except Exception as e:
        print('版本數檢查略過：', e)
    http('PUT', base + '/content', tok, {'files': files})                       # ① 更新程式檔
    if full:
        notify_versions(base, tok, did)
        print('::warning::程式碼已更新、網頁端未更新：Apps Script 版本已滿 200 個，本次沒有建立新版本，網頁部署維持舊版。請到編輯器「專案歷程」刪除舊版本（保留最近 20 版），再重新執行部署。')
        return
    ver = http('POST', base + '/versions', tok, {'description': 'auto ' + os.environ.get('GITHUB_SHA', '')[:7]})   # ② 新版本
    cfg = http('GET', base + '/deployments/' + did, tok).get('deploymentConfig', {})
    http('PUT', base + '/deployments/' + did, tok, {'deploymentConfig': {   # ③ 切換網頁部署（網址不變）
        'scriptId': sid, 'versionNumber': ver['versionNumber'], 'manifestFileName': 'appsscript',
        'description': cfg.get('description', '助理小乖007')}})
    print(f'已自動部署：{len(repo)} 個程式檔，網頁部署切到第 {ver["versionNumber"]} 版，網址不變。')
    list_deployments(base, tok, sid, did, ver['versionNumber'])
    notify_versions(base, tok, did)


def list_deployments(base, tok, sid, did, vn):
    """2026-12-15：手機上小乖主頁存的網址可能是別的（舊的）網頁部署，新功能在那裡不存在而 Load failed。
    只列出同一個專案裡每個部署目前的版本（唯讀，不更動），方便查是哪個網址落後。"""
    try:
        deps, token = [], ''
        while True:
            r = http('GET', base + '/deployments?pageSize=50' + (('&pageToken=' + token) if token else ''), tok)
            deps += r.get('deployments', [])
            token = r.get('nextPageToken', '')
            if not token:
                break
    except SystemExit as e:
        print('列出部署失敗（不影響主要部署）：', e)
        return
    for d in deps:
        i = d.get('deploymentId', '')
        cfg = d.get('deploymentConfig', {})
        old = cfg.get('versionNumber')
        web = any(ep.get('entryPointType') == 'WEB_APP' for ep in d.get('entryPoints', []))
        tag = '…' + i[-6:]
        if i == did:
            print(f'部署 {tag}（主要，{cfg.get("description", "")}）：第 {vn} 版')
            continue
        if not web or old is None:
            print(f'部署 {tag}（{cfg.get("description", "")}）：{"HEAD" if old is None else "第 %s 版" % old}，{"不是網頁" if not web else "HEAD 不動"}')
            continue
        if old == vn:
            print(f'部署 {tag}（{cfg.get("description", "")}）：已是第 {vn} 版')
            continue
        print(f'部署 {tag}（{cfg.get("description", "")}）：第 {old} 版（比最新的第 {vn} 版舊，只列出、不更動）')


def count_versions(base, tok):
    total, token = 0, ''
    while True:
        q = '?pageSize=200' + (('&pageToken=' + token) if token else '')
        r = http('GET', base + '/versions' + q, tok)
        total += len(r.get('versions', []))
        token = r.get('nextPageToken', '')
        if not token:
            return total


def notify_versions(base, tok, did):
    """版本數到 150 以上就通知小乖（LINE／Telegram）：到 150 立即提醒，之後每多 20 個再提醒（GAS 端去重）；未設定 GAS_ALERT_KEY 或失敗都不影響部署。"""
    key = os.environ.get('GAS_ALERT_KEY', '').strip()
    try:
        n = count_versions(base, tok)
    except SystemExit as e:
        print('版本數檢查略過：', e)
        return
    print(f'目前 Apps Script 版本數：{n}')
    if n < 150:
        return
    if not key:
        print('版本已達 180 以上，但尚未設定 GAS_ALERT_KEY，略過通知。')
        return
    url = f'https://script.google.com/macros/s/{did}/exec'
    body = json.dumps({'action': 'gasVersionAlert', 'key': key, 'count': n}).encode()
    req = urllib.request.Request(url, data=body, method='POST', headers={'Content-Type': 'application/json'})
    try:
        with urllib.request.urlopen(req, timeout=60):
            pass
        print('已通知小乖提醒清理版本。')
    except Exception as e:
        print('通知小乖失敗（不影響部署）：', e)


if __name__ == '__main__':
    sys.exit(main())
