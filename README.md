# english-daily

每天一篇英文一手长文：原文全文 + 中文导读 + AI 精读（结构 / 难句 / 词汇 / 句式 / 思辨）。

线上：https://kuangketongxue.github.io/english-daily/

## 结构

```
index.html            资料库首页（文章 / 书籍 / 剧集 / 电影 / 收藏）
read.html             阅读页，?d=YYYY-MM-DD
errors.html           错句本（每日英文演讲纠错，读 data/errors.json）
assets/css/base.css   设计令牌、双主题、按钮、抽屉
assets/css/home.css   应用壳：侧栏 + 列表
assets/css/read.css   阅读页：版式、目录、精读
assets/js/lib.js      存储、评分、收藏、进度、朗读、抽屉
assets/js/repo.js     评分同步到 GitHub 仓库
assets/js/home.js     首页逻辑
assets/js/read.js     阅读页逻辑
data/index.json       首页目录（只有摘要级字段，正文不进这里）
data/posts/*.json     每期全文 + 导读 + 精读
data/ratings.json     评分与收藏（浏览器写回）
data/errors.json      错句本数据（每条含 zh / wrong / correct / points / words，按日期编号）
scripts/daily.mjs     每日选品与写稿
scripts/sources.json  主流媒体 RSS 信源
scripts/leaders.json  大佬本人/官方一手长文源（豁免 72h 新鲜度窗口）
.github/workflows/daily.yml  定时任务
```

## 每天的稿子怎么来

`scripts/daily.mjs` 拉全部 RSS + 全网检索 + 大佬一手长文，按热点与站点权重排序，
去重后逐篇抓正文，正文够长才收；然后让模型产出导读与精读，校验不过会带着问题重问一次。
没有 `AI_API_KEY` 时不会静默产出半成品：正文照发，站点自动隐藏精读区。

### 信源口径

- `sources.json`：主流一线媒体与刊物 RSS（NYT / Bloomberg / WSJ / NPR / Aeon / Quanta / Apple Newsroom 等）。
- `leaders.json`：大佬本人署名长文入口，目前含李笑来 articles RSS、Bridgewater 研究观察 RSS（达里奥团队）、
  Dario Amodei 个人站 sitemap。其社交原帖（X / LinkedIn / Substack）抓不到正文，不纳入。
- 所有链接还会过 `daily.mjs` 里的 `ALLOW_HOST` 硬白名单；白名单之外的域名一律不收。

本地只重建目录（手改过 `data/posts/*.json` 之后）：

```bash
node scripts/daily.mjs --reindex
```

## 评分同步

页面是纯静态，评分默认只存在浏览器。设置里填一个只属于本机的 GitHub 令牌
（`contents: write`），即可把 `data/ratings.json` 写回仓库；冲突会自动重取版本重试，
按时间戳逐条合并，不整块覆盖。令牌不会离开浏览器。
