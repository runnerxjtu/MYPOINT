# WAYPOINT 0.2 Web 前端与手表存储兼容测试报告

测试日期：2026-12-29
测试主机：Windows 22H2（x64），DevEco Studio 26.0.1.450

## 1. 测试环境（真实本机版本）

| 项目 | 版本 / 配置 |
| --- | --- |
| Node.js | `v22.23.2` |
| npm | `9.8.1` |
| 浏览器 | 本机 Google Chrome `159.0.8154.113`（`C:\Program Files (x86)\Google\Chrome\Application\chrome.exe`） |
| Playwright | `@playwright/test`（运行日志显示 Chromium headless + SwiftShader 软件 WebGL） |
| 地图底图 | OpenFreeMap `liberty` 样式（`https://tiles.openfreemap.org/styles/liberty`），无需 token |

## 2. 真实执行命令与结果汇总

### 2.1 Web 生产构建与类型检查

命令（工作目录 `web/`）：

```powershell
npm run build   # 等价于 tsc --noEmit && vite build
```

结果：**通过**（退出码 0，无类型错误、无构建警告）。产物拆分：

```text
dist/index.html                       0.77 kB │ gzip:   0.48 kB
dist/assets/index-DfSbrHWe.css       88.58 kB │ gzip:  14.31 kB
dist/assets/index-CAlHArQs.js        56.57 kB │ gzip:  18.78 kB
dist/assets/react-BRnhmgIC.js       141.63 kB │ gzip:  45.44 kB
dist/assets/maplibre-QZoFxtAE.js  1,059.10 kB │ gzip: 286.20 kB
✓ built in 3.02s
```

> `maplibre` vendor chunk 为 MapLibre GL 库本体大小（gzip 约 286 KB），已在 `vite.config.ts` 单独拆包并设置 `chunkSizeWarningLimit: 1200` 消除阈值误报。

### 2.2 Web Vitest 单元测试

命令（工作目录 `web/`）：

```powershell
npx vitest run
```

结果：**27 passed / 0 failed（2 个测试文件）**，原始日志 `docs/web-vitest.log`。

覆盖范围：
- `src/data/data.test.ts`（24 项）：
  - schema 校验（正常记录与附加字段保留、空/缺失 id、非数字坐标、越界经纬度、`(0,0)` 拒绝与单轴 0 允许、非法日期与错误 `record_type`、`UNKNOWN` 坐标系与拒绝 `GCJ-02` 标签、null 精度/海拔/原始时间、非对象行拒绝）；
  - 导入格式与限制（格式 A 数组与格式 B `waypoint-export` 包含 `metadata.id_origins`；坏 JSON / 空文件 / 未知 format / version=2 报错；超 5 MB 文件与超 50,000 条数组拒绝；空数组与全无效数组完整报告）；
  - 去重与冲突（同文件重复 id 与对已有数据去重；冲突保留现有记录且不覆盖原始经纬度）；
  - Demo 数据约束（30–50 条、跨多城市多日期、全部明确标记 Demo 且通过 schema 校验）；
  - 浏览器存储封装（读写恢复、与 Demo 隔离、仅清空导入数据、Quota/写入失败显式返回错误不静默）；
  - 日期筛选、倒序与统计（First/Latest 真实计算、不猜城市、本地日期闭区间、非法区间标记）；
  - 坐标层（WGS84 在 WGS84 底图上恒等显示且不修改记录对象；UNKNOWN 不标为 WGS84 也不套 GCJ-02；GCJ-02 偏移仅在中国大陆包围盒内）。
- `src/map/fit-view.test.ts`（3 项）：最小经度圆弧视野计算（空数组、单点、跨太平洋 Demo 不被线性中点拉到非洲、纯 ±180° 反经线点集正确居中）。

### 2.3 Playwright 真实浏览器端到端测试（13 / 13 通过）

命令（工作目录 `web/`）：

```powershell
npx playwright test
```

最终结果：**13 passed / 0 failed（32.8s）**，原始日志 `docs/web-playwright.log`（UTF-8）。

