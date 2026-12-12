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
| [index.js](index.js) | 飞书同步、会议纪要生成、共享索引迁移和面板接口 |
| [feishu-bitable.js](feishu-bitable.js) | Base/表/记录 CLI 适配、字段映射、分页、批次写入和重复记录收敛 |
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
| `GET /index/migration`、`POST /index/migration/preview` | 查看活动来源，生成只读迁移预览 |
| `POST /index/migration`、`POST /index/migration/complete` | 应用一个或两个索引来源；迁移后可确认完成 |
| `POST /index/migration/rollback` | 从 Base 最新状态生成并验证新文档快照后回滚 |
| `GET /douyin/state`、`POST /douyin/check`、`POST /douyin/process` | 查看收藏状态、检查新收藏或开始整理 |

其他请求、请求体和返回值以服务端实现为准。 [路由实现](index.js)

## 数据和排障

- 本地数据在 `$DSH_HOME/unearthed-favorites/`，未设置 `DSH_HOME` 时位于 `~/.dsh/unearthed-favorites/`。会议记录在 `store.json`，收藏队列在 `douyin.json`，`instance.lock` 协调同一数据目录下的实例。 [会议数据](index.js) · [收藏数据](douyin-host.js)
- 「发送到对话」会将会议总结和逐字稿写入 `exports/`，详细步骤记录在 `client-trace.log`。待办勾选保存在浏览器本地。 [导出实现](index.js) · [面板实现](client.js)
- 飞书命令行在 `/tmp/dsh-unearthed-favorites` 运行，文件参数使用工作目录内的相对路径。手动补 MP4 时用 `ffprobe` 验证画面和声音，Edge 双轨还需 `ffmpeg` 合并。 [命令行调用](index.js) · [视频处理](douyin-media.js)
- 共享索引来源在「同步设置」选择：文档、多维表格或两者。双选为持续双读双写；活动来源最少一个。预览不创建 Base；确认后只在持有写锁的 DSH 实例执行。活动来源和配置版本记录在 Base；文档也记录配置版本供跨设备核对。
- Base 包含「笔记索引」和「索引元数据」。`索引键` 是逻辑唯一键，`record_id` 只定位物理行；写入按键先查询，200 条分批并串行执行。不确定的创建结果先按逻辑键回读，不自动重试创建。多物理行读取时稳定选择规范行；只要任一副本标为已移出，逻辑项就保持移出。普通字段更新不得携带归档状态字段。
- 首次迁移保留被选择的旧文档。只有用户取消文档选项时，才在确认替代索引完整可用、协调移出状态后将旧文档转为历史快照。切回文档时从 Base 最新数据生成新文档并核验。迁移中断优先在原实例重试；权限、标记、字段、分页、配置或数据不一致时失败关闭，不新建第二份 Base。 [索引实现](index.js) · [Bitable 适配](feishu-bitable.js) · [迁移 Spec](docs/superpowers/specs/2026-12-11-bitable-index-design.md)
- 抖音任务分别保存文字记录和视频笔记的文档标识，回链写入后才完成。飞书创建结果不明时，提供当前步骤对应的已有文档链接核对，或者确认没有创建后重试。段落与回链在飞书写入后通过文档块定位。 [恢复逻辑](douyin.js) · [文档交付](douyin-host.js)
- 早期版本的实现和变更保留在更新日志。 [更新日志](CHANGELOG.md)
