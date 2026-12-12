# 多维表格索引迁移实施计划

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 为收藏出土提供可选的飞书文档、多维表格或双后端共享索引，并支持安全迁移、双读双写、跨设备配置一致性与恢复。

**Architecture:** 新增独立的 Bitable 适配模块，把 lark-cli 的 Base/表/记录操作隔离在现有 `index.js` 编排之外。共享索引继续使用 `token` 作为稳定逻辑键；活动后端集合由文档和 Base 元数据共同承载并校验，双选时两端读写、逐次回读并协调不确定或部分成功的写入。迁移只把 Base 加入活动集合，不自动退休仍被选择的旧文档。

**Tech Stack:** Node.js ES modules、lark-cli、DSH HTTP/SSE 面板、Node.js 内置 `node:test`。

**Spec:** `docs/superpowers/specs/2026-12-11-bitable-index-design.md`

## Global Constraints

- `索引键` 是应用层逻辑唯一键；Base 的 `record_id` 只用于物理行更新。
- Base 写入每批不超过 200 条；同一 DSH 实例内的索引任务串行执行。
- Base 创建和后端集合变更仅由用户在索引设置中显式启动；普通插件启动不得创建 Base 或擅自改变配置。
- 至少选择一个活动后端；双选表示文档与 Base 都参与读取和写入。
- 双选时两端的项目标记、活动后端集合和配置版本必须一致，否则失败关闭并回读协调。
- 首次迁移不退休已选中的旧索引；只有用户取消选择文档后才允许停用。
- Base 中只有恰有一条项目元数据记录、项目标记和 schema 版本均匹配时才可恢复迁移。
- 普通字段更新不得发送 `已移出`、`状态更新时间` 或 `状态操作 ID`。
- 只要同一逻辑键任一物理副本仍为已移出，逻辑状态就必须保持已移出。
- 不删除重复 Base 行或重复记录；任何写入结果不明都先读取核对。
- 首次迁移不退休已选中的旧索引；用户取消后端时只有替代后端验证成功才允许停用。
- 回滚前先把 Base 最新完整逻辑状态导出到经过验证的新文档快照。

---

## 文件与职责

- `feishu-bitable.js`：封装 Base 发现、元数据/表验证、完整分页读取、按逻辑键查询、记录批量创建及按 `record_id` 局部更新；不承载迁移策略。
- `index.js`：编排活动索引后端集合、跨设备刷新、双端合并与采纳、可恢复迁移、用户发起的后端停用、回滚前快照门禁和归档状态操作。
- `client.js`：在同步设置中呈现文档/Base 复选项、迁移状态、预览、显式确认和阶段结果；普通启动不触发写操作。
- `package.json`：把新增运行时模块纳入现有发布白名单。
- `test/feishu-bitable.test.js`：覆盖字段映射、分页、记录查询/更新、批次边界、失败与不确定写入核对。
- `test/library-archive.test.js`：覆盖多维表格迁移状态、双设备共享、移出/恢复、旧版失败关闭与回滚门禁。
- `test/douyin.test.js`：覆盖抖音记录以字符串 ID 生成和采纳稳定逻辑键。
- `DEVELOPMENT.md`、`README.md`、`CHANGELOG.md`：更新迁移入口、Base 权限、恢复方式、兼容性及发行说明。

## 实施任务

### Task 1: 固化 Bitable CLI 契约与规范化数据模型

**Files:**
- Create: `feishu-bitable.js`
- Create: `test/feishu-bitable.test.js`

**Interfaces:**
- `createBitableIndex({ runCli, now })` 返回 `discoverBase({ title })`、`inspectBase({ appToken })`、`createMigrationBase({ title, schema })`、`listRows({ appToken, tableId })`、`findRowsByIndexKeys({ appToken, tableId, indexKeys })`、`createRows({ appToken, tableId, rows })`、`updateRow({ appToken, tableId, recordId, fields })` 和 `updateRows({ appToken, tableId, recordIds, fields })`。
- 记录领域结构统一为 `{ indexKey, source, sourceId, title, createdAt, durationMs, minutesUrl, sourceUrl, docToken, docUrl, archived, statusUpdatedAt, statusOperationId }`；读取结果附带 `{ recordId, canonical }`，所有时间在领域层统一为毫秒。
- `listRows` 仅在所有分页成功后返回 `{ rows, complete: true }`；任何分页失败或游标不前进都抛出错误，不返回部分成功结果。

