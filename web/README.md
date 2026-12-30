# WAYPOINT Web 探索地图（0.2）

WAYPOINT 支持扫码导入手表记录、城市点亮、点位地图、时间线和可选的 Supabase 备份。

## GitHub 与 Vercel 部署

1. 将本目录作为私有仓库根目录，在 Vercel 导入该仓库，选择 Vite，构建命令为 `npm run build`，输出目录为 `dist`。
2. 在 Supabase 的 SQL Editor 执行一次 `waypoint.sql`，在 Authentication → Users 中创建并确认自己的邮箱密码用户。网页使用该应用用户登录。
3. 在 Vercel 项目中按 `.env.example` 设置 `VITE_SUPABASE_URL` 和 `VITE_SUPABASE_PUBLISHABLE_KEY`，后者使用项目的公开 publishable key。两项都会进入浏览器构建产物。保存后部署。
4. 在生产域名打开「导入记录」，扫码确认后展开「Supabase 云备份」，登录并备份。另一设备登录同一账号，点击「预览并导入云端记录」，核对后确认。退出后浏览器仍保留本地记录。


本目录与根目录的手表工程相互独立：
- 手表端仍是 **Lite Wearable（FA / JavaScript + HML + CSS，`@system.geolocation` + `@system.storage`）**，未改成 Stage/ArkTS 工程，核心打卡流程未重写。
- Web 端通过统一接口 `WaypointDataSource.getRecords(): Promise<WaypointRecord[]>` 消费记录数据；地图、时间线、统计、详情均**不直接读取手表 KV**，也**不直接调用 localStorage**（localStorage 读写集中在 `src/services/storage.ts`）。

## 技术栈

- React 18 + TypeScript 5.7（`strict: true`）+ Vite 6
- MapLibre GL JS v5（WebGL 矢量地图 + GeoJSON source 原生 `cluster` 点位聚合）
- 普通 CSS（`src/styles/app.css`，无 CSS 框架依赖）
- Vitest 3（Node 环境单元测试）
- Playwright 1.x（使用本机 Chrome 真实浏览器做端到端 UI 测试）

## 快速开始

环境要求：Node.js 22+（本机实测 `v22.23.2`，npm `9.8.1`）。

```powershell
cd C:\Users\runner\DevEcoStudioProjects\WAYPOINT\web
npm install

# 开发服务器（默认 http://127.0.0.1:5173）
npm run dev

# 生产构建（先 tsc --noEmit 类型检查，再 vite build 输出到 dist/）
npm run build

# 预览生产构建产物（http://127.0.0.1:4173）
npm run preview
```

## 测试

```powershell
# 单元测试（数据契约、校验、导入限制、去重/冲突、持久化、日期筛选、坐标转换、fit 视野计算）
npm test

# 生产构建 + 真实浏览器端到端测试（13 项 UI 场景，输出截图到 ../docs/screenshots/web/）
npm run build
npm run test:e2e
```

Playwright 配置（`playwright.config.ts`）：
- 优先使用环境变量 `PLAYWRIGHT_CHROME_PATH` 指定的 Chrome 可执行文件；否则自动探测 `C:\Program Files (x86)\Google\Chrome\Application\chrome.exe` 与 `C:\Program Files\Google\Chrome\Application\chrome.exe`（无需下载 Playwright 浏览器二进制）。
- 使用 SwiftShader 软件 WebGL 参数（`--use-angle=swiftshader` 等），headless 环境下可正常渲染 MapLibre WebGL 图层。
- 测试会自动启动 Vite 开发服务器（端口 5173）。

## 底图与坐标系规则

### 底图

默认使用 OpenFreeMap Liberty 矢量样式（WGS84 / OSM 数据，无需 token）：

```text
https://tiles.openfreemap.org/styles/liberty
```

可在 `web/.env.local` 中通过环境变量覆盖（参考 `.env.example`）：

```env
VITE_MAP_STYLE_URL=https://tiles.openfreemap.org/styles/liberty
```

