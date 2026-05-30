# 手部传感器上位机软件开发技术设计说明书（TDS）

版本：v1.0  
面向对象：Codex / Claude Code / 人类开发者  
目标：从零完成项目开发、测试、打包与交付  
项目代号：HandConsole

---

## 1. 设计目标

本设计文档给出一套**从零实现**的、可直接编码落地的桌面上位机技术方案。  
它不要求复用现有 ROS2、Unity、YOLO、MediaPipe 或手势识别工程，但允许在后续阶段把它们作为“可选插件/对照工具”接入。

---

## 2. 技术路线结论

## 2.1 主推荐方案（必须执行）

**桌面框架：Tauri 2 + Rust + React + TypeScript + Three.js**

这是本项目的主推荐方案，原因如下：

1. 相比 Electron 更轻量，更适合离线桌面工具；
2. Rust 后端更适合做串口、BLE、日志、数据流和本地文件管理；
3. 前端可用 React/TypeScript 快速实现复杂工作区、表格、主题和配置；
4. Three.js + glTF 非常适合做“真实手模型”的加载、骨骼驱动与本地渲染；
5. 与 Python/Qt 相比，最终用户无需安装 Python 运行时，更适合直接打包交付；
6. 主体从零实现时，3D、图表、主题、日志、打包的一致性更强。

## 2.2 备选方案（仅当主方案受阻时采用）

**PySide6 + Python + pyqtgraph + Qt Quick 3D / 独立 3D 子进程**

备选方案适合 Python 团队快速迭代，但它的最终包体、运行时管理、3D 集成复杂度，通常不如主方案均衡。  
因此它只作为 Plan B，不作为默认落地路线。

---

## 3. 架构原则

1. **离线优先**：任何核心功能不得依赖外网；
2. **从零可跑**：无现有工程也能完整开发；
3. **模块解耦**：连接、采集、映射、3D、UI、日志彼此隔离；
4. **硬件可替身**：所有设备接口都必须支持 mock/simulator；
5. **事件驱动**：实时数据不以轮询 UI 的方式传播；
6. **可恢复**：异常退出后可恢复最近配置与布局；
7. **可测试**：映射、标定、协议解析、会话回放必须可自动化测试；
8. **可扩展**：后续可扩展到 ROS2、机械臂、算法识别插件。

---

## 4. 总体架构

```text
┌──────────────────────────────────────────────┐
│                  Tauri Desktop App           │
│                                              │
│  ┌────────────────────────────────────────┐  │
│  │ Frontend (React + TS)                  │  │
│  │ - 页面与工作区                         │  │
│  │ - 表格 / 图表 / 主题 / 日志查看        │  │
│  │ - 标定向导 / 回放控制 / 设置            │  │
│  │ - Three.js Hand View                    │  │
│  └────────────────────────────────────────┘  │
│                      ▲                        │
│                      │ invoke / event         │
│                      ▼                        │
│  ┌────────────────────────────────────────┐  │
│  │ Rust Backend                           │  │
│  │ - 串口管理                             │  │
│  │ - BLE 管理                             │  │
│  │ - 数据帧解析                           │  │
│  │ - 缓冲队列                             │  │
│  │ - 标定与映射引擎                       │  │
│  │ - 会话存储                             │  │
│  │ - 日志与诊断                           │  │
│  │ - 模拟器                               │  │
│  └────────────────────────────────────────┘  │
└──────────────────────────────────────────────┘
```

---

## 5. 仓库结构（建议）

```text
HandConsole/
├─ apps/
│  └─ desktop/
│     ├─ src/                    # React 前端
│     ├─ src-tauri/              # Rust 后端
│     ├─ public/
│     └─ package.json
│
├─ packages/
│  ├─ protocol/                  # 共享数据模型与协议定义
│  ├─ calibration-spec/          # 标定配置 JSON Schema
│  ├─ theme-spec/                # 主题配置 JSON Schema
│  └─ sample-data/               # 模拟器与测试样例数据
│
├─ docs/
│  ├─ srs.md
│  ├─ tds.md
│  ├─ api/
│  └─ test-plan.md
│
├─ scripts/
│  ├─ generate-sample-sessions/
│  ├─ package-diagnostics/
│  └─ ci/
│
└─ tests/
   ├─ unit/
   ├─ integration/
   ├─ e2e/
   └─ fixtures/
```

