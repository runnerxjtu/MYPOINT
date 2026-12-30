# 问题清单 — WAYPOINT 0.1

## A. 未解决问题

### ISSUE-001 — 无 GT 4 真机，真机安装/定位/重启恢复未验证

- 现象：无法在 HUAWEI WATCH GT 4 上安装或运行 HAP，无法验证真实 GNSS 定位、权限弹窗、`@system.storage` 持久化与重启恢复。
- 复现步骤：
  1. 在本机执行 `hdc list targets`。
  2. 打开 DevEco Device Manager 查看可用模拟器列表。
- 证据 / 日志：
  - `hdc list targets` 输出：`[Empty]`
  - DevEco Emulator 仅有 Mate 90 Pro、Mate X8、MateBook Pro、MatePad Pro 13，无手表镜像
- 影响：只能按交接文档备选口径标注「仿真器（预览器）通过、真机未验证」；TC-02/TC-04/TC-05/TC-06/TC-07/TC-08 的真机部分未测。
- 建议：配置签名与调试 Profile（注册 GT 4 UDID），按 `README.md` 真机链路安装并执行 `docs/TEST_REPORT.md` 未测项。

### ~~ISSUE-002~~ — 预览器未运行 / 无运行截图（已解决）

- 已解决，见下方 **RESOLVED-006**。DevEco Lite Wearable 预览器已启动并跑通核心流程，截图与圆屏目视结论见 `docs/RUN_SCREENSHOTS.md`；GT 4 真机仍未验证。

### ISSUE-003 — 产物未签名，无法直接安装

- 现象：构建输出两条 WARN：
  - `Will skip sign 'bin'. No signingConfigs profile is configured in current project.`
  - `Will skip sign 'hos_hap'. No signingConfigs profile is configured in current project.`
- 复现步骤：执行 `README.md` 中的 `hvigorw ... clean assembleHap`。
- 证据 / 日志：`docs/build.log` 中上述 WARN；产物为 `entry/build/default/outputs/default/entry-default-unsigned.hap`。
- 影响：unsigned HAP 不能安装到 GT 4。
- 建议：在 `build-profile.json5` 配置 `signingConfigs`（需华为账号、调试证书与包含目标设备 UDID 的调试 Profile）后重新构建。

### ISSUE-004 — 产物 apiVersion 编码为 40000010，需真机确认可安装

- 现象：`entry/build/default/intermediates/merge_profile/default/config.json` 中 `app.apiVersion.compatible = 40000010`、`target = 40000010`，不是整数 `10`。
- 复现步骤：查看合并配置；或阅读 hvigor `apiTransform`（`hvigor-ohos-plugin/src/sdk/sdk-util.js`）。
- 证据 / 日志：
  ```json
  "apiVersion": {
    "compatible": 40000010,
    "target": 40000010,
    "compatibleMinorAPIVersion": 0,
    "targetMinorAPIVersion": 0
  }
  ```
  编码规则：`4.0.0` → `04` `00` `00`，API `10` → `010`，拼接 `0400000010` 去前导零得 `40000010`。
- 影响：这是 hvigor 对 `4.0.0(10)` 的官方编码，但 GT 4 固件安装器是否接受该编码未通过真机验证。
- 建议：真机安装验证；若被拒绝，提交 hvigor/DevEco 版本与设备固件信息进一步确认兼容的 SDK 配置格式。

### ISSUE-005 — 「系统定位开关关闭」对应错误码未从当前官方文档全文确认

- 现象：官方文档页面为 JS 渲染，WebFetch 无法抓取全文；本地 `.d.ts` 只有 `fail?: (data: string, code: number) => void` 没有错误码表。第三方旧文档镜像出现 801「系统位置开关未打开」，当前实现未单独断言 801，仅按未知码显示「定位失败（错误码 801）」。
- 复现步骤：关闭手表系统定位开关后点击「记录当前位置」。
- 证据 / 日志：`docs/API_VERIFICATION.md` 错误码核验表；`services/location.js` `describeLocationFailure` 仅显式处理 601/602/800/802。
- 影响：TC-04 中「关闭系统定位」场景提示文案可能为通用错误码文案，不够具体。
- 建议：在真机断开关闭定位服务实测 `fail` 返回的 `code` 与 `data`，再补充精确文案并更新核验记录。

