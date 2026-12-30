# 测试报告 — WAYPOINT 0.1（GT 4 / Lite Wearable / API 10）

> **0.2 说明**：本报告记录第一阶段 0.1 的测试快照（39 项 Node 测试、119254 字节 HAP、预览器实测）。第二阶段 0.2 的最新回归结果（Node 47/47、clean HAP 137081 字节、Web Vitest 27/27、Playwright 13/13）请见 `docs/WEB_TEST_REPORT.md` 与 `docs/test-simulation.log`、`docs/build.log`。

报告日期：2026-12-29
被测工程：`C:\Users\runner\DevEcoStudioProjects\WAYPOINT`
被测版本：`com.waypoint.explorer` 1.0.0（versionCode 1000000）

## 1. 测试环境

| 项目 | 内容 |
| --- | --- |
| 开发环境 | DevEco Studio 26.0.1.450（Windows 10 22H2） |
| SDK / API | HarmonyOS SDK default 26.0.1.130；构建目标 `compatibleSdkVersion/targetSdkVersion = 4.0.0(10)`；hvigor 6.26.22 |
| 目标设备 | HUAWEI WATCH GT 4（Lite Wearable，41mm / 46mm 具体型号未知） |
| 真机连接 | **无**：`hdc list targets` 输出 `[Empty]`；无 GT 4 真机、无固件版本记录 |
| 手表模拟器 | DevEco Emulator 仅有手机/平板/PC 镜像，无手表镜像；但 SDK 自带 **Lite Wearable 预览器引擎 `Simulator.exe`**，已由 DevEco Previewer 启动运行 |
| Lite 预览器 | **已运行**：DevEco 仿真器工具窗口，`liteWearable (medium)`，圆形 454×454（`Simulator.exe` 进程跨进程运行，非仅网页静态预览） |
| 预览器定位 mock | 配置文件 `.idea/previewer/liteWearable/liteWearableSettingConfig_rd.json`，经纬度 `39.914417` / `116.396470`；Simulator 启动日志确认 `Set location run finished, latitude: 39.914417,longitude: 116.396470` |
| 自动化方式 | ① hvigor 命令行构建；② Node.js v22 逻辑仿真测试（mock `@system.geolocation` / `@system.storage`，storage mock 强制 128 字节上限）；③ CSS 静态几何检查；④ DevEco 预览器 GUI 自动化（鼠标点击、截图、落盘 KV 文件核对） |
| 签名 | 未配置 `signingConfigs`，产物为 `entry-default-unsigned.hap` |

> **重要声明**：「预览器通过」指在 DevEco Lite Wearable 预览器（`Simulator.exe`）中通过真实页面渲染与 mock API 跑通流程，**不等于 GT 4 真机验证通过**。真机 GNSS、系统授权弹窗、真实定位开关/存储异常均未在硬件上测试。

## 2. 构建结果

命令（PowerShell，完整日志 `docs/build.log`）：

```powershell
$env:JAVA_HOME = 'C:\Program Files\Huawei\DevEco Studio\jbr'
$env:DEVECO_SDK_HOME = 'C:\Program Files\Huawei\DevEco Studio\sdk'
Set-Location C:\Users\runner\DevEcoStudioProjects\WAYPOINT
& 'C:\Program Files\Huawei\DevEco Studio\tools\hvigor\bin\hvigorw.bat' `
  --mode module -p product=default -p module=entry@default -p buildMode=debug `
  clean assembleHap --no-daemon
```

结果：

- `BUILD SUCCESSFUL in 11 s 318 ms`，`27 tasks in total: 26 executed, 1 up-to-date`
- 关键任务：`LegacyMergeProfile`、`LegacyCompileLiteJS`（HML/CSS/JS 编译打包）、`LegacyGenerateLiteCode`、`LegacyPackageHap` 均成功
- 警告（非错误）：`Will skip sign 'bin'. No signingConfigs profile is configured in current project.`、`Will skip sign 'hos_hap'...`
- 产物：`entry/build/default/outputs/default/entry-default-unsigned.hap`（`119254` 字节，约 116.5 KB；zip 内含 `entry-default-unsigned.bin`）
- 合并配置：`entry/build/default/intermediates/merge_profile/default/config.json`
  - `deviceType: ["liteWearable"]`，`srcLanguage: "js"`，`mainAbility: ".MainAbility"`
  - `reqPermissions: [{"name":"ohos.permission.LOCATION"}]`
  - `apiVersion.compatible = 40000010`，`apiVersion.target = 40000010`（`4.0.0(10)` 的 hvigor 编码，核对见 `docs/API_VERIFICATION.md` 第 6 节）

