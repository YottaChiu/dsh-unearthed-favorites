# 收藏出土开发说明

## 本地开发

- 桌面 DSH 通过「插件 → 添加插件」加载源码目录，填写 `link:/absolute/path/to/dsh-unearthed-favorites`。兼容范围以 `engines.dsh` 为准。 [包配置](package.json)
- 在仓库根目录运行 `node --test`，检查抖音队列、飞书交付、失败恢复和 Edge 配对。 [测试](test/)
- 在仓库根目录运行 `npm pack --dry-run` 检查打包清单。新增运行时文件时，同步更新 `package.json` 的 `files`。 [包配置](package.json)
- 介绍页是静态站点。预览和更新截图时按站点说明操作。 [站点说明](docs/README.md)

## 代码入口

| 文件 | 职责 |
| --- | --- |
| [client.js](client.js) | 注册侧栏和面板，显示笔记库、抖音收藏和设置 |
| [index.js](index.js) | 飞书同步、会议纪要生成、共享索引和面板接口 |
| [douyin.js](douyin.js) | 跟踪待选视频、处理队列、定时检查和恢复状态 |
| [douyin-host.js](douyin-host.js) | 装配抖音整理流程并注册 DSH 工具 |
| [douyin-media.js](douyin-media.js) | 获取可用文本、下载视频、验证和合并音视频 |
| [douyin-notifications.js](douyin-notifications.js) | 发送飞书待选清单，处理用户回复和完成通知 |
| [edge-bridge.js](edge-bridge.js)、[edge-browser.js](edge-browser.js)、[edge-extension/](edge-extension/) | 本机配对、专用 Edge 启停和视频素材回传 |
| [cordis.patch.yml](cordis.patch.yml)、[locale/](locale/) | 声明插件身份、默认配置和中英文元数据 |

## 配置

| 配置 | 默认值和用途 |
| --- | --- |
| `pollIntervalSec`、`searchWindowDays` | 飞书每 60 秒同步一次，查找最近 7 天的妙记 |
| `autoProcess`、`autoProcessMinMinutes`、`autoProcessSettleMinutes` | 默认开启自动整理，录音时长至少 3 分钟，并且距离妙记记录创建至少 5 分钟 |
| `autoProcessSkipKeywords`、`autoRetryFailed` | 默认不按标题词过滤。权限、模型和写入等失败默认交给用户重试。转写尚未就绪会按 `autoProcessRetryMinutes` 等待重试 |
| `model`、`provider`、`reasoningEffort` | 「纪要模型」为抖音笔记和会议纪要保存独立设置。默认跟随 DSH 的模型，档位采用模型默认值；此前的插件配置仍可作为初始值 |
| `llmTimeoutMs`、`maxTokens`、`chunkThresholdChars` | 默认超时 180 秒，生成上限 8,000 tokens。逐字稿超过 20,000 字时分段总结再合并，单段失败会在对应章节标出 |
| `douyinCheckTime`、`douyinFolderToken` | 每日检查初始时间为北京时间 05:20。未指定飞书目录时使用云空间根目录。收藏设置中保存的检查设置优先 |
| `douyinEdgePort` | 本机 Edge 配对默认端口为 37454。修改端口后需重新配对 |

完整默认值和可选项见运行入口及插件配置。 [index.js](index.js) · [cordis.patch.yml](cordis.patch.yml) · [douyin-host.js](douyin-host.js)

## 面板接口

以下路径都在 `/unearthed-favorites` 下，由 DSH 校验登录和请求来源。

| 请求 | 用途 |
| --- | --- |
| `GET /state`、`GET /events` | 获取同步状态，通过 SSE 通知面板刷新 |
| `GET /list`、`GET /item?token=…` | 读取列表和选中的笔记 |
| `POST /sync`、`POST /process`、`POST /transcript` | 立即同步、生成纪要或补拉逐字稿 |
| `POST /search` | 根据一句话返回相关记录和匹配理由 |
| `GET /model/settings`、`POST /model/settings` | 查询可用提供方、模型和推理档位，保存纪要生成设置 |
| `GET /douyin/state`、`POST /douyin/check`、`POST /douyin/process` | 查看收藏状态、检查新收藏或开始整理 |

其他请求、请求体和返回值以服务端实现为准。 [路由实现](index.js)

## 数据和排障

- 本地数据在 `$DSH_HOME/unearthed-favorites/`，未设置 `DSH_HOME` 时位于 `~/.dsh/unearthed-favorites/`。会议记录在 `store.json`，收藏队列在 `douyin.json`，`instance.lock` 协调同一数据目录下的实例。 [会议数据](index.js) · [收藏数据](douyin-host.js)
- 「发送到对话」会将会议总结和逐字稿写入 `exports/`，详细步骤记录在 `client-trace.log`。待办勾选保存在浏览器本地。 [导出实现](index.js) · [面板实现](client.js)
- 飞书命令行在 `/tmp/dsh-unearthed-favorites` 运行，文件参数使用工作目录内的相对路径。手动补 MP4 时用 `ffprobe` 验证画面和声音，Edge 双轨还需 `ffmpeg` 合并。 [命令行调用](index.js) · [视频处理](douyin-media.js)
- 「收藏出土 · 索引」让不同设备读取已生成的纪要。定位时结合云空间根目录清单和搜索，并检查本项目的索引标识。请保留索引名称和标识。 [索引实现](index.js)
- 抖音任务分别保存文字记录和视频笔记的文档标识，回链写入后才完成。飞书创建结果不明时，提供当前步骤对应的已有文档链接核对，或者确认没有创建后重试。段落与回链在飞书写入后通过文档块定位。 [恢复逻辑](douyin.js) · [文档交付](douyin-host.js)
- 早期版本的实现和变更保留在更新日志。 [更新日志](CHANGELOG.md)