### ISSUE-006 — 真机时间单位、accuracy/altitude 实际返回值未采样

- 现象：官方 `.d.ts` 未说明 `GeolocationResponse.time` 单位；Lite Wearable `accuracy` 无效时返回默认 0；真实设备 `time/accuracy/altitude` 实际值未采集。
- 复现步骤：真机成功定位后打印 `success(data)` 的原始字段。
- 证据 / 日志：无真机日志。
- 影响：当前实现按「秒/毫秒自适应 + 回退设备时钟、accuracy<=0 存 null、altitude=0 存 null」处理，若真机行为不同需调整并补测试。
- 建议：真机采样后更新 `utils/record.js` 与逻辑仿真用例。

## B. 已解决问题（构建过程记录）

### RESOLVED-001 — hvigor 00303052：liteWearable 工程不能包含 `ets` 目录

- 复现步骤：在改造前的 Stage 工程（`entry/src/main/ets` 仍存在）上执行 `assembleHap`。
- 错误日志：
  ```text
  hvigor ERROR: Error Code: 00303052
  Lite-wearable devices with API version 9 or later support only JS. Remove 'ets' folder from 'src/main'.
  ```
- 根因：原工程为 ArkTS/Stage 模板；删除 `ets` 下文件后仍残留空目录 `entry/src/main/ets`。
- 修复：删除 `entry/src/main/ets` 及 `AppScope`、`entry/src/mock`、`entry/src/ohosTest`、`entry/src/test` 等 Stage 目录，改为 `entry/src/main/js/MainAbility/` 下的 JS + HML + CSS 结构。
- 验证：后续构建不再报 00303052。

### RESOLVED-002 — hvigor 00303038：`config.json` schema 字段不被 Lite 工程接受

- 复现步骤：重写 `entry/src/main/config.json` 后首次构建。
- 错误日志（摘要）：
  ```text
  hvigor ERROR: Error Code: 00303038 Schema validate failed at entry/src/main/config.json
  ```
  校验提示 `module` 不允许 `package` / `name` / `mainAbility`，`module.distro` 不允许 `installationFree`。
- 根因：照搬了 Stage/旧格式字段，超出 hvigor Lite schema 允许范围。
- 修复：从 `config.json` 移除上述字段，补充 `module.description: "$string:module_desc"` 并在 `entry/src/main/resources/base/element/string.json` 增加 `module_desc`。
- 验证：`LegacyMergeProfile` / `LegacyCompileResource` 通过；合并配置中 `mainAbility` 与 `package` 由 hvigor 自动注入。

### RESOLVED-003 — hvigor 00308018：Lite HML 的 `class` 不支持数据绑定

- 复现步骤：`index.hml` 中使用 `<text class="{{statusClass}}">` 与 `<div class="{{buttonClass}}">` 后执行 `assembleHap`。
- 错误日志（摘要）：
  ```text
  hvigor ERROR: Error Code: 00308018
  ERROR ...\pages\index\index.hml:3:3 in tag `text` class selector does not support data binding.
  ERROR ...\pages\index\index.hml:11:13 in tag `div` class selector does not support data binding.
  ```
- 根因：Lite HML 方言限制：`class` 属性不能包含 `{{}}` 数据绑定（SDK `ace-loader/lib/templater/component_validator.js` 的 `classLite` 规则）。
- 修复：
  - `index.hml` 改为静态 class + `if/elif/else` 条件分支：
    `status-ready`（`if toneReady`）、`status-warn`（`elif toneWarn`）、`status-success`（`elif toneSuccess`）、`status-error`（`else`）；
    按钮使用 `if="{{buttonBusy}}"` 的忙碌样式 div 与 `else` 的空闲样式 div，两个分支都绑定 `onclick="onRecordTap"`。
  - `index.js` 的 `data` 增加布尔字段 `toneReady / toneWarn / toneSuccess / toneError / buttonBusy`，删除 `statusClass / buttonClass`。
