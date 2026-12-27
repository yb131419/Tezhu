# 完整整理的資料

每一集的「核心痛點、框架判定、四階段段號、每段一個重點與情緒」寫在這裡，由 `tools/script_full.py` 放進劇本。

- `shen.txt`：與神對話（EP60 起）
- `zhenchen.txt`：真誠同行（EP09 起）
- `yinian.txt`：一念之間（第 1 部起）；只寫痛點和判定，段號與重點由 `shen/yinian/第N部.txt` 算出來（執行 `python3 tools/build_yinian.py`）

一集四行：
1. `## 集數｜框架`（TELL、SIP、HIC；沒有指定寫 `-`）
2. `痛點：` 一句話
3. `判定：` 為什麼用這個框架
4. `段號：` 四階段的前三個結束段號 `/` 框架每一部分的結束段號（最後一部分不用寫）

接著 `重點：` 每段一個，格式 `重點=情緒`，段與段用 `｜` 分開，數量要和台詞句數一樣。

改了台詞，就要改對應的重點，再執行 `python3 tools/script_full.py`。

## 回憶畫面

- `flash.txt`：與神對話（EP60 起）；`flash_zhenchen.txt`：真誠同行（EP09 起）
- 每集寫：`## 集數｜那件往事`、`場景：`、`人物：`，再用 `段號＋中或近：動作` 寫 1 到 2 段（與神對話 EP62 起約 55 秒，最多 3 段）；最後一段要留在蓮池或天台
- 台詞不變，那一句變成旁白。角色固定文字在 `tools/shen_flash.py` 的 `CAST`，新角色先加進去
- 與神對話改完執行 `tools/shen_apply.py` 的 `apply()`；真誠同行改完執行 `python3 tools/build_recruit.py`
