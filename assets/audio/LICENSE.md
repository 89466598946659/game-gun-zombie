# 音频素材来源与授权

## CC0 素材

下表的 MP3 取自 OpenGameArt 上以 [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) 发布的素材。CC0 允许商用、修改和再分发，不要求署名。授权信息于 2026-12-16 在各素材页面核对。

| 文件 | 来源 | 授权 | 原始文件 |
| --- | --- | --- | --- |
| `reload-out`、`reload-charge` | [gun reload sounds](https://opengameart.org/content/gun-reload-sounds) | CC0 | `assaultriflereload1_0.wav` |
| `reload-in` | 同上 | CC0 | `gunreload1.wav` |
| `reload-bolt` | 同上 | CC0 | `shotguncock_0.wav` |
| `groan-walker-1` 至 `4` | [zombies sound pack](https://opengameart.org/content/zombies-sound-pack) | CC0 | `zombie-16`、`17`、`18`、`21` |
| `groan-walker-5`、`6` | [zombie moans](https://opengameart.org/content/zombie-moans) | CC0 | `darsycho__zombie-moans_0.ogg` |
| `groan-runner-*` | [zombies sound pack](https://opengameart.org/content/zombies-sound-pack) | CC0 | `zombie-9`、`10`、`12`、`19` |
| `groan-heavy-*` | 同上 | CC0 | `zombie-4`、`15`、`20` |
| `step-*` | [42 snow and gravel footsteps](https://opengameart.org/content/42-snow-and-gravel-footsteps) | CC0 | `Walking_on_snow_covered_gravel_02`、`05` 至 `09` |
| `rain-loop` | [rain loopable](https://opengameart.org/content/rain-loopable) | CC0 | `1.ogg` |
| `wind-loop` | [mild wind background noise](https://opengameart.org/content/mild-wind-background-noise) | CC0 | `wind background noise 2.wav` |
| `thunder-1` | [rain, long thunder](https://opengameart.org/content/rain-long-thunder) | CC0 | `rain-thunder.ogg` |

## 有声喵素材

下表的 MP3 由项目成员从[有声喵](https://www.youshengmiao.com/)获取，来源信息由该成员提供。2026-12-16 查阅其官网公开页面，未找到音效素材的授权条款，登录后的内容未查阅。**商用和再分发许可尚待向有声喵确认。**

| 文件 | 来源 | 授权 | 原始文件名 |
| --- | --- | --- | --- |
| `shot-carbine` | 有声喵 | 待确认 | `枪声 1.mp3` |
| `shot-burst-*` | 有声喵 | 待确认 | `连续枪声.mp3` |
| `shot-marksman` | 有声喵 | 待确认 | `枪声+换弹.mp3` |
| `reload-burst-out`、`reload-burst-in` | 有声喵 | 待确认 | `ak47 换弹.mp3` |
| `start`、`click` | 有声喵 | 待确认 | `点击开始进入.mp3` |
| `thunder-2` | 有声喵 | 待确认 | `打雷声.mp3` |
| `music-loop` | 有声喵 | 待确认 | `背景音乐.mp3` |

## 爱给网素材

下表的 MP3 于 2026-12-20 由项目成员从[爱给网](https://www.aigei.com/)获取，来源信息由该成员提供。爱给网的授权按单个素材标注，常见的有 CC0、CC BY（须署名）、CC BY-NC（禁止商用）和站内授权（个人或商用范围以素材页为准）。目前未记录各素材页面链接和授权类型。**公开发布前需逐个在素材页面确认授权，并补上链接和署名要求。**

| 文件 | 来源 | 授权 | 原始文件名 |
| --- | --- | --- | --- |
| `shot-shotgun`、`pump-pull`、`pump-lock` | 爱给网 | 待确认 | `霰弹枪-枪声+上膛.mp3` |
| `hit-head` | 爱给网 | 待确认 | `爆头声.mp3` |
| `hit-metal` | 爱给网 | 待确认 | `子弹击中盾牌.mp3` |
| `blast-grenade` | 爱给网 | 待确认 | `手雷爆炸.mp3` |
| `blast-barrel` | 爱给网 | 待确认 | `油桶爆炸.mp3` |
| `groan-screamer-1`、`groan-screamer-2` | 爱给网 | 待确认 | `尖叫者声音.mp3` |
| `defeat` | 爱给网 | 待确认 | `游戏失败声效.mp3` |
| `hit-fence` | 爱给网 | 待确认 | `栅栏撞击.mp3` |

## 补充说明

脚步原始录音来自 Freesound 用户 Corsica_S，经其许可由 Iwan Gabovitch 剪辑并以 CC0 发布。

## 处理方式

- 所有素材经过裁剪、淡入淡出、统一响度，并转为 44.1 kHz MP3。
- 枪声按单发切开，`shot-marksman` 只取枪响部分。霰弹枪录音拆成开火、后拉和闭锁三段，后两段也用于换弹。
- 爆头和盾牌命中只保留约 0.4 秒，爆炸保留约 2.5 秒的余响，尖叫声切成两段轮换播放。
- 栅栏撞击声取约 0.74 秒，原文件左右声道相同，转为单声道。
- 失败音效去掉开头约 1.4 秒静音，保留约 2.8 秒，结尾淡出 0.5 秒。
- 背景音乐取 4 小节（约 16.7 秒）循环。
- 音乐和风雨循环在首尾做了交叉淡化，文件两端各多留 0.25 秒，循环区间见 `src/samples.ts` 的 `loopPadding`。

新增素材时沿用「类别-序号」命名，同类文件会随机轮换播放。同时在上表补充来源和授权。