## 3. 逻辑仿真测试结果

命令与日志：

```powershell
Set-Location C:\Users\runner\DevEcoStudioProjects\WAYPOINT
node --import ./tests/register.mjs tests/run-tests.mjs
# 日志：docs/test-simulation.log（UTF-8）
```

结果：`TOTAL: 39, PASSED: 39, FAILED: 0`

- 单元测试 20 项（`UT-01` ~ `UT-20`）：格式化、记录模型、定位适配、存储适配；新增 `UT-20` 验证 128 UTF-8 字节上限拦截、典型/高精度坐标紧凑编码精确 roundtrip、超长 meta 触发 `VALUE_TOO_LARGE`、旧 JSON 格式向后兼容
- 页面状态机与场景测试 14 项（`TC-01` ~ `TC-11`，含 `TC-02b`、`TC-08b`、`TC-09b` 细化用例）；`TC-11` 新增卡片显式高度与卡片内容总高 ≤ 卡片高度断言
- 异常/生命周期测试 5 项（`TC-ERR-01` ~ `TC-ERR-05`）：损坏 meta、最近记录损坏、读取失败、无效坐标、页面销毁后迟到回调

被测代码为 `entry/src/main/js/MainAbility/` 下的**实际业务源码**（通过 `tests/loader.mjs` 以 ESM 直接加载），仅将设备侧 `@system.geolocation`、`@system.storage` 替换为测试替身（其中 storage 替身模拟了真实预览器的 128 字节 value 上限，返回 `fail('Invalid parameter', 202)`），并按 Lite 页面数据绑定方式模拟 `this.<field>` 实例属性。

## 4. TC-01 ~ TC-12 逐项结果

| 编号 | 测试场景 | 测试方式 | 结果 | 证据 / 说明 |
| --- | --- | --- | --- | --- |
| TC-01 | 首次启动 | Node 逻辑仿真 + DevEco 预览器实测 | **通过（预览器 + 逻辑仿真）** | 逻辑仿真 `TC-01` 通过；预览器干净启动显示「准备就绪 / 最近记录 暂无记录 点击下方按钮记录 / 累计 0 条记录」与蓝色「记录当前位置」按钮，截图 `docs/screenshots/previewer-01-first-launch.png` |
| TC-02 | 首次授权 | Node 逻辑仿真 + 预览器点击链路 | **部分通过（预览器链路通过，真机授权弹窗未测）** | 逻辑仿真 `TC-02`、`TC-02b` 通过；预览器点击「记录当前位置」→ 绿色「已记录当前位置」、显示 `39.9144° N` / `116.3965° E` 与时间、「累计 1 条记录」、按钮恢复；`wp_rec_1`（60B）与 `wp_meta_v1`（50B）落盘。预览器未弹系统授权框，真机授权交互与 GNSS 未验证 |
| TC-03 | 拒绝授权 | Node 逻辑仿真 | **通过（逻辑仿真），真机未验证** | `TC-03`：模拟 `fail(data, 601)` / `602` → 权限拒绝文案、按钮恢复、计数 0、无写入；预览器无法注入系统权限拒绝，真机未验证 |
| TC-04 | 定位服务关闭后点击 | Node 逻辑仿真 + 预览器无效坐标保护实测 | **部分通过（逻辑仿真 + 无效坐标实测）** | `TC-04`（800/802/500）逻辑仿真通过；预览器调试中 mock 坐标为 `(0,0)` 时实测触发「定位结果无效，请重试」且未写入；「关闭系统定位开关」的真实错误码未在真机验证（见 `docs/ISSUES.md` ISSUE-005） |
| TC-05 | 室外定位 | 预览器 mock + Node 逻辑仿真；真机未测 | **未测（室外真机 GNSS）** | 预览器 mock 坐标 `39.914417, 116.39647` 正确入库与显示（`TC-05` 逻辑仿真亦通过），但室外真实卫星定位完全未验证 |
| TC-06 | 重复记录 | Node 逻辑仿真 + 预览器实测 | **通过（逻辑仿真 + 预览器计数）** | `TC-06` 验证两次不同坐标 → 计数 2、最近记录为第 2 条、ID 唯一；预览器实测第二次打卡 → 「累计 2 条记录」、时间更新，`wp_rec_2`（60B）落盘且与 `wp_rec_1` 时间戳不同（两次使用同一 mock 坐标） |
| TC-07 | 重启恢复 | Node 逻辑仿真 + 预览器跨进程冷重启实测 | **通过（逻辑仿真 + 预览器）** | `TC-07` 逻辑仿真通过；预览器中停止 Simulator 并重新冷启动后，页面恢复「累计 1 条记录」及最近坐标 `39.9144° N` / `116.3965° E` / `12-29 19:28`，截图 `docs/screenshots/previewer-04-restart-restore.png`；真机重启未验证 |
| TC-08 | 存储异常 | Node 逻辑仿真 + 预览器真实缺陷修复验证 | **通过（逻辑仿真），真机容量未测** | `TC-08`、`UT-16`~`UT-20` 通过。预览器调试中实际捕获并修复了「value 超 128 字节报 202」的真实存储失败，修复后连续写入成功且 meta/计数一致；真机存储满未验证 |
| TC-09 | 快速连点 | Node 逻辑仿真 | **通过（逻辑仿真）** | `TC-09`、`TC-09b`：定位中/保存中连点只发起 1 次请求；预览器为手动点击未做高频触摸注入，真机触摸频率未验证 |
| TC-10 | 坐标方向 | Node 逻辑仿真 | **通过（逻辑仿真）** | `UT-01`、`TC-10`：N/S/E/W 与 0 边界、非法值 `—` 均通过；预览器实测 N/E 方向显示正确 |
| TC-11 | 圆屏布局 | 静态几何检查 + 预览器 454×454 圆屏目视 | **通过（静态 + 预览器 454 圆屏），真机 466 未测** | `TC-11` 通过（含卡片显式高度与内容高度断言）；预览器圆屏截图目视无切边、无重叠、无截断（特写 `previewer-05-dial-closeup.png`）。GT 4 若为 466×466 或存在字体缩放仍未真机确认 |
| TC-12 | iPhone 配对 | 无 | **未测** | 无 iPhone 与 GT 4 设备；iPhone 上运动健康是否可安装 HAP、第三方应用运行限制、Wear Engine iOS 通道均**未验证** |