| 编号 | 场景 | 结果 |
| --- | --- | --- |
| UI-01 | 首次打开默认 Demo：36 条统计/时间线/地图点位一致，`DEMO` 横幅与徽标齐全，底图图层加载，地图容器高度 ≤ 900（不被时间线拉伸），无页面未捕获异常 | 通过 (4.9s) |
| UI-02 | 切到导入数据模式：空态引导、统计为 0、First/Latest 为 `—`、地图无虚构点位 | 通过 (1.3s) |
| UI-03 | 导入数组格式与 `waypoint-export` v1 导出包：预览未提交前不改数据；确认后一次性更新三栏；null 精度显示「暂无数据」；附加字段保留；UNKNOWN 警告；`legacy_generated` 显示「兼容生成 ID」 | 通过 (2.9s) |
| UI-04 | 坏 JSON（「JSON 语法错误」）、`version: 2`（version 提示，经粘贴框输入）、空文件（「文件为空」）均明确报错且不写入数据，Escape 可关闭弹窗 | 通过 (1.9s) |
| UI-05 | 全部 4 条无效记录逐条给出原因（`(0, 0)`、纬度超范围、`id 缺失` 等），确认后 0 条入库 | 通过 (1.7s) |
| UI-06 | 重复导入同一文件不累加（重复数 2、新增 0）；同 ID 冲突保留原经纬度并在报告明确提示 | 通过 (2.5s) |
| UI-07 | 刷新页面后导入数据与导入模式自动恢复；切换 Demo（36 条）与导入（2 条）互不污染 | 通过 (1.7s) |
| UI-08 | 日期过滤到单点后，通过真实鼠标坐标点击 MapLibre canvas 上的点位 marker，详情正确打开对应记录 | 通过 (2.9s) |
| UI-09 | 点击时间线记录联动地图定位（地图中心与目标经纬度距离 `< 0.05°`）并同步选中态；额外重复跑 5 次全部通过（无竞态） | 通过 (2.1s) |
| UI-10 | 日期范围筛选同步更新统计、时间线和地图点位，非法区间提示，「全部记录」一键恢复 36 条 | 通过 (1.3s) |
| UI-11 | 清空浏览器数据二次确认：取消保留、确认清空、刷新后仍为 0，Demo 仍为 36 | 通过 (2.9s) |
| UI-12 | route 拦截 `tiles.openfreemap.org` 模拟底图服务失败：降级到无底图示意视图、明确非真实底图提示、示意点可点击出详情、页面无未捕获异常 | 通过 (1.6s) |
| UI-13 | 手机窄屏 390×844 无横向溢出；手机端完成导入、地图/时间线/详情切换与查看；页脚不遮挡列表项（回归断言） | 通过 (2.3s) |

另执行稳定性复跑：

```powershell
npx playwright test -g UI-09 --repeat-each=5   # 5 passed (19.4s)
```

### 2.4 手表端 Node 逻辑仿真测试（47 / 47 通过）

命令（仓库根目录）：

```powershell
node --import ./tests/register.mjs tests/run-tests.mjs
```

结果：`TOTAL: 47, PASSED: 47, FAILED: 0`（完整 UTF-8 日志：`docs/test-simulation.log`）。
原有 39 项断言中涉及写入次数/key 数量的 5 处已按 v0.2 三次写入顺序更新，并新增 `UT-16b`、`UT-21` ~ `UT-27`：

- `UT-16b`：`wp_id_<n>` 写入失败时回调 `stage: 'id'` 错误且**不推进 `wp_meta_v1`**。
- `UT-21`：0 条返回空数组；异步 1 条；回调严格只触发 1 次。
- `UT-22`：混合来源 ID 解析优先级（`wp_id_` 键 `id_key` > 旧 JSON 自带 id `legacy_json` > 确定性兼容 ID `legacy_generated`），两次读取结果完全一致（`deepEqual`）。
- `UT-23`：异步 500 条全部返回且 ID 唯一；有 `wp_id_` 的记录用原 ID，无 `wp_id_` 的旧紧凑行用 `wp-legacy-<index>-<ms>`。
- `UT-24`：坏 JSON、越界纬度、缺失记录行、`wp_id_` 读取失败回退 legacy ID 等情况均收集进 `readWarnings` 且不中断后续行读取（断言精确 warning 类型集合）。
- `UT-25`：`wp_meta_v1` 损坏返回 `CORRUPT_META` 错误；meta 读取失败返回 `READ_FAIL`。
- `UT-26`：底层 storage mock 异常多次调用 success 时，对外回调仍只执行 1 次（防重入）。
- `UT-27`：`buildExportPackage` 输出 `format: 'waypoint-export', version: 1`，`metadata.id_origins` 与记录数量对应且不污染记录核心字段。
- 保留原有 `loadState()` 行为与页面状态机测试全部通过（`TC-01` ~ `TC-12`、`TC-ERR-*` 等）。

### 2.5 手表端 clean HAP 构建

命令（仓库根目录 PowerShell）：

```powershell
$env:JAVA_HOME = 'C:\Program Files\Huawei\DevEco Studio\jbr'
$env:DEVECO_SDK_HOME = 'C:\Program Files\Huawei\DevEco Studio\sdk'
$env:PATH = "$env:JAVA_HOME\bin;$env:PATH"
& 'C:\Program Files\Huawei\DevEco Studio\tools\hvigor\bin\hvigorw.bat' clean assembleHap --no-daemon
```