- [ ] **Step 1: 核实本机 lark-cli 的实际 Base 命令与字段类型**

运行 `lark-cli base --help`、`lark-cli base table --help` 和 `lark-cli base record --help`，并对 Help 列出的创建、列表、查询、批量创建、按 `record_id` 更新和分页子命令逐个执行 `--help`。将真实命令参数、响应 JSON 路径和分页游标约定写入本模块的适配实现；不按业务键伪造原子 upsert。若 CLI 缺少任一必需能力，停止实现并报告具体缺失能力，不创建或修改任何 Base。

- [ ] **Step 2: 为领域映射与批次上限编写失败测试**

测试 `minutes` 和 `douyin` 两类索引键映射、来源 ID 字符串保真、日期时间与毫秒转换、缺失可选链接保留为空值，以及 201 条输入被拆成 200 条和 1 条两批。

- [ ] **Step 3: 实现字段映射、分页读取与显式字段更新**

实现 Task 1 中定义的适配器接口。批量创建每批最多 200 条；更新只发送调用方提供的字段。普通更新拒绝包含 `archived`、`statusUpdatedAt` 或 `statusOperationId` 的字段集；显式状态更新必须同时包含这三个字段。

- [ ] **Step 4: 验证分页和部分失败不泄漏数据**

运行 `node --test test/feishu-bitable.test.js`。断言多页结果按游标完整返回；中途页错误、重复游标、记录更新失败和创建结果不明均不会被伪装成成功。

### Task 2: 实现逻辑键重复收敛与状态冲突规则

**Files:**
- Modify: `feishu-bitable.js`
- Modify: `test/feishu-bitable.test.js`

**Interfaces:**
- `reconcileRows(rows)` 返回按 `indexKey` 排序的逻辑记录，每项包含 `{ indexKey, canonicalRecordId, recordIds, row, archived }`。
- 规范记录按最早创建时间优先，再按 `record_id` 字典序稳定选择；空的普通字段由其他副本补齐，非空字段不被空值覆盖。
- `applyArchiveState({ records, archived, operationId, now })` 返回显式更新结果；逻辑恢复成功的前提是该键全部副本回读后均为未移出。

- [ ] **Step 1: 先写并发重复与归档冲突测试**

覆盖相同索引键并发建行、稳定规范行选择、非空链接合并、任一副本已移出时逻辑态仍移出、移出/恢复更新所有副本，以及恢复后有任一副本未确认时拒绝报告成功。

- [ ] **Step 2: 实现逻辑记录协调与显式状态操作**

按 Task 2 接口归并行；普通字段合并不改变归档字段。显式状态操作为每个副本写入同一 `statusUpdatedAt` 与稳定 `statusOperationId`，随后重新查询所有副本验证状态，不以本机时钟推断并发先后。

- [ ] **Step 3: 验证重复行不会被删除或错误恢复**

运行 `node --test test/feishu-bitable.test.js`，确认重复物理行全部保留、非规范行被标记而不删除、任一移出副本可阻止活动态呈现。

### Task 3: 将共享索引读写接入可选后端集合

**Files:**
- Modify: `index.js`
- Modify: `package.json`
- Modify: `test/library-archive.test.js`
- Modify: `test/douyin.test.js`

**Interfaces:**
- `index.js` 使用 `createBitableIndex({ runCli, now })`；活动 Base 身份保存在 `store.index` 的 `backend: 'bitable'`、`appToken`、`rowsTableId`、`metaTableId` 字段中。
- 共享索引内部继续以 `token` 为键；分钟记录使用原 token，抖音记录使用 `douyin:<作品ID>`，抖音作品 ID 始终按字符串传递。
- `refreshSharedIndex(options)` 与 `rebuildIndex(options)` 保持现有调用契约；后端集合来自校验后的共享配置。双选时完整读取两端并按保守归档规则合并。

- [ ] **Step 1: 为 Base 后端路由与跨设备采纳编写集成失败测试**

扩展现有 CLI fixture，模拟一台设备写入、多台设备刷新，断言另一设备采纳新完成项、跨设备去重和移出状态传播；模拟切换后的 Base 读失败，断言不会回读旧文档继续写。

