# RILL 3.1.0

[打开仪器台](https://indeliblevivi.github.io/rill/) · [中文离线单文件](https://indeliblevivi.github.io/rill/RILL-Studio.html) · [English](README.en.md)

| [![深夜观测室，两条谱系从标有井号的源帧经过汇合点，抵达两个同值出口铭牌](docs/media/twin-sevens-dark.png)](docs/media/twin-sevens-dark.png) | [![纸面上的三个反馈回路，右侧相位盘记录三路出口的到达时刻](docs/media/three-tides-phase.png)](docs/media/three-tides-phase.png) |
|:---|:---|
| **同值之证** · T22，两台机器都交出 7。朱红实线来自第二滴，青灰虚线来自第一滴。 | **三重潮汐** · 三个回路每隔 11、13、17 拍返回。相邻拍上的抵达在盘内连成弦。 |

RILL 是一台可以在浏览器里搭建的计算仪器。程序就是网格。你铺好导轨、转动闸门、接上迟滞室，一滴带着非负整数的水就会沿这条线路运行。点一下出口，可以追到它从哪个入口、在哪一拍出发。

## 在画布上试一次

网页和离线版都从全屏《同值之证》开始播放。两台机器在 T22、T23 先后交出两个 7，游标随后停在 T28。看同一次出口读数，A 的 `7 · #2` 来自 `data#2 · T1`，B 的 `7 · #1` 来自 `data#1 · T0`。弧线在 `(12,5)` 的公共轨道会合。

- **调回原序。** 拖动上方 `(8,5)` 迟滞室，将延迟从 8 调到 9，再把下方 `(8,8)` 从 4 调到 3。游标仍在 T28，两路读数随即显示「谱系已对齐」。在参数格上滚动滚轮，或选中后按 ↑／↓，也能逐拍调节。迟滞室 `delay`、溢流室 `sieve` 和定量井 `stamp` 共用这套操作，保留当前时刻和播放状态。
- **听一条回路变慢。** 打开《三重潮汐》，33 个元件持续运转。调长一处延迟，听出口的叩击拉开间距，也看相位盘上的刻点与弦线改变。[打开三重潮汐](https://indeliblevivi.github.io/rill/#stage/three-tides)
- **让零通过。** 《静默之井》只用三格。A 的蓄留井已经收到一滴 0，一直等着另一侧的许可。B 在 T2 送出 0。画面停在 T3 时点虚线框，换成「导轨」，就能在原时刻看到 A 的零值出口记录。[打开静默之井](https://indeliblevivi.github.io/rill/#stage/silent-starvation) · [阻塞与换件实拍](docs/media/silent-starvation.png)

## 材料、时钟与观察

十二种材料按朝向、入口队列和离散时钟执行。同一张网格接收同一组定时输入，每次都产生相同的输出。容量为 0 的珠滴照常占据队位，也能释放另一滴。若队列里仍有珠滴、机器却已无后续活动，工作台会标出阻塞位置和缺少的入口。

将两张网格作为 A、B，分别勾选**数值、时刻、来源谱系**，即可按所选条件比较同一出口的第几次抵达。底部时序条可单步、回看和展开。右上角「相位」可在任意机器上打开，最多绑定三个出口或格子探针。周期机器默认给盘面留出右侧空间。单次取证默认把线路放在中央。「声景 ♪」将材料动作和实际抵达奏成瓷质轻叩，第一次与画布或播放键交互即可解锁声音。

## 搭建、调查与交换

| 模式 | 可以做什么 |
| --- | --- |
| 六关启蒙 | 从 `in` 拖到 `out` 铺出第一条路，再学习复制、会合、进位、选择与反馈。 |
| 迟到的证词 | 在六份调查档案中改变输入、找出首次分歧、追查原因并验算修复。 |
| 大师图鉴 | 拆读五台机器，包括选择器、四位加法器、排序网络、节奏机和有限状态机。 |
| 空白台 | 自由搭建，将当前网格固定为对照 B，再修改 A，用同一组输入重演。 |

「档案 → 保存当前实验」导出 RILLX1 标本，带走网格、可选的对照、输入时序、比较合同、观察窗、游标、声部绑定和札记。在另一语言版本打开，网格会重新产生记录。也可单独导出 RILL1 蓝图。[同值之证标本](docs/examples/twin-sevens.experiment.json) · [许可的重量，修复前后标本](docs/examples/permission-before-after.experiment.json)

## 离线构建与复跑

Node.js 20 或更新版本即可构建，构建器只使用 Node 标准库。

```sh
npm run build
```

双击 `dist/RILL-Studio.html`（中文）或 `dist/RILL-Studio-en.html`（英文）即可离线使用。安装 Python 3 后也可以执行 `npm run serve`，访问本机 `http://localhost:4173/`。两个单文件放在同一目录即可切换语言。

```sh
npm test
npm run verify:all
npm run verify:build
```

三条命令分别检查单测、真实机器与关卡合同、双语网页与单文件。视觉验收另用 Python Playwright 和配套 Chromium。在已激活的 Python 虚拟环境中执行以下命令，最后一项会将六张截图和实测数据写入 `artifacts/v31-audit/`。

```sh
python3 -m pip install playwright
python3 -m playwright install chromium
npm run test:browser
python3 tools/v31-visual-audit.py
```

[材料规则](docs/LANGUAGE.md) · [时钟与来源](docs/TEMPORAL.md) · [五台机器](docs/MACHINES.md) · [调查指南](docs/SECOND-LIFE-GUIDE.md) · [验算设计](docs/VALIDATION.md)

RILL 的原创程序、内置机器与关卡、随附的构建和使用说明采用 GPL-3.0-only。独立参赛影片及配乐为单独作品。[许可证全文](LICENSE)
