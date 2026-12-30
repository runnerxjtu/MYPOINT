# WAYPOINT 0.2 Web 浏览器运行截图索引

以下 11 张截图均由 Playwright 在**本机真实 Google Chrome（`159.0.8154.113`）**中实际运行页面时截取，保存在 `docs/screenshots/web/`，对应测试用例位于 `web/e2e/atlas.spec.ts`。

> 注意：地图页面内嵌的 OpenFreeMap 矢量底图在截图时已加载；`web-07` 为测试中主动拦截底图域名后验证的无底图降级视图，并非真实地图底图。

## 桌面端（1440×900）

### 1. 首次打开默认 Demo 模式（`web-01-demo-atlas-desktop.png`，UI-01）

- 三栏布局：左侧统计 + 倒序时间线、中间 MapLibre 地图（墨绿聚合圆、陶土色 WGS84 点、琥珀色 UNKNOWN 点）、右侧详情与数据说明。
- 顶部常驻 `DEMO` 横幅，时间线每条均有 `DEMO` 徽标；统计总数 36，地图点位 36，UNKNOWN 1 条；底部保留 OpenFreeMap / OpenStreetMap 署名。
- 初始视野按最小经度圆弧适配跨太平洋点集，未被长弧拉偏。

![web-01](screenshots/web/web-01-demo-atlas-desktop.png)

### 2. 导入数据模式初始空态（`web-02-empty-imported-state.png`，UI-02）

- 切换到「导入数据」后数量为 0，地图显示「当前范围暂无打卡点」引导空态，无虚构默认位置；First / Latest 显示 `—`。

![web-02](screenshots/web/web-02-empty-imported-state.png)

### 3. JSON 导入预览校验报告（`web-03-import-preview-clean.png`，UI-03）

- 选择本地 JSON 文件后先展示预览报告（解析 3、有效 3、重复 0、无效 0、待新增 3）与口径公式，此时尚未写入数据。

![web-03](screenshots/web/web-03-import-preview-clean.png)

### 4. 导入后选中记录详情（`web-04-imported-selected-detail.png`，UI-03）

- 一次性更新后进入「导入数据」模式，地图 3 个点位、时间线 3 条、统计 3。
- 详情展示原始经纬度（含原始数值括号）、`coordinate_system` 徽标、`accuracy_m = null` 显示「暂无数据」、`altitude_m = 12 m`，以及保留的附加字段。

![web-04](screenshots/web/web-04-imported-selected-detail.png)

### 5. 坏 JSON 导入失败报告（`web-05-import-error-report.png`，UI-04）

- 语法错误的 JSON 文件显示「JSON 语法错误」明确原因，提示未写入任何记录，且不提供确认导入按钮。

![web-05](screenshots/web/web-05-import-error-report.png)

### 6. 重复与同 ID 冲突报告（`web-06-duplicate-and-conflict-report.png`，UI-06）

- 同 `id` 但内容不一致时计入「冲突保留 = 1」、「待新增 = 0」，明确提示「已保留现有记录，未覆盖」；确认后原有经纬度保持不变。

![web-06](screenshots/web/web-06-duplicate-and-conflict-report.png)

### 7. 底图服务加载失败降级（`web-07-map-service-failure-fallback.png`，UI-12）

- 拦截 `tiles.openfreemap.org` 后触发降级提示条，显示 SVG 经纬度散点示意（带近邻数量标签），标注「**不是真实地图底图**」，并提供「重试加载底图」按钮；点位可点击，右侧详情正常显示。

![web-07](screenshots/web/web-07-map-service-failure-fallback.png)

## 手机窄屏（390×844，fullPage 截图）

### 8. 手机端初始地图标签（`web-08-mobile-atlas.png`，UI-13）

- 顶部标签切换「地图 / 时间线 / 详情」，地图区域无横向溢出，展示聚合圆（33）与分散点位。

![web-08](screenshots/web/web-08-mobile-atlas.png)

### 9. 手机端导入后地图（`web-09-mobile-imported-map.png`，UI-13）

- 在手机视口内完成 JSON 文件导入后自动切到「导入数据」模式，地图点位更新为 2 个。

![web-09](screenshots/web/web-09-mobile-imported-map.png)

### 10. 手机端时间线标签（`web-10-mobile-timeline.png`，UI-13）

- 时间线独立展示导入的 2 条记录，页脚位于列表下方无重叠。

![web-10](screenshots/web/web-10-mobile-timeline.png)

### 11. 手机端记录详情标签（`web-11-mobile-record-detail.png`，UI-13）

- 从时间线点击记录可自动回到地图定位，也可切到「详情」标签查看完整字段（含海拔 `32 m`、`timestamp_raw`、`id_origin`、附加字段与数据隐私卡片）。

![web-11](screenshots/web/web-11-mobile-record-detail.png)
