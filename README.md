# WAYPOINT — HUAWEI WATCH GT 4 GPS 单点打卡 + Web 探索地图

> **0.1（第一阶段）**：手表端 **单次 GPS 定位 + 本地持久化 + 圆屏单页界面**（Lite Wearable FA / JS + HML + CSS）。
> **0.2（第二阶段）**：新增独立 Web 前端子项目 `web/`（React + TypeScript + Vite + MapLibre GL JS），提供 Atlas 探索地图、时间线、记录详情、统计、本地 JSON 导入/持久化；手表存储层新增 `wp_id_` 持久化与 `loadAllRecords` 兼容扩展。
> 不包含连续轨迹、后台定位、POI、蓝牙/云实时同步、账号、iPhone 通信、分享、城市点亮。

## 当前交付状态（务必先读）

| 项目 | 状态 |
| --- | --- |
| Lite Wearable（FA / JS + HML + CSS）工程改造 | 完成 |
| HAP 构建 | **通过**（`BUILD SUCCESSFUL`，产物 `entry-default-unsigned.hap`，**未签名**） |
| Node 逻辑仿真测试（mock 设备 API，含 `wp_id_` / `loadAllRecords` / 导出包测试） | **47 / 47 通过**（`docs/test-simulation.log`） |
| Web 生产构建与 TypeScript `strict` 类型检查 | **通过**（`npm run build`，`web/dist/`） |
| Web Vitest 单元测试 | **27 / 27 通过**（`docs/web-vitest.log`） |
| Web Playwright 真实 Chrome UI 测试（桌面 1440×900 + 手机 390×844） | **13 / 13 通过**（Chrome `159.0.8154.113`，日志 `docs/web-playwright.log`，截图 `docs/screenshots/web/`） |
| DevEco Lite Wearable 预览器 / 仿真器运行（0.1 版本验证） | **已运行，核心流程通过**（首屏 READY、点击打卡保存、连续打卡累计、跨进程冷重启恢复、454 圆屏目视检查；定位来自预览器 mock；截图见 `docs/screenshots/`）。注：0.2 存储改动后未重新跑预览器打卡 |
| HUAWEI WATCH GT 4 真机安装与实测 | **未验证**（无 GT 4 真机连接与签名包） |
| iPhone 配对 / 安装 / 通信 / Safari 真机 | **未验证** |

因此本交付**不能宣布 MVP 真机完成或数据已自动同步**。准确结论是：
**手表 HAP 构建通过 + 手表 Node 仿真 47/47 通过 + Web 构建/单测 27/27/真实浏览器 13/13 通过；Web 当前通过本地 JSON 导入与 Demo 数据闭环，手表与 Web 之间无蓝牙/云端自动同步；GT 4 真机与 iPhone 均未验证。**

## 0.2 Web 子项目快速启动

```powershell
cd C:\Users\runner\DevEcoStudioProjects\WAYPOINT\web
npm install
npm run dev        # http://127.0.0.1:5173

# 校验与测试
npm test           # Vitest 单元测试（27 项）
npm run build      # tsc --noEmit + vite build
npm run test:e2e   # Playwright 真实 Chrome 测试（13 项，自动拉起 5173 开发服务器）
```

Web 详细说明见 [`web/README.md`](web/README.md)；测试报告与截图索引见 [`docs/WEB_TEST_REPORT.md`](docs/WEB_TEST_REPORT.md) 与 [`docs/WEB_RUN_SCREENSHOTS.md`](docs/WEB_RUN_SCREENSHOTS.md)。

## 0.2 手表存储格式变更与向后兼容

手表端 `record-store.js` 保持原有紧凑编码与 `wp_meta_v1` 不变，仅新增：

- 新记录写入顺序：`wp_rec_<n>`（紧凑数组，≤128 UTF-8 字节）→ `wp_id_<n>`（纯文本 `record.id`）→ `wp_meta_v1`。`wp_id_` 写入失败时不推进 meta count。
- `loadState()` 行为保持不变（供圆屏页面读取总数与最近一条记录）。
- 新增 `loadAllRecords(callback)`：按 `1..count` 逐行读取并防重复回调，返回 `{ records, count, readWarnings, idOrigins }`。ID 来源优先级：`wp_id_<n>`（`id_key`）> 旧 JSON 对象自带 `id`（`legacy_json`）> 确定性兼容 ID `wp-legacy-<index>-<ms>`（`legacy_generated`）。
  **0.1 旧紧凑记录未持久化原始随机 ID，无法找回**；`wp-legacy-...` 是稳定可复现的兼容 ID，不冒充原随机 ID；绝不对中间行沿用 `meta.last_id`。单行损坏/缺失/读取失败只记入 `readWarnings` 并继续后续行；重复 ID 自动加后缀并记录 warning。
