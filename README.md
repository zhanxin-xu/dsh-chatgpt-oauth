# DSH ChatGPT OAuth

本地单用户 DSH 插件，使用官方 Sign in with ChatGPT 动态注册和套餐授权。面向个人非商业实验。独立项目，未经 OpenAI 或 DeepSeek 官方认证。下文截图中的账号和额度均为示例。

<img src="docs/images/settings.png" width="560" alt="设置 → ChatGPT：账号状态、GPT 搜索开关与模型勾选">

## 安装

需要 Node.js 22.12+ 和 DSH。桌面端用 `desktop`，网页版把它换成 `web`：

```sh
dsh plugin --profile desktop add github:zhanxin-xu/dsh-chatgpt-oauth
```

完成后重启 DSH。仓库已包含构建好的文件，安装时不需要构建，也不会要求构建授权。Windows 下如果 PowerShell 限制脚本执行，可使用 dsh.cmd。

### 更新

**不要先卸载**，再执行一次上面的安装命令，然后重启 DSH。安装失败时，原来的版本保持不变，正在进行的对话也不受影响。

让 AI 帮忙更新时，请把这条命令原样给它，或者先切换到其他模型。DSH 的插件管理工具会先卸载再安装：

- 卸载和安装一起发出时，从 0.2.9 起，对话会等新版本准备好再继续。
- 只先卸载、等结果出来再安装时，正在使用本插件模型的对话仍会中断，并提示 `no adapter registered for provider "dsh-chatgpt"`，因为此时插件已不存在。在终端执行上面的安装命令并重启即可恢复。

### 从源码构建

```sh
git clone https://github.com/zhanxin-xu/dsh-chatgpt-oauth.git
cd dsh-chatgpt-oauth
npm ci
npm test
npm pack
dsh plugin --profile web add "/absolute/path/dsh-chatgpt-oauth-0.2.9.tgz"
```

请使用 tgz 的**绝对路径**，并放在固定位置。修改源码后，把重新生成的 `dist` 一起提交，CI 会检查两者是否一致。

### 在 acp 和 tui 中使用

插件按 profile 安装，需要分别添加：

```sh
dsh plugin --profile acp add github:zhanxin-xu/dsh-chatgpt-oauth
dsh plugin --profile tui add github:zhanxin-xu/dsh-chatgpt-oauth
```

终端 profile 没有设置页面，请先在网页版或桌面端登录并勾选模型，之后各 profile 共用。切换账号、登录或调整模型后，重启终端会话生效。额度悬浮按钮仅在网页版和桌面端显示。需要 DSH 提供 appReady 服务（0.4.0-rc.1 已验证），tui 为第三方 profile，尚未实机验证。

## 登录与使用

1. 在设置 → ChatGPT 中勾选本人使用授权，点击登录，在本机浏览器登录并同意套餐授权。
2. 回到 DSH，确认已连接，在输入框的模型选择器里选 ChatGPT · 订阅下的模型。仅列出授权账号返回的可见模型。可在设置 → ChatGPT 中展开「模型」，勾选要显示的模型（收起时只列出已选的），默认全选，账号新增的模型也默认勾选；选择保存在 `.config/dsh-chatgpt-oauth/models.json`，各 profile 共用。无额度时不会切换为 API 计费。
3. 若需切换账号，先退出，再选择使用其他账号。退出会清除当前登录令牌，保留注册和身份信息以便再次授权。远端撤销失败时在 ChatGPT 设置中解除连接。
4. 卸载前先退出。执行 `dsh plugin --profile web remove dsh-chatgpt-oauth` 并重启。

<img src="docs/images/models.png" width="311" alt="输入框的模型选择器只列出勾选的模型">

## Fast 模式

