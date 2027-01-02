# 小乖的外部技能

2026-12-28 依使用者指示安裝，來源是小紅書貼文《用上这9个 Skill，轻松搞定自媒体全链路》裡免費、有授權的項目。
每個資料夾都是第三方作品，著作權屬原作者，授權全文在各資料夾的 `LICENSE`。

| 技能 | 用途 | 來源與版本 | 授權 |
|---|---|---|---|
| humanizer-zh | 修掉中文稿的 AI 味 | [op7418/Humanizer-zh](https://github.com/op7418/Humanizer-zh) `f4518a8` | MIT |
| guizang-social-card-skill | 小紅書圖文、社群圖卡、封面 | [op7418/guizang-social-card-skill](https://github.com/op7418/guizang-social-card-skill) `64d02d4` | AGPL-3.0 |
| guizang-ppt-skill | 網頁版簡報 | [op7418/guizang-ppt-skill](https://github.com/op7418/guizang-ppt-skill) `93d21bf` | AGPL-3.0 |
| find-skills | 幫忙找可安裝的技能（先查來源再推薦） | [vercel-labs/skills](https://github.com/vercel-labs/skills) `HEAD`（2027-01-02 取得） | MIT |

## 和原版不同的地方（2026-12-28）

- 三份 `SKILL.md` 開頭都加了「小乖專案規則」。
- `guizang-ppt-skill/SKILL.md` 的 Step 0 改成不檢查更新，避免對 Tezhu 執行 `git pull`。
- 沒有收進來的檔案：humanizer-zh 的 `tests`；guizang-ppt-skill 的 `.github`、`docs`、英文說明、贊助與貢獻文件、展示圖。guizang-social-card-skill 全部收進來。

更新時不要直接覆蓋，要先看原版改了什麼，再把上面的修改補回去。

## find-skills（2027-01-02 彥彬要求安裝）

- 來源：vercel-labs/skills 的 `skills/find-skills/SKILL.md`，授權 MIT（LICENSE 原檔）。Node.js 需 22.20 以上；本技能只有說明文字，不含程式。
- 安裝數與 skills.sh 稽核狀態這次沒有查到（skills.sh 這裡連不上）。
- 之後它推薦的任何技能，都要先看來源、給彥彬看過、他同意後才裝。
