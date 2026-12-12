# 好词好句 · 此刻，说句好的

按此刻的处境找词句的中文静态站，正式域名为 **https://ciju.diuci.com**。产品只保留好词好句检索与使用，不提供作品原文库或诗词游戏。

## 保留功能

- 搜索（精确、组合、拼音）、场景、心情、地点、作者、二十四节气
- 首页今日、历史上的今天、随机一句、附近、相关推荐（含同作品拆句）
- 复制、带出处复制、朗读、白话、使用建议、外文原句
- 作者 `a`、作品名 `w`、年代 `d` 等出处元数据
- PWA、Service Worker、IndexedDB、Worker 搜索

## 快速开始

```bash
npm install
npm run build
npm run check
npm test
npm run ci
npm run serve       # http://localhost:4321
```

构建产物在 `www/`。`npm run ci` 包含数据审计、单元/产品契约测试、构建、真实数据前端测试、Worker、搜索 UI、无 Brotli 回退、产物验收、搜索归一、HTTP 冒烟、浏览器产品验收、静态检查和数据指纹；失败不会被重试或跳过。

## 架构

```text
../chinese-language-k12/data/ciju.json              → build/load.mjs ┐
../chinese-language-k12/data/ciju-supplement.json   → build/content.mjs ├→ build/build.mjs → www/
vendor/diuci-core                                → Vue SSR 外壳 + www/assets/core/
```

`diuci-core` 提供统一七站顶栏、移动全局底栏、主题与页脚；本站栏目位于顶栏下的二级导航。外壳使用 Vue 3 SSR 生成完整 HTML，再由 Vue 客户端 hydration；搜索与内容模块仍使用原生 ES Modules、Worker 和 IndexedDB。运行产物只同步 `tokens.css`、`chrome.css`、`navigation.mjs`、`theme.mjs`、Vue 客户端包和许可证。

共享运行时 `datacache / records / card / meta / today / related / db / hashsearch` 均保留。`related.js` 仍通过记录中的 `w` 字段建立同作品推荐池，不依赖原文全文数据。

## 数据纪律

- 唯一发布真源是 `chinese-language-k12/ciju/**/*.md`；词句与历史、节气、地名词典分别派生为 `data/ciju.json` 与 `data/ciju-supplement.json`。
- 可用 `CONTENT_ROOT` 指定文本内容仓路径；CI 默认检出到 `content/`。
- 原始 Excel 归档在 `chinese-language-k12/ciju/archive/`，站点仓不解析 Excel。
- 繁体查询仍通过本地 `t2cn` 字典归一为简体后搜索；界面与朗读统一简体，不再有繁体 UI/DOM 转换。

## 下线策略

- `/works`、`/games`、`?g=` 游戏路由及旧 `works/games/puzz` 数据不生成、不进入 sitemap。
- 本地预览与 Netlify 对旧路由返回 **410**，页面为 `gone.html`。
- GitHub Pages 不读取 `_redirects`；Cloudflare Pages 不支持 410 重写规则。两者在未受新 SW 控制的首个请求上按缺失页面返回 404；新 SW 激活后统一返回 410。所有平台都不再提供已删除内容。
- 新 Service Worker 在缓存/导航判断之前拦截 retired 路由并返回 410；安装时 `skipWaiting`，激活时删除旧缓存，防止旧 SW 缓存复活已删除页面。升级前已被旧 SW 控制的页面仍需等新 SW 激活后才受此保护。

## 本地可逆归档

修改前源码快照位于：

- `archive/pre-product-simplification-2026-11-28/`
- `archive/retired-works-games/`

这些目录不进入 `www`。需要回滚时，用快照覆盖对应 `assets/`、`build/`、`public/`、`package*.json` 和 `README.md` 后重新构建；原始 `data/` 未修改。
