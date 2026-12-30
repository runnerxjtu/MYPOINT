# API 核验记录 — WAYPOINT 0.1（GT 4 / Lite Wearable / API 10）

核验时间：2026-12-29
核验环境：DevEco Studio 26.0.1.450；HarmonyOS SDK `default 26.0.1.130`；hvigor 6.26.22；Windows
核验方式：本地 SDK 声明文件（`.d.ts`）/ 官方模板 / 构建产物实测 + 华为开发者联盟官网与公开资料检索
核验限制：**未能连接 GT 4 真机，也未能直连抓取需 JS 渲染的华为文档页面全文**；
本记录区分「已由本地 SDK / 构建 / 官方检索证实」与「未验证 / 需真机确认」。

## 1. 设备与工程模板

| 核验项 | 结论 | 依据 / 状态 |
| --- | --- | --- |
| 设备类型 | HUAWEI WATCH GT 4 属于 Lite Wearable，只能使用 JS + HML + CSS（FA 模型），不能用 ArkTS/Stage | 华为开发者问答/论坛检索片段；官方模板与 hvigor 对 `liteWearable` 的约束一致；真机未验证 |
| GT 4 API 版本 | API 10（HarmonyOS 4.0.0(10)） | 华为 FAQ 检索片段：GT2 API5、GT2 Pro/GT3 API6、GT4 API10、GT5 API12；真机固件版本未实测 |
| DevEco 模板 | 存在 `Lite Empty Ability` 模板，支持 `liteWearable` + `faMode` + JS，SDK 范围 4.0.0(10) ~ 26.0.1；模板尺寸参数 `liteWidth/liteHeight = 454` | 本地模板目录 `C:\Program Files\Huawei\DevEco Studio\plugins\openharmony\lib\templates\ability\Lite Empty Ability`、`templates\project\New Project`、`templates\module\New Module` |
| 工程结构 | 根 `hvigorfile.ts` 用 `legacyAppTasks`，模块用 `legacyHapTasks`；`entry/build-profile.json5` 的 `apiType = faMode`；入口配置为 `entry/src/main/config.json`（不是 `module.json5`）；源码位于 `entry/src/main/js/MainAbility/` | 已按此改造并构建通过 |
| Lite 页面语言限制 | hvigor 错误 00303052：API 9+ 的 liteWearable 只允许 JS，`src/main` 下不能有 `ets` 目录；hvigor 错误 00308018：Lite HML 的 `class` 属性不支持数据绑定 | 实际构建日志（见 `docs/ISSUES.md` 已解决问题） |
| 屏幕尺寸 | 设计基准采用官方模板的 454×454；GT 4 实际物理分辨率按交接文档提示可能为 466×466，未在真机确认 | 454×454 圆屏已在预览器实测与目视通过（截图见 `docs/RUN_SCREENSHOTS.md`）；真机 466 未验证 |
| ACELite 容器高度 | Lite 渲染下未显式设 `height` 且带垂直 padding 的 `div` 会高度塌缩，子 `<text>` 不渲染 | 预览器实测确认；`.card` 已固定 `height: 134px` 并去垂直 padding，由 `TC-11` 断言卡片高度预算 |

## 2. 定位 API（`@system.geolocation`）

官方文档入口（华为开发者联盟）：

- API 参考（JS，Lite Wearable 保留）：<https://developer.huawei.com/consumer/cn/doc/harmonyos-references/js-apis-system-location-V13>
- 文档中心能力页：<https://developer.huawei.com/consumer/cn/doc/doccenter-capabilities/api/js-apis-system-location>

本地 SDK 声明：`C:\Program Files\Huawei\DevEco Studio\sdk\default\openharmony\js\api\@system.geolocation.d.ts`

