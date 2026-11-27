# Quiet Architecture 2.2.0 · 验证与证据边界

本文保留 2.2.0 的原始验证口径与交付记录。当前复跑入口见 [工程说明](QUIET-ARCHITECTURE.md#浏览器复跑)，历史测量和浏览器报告随 2.2.0 源码包保存。

这一轮只改显示、操作与前端工具。原有 RILL 语言、时钟、蓝图、调查判据、验证器与标本格式继续使用同一份实现。新增背景庭院是与 RILL 完全独立的经典力学场景；它没有输入端口、输出值或参与验关的状态。

## 1. 编辑前的基线锁

在任何前端修改前，从 2.1.0 提交 `99b28e7b4ba74809ab0baf9d0b218ee97c991b77` 实际复跑了原有验收。原始日志与锁文件位于 `reports/quiet/baseline/`，历史 `reports/studio/` 没有被本轮报告覆盖。

| 门槛 | 基线实际结果 |
| --- | ---: |
| 冻结文件 SHA-256 | 35 / 35 一致 |
| 原有 Node 测试 | 160 / 160 |
| v1 大师、parity FSM 与六关验算 | 1,733 / 1,733 |
| v2 调查验算 | 792 / 792 |
| 对抗性作弊拒绝 | 25 / 25 |
| 独立差分与对抗审计 | 34 / 34 |
| 单文件打包 | 28 份程序，零第三方运行时依赖 |

35 个冻结文件包括 7 个核心/目录源模块及全部 28 份 JSON。`lock.json` 保存每个文件的原始 SHA-256。`npm test` 仍然只执行原有 160 项测试；本轮新增检查放在 `tools/quiet-*.mjs`，不会通过改变原有统计口径掩盖回归。

复跑原有门槛：

```sh
node tools/studio-freeze.mjs
npm test
npm run verify:all
node --test tests/v2-adversarial.test.mjs
npm run build
```

34 项独立审计也是原有 Node 套件的一部分，单独运行便于检查其证据。Node 测试数、蓝图验算数、反例数与事件数各有不同含义，不应累加为一个“总测试数”。

## 2. 新增的确定性验收

在构建之后执行：

```sh
node tools/quiet-audit.mjs
node tools/quiet-strokes-audit.mjs
node tools/quiet-physics-audit.mjs
node tools/quiet-audio-audit.mjs
```

| 工具 | 检查口径 | 报告 |
| --- | --- | --- |
| `quiet-audit.mjs` | 94 项冻结、布局、对比度、时序、真实渲染与最终打包检查 | `reports/quiet/static-audit.json` |
| `quiet-strokes-audit.mjs` | 9 项连续画轨、转弯、回退、擦除与实际引擎验关 | `reports/quiet/strokes-audit.json` |
| `quiet-physics-audit.mjs` | 13 项独立 3D 物理、守恒、阻尼、边界、缓存及开关检查 | `reports/quiet/physics-audit.json` |
| `quiet-audio-audit.mjs` | 10 项事件音效、空气声景、静音与资源界限检查 | `reports/quiet/audio-audit.json` |

开发时可运行 `node tools/quiet-audit.mjs --source-only`。这个选项明确跳过最终 HTML 的 7 项检查，写入另一份 `source-audit.json`，**不能充当发布验收**。

### 连续画轨确实生成了普通蓝图

拖轨工具本身不执行计算。它把稀疏鼠标采样补成正交网格路径，给每一格设置普通 `track` 元件和真实朝向。审计从战役 01 的原始 starter 出发，沿 `(3,5) → (17,5) → (17,12)` 画出 22 格机器，直接交给冻结的 `runLevel('01-channel', blueprint)`，通过 4/4，参考运行界限为 36 拍。审计还从另一转弯位置独立构造可行路径，并通过相同验题器。

上行、左转和实际零值传播使用自建小机器验证；回描撤销临时路径，右拖擦除保留固定端口；被锁定的位置和禁止材料都无法写入。断开的线路必须被原有验题器拒绝，非法或远超范围的采样不会制造新格子。

### 所见信号来自真实执行

渲染审计实际运行两份第一案蓝图，得到 A=12、B=7 的差异，再把引擎记录的 ancestry 传给生产 renderer。输出数值、红色来处路径、等待井呼吸与移动尾迹都使用真实队列或真实事件。

审计逐次比较绘制前后的两份 `exportState()`，以及独立背景快照，要求字节序列保持一致。renderer 只读状态；子帧插值改变已有 flight 的显示位置，不推进计算时钟。

未完成的战役 01 不伪造一段成功运动。首屏的 `7 · 待发` 来自真正安排在入口的输入事件：引擎仍在 T0，没有 flight、没有输出，也不会因为向缺轨处自动运行而在新手接触前报错。调查与完整大师机器则由控制器自动播放正常输入。

### 对比度、版式与时序比例

静态审计检查两套 Canvas 色板与实际 CSS 变量。主文字、轨道、主轨珠滴达到 7:1；次级文字、蓝色对照、红色证据文字达到 4.5:1。锁定结构仍保留 3:1 以上的辨认度。背景白瓷球的合成对比度另有上界检查，以免被误认为前景信号。

布局检查执行生产 `studioLayout()` 与 `fitCamera()`，并解析固定定位 CSS 与之对照。遮挡面积使用矩形并集，重叠区域只扣除一次；1280×720 和 1440×900 都要求未遮挡画布超过 60%，且第一案实际占用格子具有至少 30 CSS 像素的操作尺度。这里的卡片高度是保守模型，不是浏览器文字排版的测量结果。

初始 T0、T9 两个输入必须使用 T0–16 的可视窗口。更晚的实际输出才扩展时间轴，180 拍执行预算不会挤压初始菱形。测试调用生产 Chronograph 的 pointer handlers，验证输入拖动恰好提交一次，以及标尺缩放、平移与整数 tick 的坐标往返。

### 独立庭院物理与空气声景

背景物理使用固定 `1/120s` 子步。审计验证三维位置由速度更新、地面反弹、弹性球碰撞的动量与能量、不同质量的非弹性恢复系数，以及无外力时指数阻尼降低动能。相同子步数在 60Hz / 120Hz 调度下获得相同状态。

默认四球连续运行 10,000 个物理子步（约 83.3 秒），要求球数不增长、数值有限、接触约束与边界有效。球体相碰和碰墙是真实速度冲量，植物光影相位读取同一独立背景时钟。这里的 10,000 是**背景物理子步**；原有 v2 的 10,000 RILL tick 运行属于另一项计算验收。

氛围关闭或 reduced motion 时不再推进背景；renderer 不会偷偷继续模拟。长暂停不会一次积累无界补帧：单次 elapsed time 限制为 0.1 秒，丢弃时长明确记入统计。

植物、球体与投影的柔焦仅在小型离屏画布上预绘。主画布不再执行整屏 `filter: blur()`。新增审计监视真正调用的绘图接口：240 帧复用同一组三张材质，球体投影仍随真实物理坐标变化；主题/DPR 缓存最多 4 组、12 张小图，DPR 上限为 2。这个检查证明缓存与资源上界，浏览器中的帧率改善仍需以实际采样为准。

音频测试使用可观测的 Web Audio 调度替身，检验真实引擎事件 ID 去重、8 个前景声部上限、超过 30Hz 自动静默、全局静音、独立氛围门控与释放资源。环境声只创建一个程序化噪声 buffer 和固定的低频调制源；100 次开关不增加资源。关闭氛围的 gate 位于调制之后，因此低频调制不会把已经关闭的空气声重新推响。这是调度与资源证据，不声称已经由听者评价音色。

## 3. 真实 Chrome 检查

安装 Python Playwright 与 Chromium 后，可直接打开最终离线文件：

```sh
python tools/quiet-browser-smoke.py --html dist/RILL-Studio.html
```

旧命令 `python tools/browser-smoke.py --html dist/RILL.html` 会检测 2.2 的氛围控件并路由到同一份 Quiet 交互验收，旧版本的检查分支仍保留。检查器使用可见按钮、真实鼠标和键盘，不调用修改应用状态的私有接口。`RILL_INSPECT()` 和几何 helper 都只读。

脚本的设计覆盖范围如下；本轮只完成了脚本语法校验，未启动这套 CLI：

1. 打开战役 01，确认材料坞与真实待发输入；鼠标连续画轨、撤销、重做、右键擦除、恢复并验关。
2. 打开调查 01，观察 8Hz 真实运行并接管；先验普通输入一致，再点击输入的 `＋` 一次得到 A8/B7 的实际反例。
3. 悬停节点阅读中文物理短语，点击画布输出追踪实际来源，经同一个主按钮进入检修并替换材料，通过 190/190。
4. 两种主题、两个桌面视口分别获取真实截图与实际 DOM 几何。检查四个模式、单一主执行动作、单一时间游标、材料按钮可见、卡片与页面无溢出，并从 `getComputedStyle()` 计算文字对比度。
5. 操作标尺与收起时序条；经档案工具导出并重新导入 RILLX1；逐一进入五台大师、其余旧战役参考解与调查案。
6. 从应用自身的连续快照读取背景位置、速度、步数和植物相位；关闭氛围后确认状态停止、空气音量归零，再打开恢复。
7. 采样 180 个页面可见时的真实 `requestAnimationFrame` 间隔，并记录应用绘制开销。该脚本要求中位帧间隔 ≤25ms、95 分位 ≤50ms，同时保留原始统计。这个有限采样不等于所有设备稳定 60fps 的保证。

报告默认写入 `reports/quiet/browser/browser-smoke.json`，截图写入 `artifacts/quiet-browser/`。报告保存本次 HTML 的 SHA-256 与浏览器版本，区分三种状态：

- `blocked-before-page-load`：环境未能启动浏览器，没有任何页面验收结果。
- `failed-navigation` / `failed-interactions`：已尝试或已打开页面，但实际行为不符合断言。
- `passed`：所有脚本动作完成，并且应用控制台错误、页面异常、失败请求与外部网络请求全部为空。

若当前执行器不能启动本机 Chromium，受支持的实际 Chrome 预览检查应单独记录 URL、浏览器、应用文件哈希、所完成动作、截图与测量，不把它改写为 `file://` 无头脚本已通过。

## 4. 固定视口夹具与静态图像

`tools/quiet-viewports.html` 是独立检查夹具，打包为 `dist/RILL-Quiet-Viewports.html`。它内嵌最终的 `RILL-Studio.html`，把 iframe 的真实内容视口设置为 1280×720 或 1440×900；外层页面不足时只做有明确标注的展示缩放。`innerWidth`、媒体查询、字体排版、Canvas backing store 与 DOM 测量仍使用所选的内部尺寸。

“测量实际布局”执行 `tools/quiet-dom-geometry.mjs` 的只读函数。15 个门禁包括核心控件与每个材料按钮在视口内、实际遮挡并集、四个模式、唯一主动作、时序游标数量、编辑坞显露规则、卡片边界与计算后对比度。目录和模态档案是临时阅读状态，不作为同时保留 60% 可交互画布的基准。

`reports/quiet/*.svg` 是生产 renderer 在确定性状态上生成的静态帧；安装了工具侧原生 Canvas 时也会生成同源 PNG。**这些文件不是浏览器截图，也不证明 CSS 排版、点击命中或显示帧率。** 浏览器实测收据、可见帧采样与应用截图应当与它们分别保存。

重新构建会改变交付哈希。发布前应重新执行完整的 Quiet gate，并核对浏览器收据所测文件与最终 `RILL-Studio.html` / `RILL.html` 一致。


## 5. 本轮最终 Chrome 实测收据

完整索引为 [live-proof.json](../reports/quiet/browser/live-proof.json)。本节已从保存的 JSON 核对数值。实际浏览器通过允许的本地地址 `http://127.0.0.1:4173/RILL-Studio.html` 打开单文件；视口夹具为同源的 `RILL-Quiet-Viewports.html`。被服务文件与两个交付别名的字节完全相同：709,862 bytes，SHA-256 为 `7ecc101d525711673392f6c73429f476800e85e7728667b6d58916f9d174c13c`。

唯一一次 `file://` 导航被浏览器 URL 安全策略拒绝，没有绕过。Python 冒烟脚本仅做语法检查，**本轮没有执行，也没有通过 CLI/headless/file:// 验收**。以下是实际可见 Chrome 操作与保存的读数；Chrome 版本没有单独保存。

### 最终文件的四组视口结果

| 内部真实视口 | 主题 | 未遮挡画布 | DOM 门禁 | 最小已测文字对比度 |
| --- | --- | ---: | ---: | ---: |
| 1280×720 | 冷白 | 62.269% | 15/15 | 6.878:1 |
| 1280×720 | 深夜 | 62.269% | 15/15 | 9.314:1 |
| 1440×900 | 冷白 | 71.589% | 15/15 | 6.878:1 |
| 1440×900 | 深夜 | 71.589% | 15/15 | 9.314:1 |

四份 [final-geometry 报告](../reports/quiet/browser/final-geometry-1280-paper.json)测量最终文件的战役首屏；同目录保留另外三份独立 JSON。每份都通过核心控件、材料按钮、页面与卡片边界、单一执行组、单一时间游标、四模式导航和计算后对比度检查。真实截图包括 [冷白工作台](../reports/quiet/browser/quiet-paper.jpg)、[深夜工作台](../reports/quiet/browser/quiet-dark.jpg)与[第一滴入口](../reports/quiet/browser/quiet-paper-first-drop.jpg)。截图是浏览器实际捕获，内部精确视口以 JSON 为准。

其他模式在研发过程中的实际测量也保留，明确不改写为四份最终文件报告：1280×720 空白台 60.706%，大师观察 62.583%，大师编辑 60.702%，调查观察 63.947%，调查检修 60.122%。逐份日期、主题与状态见索引中的 `otherModeGeometry`。

### 通关与标本

实际鼠标一笔连接首关 `in → out` 后，保存的 [Worker 结果](../reports/quiet/browser/chrome-campaign-verification.json)为 22 个占用格、20 段轨道、4/4，整套用例最晚输出 T36。手绘过程属于 `operator-observed`，数值来自 JSON。

调查 01 实际观察 8Hz 运行，许可输入 `＋` 一次得到 `release=1`、A8/B7@T28，点击输出显示真实朱红来处，再换成 `hold`。反例与点击过程标为 `operator-observed`，有截图佐证；[修复验证 JSON](../reports/quiet/browser/chrome-repair-verification.json)保存 190/190 和整套用例最晚 T162。

另外实际完成了 3,470 字符 RILLX1 的档案 UI 导出、重新导入与一致回放，并用 Enter 在自动介绍 T1 暂停。两项没有独立 JSON，索引明确标记为 `operator-observed`，不伪装为自动化脚本断言。

### 最终帧时、背景开关与控制台

[runtime-final.json](../reports/quiet/browser/runtime-final.json)保存最近 2,000 个可见动画帧：中位帧间隔 16.7ms（59.9fps），95 分位帧间隔 16.7ms，95 分位 JS 工作耗时 0.7ms。采样状态是**战役 01 的 RILL T0、一滴待发、背景氛围开启**；背景已执行 9,368 个固定子步，仍为四球，球对碰撞 60 次、墙碰撞 72 次，缓存两组且主画布无 live blur。它不是大型大师机器持续运算的性能证明，也不承诺所有设备稳定 60fps。

[runtime-motion-proof.json](../reports/quiet/browser/runtime-motion-proof.json)及原始快照记录四球实际位置/速度与光影相位变化；[runtime-freeze-proof.json](../reports/quiet/browser/runtime-freeze-proof.json)及两个冻结快照记录关闭后步数、球体与光影不变，空气声关闭。[runtime-muted.json](../reports/quiet/browser/runtime-muted.json)另外记录全局静音后 `ambientAudible:false`。

最初含整屏 blur 的 `runtime-a.json`、氛围关闭对照与缓存改造中间记录均原样保存，归入工程历史，不用它们替代最终采样。最终 [控制台记录](../reports/quiet/browser/chrome-console.json)中应用来源错误为 **0**；扩展自身的 metadata 错误 **310 条**保存在独立数组，没有删除，也不计为应用报错。


发布前的原始验收也已再次完成，归档的文本日志为 [160/160 Node](../reports/quiet/final-node-tests.txt)、[1,733/1,733 v1、792/792 v2 与 25/25 对抗拒绝](../reports/quiet/final-verification.txt)、[34/34 独立差分](../reports/quiet/final-differential.txt)。使用可被源码归档收录的 `.txt` 副本，不依赖被忽略的 `.log`。最新 Quiet 四组报告分别为 94/94、9/9、13/13、10/10，冻结文件仍为 35/35；它们与浏览器观察分开列在证据索引中。