- 验证：`LegacyCompileLiteJS`、`LegacyGenerateLiteCode`、`LegacyPackageHap` 通过，`BUILD SUCCESSFUL`；逻辑仿真 `TC-02`、`TC-03`、`TC-04`、`TC-09` 等覆盖状态样式切换字段。

### RESOLVED-004 — 逻辑仿真测试用例自身缺陷（非产品缺陷）

- 现象：首次运行 `tests/run-tests.mjs` 时 `UT-15` 失败：`TypeError: env.storage.set is not a function`。
- 根因：测试辅助函数 `installWorld()` 返回的 `storage` 是 `{ api, map, behavior }`，用例误把 `env.storage` 当 `@system.storage` API 调用。
- 修复：改用 `env.storage.map.set(...)` 构造持久化初始值，并补全 `UT-17` 漏声明的 `result` 变量。
- 验证：重新运行全部通过（后续新增用例后当前为 `TOTAL: 39, PASSED: 39, FAILED: 0`，见 `docs/test-simulation.log`）。

### RESOLVED-005 — 预览器中卡片 `.card` 高度塌缩、子 `<text>` 不显示

- 现象：启动 liteWearable 预览器后，卡片只剩一条深色细条，「最近记录 / 暂无记录 / 点击下方按钮记录」完全不显示。
- 根因：ACELite 布局下 `.card` 使用自动高度且设置垂直 padding，容器测量高度塌缩，子文本被压出可视区域。
- 修复：`entry/src/main/js/MainAbility/pages/index/index.css` 将 `.card` 改为显式 `height: 134px` 并去掉垂直 padding，`.card-label` 加 `margin-top: 10px`；同时 `TC-11` 修正为校验卡片显式高度及卡片内容总高 ≤ 卡片高度。
- 验证：预览器截图中卡片四行文字完整显示；`TC-11` 与全部 39 项 Node 测试通过。

### RESOLVED-006 — 预览器无法运行且无截图（原 ISSUE-002）

- 处理：在 DevEco Studio 26.0.1.450 中实际启动 liteWearable 预览器（`Simulator.exe` 独立进程 + DevEco 仿真器工具窗口）。
- 验证：实测首屏 READY、mock 定位打卡保存、连续第二次打卡、停止并冷启动 Simulator 重启恢复（TC-07）、圆屏安全区域目视（TC-11）；截图保存于 `docs/screenshots/previewer-*.png` 并在 `docs/RUN_SCREENSHOTS.md` 展示。

### RESOLVED-007 — 预览器 `storage` 报 `code=200 System error`（CWD 位于 Program Files 只读目录）

- 现象：预览器中页面初始即显示「本地存储异常，无法记录」/「本地数据读取异常，请重启应用」，探针确认 `storage.get` 与 `storage.set` 均回调 `fail`（`code=200`，`System error`）。
- 根因：DevEco `openharmony-preview-server/index.js` 的 `invokeBatToStartPreviewEngine` 以 `cwd: this.enginePath`（即 `<SDK>\previewer\liteWearable\bin`）启动 `Simulator.exe`；模拟器把 KV 数据写到 `<CWD>\file_system\app\ace\data\entry\kvstore` 下。本机 DevEco 安装在 `C:\Program Files\...`，`bin` 目录普通用户 ACL 只有读取/执行权限（RX），无法创建 `file_system` 数据目录。
- 修复：经管理员（UAC）权限执行：新建 `...\liteWearable\bin\file_system` 目录，并仅对该子目录执行 `icacls <dir> /grant "*S-1-5-32-545:(OI)(CI)M" /T /C`（授予 `BUILTIN\Users` 修改权限，不改动 `bin` 本身与任何 exe/dll 的 ACL）。
- 验证：重启 Simulator 后自动创建 `file_system\app\ace\data\entry\kvstore`，`storage.get` 正常返回空值 READY，`storage.set` 正常写入落盘文件。换机器若预览器装在 Program Files 下需同样处理（见 `docs/KNOWN_LIMITATIONS.md` 第 6 节）。