- [ ] **Step 2: 将 Base 适配器接入刷新与重建**

基于 `store.index.backend` 选择 Base 或现有文档后端。按 `indexKey` 完整读取和归并，逐条采纳后只更新变化字段。新实例只在发现并验证唯一 Base 的元数据后采用 Base；标记为 `created`、`importing` 或 `verified` 时仍按 Spec 保持旧索引为活动来源。

- [ ] **Step 3: 保持归档操作的现有 HTTP 与本机队列语义**

让 `changeLibraryArchive(token, archived)` 仍受现有写者锁、单实例队列和进行中笔记保护；在 Base 后端中显式更新该键全部物理副本并回读确认。普通 `doRebuildIndex`、视频刷新和补全记录路径不得把 `archived` 状态写回活动态。

- [ ] **Step 4: 验证现有索引行为与发布清单**

将 `feishu-bitable.js` 纳入 `package.json` 的现有 `files` 白名单。运行 `node --test test/library-archive.test.js test/douyin.test.js`，验证旧文档后端现有用例未回归，Base 后端跨设备与抖音 ID 用例通过。

### Task 4: 实现可恢复迁移与后端集合变更

**Files:**
- Modify: `index.js`
- Modify: `test/library-archive.test.js`

**Interfaces:**
- `previewIndexMigration()` 只读并返回 `{ total, active, archived, duplicateKeys, missingOptionalLinks, sourceDocumentToken }`；发现、权限、标记、读取完整性或逻辑键校验失败时返回明确错误，不创建资源。
- `migrateIndexToBitable({ confirmed, activeBackends })` 仅接受明确确认并持有现有写者锁；返回 `{ state, preview, activeBackends, appToken, rowsTableId, metaTableId }`。首次迁移默认保留 `document` 并加入 `bitable`；只有用户明确取消文档选项且目标集合已验证时才可停用文档。
- 迁移状态依次为 `created`、`importing`、`verified`、`cutover`、`complete`、`reconciling`；恢复时继续读取元数据指定的同一个 Base/table 身份。

- [ ] **Step 1: 为迁移门禁、恢复和旧文档保留编写失败测试**

测试普通启动零创建、未确认迁移零写入、多个 Base/标记/元数据候选失败关闭、缺权限或不完整分页不切换、导入中断后重试复用原 Base、重复键重试不重复逻辑记录，以及 Base 核验未通过时旧文档标记保持不变。

- [ ] **Step 2: 实现只读预览和迁移元数据校验**

预览时合并远端活动/已移出文档与本机已完成记录；远端显式移出优先。仅在恰有一个项目匹配的 Base、恰有一条元数据记录、schema 版本和旧文档身份均吻合时恢复现有迁移；任何身份歧义均失败关闭。

- [ ] **Step 3: 实现可重试导入、全量核验和活动后端集合发布**

分批导入逻辑键，重试前按索引键回读，不盲目重建。逐个比较预览中的键、计数、活动/移出状态和全部非空字段；核验通过才推进 `verified`。保留已选择的文档活动标记；将一致的 `Active Backends` 与递增 `Backend Config Version` 写入每个入选后端并回读核验，之后推进 `cutover`。用户主动取消文档时才按当前 revision 写历史快照并移除活动标记；revision 冲突时停止，不覆盖第三方变更。

- [ ] **Step 4: 实现切换、完成与回滚前快照门禁**

配置已写入并回读确认后写入 `cutover`，本机按活动后端集合工作。验证跨设备采纳、双端写入协调、重复整理保护、移出和恢复后才写入 `complete`。任何回滚操作先导出活动后端最新完整逻辑状态到新文档，回读验证记录数、逻辑键和移出状态后才允许恢复文档活动标记。

- [ ] **Step 5: 验证每个阶段失败均可恢复**

运行 `node --test test/library-archive.test.js`。注入 Base 创建后中断、批次未知结果、分页中断、旧文档 revision 冲突、退休失败、切换后 Base 故障和回滚快照不匹配；断言每种失败均停在正确阶段，不创建第二份 Base、不提前退休、不回退到过期快照。

### Task 5: 提供索引后端多选设置与迁移阶段状态

