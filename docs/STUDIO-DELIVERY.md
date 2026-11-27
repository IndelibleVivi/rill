# RILL — The Studio Cut

这篇保留当时的交付记录。当前工作台的下载、构建与游玩入口见 [中文上手](../README.md) · [English guide](../README.en.md)。

**2.1.0 · 2026-11-24**

这一版把机器重新放回画面的中心。暖纸、炭墨和黄铜构成默认档案台；Dark Drafting 使用另一套经过调整的前景、背景和证据色。既有计算语言、蓝图与判题规则全部保留。

## 打开作品

- 双击 `RILL-Studio.html`，即可离线使用，无需安装依赖。
- 完整源码在 `RILL-Studio-source.zip`；解压后进入 `rill/`。
- 在线工作台沿用原地址：https://rill-spatial-machine.indeliblevivi.chatgpt.site 。访问权限继续沿用原设置。
- `RILL.html` 与 `RILL-Studio.html` 内容相同，保留旧名称兼容已有使用方式；站点的 `rill-source.zip` 与新的源码包也保持相同内容。

## 六处具体变化

| 原来的摩擦 | Studio Cut |
| --- | --- |
| 多条栏把机器夹在中间 | 全窗口画布；目录、案件卡、时间条成为可收起的浮岛，机器按实际边界贴合 |
| T0–9 挤在 180 拍预算左端 | 初始视窗 T0–16；实际 T28 输出后贴合 T0–32，支持拖菱形、缩放、平移及双端范围手柄 |
| 多个主要按钮互相竞争 | 重演对照 → 进入检修 → 验证修复，由当前阶段突出一个动作 |
| 材料栏一直占据空间 | 观察时隐藏；检修或建造时显示允许的材料与可修改位置 |
| 长篇说明和透视区常驻 | 案件卡保留目标和输入；长文折叠，元件透视在选中位置附近出现 |
| 模式藏在侧栏 | 五案调查、六关战役、大师图鉴、实验标本四个平级入口 |

珠滴的子帧插值、等待井呼吸、局部释放涟漪、A/B 输出分叉、朱红来处路径与程序化器物声都由真实引擎状态或事件驱动。没有用前端算术替代网格计算。器物声默认开启，在用户第一次操作后解锁；可以一键静音，超过 30Hz 时停止安排事件音效。

## 第一案，直接上手

把 `release` 的 **0 改为 5**，点击「重演对照」。T28 会出现 **A12 / B7**；点击主画布的 **A12** 查看真实来处，再「进入检修」，将可修房间换成**蓄留井**，点击「验证修复」。这一完整路径已在真实 Chrome 中操作通过，验题器给出 **190/190**。

## 实测与工程交付

真实 DOM 测量：1280×720 的第一案观察保留 **65.172%** 未遮挡画布，检修与局部浮标 **61.493%**，原战役 **60.712%**，大师加法器 **62.420%**；1440×900 的深色分歧场景为 **73.407%**。这些状态的核心控件全部在视口内，页面和案件卡没有溢出。目录与长篇弹窗是临时阅读状态。

前端拆为控制器、面板、弹窗、Canvas renderer、Chronograph、Foley、布局、主题和材料视图模块；`src/app.mjs` 只负责启动。构建仍无第三方运行时依赖，内嵌全部 28 份程序和验证 Worker。

| 验收 | 结果 |
| --- | --- |
| 原有 Node 测试 | 160/160 |
| v1 验算 | 1,733/1,733 |
| v2 验算 | 792/792 |
| 对抗拒绝 | 25/25 |
| 独立差分与对抗套件，单独复跑 | 34/34 |
| 冻结文件 | 35/35 SHA-256 一致，含 28 份 JSON |
| Studio 生产代码／布局审计 | 102 项通过 |
| 弹窗与格式桥接审计 | 11 类视图通过 |

实际 Chrome 还走过了时间菱形拖动、缩放与平移、主题／静音切换、原战役第一关参考解 4/4、标本导出导入及四个模式入口。应用来源控制台错误为 0。原始截图、布局 JSON 和验算日志在 `reports/studio/`。

本机 `tools/browser-smoke.py` 的 Chromium 在页面打开前受环境阻断，因此未计为无头套件通过。实际浏览器检查使用同一离线 HTML，经受支持的预览打开；精确桌面尺寸使用真实 iframe 视口，截图明确标注外层展示比例。三重潮汐的有限浏览器样本中位为 59.9fps、95 分位应用工作耗时 3.3ms，但存在较长帧间隔；不据此声称所有环境稳定 60fps。

## 复跑

Node.js 20+；无需 `npm install`：

```sh
npm test
npm run verify:all
node --test tests/v2-adversarial.test.mjs
npm run build
node tools/studio-freeze.mjs
node tools/studio-audit.mjs
node tools/studio-dialog-audit.mjs
```

在具备 Python Playwright 和可启动 Chromium 的机器上：

```sh
python tools/browser-smoke.py --html dist/RILL-Studio.html \
  --report-dir reports/studio/browser \
  --screenshots artifacts/studio-browser
```

设计与模块说明见 `docs/STUDIO-CUT.md`；验证范围与方法见 `docs/STUDIO-VERIFICATION.md`；完整语言规范与既有章节文档随源码一并保留。