### RESOLVED-008 — 单条记录 JSON 超 128 字节上限导致保存失败 `202 Invalid parameter`

- 现象：解决存储 200 后点击「记录当前位置」，定位成功但保存失败，页面正确提示保存失败（未误报成功、未增计数），临时诊断显示 `stage=record`、`code=202`（`Invalid parameter`）。
- 排查：在预览器做 key/长度矩阵探针——短 key/短 JSON 写入成功并以文件落盘 kvstore；长度阶梯确认 value 上限为 **128 UTF-8 字节**（128 字节 OK，129/130/132/200/300 字节均 202，43 个汉字=129 字节也 202）。原 `record-store.js` 每条存整段 JSON（约 370 字符），在真机/预览器必然触发 202，而旧 Node mock 未模拟该上限所以此前漏检。
- 修复：
  - `services/record-store.js`：value 改为紧凑数组编码 `[2, lat, lng, epochMs, rawTime, accuracyM, altitudeM, csFlag, tsSrcFlag]`（典型 60–95 字节），`decodeRecordValue` 读取时还原完整逻辑记录字段（`recorded_at` 由 `formatIsoUtc` 重建，`id` 取 `meta.last_id`），兼容旧 JSON 对象；写入前做 `utf8ByteLength` 128 字节防御检查；保持「1 记录 1 key（`wp_rec_<n>`）、先写记录后写 `wp_meta_v1`」语义。
  - `tests/helpers.mjs`：storage mock 增加相同 128 UTF-8 字节上限（超限返回 `fail('Invalid parameter', 202)`）。
  - `tests/run-tests.mjs`：新增 `UT-20`（边界、高精度 roundtrip、旧格式兼容），`TC-02/05/06` 改用 `decodeRecordValue` 校验落盘内容。
- 验证：Node 测试 `39/39` 通过；预览器实测两次打卡成功，落盘 `wp_rec_1`、`wp_rec_2` 各 60 字节、`wp_meta_v1` 50 字节，冷重启 Simulator 后正确恢复计数与最近记录。

### RESOLVED-009 — 预览器 Location mock 启动报参数错误 / 默认 `(0,0)` 触发坐标保护

- 现象：预览器初始点击定位返回坐标无效（「定位结果无效，请重试」），`liteWearableSettingConfig_rd.json` 中 `Location` 若使用数值型 `latitude/longitude` 启动时报 `IsSetArgValid Invalid number of arguments!`。
- 原因与处理：将 `.idea/previewer/liteWearable/liteWearableSettingConfig_rd.json` 中 `Location.args.latitude/longitude` 设为字符串 `"39.914417"` / `"116.396470"`（GUI 面板输入亦生效），Simulator 启动日志确认 `Create Command: Location` → `Set location run finished, latitude: 39.914417,longitude: 116.396470`；同时确认应用对 `(0,0)` 无效坐标的拦截保护按预期工作（未写入脏数据）。

## C. 风险与观察项

| 编号 | 风险 | 说明 | 建议 |
| --- | --- | --- | --- |
| RISK-01 | 真机圆屏分辨率/字体缩放 | 454 预览器圆屏已目视通过；GT 4 物理分辨率可能 466，错误文案单行宽度 320px | 真机目视确认，必要时缩短文案或允许换行 |
| RISK-02 | 存储总容量 | 单值上限已实测为 128 UTF-8 字节（紧凑编码后 60–95B/条已规避）；但 Lite KV 总配额未给出，500 条估算约 50–60KB | 真机写入压测总容量；如容量不足可降低上限 |
| RISK-03 | 无取消定位 API | 页面销毁用序号忽略回调，但系统 `getLocation` 仍可能继续直到超时 | 真机确认页面退出后行为；必要时缩短 `timeout` |
| RISK-04 | 权限声明与系统授权 | 仅模块声明 `ohos.permission.LOCATION`，运行时授权依赖系统 | 真机确认首次调用弹窗与「拒绝后再次点击」行为 |