**Files:**
- Modify: `index.js`
- Modify: `client.js`
- Modify: `test/library-archive.test.js`

**Interfaces:**
- `GET /index/migration` 返回当前后端、迁移阶段及只读发现状态；调用不创建 Base。
- `POST /index/migration/preview` 仅读取旧文档索引，不调用 Base 发现/读取/创建接口，也不要求 Base scopes；文档不可验证时返回明确的文档错误。
- `POST /index/migration` 接受 `{ confirmed: true }` 并调用 `migrateIndexToBitable()`；重复请求恢复既有迁移，不启动第二个 Base。
- 面板在同步设置中保留迁移入口，显示「飞书文档」「多维表格」两个复选项；允许单选或双选、禁止空选。迁移期间禁用重复提交并显示失败阶段和可恢复操作。

- [ ] **Step 1: 添加 HTTP 路由失败测试**

验证只读路由零创建；迁移预览不会调用 Base 接口；没有 `confirmed: true` 时 POST 返回冲突且不写 Base；迁移期间重复请求复用当前任务；读权限和身份歧义作为可理解错误返回。

- [ ] **Step 2: 添加同步设置中的显式迁移流程**

在现有 `SyncSettings` 中加载共享后端集合，提供文档和多维表格复选框以及明确的应用确认。首次创建 Base 时保留已选文档并默认同时加入 Base；取消文档选择时先完整验证 Base 与文档快照状态，再停用文档。展示逻辑记录总数、活动/已移出数、重复键数和缺失可选链接数；迁移阶段、成功状态和失败原因使用现有反馈样式呈现。

- [ ] **Step 3: 验证浏览器操作与路由契约**

运行 `node --test test/library-archive.test.js` 并执行客户端静态检查（若项目无独立 lint 脚本，则用 `node --check client.js`）。验证打开面板、预览和刷新状态不会触发创建；仅用户确认应用后端选择才执行迁移/写入；禁止空选择。

### Task 6: 更新迁移运维文档并完成全量验收

**Files:**
- Modify: `README.md`
- Modify: `DEVELOPMENT.md`
- Modify: `CHANGELOG.md`
- Modify: `test/feishu-bitable.test.js`
- Modify: `test/library-archive.test.js`
- Modify: `test/douyin.test.js`

- [ ] **Step 1: 文档化管理员所需权限和迁移路径**

说明专用 Base 的两张表和字段、所需飞书权限、双选代表双读双写、跨设备后端集合校验、部分成功后的回读协调、用户取消后端的停用规则、旧版客户端失败关闭及迁移中断恢复；说明会议、队列和纪要正文不迁移。

- [ ] **Step 2: 对照 Spec 建立验收映射**

逐条检查下方覆盖表及所有迁移错误路径；缺少测试的验收项先补测试，再继续。

- [ ] **Step 3: 运行项目完整测试和发行包检查**

运行 `node --test test/*.test.js`、`node --check index.js`、`node --check client.js`、`node --check feishu-bitable.js`，并执行项目现有 pack dry-run，确认新增模块在 npm 包中。任何失败均修复后重跑对应检查。

## Spec 验收覆盖表

- 字段、时间、时长、来源 ID 和关联链接迁移准确：Task 1、Task 4。
- 重复运行不创建第二个 Base，不重复逻辑记录：Task 2、Task 4。
- 完整分页读取、每批不超过 200 条、单实例串行：Task 1、Task 3。
- 普通元数据更新不改变移出状态：Task 1、Task 2、Task 3。
- 多物理副本的移出/恢复最终收敛并保留全部副本：Task 2、Task 3。
- 文档、多维表格和双选配置均可用；双选写入部分失败后回读协调：Task 3、Task 4、Task 5。
- 后端配置在所有入选后端读回一致后才对跨设备生效：Task 4。
- 多设备采纳新记录，旧版遇退休文档失败关闭：Task 3、Task 4。
- 迁移失败保留旧活动索引，切换回滚先导出最新 Base 快照：Task 4。
- 权限错误、分页、批次中断、未知写入、重复键、归档并发、跨设备采纳均有测试：Task 1 至 Task 5。
- 多候选 Base、标记冲突、字段结构不匹配和重复元数据失败关闭：Task 1、Task 4。