| 核验项 | 结论 | 状态 |
| --- | --- | --- |
| 导入路径 | `import geolocation from '@system.geolocation';` | 本地 `.d.ts` + 构建通过 |
| 支持情况 | 全部接口标 `@syscap SystemCapability.Location.Location.Lite`、`@famodelonly`、`@since 3`、`@deprecated since 9`、**`@reserved ["liteWearable"]`**；官方文档说明 Lite Wearable 长期维护 | 本地 `.d.ts` + 官方检索片段 |
| 单次定位方法 | `getLocation(options?: GetLocationOption): void` | 本地 `.d.ts`；不使用 `subscribe()`（不做持续定位） |
| 坐标系查询 | `getSupportedCoordTypes(): Array<string>`，示例 `['wgs84']`；`coordType` 缺省 `wgs84` | 本地 `.d.ts`：`The default type is wgs84` |
| 参数 | `GetLocationOption { timeout?: number; coordType?: string; success?(data): void; fail?(data: string, code: number): void; complete?(): void }`；`timeout` 单位 ms，Lite Wearable 默认 180000；`coordType` 缺省 wgs84 | 本地 `.d.ts`；本实现显式传 `timeout: 60000` 并在 `getSupportedCoordTypes()` 含 wgs84 时传 `coordType: 'wgs84'` |
| 权限 | 模块权限 `ohos.permission.LOCATION`；`config.json` 的 `module.reqPermissions` 声明（合并产物已确认存在） | 本地 `.d.ts` + 构建产物 |
| 运行时授权 | 未在 Lite Wearable 官方资料中确认独立的运行时申请 API 用法；按官方示例声明权限后直接调用 `getLocation`，由系统处理授权；用户拒绝时回调 `fail(data, code)`，`code = 601` | 官方示例片段 + 本实现处理 601；**真机授权弹窗行为未验证** |
| 返回字段 | `GeolocationResponse { longitude: number; latitude: number; altitude: number; accuracy: number; time: number }` | 本地 `.d.ts` |
| `accuracy` 语义 | Lite Wearable 上 `accuracy` 字段无效时返回默认值 0；0 不能当精度 → 存 `null` | 官方文档说明（前期检索）；本实现在 `accuracy <= 0` 或非数字时写 `null`；真机返回值未采样 |
| `altitude` 语义 | 文档未说明无效值；本实现将 `0` 或非数字视为无效写 `null`（避免把默认 0 当有效海拔） | 实现约定；真机返回值未采样；海平面真实 0 海拔会被记为 null（见已知限制） |
| `time` 单位 | **官方 `.d.ts` 与检索到的文档均未声明单位**；预览器 mock 实测返回**秒级**整数（如 `1798543693`） | 实现按数值自适应：`< 1e11` 视为秒 ×1000，落在合理区间才采用，否则回退设备时钟；`timestamp_raw` 保留原值（预览器落盘已验证 `1798543693`），`time_source` 记录来源（预览器为 `api_time`）；**真机单位未验证** |
| 预览器 mock 字段 | 预览器 mock 实测返回 `latitude=39.914417, longitude=116.39647, accuracy=20, altitude=0, time=秒级` | 应用落盘紧凑记录实测为 `[2,39.914417,116.39647,1798543693000,1798543693,20,null,1,1]`，`altitude_m=null` 符合预期 |
| 坐标系（WGS-84） | `coordType` 默认 `wgs84`。`getSupportedCoordTypes()` 返回非空且含 `wgs84`，或查询为空/抛异常时，按默认 `wgs84` 请求并记录 `WGS84`；返回非空且明确不含 `wgs84` 时仍按默认 `wgs84` 请求，但记录 `coordinate_system = UNKNOWN`（不伪造 WGS84） | 实现策略；真机 `getSupportedCoordTypes()` 返回值未采样 |

### 错误码核验

| 错误码 | 官方含义 | 本实现映射 | 状态 |
| --- | --- | --- | --- |
| 601 | 获取定位权限失败（用户拒绝） | `PERMISSION_DENIED` →「位置权限被拒绝，请开启权限后重试」 | 官方文档检索确认 |
| 602 | 权限未声明 | `PERMISSION_DENIED` →「应用未声明位置权限，请重新安装」 | 官方文档检索确认 |
| 800 | 定位超时（网络不佳或 GNSS 不可用） | `LOCATION_FAILED` →「定位超时，请到开阔处重试」 | 官方文档检索确认 |
| 802 | 上一次调用未返回前再次调用 `getLocation` | `LOCATION_FAILED` →「上一次定位未结束，请稍后重试」 | 官方文档检索确认 |
| 801（仅见于第三方镜像旧文档，含义「系统位置开关未打开」） | 未在当前可获取的官方页面全文 / 本地 `.d.ts` 中直接核实 | **不单独断言**；作为未知码显示「定位失败（错误码 801）」 | 未确认，见 `docs/ISSUES.md` ISSUE-005 |