对话使用支持 Fast 的订阅模型时，输入框的模型名称旁边会出现一个闪电按钮，点亮即开启，默认关闭。回复更快，消耗的套餐额度也更多。设置对所有对话生效，切换到其他模型时按钮会隐藏，也不会影响那些模型。acp 和 tui 共用这个设置，修改后重启终端会话生效。

<img src="docs/images/fast.png" width="560" alt="输入框模型名称旁的闪电按钮">

## 用 GPT 搜索网页

设置 → ChatGPT 里有一个开关「使用 ChatGPT 订阅模型时，用 GPT 搜索」，默认关闭。

- **开启**：对话使用「ChatGPT · 订阅」下的模型时，`web_search` 由 GPT 完成，并覆盖在 DSH 中设置的其他搜索。
- **换成其他模型**：自动恢复 DSH 原来的搜索。用 API Key 配置的 OpenAI 模型也属于其他模型，不受影响。
- **关闭**：始终使用 DSH 原来的搜索。

每次搜索会用账号中较轻量的模型多发送一次请求，消耗套餐额度。搜索失败时直接报错，不会改用其他搜索。能否使用还取决于账号和工作区的权限。当前 DSH 不支持切换搜索时，不显示此开关。acp 和 tui 共用这个设置，修改后重启终端会话生效。

## 额度悬浮按钮

<img src="docs/images/quota.png" width="306" alt="圆形额度按钮与展开的详情">

右下角显示独立圆环，未连接或载入失败时可查看状态，默认在 Host CPU 诊断按钮左侧。可拖动到任意位置，当前客户端按窗口比例保存，点击详情里的「恢复位置」可还原。切换对话和模型不影响显示。

悬停查看摘要，点击展开，再移到具体行上查看重置倒计时。单个周期显示整环。多个周期按时长从短到长取前两个，较小的上弧显示短周期、较大的下弧显示长周期，与 Codex 的画法一致：用量减少时从右端缩短，剩余低于 15% 变红。其余限额和余额保留在详情中。按返回字段区分小时、周、月和余额，普通 API 的每分钟限流不参与计算。倒计时只使用明确返回的重置时间。

**数据可用性**　实验性支持解析现有 Responses 请求中的套餐响应头和流事件。SIWC 未承诺提供这些字段，真实账号可能一直显示虚线环。没有数据时直接通过「管理用量」查看官方页面。插件不请求非公开接口，不额外发送推理请求。快照只存在本机内存中，15 分钟或额度重置后过期；注销、刷新模型或重启后会清空。其他客户端的使用情况可能使快照过时。

### 数据缺失时