结果（完整 UTF-8 日志：`docs/build.log`）：

- `BUILD SUCCESSFUL in 11 s 442 ms`，`28 tasks in total: 27 executed, 1 up-to-date`
- 产物：`entry/build/default/outputs/default/entry-default-unsigned.hap`，**137081 字节**（约 133.9 KB）
- 签名状态：**未签名**（`Will skip sign 'hos_hap'. No signingConfigs profile is configured`），不能直接安装到未授权真机。

## 3. 浏览器测试中发现并修复的真实缺陷（闭环记录）

本轮 Playwright 与截图目视检查实际发现并修复了以下问题（非纸面推断，均由测试失败或截图暴露）：

1. **导入弹窗重开状态残留**：首次导入完成/报错后关闭再打开仍停留在旧报告页，找不到文件输入框。修复：`ImportPanel` 在关闭时重置 `stage / report / pendingSource / notice` 等瞬态状态。
2. **底图初始 `fitBounds` 晚到覆盖用户定位**：样式未就绪时排队的全量 fit 回调在 `focusRecord` 之后又执行，把相机拉回全景点。修复：引入 `pendingFitRecords`，`focusRecord` 优先并清空待执行 fit。
3. **CSS Grid 行高把时间线高度拉伸到地图容器（4340px）**：Grid 默认 `grid-template-rows: auto` 使地图容器高达 4340px，Mercator 世界尺寸被锁死为容器高度，导致地图中心纬度恒为 `0`、缩放锁死为 `3.08`，`focusRecord` 的 `easeTo` 无法移动纬度。修复：`.atlas-layout` 增加 `grid-template-rows: minmax(0, 1fr)` 与高度上限，时间线改为列内独立滚动；UI-01 增加地图高度回归断言。
4. **手机窄屏 `max-height` 未清除导致页脚遮挡内容**：桌面新增 `max-height: calc(100vh - 158px)` 在手机 `display: block` 下仍生效，使页脚叠在详情/时间线中段并拦截点击（目视截图 + 元素命中拦截双重证实）。修复：窄屏媒体查询显式 `max-height: none`；UI-13 增加页脚不重叠坐标断言。
5. **图层初始化依赖全量 `load` 事件导致点位迟迟不出现**：全量 `load` 需等所有瓦片/字体请求完成，弱网下延迟严重。修复：同时在 `style.load` 事件初始化图层（`setupLayers` 幂等），点位出现与定位速度显著提升（全套 E2E 从 56s 降至约 33s）。
6. **跨反经线 Demo 数据线性 `fitBounds` 长弧问题**：Demo 含旧金山（-122°）与悉尼（151°），线性 `minLng/maxLng` 包围盒跨 273° 把视野拉到亚欧非方向（中心经度 14.4°）、缩放仅 0.78，点位几乎不可见。修复：新增 `computeFitView`（最小经度圆弧 + Mercator 纬度跨度）并加 3 项单测。
7. **无底图示意散点重叠遮挡点击**：重写 `SchematicMap` 将投影距离 < 18px 的近邻合并为带数量标签的节点，消除 `<circle>` 相互拦截。
8. **降级横幅 `<strong>` 被 flex 当作独立子项推到右侧竖排**：将提示文字统一包入单个 `<span>`。

## 4. 未验证项（明确声明）

- **HUAWEI WATCH GT 4 真机**：未安装、未验证 `wp_id_` 持久化与 `loadAllRecords` 在真实手表 KV 上的表现；本次仅有 Node mock（模拟 128 字节/32 字符限制）与 DevEco Lite Wearable 打包构建证据。
- **iPhone**：未验证与手表的配对、安装、通信，也未做专门 Safari/iOS 真机浏览器测试。
- **手表 → Web 自动/实时同步**：未实现（无蓝牙、无局域网中继、无云同步、无后端）；当前链路是「手表本地 KV（具备导出封装能力）→ 本地 JSON 文件/导出包 → Web 导入」。手表端 UI 未新增「导出文件」页面（方案 Task 5/6 仅要求存储层批量读取与导出包封装能力）。
- **预览器内 0.2 新存储写入复测**：0.2 改动了 `record-store.js` 的写入顺序，本轮在 Node mock 中回归 47/47 通过，但未重新启动 DevEco 预览器点击打卡实测新三键写入（0.1 阶段预览器 39/39 时期的结果见 `docs/TEST_REPORT.md` 历史记录）。
- 生产依赖 `npm audit --omit=dev` 为 0 漏洞；开发态测试工具链 `vitest` / `tinypool` 存在 npm audit 报告的 3 个漏洞（仅本地测试使用，不随 `dist` 分发）。

截图清单见 `docs/WEB_RUN_SCREENSHOTS.md`。