> 说明：本地 `.d.ts` 仅声明 `fail?: (data: string, code: number) => void`，未列出错误码表；
> 601/602/800/802 来自前期官方 API 参考页面检索结果。由于官网页面需 JS 渲染，本次 WebFetch 无法抓取全文复核。
> 代码不对未知错误码编造含义，统一回退为「定位失败（错误码 X）」。

## 3. 存储 API（`@system.storage`）

官方文档入口：

- `@system.storage`：<https://developer.huawei.com/consumer/cn/doc/harmonyos-references/js-apis-system-storage>

本地 SDK 声明：`C:\Program Files\Huawei\DevEco Studio\sdk\default\openharmony\js\api\@system.storage.d.ts`

| 核验项 | 结论 | 状态 |
| --- | --- | --- |
| 导入路径 | `import storage from '@system.storage';` | 本地 `.d.ts` + 构建通过 |
| 支持情况 | `Storage` 默认导出标 `@syscap SystemCapability.DistributedDataManager.Preferences.Core.Lite`、`@FAModelOnly`、`@since 3`、`@deprecated since 6`、**`@reserved ["liteWearable"]`**；官方 API 页标注支持 Wearable / Lite Wearable（`set` 等） | 本地 `.d.ts` + 官方检索片段 |
| 读写签名 | `static get(options: GetStorageOptions): void`；`static set(options: SetStorageOptions): void`；`clear` / `delete` 同理 | 本地 `.d.ts` |
| 回调 | `get`：`success?(data: string)`、`fail?(data: string, code: number)`、`complete?()`，`default?: string`（key 不存在时返回，缺省空串）；`set`：`success?()`、`fail?(data, code)`、`complete?()` | 本地 `.d.ts` |
| key 限制 | 最长 **32 字符**，不能含 `\" / * + , : ; < = > ? [ ] \ \x7F` 等特殊字符 | 本地 `.d.ts` 注释 `GetStorageOptions.key`；本实现 key 为 `wp_meta_v1`、`wp_rec_<n>`，测试 UT-14 校验 |
| value 类型 | `string` | `.d.ts` `SetStorageOptions.value` |
| **单值容量上限** | **实测最大 128 UTF-8 字节**：128 字节 ASCII 成功，129 字节 ASCII 失败（`fail` 回调 `data='Invalid parameter'`，`code=202`）；43 个汉字（129 UTF-8 字节）同样报 `202` | **DevEco liteWearable 预览器 `Simulator.exe` 实测确认**（`.d.ts` 未写数值）；本实现用紧凑数组编码（典型 60–95B）并做 128B 防御检查，`UT-20` 与 storage mock 同步强制该限制 |
| 总容量限制 | 本地 `.d.ts` 与检索片段未给出 Lite KV 的**总容量**具体数值 | **未确认**；上限 500 条，写入失败会显式报错不静默成功（`SAVE_FAILED`） |
| 预览器落盘位置 | `<Simulator 进程 CWD>\file_system\app\ace\data\<appName -n 参数>\kvstore\<key>`，每个 value 为同名纯文本文件 | 预览器实测核对（`bin` 目录只读导致无法建库时 `get/set` 均报 `code=200 System error`；授权 `bin\file_system` 可写后恢复，见 `docs/ISSUES.md` RESOLVED-007） |
| 持久化语义 | 应用重启后 `storage.get` 可读到之前 `set` 的值 | 逻辑仿真通过；**预览器跨进程冷重启 Simulator 实测恢复通过**（截图 `previewer-04-restart-restore.png`）；**真机重启持久化未验证** |

## 4. 生命周期

