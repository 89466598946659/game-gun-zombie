import type { Game } from './game'

// 只对环境做连续曝光。材质使用离散色温，避免 Canvas 为每一帧重建染色图集。
const sky = [0xffefdc, 0xffbd99, 0xa5b7c7, 0x798ab2, 0x657497]
const ambient = [0xfff5e8, 0xffd4af, 0xd1e1f1, 0xaabddd, 0x91a7d2]

export function lighting(game: Game, motion: boolean) {
  const time = motion ? game.elapsed : 0
  const wave = game.plan.weather
  const hospital = game.map === 'hospital'
  const lab = game.map === 'lab'
  const alert = lab && (game.podWarning || game.rushUntil > game.elapsed)
  const outage = game.blackout
  const search = game.map === 'forest' && game.light > 0
  const rain = !game.plan.indoor && wave >= 3
  const storm = rain && wave === 4
  // 主闪光与原有第 4 秒雷暴同步，短暂余辉后再亮一次。
  const t = time % 9 - 4
  const flash = storm && motion ? Math.max(0, 1 - Math.abs(t) / .16, .48 - Math.abs(t - .24) * 5) : 0
  const warning = alert ? .72 + .24 * Math.sin(time * 6) : .33 + .09 * Math.sin(time * 2)
  let background = flash > .4 ? 0xcadaff : sky[wave]
  let surface = flash > .4 ? 0xf3faff : ambient[wave]
  if (hospital) {
    background = outage ? 0x435267 : game.light ? 0xffedd0 : 0xd2eeff
    surface = outage ? 0x667997 : game.light ? 0xffe3b4 : 0xc2ddec
  } else if (lab) {
    background = alert ? 0xffa7a1 : 0xcbe8f4
    surface = alert ? 0xffada1 : 0xb5dce8
  } else if (search) {
    surface = 0xffefd1
  }
  const shadow = game.plan.indoor ? .06 : search ? -.2 : wave < 2 ? -.14 : -.045
  return { time, wave, hospital, lab, alert, outage, search, rain, storm, flash, warning, background, surface, shadow }
}
export type Lighting = ReturnType<typeof lighting>
