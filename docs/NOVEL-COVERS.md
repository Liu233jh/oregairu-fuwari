# 原著书架 · 封面资料和站内资源策略（2026-12-30）

- 14 正卷及 6.5、7.5、10.5、14.5 四卷，共 18 卷，保留原进度键 `v-卷号`。
- `src/data/novel-covers.json` 保存逐卷 ISBN、小学馆官方商品页、Open Library 对应版本、原书影 URL、站内文件和图像尺寸。已逐张检查卷号对应关系。
- 由 [Open Library Covers API](https://openlibrary.org/dev/docs/api/covers) 获取既有 M 尺寸书影（180 像素宽），完整比例转为 WebP，无扩图、裁切或去除版权标记；原图总 428,018 字节，站内 WebP 共 250,758 字节（约减少 41.4%），单张约 12–15 KB。用于书架书目识别的低分辨率缩略图，不是下载原著或高清插画的入口。
- 作者渡航、插画ぽんかん⑧、出版小学馆 GAGAGA 文库，原封面版权归权利人所有。公开书影、出处标注不等同于获得再分发许可；[小学馆图片说明](https://www.shogakukan.co.jp/picture/)另有权利限制。若权利人要求，应撤下相应缩略图，恢复卷号卡面。
- 站内文件位于 `public/novel-covers/v1/`。使用版本化 URL 与长期浏览器缓存；如更换书影，应使用新版本目录，避免错版缓存。手机仍只提前预热第一行、首六张优先，其余按需。保留占位卡、已读功能及官方书目来源链接。
- 不再连接 Open Library/Archive.org 图床加载书影，外部链接只在用户主动打开参考资料时访问。

## 全站外部资源排查

- 静态页面与图片、配乐、Pagefind、Live2D 资源继续由站内提供。
- 搜索/主题切换/主题设置的 6 个 SVG 图标原由 Iconify 客户端按名称加载，改为内置本地 SVG，来自既有依赖 Material Symbols（Google, Apache-2.0）及 Font Awesome 6 Solid（Dave Gandy, CC BY 4.0）。许可：[Material Symbols](https://github.com/google/material-design-icons/blob/master/LICENSE)、[Font Awesome](https://fontawesome.com/license/free)。保留原路径图形。
- 数学样式和字体由已安装 KaTeX 依赖静态构建为版本化站内路径；有数学公式才插入样式链接，不依赖 jsDelivr。
- GitHub 仓库指令卡仅展示本地文字和链接，实时数据请到 GitHub 查看，不再在读者页面发起 API/头像请求。
- 必须在线的服务例外：注册时 Cloudflare Turnstile，本来由服务方控制；服务端邮件、D1 等保持原配置。未来新增的图片、字体、音视频应优先使用有权使用的本地文件。
- 自动化回归检查 18 张 WebP 文件、ISBN 校验、外部依赖和页面构建产物，避免今后重新出现外部图床加载。
