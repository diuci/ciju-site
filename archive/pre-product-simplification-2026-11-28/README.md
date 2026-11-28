# 词句 · 此刻，说句好的

按此刻的处境找词句的中文静态站。登顶、放榜、送别、深夜加班……272 个具体场景、123 种心情、178 处地点，每一句都标好了「怎么用」。古诗词、名人名言、中外金句，点一下就复制。

**数据量**：11,392 条词句 · 1,114 位作者 · 272 场景全覆盖 · 24 节气全覆盖 · 8 个静态页 + 查询串详情

## 快速开始

```bash
npm install          # 安装依赖（xlsx / msgpack-lite / pinyin-pro）
npm run ci           # 一键质量门禁：audit → test → build → fronttest → check → fingerprint
npm run fronttest    # 前端无头自测（假 DOM + 真实数据执行前端模块）
npm run serve        # 本地预览（http://localhost:4321）
```

构建产物在 `www/` 目录（纯静态，可直接上传 GitHub Pages / CloudStudio / 任意静态托管）。

## 架构

```
工作区 data/records/ciju/*.jsonl   ← 唯一真源（2026-08-23 去 Excel 化起；xlsx 已冻结至 raw/legacy/xlsx_frozen/）
  └─ build/load.mjs  ← 默认读 records JSONL（xlsx 仅回退）；校验/归一/装配
       └─ build/build.mjs  ← 生成静态页 + 检索索引 → www/
            ├─ www/ 首页 + scenes/moods/places/authors/search 枢纽页（详情页走查询串 ?id=）
            ├─ www/data/     检索索引（msgpack + gzip）+ meta/geo/today
            ├─ www/sw.js     Service Worker（可安装、可离线，APP_VER 指纹自动失效）
            └─ www/sitemap.xml   SEO
```

新增/修订数据：写入 `<工作区>/data/inbox/ciju/` 批次 → `python ../data/tools/merge_inbox.py ciju <批次文件>` → 重跑构建。

## 数据纪律

- **xlsx 是唯一真源**（`data/词句数据.xlsx`）；改数据只改它，改前先手动备份一份
- 每批改动跑 `npm run ci`，**零告警才交付**
- 质量门禁（`build/audit.mjs`）：近似重复 / 缺字段 / 错别字 / 外文正文 / 误传句黑名单 / 场景错配回潮 / 同句异译 / 占位符 / 今日数据源体检 等

## 部署（手动上传静态托管）

站点为纯静态、零 CDN 外部依赖：站内链接全部相对路径、sw/manifest 相对化、404.html 兜底。

### 方式 A：根域名（正式站 ciju.net）

1. `build/site.config.mjs` 中 `origin` 已是 `https://ciju.net`，SEO canonical/OG/sitemap 一致
2. 构建 `npm run build`，把 `www/` 全部内容上传到托管根目录
3. `www/CNAME`（内容 `ciju.net`）一并上传，在域名服务商配 CNAME 到托管地址
4. 托管侧把 404 指向 `404.html`（GitHub Pages 自动兜底；其他平台按各自设置）

### 方式 B：项目子路径

1. `build/site.config.mjs`：`base` 改为 `'/ciju/'`
2. 重新 `npm run ci`
3. 上传 `www/` 内容到子路径目录

### 本地调试

```bash
npm run build        # 构建到 www/
python -m http.server 8899 --directory www   # 本地起服务
# 访问 http://localhost:8899/
```

## 功能

- 场景 / 心情 / 地点 / 作者 / **二十四节气**五维检索，搜索支持多词 + 拼音自动匹配（`libai` → 李白）+ 命中高亮 + 历史搜索
- **二十四节气专题页**（`?type=jq`）：每节气含三候 / 民俗 / 农谚 / 饮食 + 节气词句聚合，前后节气导航
- 每句：复制 / 带出处复制 / 语音朗读（TTS 零 CDN）
- 首页：今日主题 + 历史上的今天（每条可点开配句）+ 此日此句
- 卡片：怎么用提示 · 白话译文 · 外文原句 · 长度分级（短/中等/偏长）· 适用场景/地点链接 · 类似此刻推荐
- 详情页筛选：长度（短/中等/偏长）+ 来源（古典/近现代/外国），筛选状态写入 URL 可分享
- 可访问性：按钮 aria-label / 朗读 aria-pressed / 结果区 aria-live
- 暗色模式（跟随系统 + 记忆）· PWA（可安装、可离线）

## 质量审计摘要（2026-08-13）

- 词句 11,392 条：古典 6,069（53.3%）· 近现代 4,113 · 外国 1,210；场景 272 · 心情 123 · 地点 178 · 作者 1,114
- 近似重复 0 · 缺「怎么用」0 · 白话=正文 0 · 无场景 0 · 外文/日韩文正文 0 · 错别字/占位符 0（缺白话 3 条为可选字段，可接受）
- 误传句已归位并设黑名单防回潮 · 同句异译已并标归零 · 场景错配按规则修复（规则防回潮）
- 历史上的今天：361 天 · 671 条（手工精选·全球视角），全部带一句话解释（audit 每日数据源体检）
- `npm run ci` 一键全绿（audit 全项 + test + build + 前端无头自测 + accept + smoke + check + fingerprint）