- 地图画布内与页脚均保留 `© OpenStreetMap contributors · © OpenFreeMap` 署名。
- OpenFreeMap 公共瓦片服务可用性受网络影响，国内访问速度可能较慢；样式 JSON 在 `style.load` 后即初始化点位图层，不必等待全部瓦片下载完成。
- **底图失败降级**：样式加载失败、15 秒加载超时或 WebGL 初始化异常时，自动切换为 `SchematicMap`（按原始经纬度线性投影的 SVG 散点示意视图，带近邻聚合数量标签）。界面明确提示「**不是真实地图底图**」，并提供「重试加载底图」按钮；时间线、详情、统计与导入仍完全可用。

### 坐标系处理（严格只在地图适配层）

- `WaypointRecord` 的 `latitude`、`longitude`、`coordinate_system` **始终按原始值保存与展示**。
- 默认底图为 WGS84，因此 WGS84 记录坐标**原样（恒等）传入**地图（`appliedConversion: 'none'`），**不做 GCJ-02 火星坐标偏移**。
- `coordinate_system === 'UNKNOWN'` 的记录**绝不当作 WGS84 自动转换**，也不做 GCJ-02 转换；详情页显示醒目的 UNKNOWN 警告，地图图例标注「UNKNOWN（未标定）」，界面注明「位置仅供参考」。
- `wgs84ToGcj02`（`src/map/coordinate.ts`）仅作为显式地图目标坐标系为 `GCJ-02` 时的能力存在并有单测覆盖，当前默认底图下不会被调用。
- 统计模块**未接入逆地理编码，不推测城市数量**。

## Demo 数据与导入数据隔离

| 数据模式 | 来源 | 标识 | 是否写入浏览器 localStorage |
| --- | --- | --- | --- |
| Demo 数据（默认首次打开） | `src/data/demo-records.ts`（内置 36 条，`source: 'demo_simulated'`） | 顶部常驻 `DEMO` 横幅、时间线 `DEMO` 徽标、详情「非真实用户到访」 | **否**，从不写入导入数据存储键 |
| 导入数据 | 用户本地 JSON 导入（`src/services/local-import-source.ts`） | 「本地导入数据」来源横幅 | 是，键 `waypoint.web.imported.v1`；当前模式保存在 `waypoint.web.dataMode.v1` |

- 内置 Demo 包含中国多城市（北京、上海、杭州、成都、广州、深圳、厦门、西安等）以及东京、新加坡、悉尼、旧金山共 36 条示例记录，时间跨多个日期，其中 1 条 `coordinate_system` 为 `UNKNOWN` 用于演示坐标系提示。
- 导入数据首次提交时若数据为空，显示引导导入的空态，**不展示任何虚构默认位置**。
- 导入成功会**一次性原子更新**地图、时间线与统计，并自动切换到「导入数据」模式；刷新页面后数据与模式均保留。
- 「清空浏览器数据」仅清空 localStorage 中的导入数据，需**二次确认**，不影响 Demo 数据，更不影响手表本地记录。

## JSON 导入格式、校验与去重规则

### 支持的两种格式

**格式 A：记录数组**

```json
[
  {
    "id": "wp-12345-abcde",
    "device": "HUAWEI_WATCH_GT4",
    "record_type": "check_in",
    "latitude": 39.908823,
    "longitude": 116.39747,
    "coordinate_system": "WGS84",
    "recorded_at": "2026-12-20T08:00:00.000Z",
    "timestamp_raw": 1797753600000,
    "accuracy_m": null,
    "altitude_m": 12,
    "source": "watch_gnss",
    "time_source": "api_time"
  }
]
```

**格式 B：WAYPOINT 导出包（`waypoint-export` v1，Task 6）**

```json
{
  "format": "waypoint-export",
  "version": 1,
  "exported_at": "2026-12-29T12:00:00.000Z",
  "device": "HUAWEI_WATCH_GT4",
  "metadata": {
    "id_origins": { "wp-legacy-5-1798536600000": "legacy_generated" }
  },
  "records": [ "...WaypointRecord 数组..." ]
}
```