- 如果 SIWC 没有返回百分比，插件会自动读取本机 Codex 的额度作为参考，无需手动操作。它运行已安装的 Codex CLI，通过 [App Server](https://developers.openai.com/codex/app-server/) 的标准输入输出调用 account/read 和 account/rateLimits/read。仅在两次核对邮箱与当前授权账号一致时显示；同一邮箱可能属于不同工作区，应用限额也可能不同。不会读取 Codex 凭据文件、发送推理消息或使用 Codex 登录 DSH。
- DSH 窗口可见时每分钟读取一次，窗口隐藏时停止。临时失败会保留上次的数值并在 1 分钟后重试，数值最多保留 15 分钟；未安装 Codex 或账号不一致时每 5 分钟重试，详情中会说明原因。
- 需要本机安装可信的 Codex 并已登录。Windows 优先查找官方应用包，macOS 优先查找 /Applications/Codex.app，其他情况查找 PATH 中的可执行文件。
- 浮窗和计量逻辑独立处理异常。详情贴近按钮，倒计时优先靠右，空间不足时自动换边。

## 安全边界与限制

- 仅在本人控制的本地实例上使用。禁止共享代理、远程团队服务、公共机器人以及其他人可触发的任务。DSH 模型适配器无法判断所有上游消息来源。请先停用外部消息桥接与未授权后台任务。新版本检测到允许远程主机时会禁用连接。
- 对话、指令、工具描述和结果会发送到 OpenAI。后台标题和上下文压缩可能消耗额度。只安装受信任的 DSH 插件，宿主进程内插件不具备强隔离。不要上传令牌、授权回调、配置目录或会话日志。
- 凭据存储在用户目录的 `.config/dsh-chatgpt-oauth`，由系统钥匙串中的随机密钥加密。Windows 需凭据管理器，macOS 需钥匙串，Linux 需已解锁的 Secret Service 和桌面浏览器（xdg-open）。没有安全存储时不会退回明文。各 profile 共用当前系统用户的注册，建议只在一个 DSH 实例启用。
- 首版支持文本和本地函数工具。图片、文件直传、图片生成、精确上下文容量未实现；OpenAI 托管工具只支持网页搜索。非文本工具输出会替换为占位文字。推理档位按模型名称推测，遇到不支持的档位请恢复默认。网络和套餐权限可能限制可用模型。
- 测试不需要真实凭据。未验证真实账户端到端推理、长时间刷新或所有桌面打包环境。未来 DSH 若修改插件协议，需重新跑兼容测试。

## 维护

| 路径 | 职责 |
| --- | --- |
| src/index.ts | 限制本地 RPC、会话生命周期与模型注册 |
| src/client.tsx | settings.section 独立 React 页面 |
| src/fast.tsx | 输入框旁的 Fast 模式按钮 |
| src/mount.ts | 区分网页与终端 profile，终端下等待模型就绪 |
| src/adapter.ts | DSH 适配器、固定 HTTPS 目标、取消与错误 |
| src/protocol.ts | 新旧消息格式、工具命名空间、流式事件 |
| src/search.ts | GPT 网页搜索，以及随模型切换搜索来源 |
| src/prefs.ts | 模型勾选、搜索和 Fast 开关的保存与校验 |
| src/vault.ts | 操作系统密钥存储 |
| vendor/siwc | 固定版本官方 OAuth、身份验证、刷新和锁 |
| test、scripts | 离线单测、打包及真实 DSH 运行库兼容测试 |

更新依赖后运行 npm test。CI 在 Windows、macOS 与 Linux 载入原生密钥模块、运行离线测试，再用三个版本的 DSH 真实运行库和模拟 SSE 验证模型注册、解析、文本与工具组装、卸载。添加 DSH 版本只需扩展工作流版本列表。未依赖 pi-ai 私有实现。

本地复现某个版本的兼容测试：

```sh
npm install --prefix .compat/check --ignore-scripts @deepseek-ai/dsh-llm@0.4.0-rc.1
node scripts/compat.mjs .compat/check
# 搜索切换另需 @deepseek-ai/dsh-web
npm install --prefix .compat/check --ignore-scripts @deepseek-ai/dsh-web@0.4.0-rc.1
node scripts/search.mjs .compat/check
```

人工验收建议：登录、刷新模型、发送短文本、执行一次只读工具、在中途取消、重启并检查恢复、等待令牌刷新、退出并确认模型从选择器消失。请只在本人账户上操作，测试会消耗套餐额度。

## 来源与许可

[OpenAI DevKit 固定提交](https://github.com/openai/sign-in-with-chatgpt-devkit/tree/0a36fefeb913055c8c7a1a29b63d82b96b2e841a/packages/local/src) 的 local 源码保存在 vendor/siwc。修改了 index.ts，新增仅宿主使用的令牌取用方法，以支持工具调用；修改了 models.ts 和 types.ts，读取模型是否支持 Fast。修改遵循同一[非商业许可](vendor/siwc/LICENSE)，保留[第三方声明](vendor/siwc/THIRD_PARTY_NOTICES.md)。不得将此版本用于商业用途。服务使用仍须符合 [SIWC 条款](https://openai.com/policies/sign-in-with-chatgpt-terms/) 与 [预览限制](https://developers.openai.com/siwc/token-sharing-open-source/preview-limitations)。