---

## 6. 技术栈

## 6.1 桌面容器

- Tauri 2
- Rust stable
- WebView2（Windows 运行环境）

## 6.2 前端

- React
- TypeScript
- Zustand（状态管理）
- React Router（页面路由）
- TanStack Table（实时表格）
- ECharts 或 uPlot（一般图表）
- 自定义 Dock Layout 或 GoldenLayout/FlexLayout（工作区布局）
- Three.js（3D）
- glTF/GLB（手模型格式）

## 6.3 后端

- Rust
- tokio（异步运行时）
- serialport 或 tokio-serial（串口）
- btleplug（BLE）
- serde / serde_json（配置与数据序列化）
- tracing + tracing-subscriber（结构化日志）
- anyhow / thiserror（错误管理）
- tauri-plugin-log（可选）
- tauri-store 或 JSON 文件持久化（配置存储）

## 6.4 测试

- Rust: cargo test
- Frontend: Vitest / Jest
- E2E: Playwright
- 协议回归：fixtures + golden files
- 模拟器：内建测试模式

---

## 7. 模块设计

## 7.1 Connection Manager

### 职责

1. 管理串口连接；
2. 管理 BLE 连接；
3. 统一暴露连接状态；
4. 处理自动重连；
5. 向上游输出统一数据流。

### 子模块

- SerialConnection
- BleConnection
- ConnectionRegistry
- ReconnectPolicy
- HealthMonitor

### 状态机

```text
Idle
 ├─ scan → Discovering
 ├─ connect → Connecting
Connecting
 ├─ success → Connected
 ├─ fail → Error
Connected
 ├─ disconnect → Idle
 ├─ link_lost → Reconnecting
Reconnecting
 ├─ success → Connected
 ├─ fail_limit → Error
Error
 ├─ retry → Connecting
 └─ reset → Idle
```

---

## 7.2 Protocol Parser

### 目标

将串口/BLE 原始字节流解析为统一的 `SensorFrame`。

### 设计要求

1. 支持文本协议与二进制协议两套实现；
2. 协议解析器与连接层解耦；
3. 每条帧附带解析质量标志；
4. 支持错误恢复与跳帧；
5. 支持协议版本号。

### 推荐策略

- V1：优先支持**行分隔文本协议**，便于快速联调；
- V2：如采样率提高，再引入二进制协议。

### 文本协议建议格式

```text
ts=1715600012345,seq=1024,flex1=512,flex2=498,flex3=533,flex4=490,flex5=476,imu_roll=1.2,imu_pitch=-3.1,imu_yaw=12.8
```

### 二进制协议建议

- Header
- Version
- Payload length
- Sequence
- Timestamp
- Channels
- CRC16

---

## 7.3 Data Pipeline

### 分层

1. Raw Input Layer
2. Parse Layer
3. Normalize Layer
4. Filter Layer
5. Mapping Layer
6. Dispatch Layer
7. Record Layer

### 处理链

```text
Raw Bytes
  → Parse SensorFrame
  → Validate
  → Timestamp alignment
  → Optional filter
  → Calibration transform
  → Joint angle mapping
  → Dispatch to:
      - Live Table
      - Charts
      - 3D Hand
      - Recorder
      - Logger
```

### 关键要求

- 每层可单独开关；
- 每层输出可调试；
- 回放模式可复用同一 pipeline。

---

## 7.4 实时表格模块

### 实现要点

1. 使用虚拟滚动避免大数据量卡顿；
2. 实时模式仅渲染最近 N 行；
3. 历史查看模式允许暂停自动滚动；
4. 列配置可持久化；
5. 支持数值格式化与状态高亮。

### 数据源策略

- 前端不直接保存无限历史；
- 后端维护环形缓冲；
- 前端按窗口请求最近片段。

---

## 7.5 图表模块

### 图表分层

1. LiveChartPanel
2. ChartConfigPanel
3. ChartLayoutManager
4. ChannelRegistry
5. SnapshotExporter

### 关键能力

1. 同一图表多通道叠加；
2. 多图表并行；
3. 每个图表拥有独立采样窗口；
4. 支持冻结、缩放、游标、截图；
5. 支持快速模板：
   - 全通道总览
   - 每指一图
   - IMU 专用图
   - 原始值/滤波值对比图

### 性能策略