## 5. 第一阶段通过条件对照

| # | 交接文档通过条件 | 现状 | 判定 |
| --- | --- | --- | --- |
| 1 | 工程能以目标 Lite Wearable 配置成功构建 | hvigor 构建成功，合并配置 `liteWearable` / `4.0.0(10)` 编码 | **满足** |
| 2 | 应用能在 GT 4 真机运行；无法安装必须标「仿真器通过、真机未验证」 | DevEco Lite Wearable 预览器/仿真器核心流程通过；GT 4 真机未安装未验证 | **仿真器（预览器）通过，真机未验证** |
| 3 | 用户主动点击后能获取一次真实位置 | 代码仅单次调用 `getLocation`；预览器点击能拿到 mock 坐标并保存；真实 GNSS 位置未获取 | **预览器 mock 通过，真机 GNSS 未验证** |
| 4 | 每条成功记录都能持久化 | 预览器实际落盘 KV 文件并核对内容/字节数，两次打卡均成功 | **预览器通过，真机未验证** |
| 5 | 应用重启后能恢复数据 | 预览器停止并冷启动 Simulator 后恢复计数与最近记录 | **预览器通过，真机未验证** |
| 6 | 权限拒绝、定位失败、存储失败都有明确反馈 | 逻辑仿真全部通过；预览器实测了无效坐标与存储写入失败（修复前 202）的明确报错，均恢复按钮 | **逻辑层满足，预览器部分实测，真机未验证** |
| 7 | 不存在未经用户操作的持续定位 | 代码未使用 `subscribe`，仅 `onRecordTap` 触发单次 `getLocation`（静态审查 + 逻辑仿真） | **代码层满足** |

## 6. 未完成测试与后续验证步骤

1. **真机安装**：配置签名/调试 Profile，按 `README.md` 将签名 HAP 装到 GT 4，记录手表型号（41/46mm）、固件版本、手机型号与系统版本。
2. **真机定位与存储**：按 TC-02 / TC-04 / TC-05 / TC-06 / TC-07 / TC-08 实测并保存日志（注意隐私，不记录真实家庭住址或长期轨迹）；核对真机 `time` 单位、`accuracy`、`altitude`、`getSupportedCoordTypes()` 实际返回值及存储总容量上限。
3. **真机错误码核验**：分别测试拒绝权限、关闭系统定位开关、室内无信号超时，记录实际 `code` 与 `fail` 文案。
4. **真机圆屏核对**：确认 GT 4 实际分辨率（454 还是 466）与字体缩放下的圆屏裁切和文案完整性。
5. **iPhone 链路**：按 TC-12 单独验证 iOS 运动健康安装限制与通信能力，不预设可行。
