# 运行截图 — WAYPOINT 0.1

## 当前状态：已获取 DevEco Lite Wearable 预览器（仿真器）截图

- 来源：**DevEco Studio 26.0.1.450 Lite Wearable Previewer（仿真器，`liteWearable (medium)`，圆屏 454×454 逻辑基准）**，非 GT 4 真机截图。
- 定位数据来源：预览器 Location mock（`39.914417, 116.39647`），不是真实 GNSS 卫星定位。
- 真机（HUAWEI WATCH GT 4）截图：**仍未获取**（本机无 GT 4 设备，`hdc list targets` 返回 `[Empty]`）。
- 截图中保留了「仿真器」标题栏与 `entry : /pages/index/index` 信息，便于核对运行载体；右侧 DevEco 边栏已裁掉。

## 1. 首次启动 / 空数据 READY 态（TC-01、TC-11）

![首次启动 READY](screenshots/previewer-01-first-launch.png)

- 状态行：「准备就绪」；卡片：「最近记录 / 暂无记录 / 点击下方按钮记录」；底部：「累计 0 条记录」；按钮：「记录当前位置」（蓝色空闲态）。
- 圆屏目视检查（TC-11）：所有文案、卡片、按钮均完整落在圆形表盘安全区域内，无切边、无重叠、无截断；卡片高度正常（已修复早期 `.card` 高度塌缩问题，见 `docs/ISSUES.md` RESOLVED-005）。

## 2. 点击打卡保存成功态（TC-02 预览器链路）

![保存成功](screenshots/previewer-03-saved.png)

- 点击「记录当前位置」后，状态行变为绿色「已记录当前位置」，卡片显示 `39.9144° N` / `116.3965° E` / 本地时间 `12-29 19:28`，计数变为「累计 1 条记录」，按钮恢复为「记录当前位置」。
- 预览器落盘实测（`Simulator` 工作目录下 `file_system/app/ace/data/entry/kvstore/`）：
  - `wp_meta_v1`（50 字节）：`{"v":1,"count":1,"last_id":"wp-my8mh77s-0-07e5ff"}`
  - `wp_rec_1`（60 字节）：`[2,39.914417,116.39647,1798543693000,1798543693,20,null,1,1]`
  - 每个 value 均 ≤ 128 UTF-8 字节（Lite Wearable 单值上限实测 128 字节，见 `docs/API_VERIFICATION.md` 第 3 节）。
  - 预览器返回 `time` 为秒级（`1798543693`），`accuracy=20`、`altitude=0`：应用正确将 `timestamp_raw` 保留为 `1798543693`、`recorded_at` 转为 ISO 毫秒时间、`altitude_m` 存为 `null`。

## 3. 停止并冷启动 Simulator 后重启恢复（TC-07）

![重启恢复](screenshots/previewer-04-restart-restore.png)

- 在 DevEco 中点击停止（红色方块）结束 Simulator，再点击运行（重新 `assembleHap` 并启动新 Simulator 进程），页面初始化后显示「准备就绪」、「累计 1 条记录」及上次坐标 `39.9144° N` / `116.3965° E` / `12-29 19:28`。
- 结论：**预览器环境下真实跨进程重启持久化恢复通过**（不再仅是内存 map 逻辑仿真）；GT 4 真机重启恢复仍未验证。

## 4. 连续第二次打卡累计（TC-06 预览器部分）

![连续两次打卡](screenshots/previewer-05-two-records.png)

- 重启恢复后再次点击「记录当前位置」：计数变为「累计 2 条记录」，卡片时间更新为最新一次（`12-29 19:29`），按钮恢复可用。
- 落盘新增 `wp_rec_2`（60 字节）：`[2,39.914417,116.39647,1798543765000,1798543765,20,null,1,1]`，与 `wp_rec_1` 时间戳不同、`meta.count = 2`。

## 5. 表盘特写（圆屏安全区域细节核对）

![表盘特写](screenshots/previewer-05-dial-closeup.png)

- 卡片内「最近记录」、两行坐标、时间四行文字均完整清晰显示，无裁切、无相互覆盖（`TC-11` 静态检查同步断言卡片内容总高 ≤ `.card` 显式高度 134px）。
- 按钮下边缘距圆屏内边缘约 60+ 屏幕像素，左右弦宽余量充足。

## 6. 真机截图规范（后续执行）

GT 4 真机截图保存为 `docs/screenshots/real-01-first-launch.png`、`real-02-saved.png` 等，并在测试报告中注明手表型号（41/46mm）、固件版本、配对手机与系统版本、安装方式。截图与日志不得包含真实家庭住址等敏感精确位置（建议使用公共非敏感测试点或打码）。