- 图表刷新限帧；
- 丢弃不可见历史点；
- 大数据量回放时做降采样显示。

---

## 7.6 3D Hand Renderer

### 核心要求

必须使用**真实网格手模型**，推荐 `glTF/GLB + 骨骼蒙皮`。

### 组成

1. HandScene
2. CameraController
3. LightRig
4. BoneBindingTable
5. PoseApplier
6. CalibrationOverlay
7. HandDebugHUD

### 模型要求

- 至少一套右手模型；
- 最好支持左右手镜像；
- 骨骼命名稳定；
- 可通过骨骼旋转驱动手指动作；
- 模型资源本地打包，不依赖网络。

### 关节绑定表（示意）

```json
{
  "thumb": {
    "mcp": "thumb_metacarpal_joint",
    "pip": "thumb_proximal_joint",
    "dip": "thumb_distal_joint"
  },
  "index": {
    "mcp": "index_mcp_joint",
    "pip": "index_pip_joint",
    "dip": "index_dip_joint"
  }
}
```

### 渲染更新策略

- 3D 更新频率独立于采样频率；
- 采样频率高于渲染频率时，取最新姿态；
- 回放模式按时间轴推进。

---

## 7.7 标定与映射引擎

### 目标

把 5–7 路弯曲传感器 + IMU 姿态转换为自然、稳定、可配置的手部姿态。

### 数据流

```text
raw sensor value
 → normalization
 → clamp
 → per-finger primary angle
 → derived joint angles
 → hand pose
```

### 每指映射策略

对于食指/中指/无名指/小指，推荐：

```text
MCP = f_sensor(sensor_i)
PIP = a1 * MCP + b1
DIP = a2 * PIP + b2
```

或：

```text
MCP = curve(sensor_i)
PIP = ratio_pip * MCP
DIP = ratio_dip * PIP
```

### 拇指建议

拇指与其他手指运动学差异更大，建议单独配置：

- flex 主通道
- opposition（对掌）补偿项
- yaw/roll 附加偏移

### IMU 建议

- roll / pitch / yaw 驱动手腕整体方向；
- 提供平滑滤波与零偏校准；
- 支持锁定某一轴不参与驱动。

### 标定配置结构（建议）

```json
{
  "profile_name": "default_right_hand",
  "handedness": "right",
  "sensor_min": { "thumb": 120, "index": 98, "middle": 105 },
  "sensor_max": { "thumb": 860, "index": 822, "middle": 845 },
  "mapping": {
    "index": {
      "mcp_max_deg": 75,
      "pip_ratio": 0.72,
      "dip_ratio": 0.55,
      "invert": false,
      "deadzone": 0.02,
      "smooth_alpha": 0.25
    }
  },
  "imu": {
    "enabled": true,
    "zero_roll": 1.2,
    "zero_pitch": -0.6,
    "zero_yaw": 2.1
  }
}
```

### 映射算法最低要求

1. 归一化；
2. 限幅；
3. 死区；
4. 平滑；
5. 比例联动；
6. 配置持久化；
7. 运行时热更新。

### 建议增强

1. 分段线性映射；
2. 样条曲线拟合；
3. 手势模板纠偏；
4. 不同用户 Profile。

---

## 7.8 会话录制与回放

### 会话目录建议

```text
sessions/
└─ 2026-04-29_14-30-12_demo01/
   ├─ metadata.json
   ├─ raw_frames.csv
   ├─ mapped_frames.csv
   ├─ calibration_snapshot.json
   ├─ connection_snapshot.json
   ├─ logs.txt
   └─ preview.png
```

### metadata.json 建议字段

- session_id
- start_time
- end_time
- device_type
- connection_profile
- calibration_profile
- channel_count
- notes
- tags
- software_version

### 回放要求

- 支持 0.5x / 1x / 2x / 4x；
- 支持暂停；
- 支持拖动定位；
- 支持表格 / 图表 / 3D 同步回放。

---

## 7.9 配置与持久化

### 配置分类

1. `app_settings.json`
2. `connection_profiles.json`
3. `calibration_profiles.json`
4. `theme_profiles.json`
5. `workspace_layout.json`

### 原则

- 可读文本格式；
- 有 schema；
- 启动时自动迁移旧版本；
- 配置损坏时可回退默认值。

---

## 7.10 主题系统

### 推荐做法

建立 Design Tokens：

