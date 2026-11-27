# RILL — Quiet Architecture

[English](README.en.md)

**2.8.0 · 一张安静的制图台，一门可以伸手搭建的空间语言。**

[中文试玩](https://indeliblevivi.github.io/rill/) · [直接打开首案《许可的重量》](https://indeliblevivi.github.io/rill/#play/investigations/01-permission) · [Play in English](https://indeliblevivi.github.io/rill/en.html)

RILL 的程序是一张网格。每滴珠滴携带一个非负整数，沿导轨移动，遇到不同的材料就会等待、复制、合流、分岔或回返。你画出的线路决定一滴何时抵达，以及抵达时还带着什么值。点击输出，可以沿着实际发生过的事件追到它的来处。

## 从首页试玩

从源码构建只需要 Node.js 20 或更新版本。在仓库根目录执行构建命令。

```sh
npm run build
```

有 Python 3 时，用 `npm run serve` 启动本机站点。首页可以直接换掉两路交会处的元件。合流室把 7 和 1 汇成 8，蓄留井放行原来的 7，分岔闸把 7 送去侧路。取消释放滴，珠滴就会等待。用「单步」控制时序，或点「看行迹」查看一次抵达的来处。 [中文首页](http://localhost:4173/) · [English home](http://localhost:4173/en.html)

想追查为什么多出了一点容量，可以点击读数下方的 **打开调查《许可的重量》**。第一次进案时，两台机器接收同一组输入。

- **试玩** 的路线分为六关启蒙和五份调查档案。选一站查看对应关卡的初始蓝图和任务，再进工作台。已完成的关卡会在路线中标记。
- **探索** 可以先运行或单步观察五台大师机器。珠滴抵达会在机器下方留下一枚真实刻点。打开工作台后可以继续研究输入、探针与行迹。也可从这里进入空白台。

进入工作台后，点击左上角 **RILL** 可返回首页，标题旁的链接可以回到关卡路线或图鉴。浏览器地址可分享当前关卡或机器。中英文网站在同一来源共用浏览器进度。

双击 `dist/RILL-Studio.html` 或 `dist/RILL-Studio-en.html` 可以离线进入工作台。两个单文件都带首页、蓝图和判题 Worker。要在离线文件或浏览器之间携带实验，可以用 RILLX1 标本。源码包为 `dist/RILL-Studio-source.zip`。

## 先让第一滴抵达

1. 在网站的 **试玩 → 六关启蒙** 选中第一站，点击 **进工作台**，进入《曲折的第一滴》。导轨已经选中。沿浅色虚线从 `in` 按住拖到 `out`，转角随笔画接好。右键拖动可以擦除。
2. 按 **▶ 试跑**。沿指引铺出的线路会在 **T21** 送出 **7**。断口和抵达都显示在下方时序仪，点 **定位断口** 可回到出错格。
3. 点出口上的数值，或点 **看它走过的路**。朱红线沿实际事件来处展开。按 **检验线路** 会用独立的一组输入验关，其中也有携带 **0** 的珠滴。零值珠滴同样占据线路、触发材料并被收集。

## 再查一份证词

从顶栏进入 **迟到的证词**，首案是《许可的重量》。机器应当等到许可，然后原样放行数据。

1. 按 **重演对照**。常规样例的 `release` 是 0，手中机器 A 和对照 B 都在 **T28** 送出 7。
2. 点 `release` 下方的 **＋**，把它改成 1，再重演。A 送出 **8**，B 仍送出 **7**。
3. 点出口读数或 Chronograph 里的 **首次分歧**。时间轴旁会保留 T28 的 A/B 读数，画布标出 A 在 T15 把 `7` 和 `1` 合为 `8` 的那一格。点 A 或 B 切换行迹，点 **记录 ↗** 查看该路实际发生的事件。
4. 点 **进入检修**。虚线框标出可改的格子，右栏给出行为目标。找到反例并通过 **验证修复** 后，案子才会完成。需要提示时，展开 **调查札记**。
5. 结案后，点 **下载修复对照标本**。在另一份 RILL 的 **档案 → 打开实验标本** 中选取这个 JSON，便能用当时的反例重新比较原机器 A 和你修好的机器 B。

也可以下载[首案修复对照标本](docs/examples/permission-before-after.experiment.json)，直接重演这次实验。在任一工作台打开 **档案 → 打开实验标本**，选择下载的 JSON。原机器与修复后的机器会重新运行保存的输入，在 T28 分别送出 8 和 7。[这项功能的 Kiro CLI 规格](.kiro/specs/repair-specimen/requirements.md)说明了为什么导出需要同时具备已记录的反例和通过验证的修复。

## 工作台的四种用法

| 入口 | 可以做什么 |
| --- | --- |
| **六关启蒙** | 从导轨铺线开始，依次学会复制、等待、进位、受控分支和反馈。每关的「参考与重置」可打开参考解。 |
| **迟到的证词** | 在五份案子里改输入、寻找反例、追踪输出，并在约束范围内修复结构。 |
| **大师图鉴** | 拆读选择器、四位加法器、三值排序网络、三重反馈回路和有限状态机。 |
| **空白台** | 搭自己的机器，安排输入，固定一个对照，再比较修改前后的真实运行。 |

点击当前模式或左上角的目录按钮，可以浏览该模式的机器与关卡。悬停材料先读用途，点击材料展开规则与队列。启蒙 03 起可用 **探针** 点击格子，在时序仪里观察它的发射和收集事件。再次点击同格即可移除。

**档案**可以导出 RILL1 蓝图和 RILLX1 标本。蓝图携带格子、方向、参数和种子。标本还保存输入时序、观察范围、回看位置、札记和已固定的对照，导入时重新执行。作者写下的名称、端口和札记按原文保留。

快捷键可在右上角 **?** 查看。用 **Space** 运行或暂停，**.** 单步，**,** 回退一拍，**R** 转向，**F** 适配视野。**◌** 可关闭独立的庭院光影、白瓷球和环境声。

## 从源码看一滴怎样走完

浏览器和 CLI 使用同一个确定性引擎。十二种材料按照格子朝向和实际到达顺序处理珠滴，房间需要的搭档会排队等待。试跑观察当前输入，独立验收器则用行为合同检查机器，合法的不同线路也可以通过。回放从初态或保留的检查点重建事件，因果追踪来自引擎的消费与产生记录。庭院的三维运动独立于这台机器。

| 想找什么 | 从这里进入 |
| --- | --- |
| 执行规则、网格与编码 | [引擎](src/engine.mjs) · [语言规范](docs/LANGUAGE.md) |
| 时序、回溯与来源记录 | [回放模块](src/chronicle.mjs) · [时间与来源](docs/TEMPORAL.md) |
| 画布、播放、输入与双语界面 | [Studio 源码](src/studio/) · [Quiet Architecture](docs/QUIET-ARCHITECTURE.md) |
| 机器手算、参考线路与六关基准 | [机器手册](docs/MACHINES.md) · [大师蓝图](blueprints/) · [关卡蓝图](campaign/) |
| 案件机制与修复约束，含解法 | [调查规范](docs/INVESTIGATIONS.md) · [调查蓝图](investigations/) |
| 验收口径和计算表达边界 | [验证合同](docs/VALIDATION.md) · [表达能力](docs/EXPRESSIVENESS.md) |

## 复跑验证

```sh
npm test
npm run verify:all
npm run build
npm run verify:freeze
npm run audit:quiet
```

- `npm test` 检查材料规则、真实蓝图、保存恢复、回放与来源记录。
- `npm run verify:all` 用实际蓝图验算大师机器、六关启蒙与五份调查。报告由命令生成到 `reports/`。
- `npm run verify:freeze` 对照基线核验 35 个保护文件，其中包括引擎、验收器和 28 份 JSON。先构建，再用 `npm run audit:quiet` 审计当前产物的布局、绘制、铺轨、庭院物理和声音。
- 装好 Python Playwright 和 Chromium 后，可以复跑最终单文件的浏览器交互。用英文文件路径运行同一脚本即可检查英文版。

```sh
python -m pip install playwright
python -m playwright install chromium
python tools/quiet-browser-smoke.py --html dist/RILL-Studio.html \
  --report-dir reports/quiet/browser-zh --screenshots artifacts/browser-zh
```

单独验算自己做的机器时，将导出的 JSON 交给对应合同。

```sh
node tools/verify.mjs --level 04-carry --blueprint my-solution.json
node tools/verify-investigations.mjs --case 03-overtake --blueprint my-repair.json --report-dir reports/my-repair
```

`dist/`、常规 `reports/` 与截图都是本机构建或验证的输出。冻结基线随仓库提供。浏览器结果和早期版本记录的查找方式见 [Quiet Architecture 的验证章节](docs/QUIET-ARCHITECTURE.md#验证与证据边界)。

公开分支 `main` 构建通过后，GitHub Pages 部署 `dist/rill-web.zip` 中的文件。网站的源码下载包包含两份受 Git 跟踪的冻结基线。

## 许可

RILL 的原创程序、内置机器与关卡、随附的构建和使用说明采用 GNU 通用公共许可证第 3 版（仅此版本，`GPL-3.0-only`）。独立参赛影片及其配乐是单独的作品。[许可证全文](LICENSE)。
