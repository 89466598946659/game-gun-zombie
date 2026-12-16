# 第七哨站 · 仓库开发约定

这是一个使用 Vite、严格模式 TypeScript、PixiJS 8 和 Web Audio API 的纯前端游戏。运行时素材随项目打包，最高分保存在当前浏览器。继续沿用静态部署方式。涉及服务端、账号、外部 API 或 CDN 的变更需要有明确需求。

## 代码职责

| 文件 | 职责 |
| --- | --- |
| `src/game.ts` | 波次、敌人、武器、计分、补给和游戏阶段 |
| `src/render.ts` | PixiJS 场景、透视投影、瞄准镜和命中测试 |
| `src/main.ts` | 帧循环、鼠标和触屏输入、HUD、面板和本地存档 |
| `src/audio.ts` | Web Audio 音效、音量分组和合成备用音 |
| `src/samples.ts` | 录音素材的加载、解码和随机轮换 |
| `index.html`、`src/style.css` | 页面结构和响应式布局 |
| `assets/` | 实际参与构建的游戏素材 |

- 玩法规则集中在 `Game`，保持它可脱离浏览器运行。画面和输入围绕既有状态更新。
- 保持桌面和触屏的现有操作。修改输入、波次或武器配置时，同步检查游戏内提示和 README 的相关说明。
- 保留现有最高分存档键 `outpost-07.high-score`。更改存档结构时处理已有记录。
- 依赖统一用 pnpm 管理。依赖有改动时同步 `package.json` 和 `pnpm-lock.yaml`。游戏素材通过本地资源导入。
- `dist/`、`node_modules/`、`.pnpm-store/` 和 `generated_images/` 是构建产物、依赖缓存或素材原稿的存放位置。提交实际使用的素材和源码。提交或推送到远程前确认用户已授权。

## 按任务读取技能

| 任务 | 读取 |
| --- | --- |
| 改场景、敌人显示、准星、开镜、命中区域或画布尺寸 | [outpost-pixi-rendering](skills/outpost-pixi-rendering/SKILL.md) |
| 改波次、敌人、武器、伤害、补给、计分或结算 | [outpost-gameplay](skills/outpost-gameplay/SKILL.md) |
| 验证浏览器里的游戏流程、输入或响应式表现 | [outpost-browser-check](skills/outpost-browser-check/SKILL.md) |

## 验证改动

运行 `pnpm check` 检查 TypeScript。涉及运行时代码、依赖或素材时运行 `pnpm build`，按影响范围在浏览器验证实际操作。浏览器验收结果应说明实测路径、相关渲染后端和未覆盖项。仅改文档时检查差异、链接和技能格式即可。
