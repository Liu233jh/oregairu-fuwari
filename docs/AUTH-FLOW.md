# 账号体验与安全模型 · 体验服
2026-12-30

## 设计
- 顶栏、文章评论与个人中心共享一个原生 dialog 认证入口（自带焦点限制和 Escape 关闭；移动端适配、表单可键盘操作）。
- 登录：默认邮箱＋密码，也支持切换到邮箱验证码；注册和找回密码分开，明确告知未注册须先注册，并提供切换入口；不向未认证的请求者泄露特定邮箱是否存在。
- 注册：第1步邮箱＋人机验证并发送验证码；第2步输入验证码，默认可设置密码，也能取消、以后再设置。验证码 10 分钟、发送冷却 30 秒，每邮箱每小时 12 次、每 IP 每小时 60 次、20 次输入机会。
- 找回密码：验证邮箱后设置密码，同时撤销其他会话。普通登录不撤销其它设备；退出仅注销当前会话。管理员/普通用户使用同一入口，由服务端判定角色，只有管理员显示后台菜单。
- 手机和电脑共用同一账号及业务记录，但各用独立 Secure、HttpOnly、SameSite=Lax 会话 cookie；体验服与正式服账号、验证码、会话及业务记录不共享。
- 按站长要求，新设密码普通用户 8–15 字符、管理员 10–15 字符；允许 Unicode，不强制符号。拦截少量明显弱密码（常见字符串与单字符重复），不声称具备泄露密码数据库校验。已有超过 15 字符的密码仍能正常登录，不强制重置。KDF、salt、pepper 格式不变。
- NIST 800-63B-4 推荐单因素至少 15 字符、最大允许至少 64 字符，8 字符仅可用于多因素认证；本站按站长明确的小型站点易用性要求调整，不宣称达到该标准。管理员建议使用 15 字符不重复口令，重要操作后续可加独立的 TOTP 或其他强验证；现有 OTP 登录是替代方式，并非 MFA。
- 仍保留按邮箱和 IP 的速率限制、用途绑定验证码、防重放、管理员权限校验与数据库隔离。

## 参考
- [Ghost 成员登录](https://ghost.org/help/members-sign-in/)：邮箱验证码。
- [Discourse 邮箱验证码注册](https://meta.discourse.org/t/easier-account-signup-using-email-codes/407068)：分步邮箱验证。
- [Supabase 密码登录](https://supabase.com/docs/guides/auth/passwords) 与 [多设备会话](https://supabase.com/docs/guides/auth/sessions)：密码恢复与独立会话模型。
- [NIST 800-63B-4](https://pages.nist.gov/800-63-4/sp800-63b.html) / [OWASP Authentication](https://cheatsheetseries.owasp.org/cheatsheets/Authentication_Cheat_Sheet.html)：密码与会话安全。