- 新增 `buildExportPackage(readResult, exportedAtIso)`：封装 `format: 'waypoint-export', version: 1` 导出包，ID 来源放在 `metadata.id_origins`，不修改核心记录字段。

## 工程结构

```text
WAYPOINT/
├── build-profile.json5                   # target/compatible SDK: 4.0.0(10)
├── hvigorfile.ts                         # legacyAppTasks（FA 模型）
├── oh-package.json5                      # 无第三方依赖
├── entry/
│   ├── build-profile.json5               # apiType: faMode
│   ├── hvigorfile.ts                     # legacyHapTasks
│   └── src/main/
│       ├── config.json                   # liteWearable / LOCATION 权限 / JS Ability
│       ├── resources/base/element/string.json
│       ├── resources/base/media/icon.png
│       └── js/MainAbility/
│           ├── app.js                    # 应用生命周期日志
│           ├── services/location.js      # @system.geolocation 单次定位适配
│           ├── services/record-store.js  # @system.storage 分条持久化
│           ├── utils/record.js           # 记录模型、ID、时间与精度处理
│           ├── utils/format.js           # 坐标/时间格式化
│           └── pages/index/
│               ├── index.hml             # 圆屏页面（静态 class + if/elif/else）
│               ├── index.css             # 454×454 设计基准圆屏布局
│               └── index.js              # 状态机与交互
├── web/                                  # 0.2 新增：独立 Web 探索地图前端（React + TS + Vite + MapLibre）
│   ├── public/samples/demo-records.json  # waypoint-export v1 示例导出包（36 条 Demo）
│   ├── src/                              # data / services / map / components / app
│   ├── e2e/atlas.spec.ts                 # Playwright 真实浏览器测试
│   └── package.json
├── tests/                                # Node 逻辑仿真测试（不打包进 HAP）
├── docs/                                 # 核验记录 / 测试报告 / 限制 / 问题清单 / 日志 / Web 截图
└── README.md
```

## 环境与依赖

- DevEco Studio 26.0.1.450（Windows）
- HarmonyOS SDK：`default 26.0.1.130`（随 DevEco 安装，位于 `C:\Program Files\Huawei\DevEco Studio\sdk`）
- hvigor：6.26.22
- 构建目标：`compatibleSdkVersion` / `targetSdkVersion` = `4.0.0(10)`（GT 4 对应的 Lite Wearable API 10）
- 运行时依赖：无（仅使用 SDK 内置 `@system.geolocation`、`@system.storage`）
- Node.js 22+（仅用于运行 `tests/` 逻辑仿真测试，不参与 HAP 构建）

## 构建

PowerShell：

```powershell
$env:JAVA_HOME = 'C:\Program Files\Huawei\DevEco Studio\jbr'
$env:DEVECO_SDK_HOME = 'C:\Program Files\Huawei\DevEco Studio\sdk'
Set-Location C:\Users\runner\DevEcoStudioProjects\WAYPOINT
& 'C:\Program Files\Huawei\DevEco Studio\tools\hvigor\bin\hvigorw.bat' `
  --mode module -p product=default -p module=entry@default -p buildMode=debug `
  clean assembleHap --no-daemon
```

也可在 DevEco Studio 中打开工程后使用 Build 菜单构建 HAP。

实际构建结果（2026-12-29 0.2 clean 构建，日志见 `docs/build.log`）：

- `BUILD SUCCESSFUL in 11 s 442 ms`，28 tasks（27 executed, 1 up-to-date）
- 产物：`entry/build/default/outputs/default/entry-default-unsigned.hap`（`137081` 字节，约 133.9 KB）
- 合并后的配置：`entry/build/default/intermediates/merge_profile/default/config.json`
  - `module.deviceType = ["liteWearable"]`
  - `module.reqPermissions = [{"name": "ohos.permission.LOCATION"}]`
  - `app.apiVersion.compatible = 40000010`、`target = 40000010`（hvigor 对 `4.0.0(10)` 的编码，编码规则见 `docs/API_VERIFICATION.md`）
