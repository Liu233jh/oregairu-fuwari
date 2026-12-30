# 体验服性能优化记录

基线为 dot/preview 提交 `ea1d5a55`。不修改正式服或真实用户数据，不降低安全门槛，不取消动效、不重做界面。

## 优化内容

- **按路由加载样式**：共享图片组件的动态 glob 曾把整个 src 目录纳入依赖图，导致全站页面样式被一起加载。只匹配真实图片扩展名，保留 Astro 原生 CSS 拆分及所有图片优化，并显式导入此前由 glob 间接引入的公共主题、浮层、卡片、Markdown 和转场样式；逐路由检查这些依赖。
- **减少重复初始化**：站内软导航可能触发多个 Swup 生命周期事件。根据实际 main DOM 是否更换判断是否初始化，首屏动画、滚动和 Live2D 不必在同一页面重复销毁/创建。主题色固定时不加载不可用的主题色调节组件。
- **互动延迟**：在本人有效 session、目标发布状态与权限约束下合并普通互动数据库请求。详见 [D1 往返优化](INTERACTION-D1-ROUNDTRIPS.md)，合成基准不是线上实测。
- **发布门禁**：各目标构建的六个页面自动检查静态 HTML/CSS/JS 压缩体积。只有现场真实用户监测才能量化 LCP、INP、CLS；不承诺无依据的 100 倍速度。

## 参考成熟方案

- [Astro 客户端指令](https://docs.astro.build/en/reference/directives-reference/)：按实际需要加载组件，保留必须的交互。
- [Swup Preload Plugin](https://swup.js.org/plugins/preload-plugin/) 与 [Fuwari](https://github.com/saicaca/fuwari)：沿用现有框架软导航与意图预取，不叠加无意义的全站预加载。
- [INP 优化](https://web.dev/articles/optimize-inp)：减少主线程重复工作，确保直观反馈。
- [Cloudflare Pages 缓存](https://developers.cloudflare.com/pages/configuration/serving-pages/)：保留体验域名重新验证策略，避免缓存过时的构建资源；账号相关 API 不公共缓存。
- [D1 查找昂贵查询](https://developers.cloudflare.com/d1/observability/find-expensive-queries/)：先观察真实瓶颈再加索引，当前优化无需迁移。

已有首屏懒加载、站内静态素材、弱网与无 GPU 退化、乐观 UI、账号隐私保护不变。避免盲目全站预加载、公共缓存私人 API、引入新 service worker 或把所有代码打入同一个包。

## 本地完整构建对比

压缩值以 gzipSync 对构建产物计算（非 CDN 实测）。

| 指标/路由 | 基线 | 优化后 |
| --- | ---: | ---: |
| 首页 CSS 请求数 | 16 | 6 |
| 首页 CSS 原始字节 | 472,005 | 225,435 |
| 首页 CSS gzip 字节 | 89,277 | 39,810 |
| 首页静态 JS gzip 字节 | 93,945 | 92,694 |
| 作品 CSS gzip 字节 | 89,277 | 41,160 |
| 奉仕部 CSS gzip 字节 | 89,277 | 40,192 |
| 语录 CSS gzip 字节 | 89,277 | 39,627 |
| 专栏 CSS gzip 字节 | 89,277 | 41,956 |
| 核心概念文章 CSS gzip 字节 | 89,277 | 44,613 |

首页减少约 55.4% 的 CSS 传输体积，比基线少 10 个 CSS 请求；六个主要页面总 CSS 数仅 6–7 个。最大 CSS gzip 预算收紧至 52 KiB、9 个文件。全套 194 项自动测试通过，完整体验构建、404 和 1547 个站内静态引用检查通过；正式构建仍由同一 CI 矩阵验证。