```json
{
  "name": "dark_lab",
  "colors": {
    "bg_primary": "#121417",
    "bg_panel": "#1B1F24",
    "text_primary": "#E7EDF3",
    "accent": "#3BA4FF",
    "success": "#42C97A",
    "warning": "#FFB020",
    "danger": "#FF5C5C"
  },
  "font": {
    "family": "Segoe UI",
    "size_sm": 12,
    "size_md": 14,
    "size_lg": 16
  }
}
```

前端所有组件不得写死颜色与字号，必须走 token。

---

## 7.11 日志与诊断

### 技术要求

- Rust 后端产生日志；
- 前端接收摘要并展示；
- 重要错误写入磁盘；
- 崩溃时生成 crash report；
- 一键导出诊断包 zip。

### 诊断包结构

```text
diagnostics/
└─ diag_2026-04-29_144000.zip
   ├─ app_info.json
   ├─ logs/
   ├─ configs/
   ├─ latest_session_summary.json
   └─ crash/
```

---

## 8. UI 页面设计

## 8.1 Dashboard

显示：

- 当前连接状态
- 最近会话
- 当前采样率
- 最近错误摘要
- 快速入口（连接 / 标定 / 回放）

## 8.2 Connection Page

分为：

- 串口页签
- BLE 页签
- 已保存连接
- 连接日志
- 连接测试按钮

## 8.3 Live Data Page

分为：

- 实时表格
- 字段过滤器
- 暂停/恢复滚动
- CSV 导出

## 8.4 Charts Page

分为：

- 图表工作区
- 通道选择器
- 图表模板
- 截图按钮
- 布局保存/恢复

## 8.5 3D Hand Page

分为：

- 3D 视口
- 模型设置
- 关节数值面板
- 联动状态
- 骨骼调试开关

## 8.6 Calibration Page

采用向导式：

1. 选择左右手
2. 零点采集
3. 张手采集
4. 握拳采集
5. 比例调整
6. IMU 校准
7. 结果预览
8. 保存 Profile

## 8.7 Playback Page

包含：

- 会话列表
- 时间轴
- 播放控制
- 回放速率
- 同步图表/3D 开关

## 8.8 Logs Page

包含：

- 日志列表
- 等级过滤
- 搜索
- 导出诊断包

---

## 9. API 与事件设计

## 9.1 Tauri Commands（示例）

- `list_serial_ports()`
- `open_serial(profile)`
- `close_serial(connection_id)`
- `scan_ble()`
- `connect_ble(profile)`
- `disconnect_ble(connection_id)`
- `start_recording(session_meta)`
- `stop_recording()`
- `load_session(session_id)`
- `start_playback(session_id, speed)`
- `stop_playback()`
- `save_calibration(profile)`
- `list_calibrations()`
- `export_csv(session_id, export_opts)`
- `export_diagnostics()`

## 9.2 Frontend Event Bus（示例）

- `connection/status_changed`
- `stream/frame`
- `stream/stats`
- `recording/state_changed`
- `playback/position_changed`
- `logs/new_entry`
- `diagnostics/generated`

---

## 10. 模拟器设计

## 10.1 目标

让项目开发、回归测试、演示均不依赖硬件。

## 10.2 模式

1. 随机波形模式
2. 正弦动作模式
3. 单指动作模式
4. 握拳/张手脚本模式
5. 录制文件回放模式
6. 故障注入模式

## 10.3 故障注入

- 断连
- 数据错位
- 丢包
- NaN
- 超量程
- 高噪声

---

## 11. 测试策略

## 11.1 单元测试

必须覆盖：

1. 协议解析器；
2. 标定参数读写；
3. 归一化与限幅；
4. 关节联动计算；
5. 日志滚动与导出；
6. CSV 导出器。

## 11.2 集成测试

必须覆盖：

1. 串口模拟源 → 数据帧 → UI 更新；
2. BLE 模拟源 → 数据帧 → UI 更新；
3. 会话录制 → 回放；
4. 标定后映射结果变化；
5. 断连 → 自动重连；
6. 诊断包生成。

## 11.3 E2E 测试

用 Playwright 驱动：

1. 启动软件；
2. 创建连接配置；
3. 使用模拟器连接；
4. 查看表格；
5. 添加图表；
6. 完成一次标定；
7. 启动录制；
8. 导出 CSV；
9. 回放会话；
10. 导出诊断包。