| 核验项 | 结论 | 状态 |
| --- | --- | --- |
| 页面初始化 | `index.js` 使用 `onInit()` 初始化状态并调用 `loadState()` 读取持久化数据 | 已实现并通过逻辑仿真与预览器运行（含重启恢复） |
| 页面销毁 | `onDestroy()` 置 `destroyed = true` 并递增 `requestSeq`，忽略迟到的定位/存储回调，避免销毁后写入 | 已实现并通过 TC-ERR-05 逻辑仿真；预览器热重载/冷重启均正常退出重载 |
| 应用生命周期 | `app.js` 导出 `onCreate()` / `onDestroy()` 并打印日志 | 构建通过并在预览器加载运行；预览器日志管道会过滤前端自定义 `console` 日志（`isContainsUserDefinedLogs`），真机日志未采集 |
| 定位生命周期 | 仅单次 `getLocation`，未调用 `subscribe`，无后台持续定位；页面无取消 API，用过期序号丢弃迟到回调 | 已实现；真实系统行为未验证 |

## 5. 安装调试与 iOS 限制

| 核验项 | 结论 | 状态 |
| --- | --- | --- |
| HAP 签名 | 需在 `build-profile.json5` 配置 `signingConfigs`；当前工程未配置，构建跳过签名产出 unsigned HAP | 构建日志 WARN 证实 |
| GT 4 安装方式 | GT 不能通过 HDC 直连 DevEco；需华为手机 + 华为运动健康配对 + 「应用调测助手」从手机 `/sdcard/haps/` 安装 HAP，且 HAP 需签名并打包目标设备调试 Profile | 官方 FAQ 检索：<https://developer.huawei.com/consumer/cn/doc/doccenter-tools-faq/app-debugging-faq-0005>；本机未实测 |
| 本机设备检测 | `hdc list targets` 返回 `[Empty]`；DevEco 设备管理器仅有手机/平板/PC/Book 模拟器，无手表模拟器 | 本机探测记录；见 `docs/ISSUES.md` ISSUE-001 |
| 预览器 | `Simulator.exe` 由 DevEco Previewer 启动并通过 WebSocket（`-lws` 端口）与前端交互；本次已启动并跑通 mock 定位打卡、落盘与冷重启恢复 | 预览器实测记录与截图见 `docs/RUN_SCREENSHOTS.md`；Location mock 配置文件 `.idea/previewer/liteWearable/liteWearableSettingConfig_rd.json` 的经纬度须为字符串（数值型会导致启动 `IsSetArgValid Invalid number of arguments!`） |
| iPhone 配对/安装 | iOS 版运动健康是否允许安装开发 HAP、Wear Engine iOS SDK 是否支持目标数据通道、GT 4+iPhone 下第三方应用运行限制均**未验证**；第一阶段不依赖 iPhone | 未测（TC-12 未测） |

## 6. 构建产物 apiVersion 核验

- 输入：`build-profile.json5` 中 `compatibleSdkVersion = targetSdkVersion = "4.0.0(10)"`。
- hvigor（`hvigor-ohos-plugin/src/sdk/sdk-util.js` 的 `apiTransform`）对 API > 9 的 HarmonyOS 版本编码规则：
  将 `api` 版本段（`4.0.0` → `04`+`00`+`00`）与 API 号（`10` → `010`）拼接为 `0400000010`，去掉前导零 → **`40000010`**。
- 实际合并结果（`entry/build/default/intermediates/merge_profile/default/config.json`）：
  ```json
  "apiVersion": {
    "compileSdkVersion": "26.0.1.130",
    "compileSdkType": "HarmonyOS",
    "compatible": 40000010,
    "compatibleMinorAPIVersion": 0,
    "compatiblePatchAPIVersion": 0,
    "releaseType": "Release",
    "target": 40000010,
    "targetMinorAPIVersion": 0,
    "targetPatchAPIVersion": 0
  }
  ```
- 结论：`40000010` 是 `4.0.0(10)` 在当前 hvigor 下的标准编码（表示 HarmonyOS 4.0.0 / API 10），不是写成整数 `10`。
  这是官方工具链行为，但是否被 GT 4 真机安装器接受**只能通过真机安装验证**（见 `docs/ISSUES.md` ISSUE-004）。