- 构建警告：未配置 `signingConfigs`，跳过签名（产物为 unsigned，不能直接安装到真机）

> 说明：Lite Wearable 的 `entry-default-unsigned.hap` 为 zip 容器，内部仅包含 `entry-default-unsigned.bin`；
> 这是本 SDK 的 Lite 打包格式，不是普通 Stage HAP 的 `ets/ + resources/` 结构。

## 安装与调试

### 1. DevEco Studio Lite Wearable 预览器（已在本机执行）

1. 用 DevEco Studio 26.0.1.450 打开本工程目录。
2. 启动 Previewer，选择 liteWearable 设备（圆屏 454×454，`liteWearable (medium)`）。
3. 本机已实测通过：首屏空态、点击「记录当前位置」保存 mock 坐标、第二次打卡累计 2 条、停止并冷启动 Simulator 后恢复计数与最近记录、圆屏安全区域目视检查；截图见 `docs/screenshots/`，说明见 `docs/RUN_SCREENSHOTS.md`。
4. 预览器定位来自 mock（本机 `.idea/previewer/liteWearable/liteWearableSettingConfig_rd.json` 中为字符串经纬度 `"39.914417"` / `"116.396470"`，启动日志确认 `Set location run finished`），不能替代真机 GNSS 验收。
5. **预览器本机环境注意**：Simulator 把 KV 存储写到自身 CWD（`<SDK>\previewer\liteWearable\bin\file_system\...`）。因 `bin` 默认位于 Program Files 下普通用户只读，会导致 `storage` 报 `200 System error`；本机已用管理员权限创建 `bin\file_system` 并授予 `BUILTIN\Users` 修改权限（详见 `docs/ISSUES.md` RESOLVED-007）。换机器运行需同样授权。

### 2. HUAWEI WATCH GT 4 真机（未验证）

GT 系列 Lite Wearable 手表不能通过 USB/HDC 直接连 DevEco Studio 调试，常见链路为：

1. 准备华为手机（HarmonyOS / EMUI，非 HarmonyOS NEXT 的兼容情况需自行核实）并安装「华为运动健康」。
2. 在 DevEco Studio 配置签名（华为账号登录，生成调试证书与调试 Profile，并在 Profile 中注册 GT 4 设备 UDID）。
3. 构建签名 HAP，拷贝到手机 `/sdcard/haps/`。
4. 手表与手机在运动健康中配对，使用「应用调测助手」安装 HAP 并启动。

参考（华为开发者联盟 FAQ）：<https://developer.huawei.com/consumer/cn/doc/doccenter-tools-faq/app-debugging-faq-0005>

> 以上链路未在本机验证；iPhone 上能否通过运动健康/其他方式安装第三方 HAP **未验证**。

### 3. 开发调试

- 真机无直连调试通道时，主要通过 `console.info/error` 日志、页面状态文案与本地持久化结果排查。
- 本机未配置签名，因此 `assembleHap` 只产出 unsigned 包。

## 逻辑仿真测试（非设备运行）

```powershell
Set-Location C:\Users\runner\DevEcoStudioProjects\WAYPOINT
node --import ./tests/register.mjs tests/run-tests.mjs
```

- `tests/loader.mjs` 将 `entry/src/main/js/MainAbility` 下的源码按 ESM 加载，并把 `@system.geolocation` / `@system.storage` 映射到 `tests/mocks/` 下的测试替身。
- 0.2 结果：`TOTAL: 47, PASSED: 47, FAILED: 0`（完整日志：`docs/test-simulation.log`）。
  新增覆盖：`wp_id_` 写入顺序与失败阻断 meta（`UT-16b`）、批量读取 0/1/500 条与异步回调唯一性（`UT-21`/`UT-23`）、混合旧数据 ID 来源与重复 ID 处理（`UT-22`）、坏行/缺失/读失败 warning 不中断（`UT-24`）、meta 损坏与读取失败（`UT-25`）、底层重复回调防护（`UT-26`）、导出包格式与 `metadata.id_origins`（`UT-27`）。