- 示例导出包已内置在 `public/samples/demo-records.json`，可在导入弹窗直接点击下载体验，或拖入弹窗导入。
- 导入弹窗也支持将当前已导入数据导出为 `waypoint-export` v1 导出包（浏览器下载）。

### 限制与错误处理

- 单文件大小上限 **5 MB**；记录数组上限 **50,000 条**。
- 支持：点击选择、拖拽 `.json` 文件、展开折叠面板粘贴 JSON 文本。
- 明确报错且**不写入任何数据**的情况：空文件、JSON 语法错误、未知 `format`、不支持的 `version`、导出包缺少 `records` 数组、超出大小/条数上限。

### 校验与报告口径

字段校验规则（`src/data/validate.ts`）：
- `id` 非空字符串；`record_type === 'check_in'`；`coordinate_system` 仅接受 `'WGS84'` 或 `'UNKNOWN'`。
- `latitude` ∈ [-90, 90]、`longitude` ∈ [-180, 180]，必须为有限数字，且**拒绝 `(0, 0)`**（允许单轴为 0）。
- `recorded_at` 可被解析为有效日期；`accuracy_m`、`altitude_m`、`timestamp_raw` 允许为 `null`（界面显示「暂无数据」，不显示 `null m` 或 `0`）。
- 未来扩展附加字段（如备注 `note` 等）原样保留并在详情页「其他 / 原始附加字段」展示。

数量口径（报告内明示公式）：
- `解析数量 = 有效数量 + 无效数量`
- `有效数量 = 本次新增 + 重复数量 + 冲突保留`
- 同 `id` 且内容完全一致 → 计入**重复**，幂等跳过（重复导入同一文件不累加）。
- 同 `id` 但字段内容不同 → 计入**冲突保留**，**保留现有记录不覆盖**，并在报告与详情原始坐标断言中可验证。
- 无效记录逐条列出序号与原因（最多展示前 50 条原因），不会静默丢数据。
- 导入采用两阶段交互：**先预览报告（不改动数据）→ 确认后一次性提交**；提交瞬间基于最新已存数据重新计算合并计划，且仅在 localStorage 写入成功后才更新界面。

## 目录结构与数据解耦

```text
web/
├── public/samples/demo-records.json    # 内置 Demo 对应的 waypoint-export v1 示例包
├── src/
│   ├── data/                          # schema、validate、parse-import、deduplicate、demo-records、query
│   ├── services/                      # data-source.ts（WaypointDataSource 接口）、demo-source、local-import-source、storage
│   ├── map/                           # MapAdapter 接口、MapLibreMapAdapter、coordinate、fit-view（最小经度圆弧 fit）
│   ├── components/                    # AtlasMap（含 SchematicMap 降级）、Timeline、RecordDetail、Statistics、ImportPanel
│   ├── app/App.tsx                    # 三栏桌面布局 + 窄屏标签布局 + 模式/筛选/选中态协调
│   └── styles/app.css
├── e2e/atlas.spec.ts                  # UI-01 ~ UI-13 真实 Chrome 测试
├── playwright.config.ts
└── vite.config.ts
```

`WaypointDataSource`（`src/services/data-source.ts`）：

```ts
export interface WaypointDataSource {
  getRecords(): Promise<WaypointRecord[]>;
}
```

手表二维码与 Supabase 恢复共用导入预览、校验和按 ID 去重逻辑。

## 隐私与安全

- 导入后默认保存在当前浏览器。登录并点击备份会将全部已导入记录及来源提交给配置的 Supabase 项目。点位视图会向底图服务请求地图资源。
- `npm audit --omit=dev` 实测为 **0 个生产依赖漏洞**；开发测试依赖 `vitest` / `tinypool` 有 3 个仅影响本地测试运行器的 npm audit 告警（不打包进 `dist/` 产物）。
