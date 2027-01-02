# 2027-01-02 体验服弱网注册与图片专项

基线：dot/preview 0b99c269。保持生产 main 不变，不修改数据库或环境变量，不新开收费服务，不修改既有公开资源文件。

## 注册：保留真正安全验证，减少非必要失败

- 旧组件加载官方 api.js 没有截止时间：连接卡住时重试按钮可能一直不出现。现在单页共享脚本加载 Promise，15 秒超时，失败清理脚本和 Promise；6 秒展示弱网等待说明。官方挑战已渲染后，18 秒提示继续等待或手动重试，不打断正在答题的用户。
- 单一应用级自动重试策略：关闭 SDK 内自动重试，暂时性网络和可重试挑战失败最多两次（2 秒、5 秒）。网络恢复、人工重试、验证码过期及登录弹窗关闭均处理；废弃组件回调不能恢复旧 token。配置异常和不支持的浏览器明确提示，不自动循环。登录邮箱不会因挑战重试被清空。
- 服务端：严格检查同源、站点白名单、Siteverify success、hostname 和 action。仅网络异常、服务端 5xx、无效上游响应、可重试内部错误做一次 Siteverify 重试，同一次请求用相同 UUID idempotency_key。不重复发送邮件，不重试明确无效、已过期或重复 token。30 秒冷却、12 次/邮箱/小时、60 次/IP/小时及既有 OTP 限额不变。
- 发码请求：弱网时显示确认状态，35 秒截止；注册请求已发出但响应丢失时允许输入实际收到的 OTP，同时注明发送未确认，避免自动重发。重新发送仍需正常人机验证和限流。没有真实 token 或邮箱验证不会注册成功。
- 已有账号密码/邮箱码、找回密码、管理员独立二次验证维持原有规则。

## 资源和清晰度

- 视觉档案保留原有 14 张图和来源链接。桌面壁纸已存在 1920/2560px 清晰原图，由现有 1920px 图生成额外 640/960px 图卡候选，WebP q84，声明真实 width。浏览器根据 viewport/DPR 选取资源；点击放大依然加载原有 2560px 高清图。樱花放大从旧 1920px q56 构建图改用既有 2560px 高清同构图。海报 240/480px 图卡仅用于预览、全图仍原 URL；插画放大改用现存原始文件，群像轻箱恢复 2400×460 原始图。首页群像增加最高原始档，960/1600 档质量提高至 q85。奉仕部、语录横幅及首页四展区小卡取消同尺寸再次编码。四幅展区插画源文件仅 832×467，无法保证在高分屏大横幅达到原生高清；不将插值放大冒充高清。奉仕部插画已由站长认可忠实 AI 高清修复候选（1672×941，新文件、q92 原生 WebP）替换显示，旧 832×467 原文件保留；横幅按 640/960/1280/1672w 加载，图库放大使用完整修复图，首页小卡按需 832w。其余低分辨率原画暂时保留。
- 3G/saveData/2G 不再推测预热 Live2D 和书封，用户主动点击仍加载原有模型和书封。
- 首页首帧 SSR picture、高优先级、现有高清壁纸、资源按需加载、视频/动效及其音频设置、Swup 导航样式时序保持不变，避免全局图质下调和重复大包。
- 对基线 271 个 public 文件逐一 SHA-256 比较：既有文件均相同，无删除或替换；仅新增 12 个派生图卡文件。无需任何 D1 迁移。

## 可复现测量

`scripts/gallery-weaknet-browser.py [dist/client]` 在隔离本地静态 HTTP 服务，模拟 400ms RTT、128000 B/s 下载（约 1 Mbps）、64000 B/s 上传，冷缓存、相同浏览器、滚动查看所有三组卡片；阻断外部网络及音频。以下数据为首次优化版本测量（后续提高部分插画缩略图质量，实际节省率会略有变化）。比较 unique selected card images 的实际文件字节（不含点击放大、HTML/CSS/JS、接触表图片或 API）。每环境各一次，加载时间样本非线上分位数。

| 视口 / DPR | 旧图卡资源 | 新图卡资源 | 变化 | 布局位移 CLS 前后 |
| --- | ---: | ---: | ---: | ---: |
| 390 × 844 / 2 | 1,191,120 B | 332,682 B | −72.1% | 0.00323 → 0.00323 |
| 1365 × 900 / 1 | 1,363,318 B | 388,850 B | −71.5% | 0.00508 → 0.00508 |

两端放大原樱花图片的自然宽度均为 2560px，所有图卡均正确解码。不是线上整站速度提升 72%；实际访问还受网络、设备、CDN 等影响。

## 参考成熟方案与边界

- [Cloudflare 小组件配置](https://developers.cloudflare.com/turnstile/get-started/client-side-rendering/widget-configurations/)；[错误与重试](https://developers.cloudflare.com/turnstile/troubleshooting/client-side-errors/)；[错误码](https://developers.cloudflare.com/turnstile/troubleshooting/client-side-errors/error-codes/)；[Siteverify](https://developers.cloudflare.com/turnstile/get-started/server-side-validation/)。
- [Cloudflare 中国大陆 Turnstile](https://developers.cloudflare.com/turnstile/get-started/turnstile-in-china/) 为企业版，验证需境内后端；不能只替换脚本 URL。hCaptcha 中国低时延区域与第一方托管也有企业版条件；可评估[阿里云验证码](https://help.aliyun.com/zh/captcha/captcha2-0/user-guide/new-architecture-for-web-and-h5-client-access)或[腾讯云验证码](https://cloud.tencent.com/document/product/1110/95040)作为长期替代，但需独立服务开通、后端严格验证及费用评估。暂时不接入第二家，也不使用自制数学题、验证码脚本代理或失败后一律放行。
- [Astro 图片](https://docs.astro.build/en/guides/images/)；[优化 LCP](https://web.dev/articles/optimize-lcp)；[Swup 意图预取](https://swup.js.org/plugins/preload-plugin/)。现有首帧/导航架构已经较成熟，不重构。
- `scripts/turnstile-weaknet-browser.py` 使用本地模拟官方组件和邮件接口，验证脚本失败/超时、自动/人工重试、陈旧 token、过期、交互状态、响应丢失不重复发码。不会真实完成第三方挑战、发信或注册。真实国内运营商成功率还需站长用真实设备观察 Cloudflare Turnstile Analytics；无法保证第三方服务完全中断时仍自动通过。