## 11.4 人工验收测试

1. 真机串口连接；
2. 真机 BLE 连接；
3. 真实 3D 手动作自然度；
4. 长时间运行稳定性；
5. 多主题视觉检查；
6. 安装包在全新机器安装。

---

## 12. 性能目标（建议值）

以下为首版建议验收目标：

1. 采样率：50–200 Hz 可稳定工作；
2. UI 可感知延迟：< 100 ms；
3. 图表刷新率：15–60 FPS 可配；
4. 3D 刷新率：30–60 FPS 可配；
5. 连续运行：2 小时无崩溃；
6. 会话回放：10 万帧以内可流畅浏览；
7. 启动时间：冷启动可接受，不得明显拖沓。

---

## 13. 打包与发布

## 13.1 目标

提供最终用户可直接安装的离线包。

## 13.2 Windows

- 生成 `.msi` 或 `.exe` 安装包；
- 包含所有前端资源与 Rust 后端；
- 模型资源打入安装包；
- 首次启动自动创建用户目录。

## 13.3 版本策略

- SemVer
- 版本号写入：
  - about 页面
  - 日志
  - 诊断包
  - 导出 CSV 元数据

---

## 14. 开发任务拆分（给 AI 代理）

## Phase 1：脚手架与基础设施

1. 初始化 Tauri 2 + React + TypeScript 项目；
2. 加入 Rust 日志系统；
3. 建立配置系统与 schema；
4. 搭建页面路由与基础布局；
5. 建立全局状态管理。

## Phase 2：连接与模拟器

1. 实现串口扫描与连接；
2. 实现 BLE 扫描与连接；
3. 实现模拟器；
4. 输出统一 `SensorFrame` 事件流。

## Phase 3：数据展示

1. 实时表格；
2. CSV 导出；
3. 图表工作区；
4. 布局持久化。

## Phase 4：3D 与标定

1. 导入真实手模型；
2. 建立骨骼绑定表；
3. 实现关节映射引擎；
4. 完成标定向导；
5. 完成 3D 实时联动。

## Phase 5：会话与诊断

1. 录制与回放；
2. 会话索引；
3. 日志查看器；
4. 诊断包导出。

## Phase 6：测试与发布

1. 单元测试；
2. 集成测试；
3. E2E；
4. 安装包构建；
5. 发布说明。

---

## 15. 编码约束（必须执行）

1. 前后端都使用 Type-safe 数据模型；
2. 所有配置文件都必须可 schema 校验；
3. 不允许把业务逻辑直接写进 UI 组件；
4. 不允许把 3D 绑定参数硬编码在多个地方；
5. 不允许 UI 线程直接做阻塞 IO；
6. 不允许将模拟器实现成“只在开发环境能用”的临时代码；
7. 所有 public API 必须写注释；
8. 关键模块必须附带测试；
9. 所有错误必须有可定位日志；
10. 所有用户可见字符串应集中管理，便于未来国际化。

---

## 16. Done Definition（完成定义）

一个版本只有在满足以下条件后才算完成：

1. 能在全新 Windows 机器安装运行；
2. 模拟器可驱动表格、图表、3D、录制、回放全链路；
3. 真机串口和真机 BLE 至少各完成一次联调；
4. CSV 导出正确；
5. 标定与映射能驱动真实手模型自然动作；
6. 日志与诊断包可导出；
7. 自动化测试通过；
8. 文档齐全。

---

## 17. 可选复用你已有成果的方式（非必须）

虽然本方案默认从零实现，但以下内容可作为可选参考资产：

1. 你现有的 ROS2 灵巧手工程可用于验证关节命名与动作逻辑；
2. 你现有的 Unity 真手模型经验可用于挑选或制作首版 GLB 模型；
3. 你现有传感器算法可作为映射引擎的验证输入；
4. 你现有手势识别项目可在后续作为“识别标签叠加层”而非基础依赖。

---

## 18. 最终建议

**请按主方案直接开工：Tauri 2 + Rust + React + Three.js。**  
先做“模拟器 + 串口 + 表格 + 图表 + 3D 骨骼联动”最小闭环，再补 BLE、回放、主题、诊断。  
不要一开始就引入 ROS2、Unity、MediaPipe、YOLO 作为运行依赖，否则项目会迅速失去“轻量化、离线、可独立交付”的核心优势。 