- storage mock 已模拟预览器实测的 **单值 128 UTF-8 字节上限**（超限返回 `fail('Invalid parameter', 202)`），避免单测漏检超容量写入。
- 覆盖：坐标/时间格式化、记录模型（WGS84、accuracy/altitude null 化、秒/毫秒/回退时间、ID 唯一）、
  定位适配（单次调用、回调防重入、601/602/800/802、异常、兜底超时）、存储（先写记录后写 meta、读写失败、损坏 JSON、
  500 上限、key 长度与字符限制、128 字节紧凑编码 roundtrip 与超限保护 `UT-20`）、页面状态机（READY→LOCATING→SAVING→SAVED、防连点、写入失败不增计数、
  重启恢复、圆屏静态几何与卡片高度预算 `TC-11`、销毁后忽略迟到回调）。

## 核心实现要点

- **定位**：`@system.geolocation.getLocation()` 单次调用，`timeout: 60000`，`coordType` 由 `getSupportedCoordTypes()` 确认；
  无 `wgs84` 或查询异常时按官方默认 `wgs84` 请求，但若明确返回不支持 `wgs84` 则将记录 `coordinate_system` 标为 `UNKNOWN`。
  不使用 `subscribe()`，不存在持续定位。
- **记录字段**：`id / device / record_type / latitude / longitude / coordinate_system / recorded_at / timestamp_raw / accuracy_m / altitude_m / source / time_source`。
  - `recorded_at` 为 ISO 8601 UTC；`timestamp_raw` 保留 API 原值；`time_source` 标记 `api_time` 或 `device_clock_fallback`。
  - `accuracy_m`：非正数或非数字（含 Lite Wearable 无效默认值 0）一律写 `null`。
  - `altitude_m`：0 或非数字写 `null`（避免把默认值当有效海拔）。
- **存储**：`wp_meta_v1` 保存 `{"v":1,"count":N,"last_id":"..."}`，每条记录独立 key `wp_rec_<index>`，0.2 起同时写入 `wp_id_<index>` 保存完整记录 ID；
  写入顺序为 `wp_rec_` → `wp_id_` → `wp_meta_v1`，全部成功才推进 meta 计数；key 均 ≤ 32 字符且仅含 `[A-Za-z0-9_]`。
  **受 Lite Wearable 单值 ≤128 UTF-8 字节实测限制**，value 采用紧凑数组编码（`encodeRecordValue`，约 60–95 字节，
  读取时由 `decodeRecordValue` 还原完整逻辑记录字段，兼容旧 JSON 对象格式），写入前做 128 字节防御检查。
  读取失败 / meta 损坏 / 最近记录损坏时禁止新的写入并在页面明确提示，不覆盖已有数据；上限 500 条。
- **状态机**：`READY → LOCATING → SAVING → SAVED`，失败分支 `PERMISSION_DENIED / LOCATION_FAILED / SAVE_FAILED / STORAGE_ERROR`；
  所有分支恢复按钮；`busy` 防止定位/保存期间重复点击。
- **HML 限制**：Lite HML 的 `class` 不支持数据绑定（构建错误 00308018），页面改用静态 class + `if/elif/else`
  条件分支（`toneReady / toneWarn / toneSuccess / toneError / buttonBusy`）。

## 文档索引

- `docs/API_VERIFICATION.md` — API 核验记录（官方链接、支持版本、权限、错误码、本地 SDK 依据）
- `docs/TEST_REPORT.md` — TC-01 ~ TC-12 逐项测试报告（通过/失败/未测）与构建证据
- `docs/KNOWN_LIMITATIONS.md` — 已知限制（含 iPhone 安装与通信验证状态）
- `docs/ISSUES.md` — 问题清单（未解决问题、复现步骤、日志；已解决问题记录）
- `docs/RUN_SCREENSHOTS.md` — 预览器运行截图（`docs/screenshots/previewer-*.png`）、圆屏目视结论与真机截图规范
- `docs/build.log`、`docs/test-simulation.log` — 手表构建（UTF-8）与逻辑仿真（UTF-8）原始日志
- `docs/WEB_TEST_REPORT.md` — 0.2 Web 与存储兼容测试报告（Vitest 27/27、Playwright 13/13、真实缺陷修复记录）
- `docs/WEB_RUN_SCREENSHOTS.md` — Web 运行截图索引（`docs/screenshots/web/web-01~11-*.png`）
- `docs/web-vitest.log`、`docs/web-playwright.log` — Web 单测与浏览器测试原始日志
- `web/README.md` — Web 子项目启动、导入格式、坐标系与降级说明
