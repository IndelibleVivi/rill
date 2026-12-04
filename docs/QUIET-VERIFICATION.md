# 工作台验证

数值合同、工作台交互和构建检查分别运行。浏览器测试使用生成后的中英文网页入口和单文件离线入口。

## 本地复跑

```sh
npm test
npm run verify:all
npm run build
npm run verify:build
npm run test:browser
python3 tools/v31-visual-audit.py
```

- `npm test` 覆盖物理引擎、回放与对照、取证，以及相位和声景。声景测试用真实引擎事件驱动 Web Audio 替身，检查空载、实际抵达、两路音色映射、回放与改音、静音和分歧提示的调度。
- `npm run verify:all` 实际执行大师机器、关卡和调查行为合同。合法的不同线路仍可通过。
- `npm run verify:build` 检查中英文入口的标记、本地资源嵌入、应用脚本与 Worker 语法、版本和入口清单。
- `npm run test:browser` 需要 Python Playwright 和 Chromium。它在桌面与窄屏检查网页入口，并从 `file://` 启动离线版。脚本支持用 `--dist` 指定构建目录，以及用 `--browser` 指定 Chromium 可执行文件。

`tools/v31-visual-audit.py` 从中英离线文件操作三台仪器，也核对网页根入口。它测量遮挡矩形的并集，读取实际 Canvas 像素，用原生鼠标拖拽与滚轮核对当前 tick、参数及相机。生成的六张截图和实测 JSON 在 `artifacts/v31-audit/`。可用 `--browser` 指定 Playwright 的 Chromium headless shell。

### 补充检查

```sh
node tools/quiet-strokes-audit.mjs
node tools/studio-dialog-audit.mjs
python3 tools/home-browser-smoke.py
```

连续画轨审计把手势交给生产笔画编译器，再执行实际引擎与关卡验收。弹窗检查使用轻量 DOM 替身，覆盖导入、标本往返、调度、见证与修复交付。首页冒烟脚本用 Playwright 检查网站入口的交互，可通过 `--output` 指定截图和报告目录。

### 历史归档

`npm run verify:archive-v2` 从 Git 中的固定 v2 树读取冻结清单并校验历史文件。只下载源码 ZIP 的环境不含该 Git 对象。旧版检查说明、独立庭院及环境音频的审计、视口夹具和当时的实测范围可从固定版本查看。[v2 验证说明](https://github.com/IndelibleVivi/rill/blob/4e4ea2fdfdd5b4aea6cf7db5ab10c18da1f4f253/docs/QUIET-VERIFICATION.md)

<a id="5-本轮最终-chrome-实测收据"></a>

历史浏览器收据见固定版本说明的对应章节。[v2 Chrome 实测收据](https://github.com/IndelibleVivi/rill/blob/4e4ea2fdfdd5b4aea6cf7db5ab10c18da1f4f253/docs/QUIET-VERIFICATION.md#5-本轮最终-chrome-实测收据)
