import type { Renderer } from './render'
import type { Game } from './game'

// 性能面板（F3）。返回一个逐帧调用的函数，面板隐藏时直接跳过。
export function monitor(renderer: Renderer) {
  const panel = document.querySelector<HTMLElement>('#diagnostics')!
  const toggle = document.querySelector<HTMLInputElement>('#show-diagnostics')!
  let start = 0
  let frames = 0
  let enabled = false
  function reset() {
    frames = 0
    start = 0
  }
  function show(value: boolean) {
    reset()
    enabled = toggle.checked = value
    panel.hidden = !enabled
  }
  toggle.addEventListener('change', () => show(toggle.checked))
  toggle.form?.addEventListener('reset', () => show(false))
  document.addEventListener('visibilitychange', reset)
  window.addEventListener('keydown', event => {
    if (event.code !== 'F3' || event.altKey || event.ctrlKey || event.metaKey) return
    event.preventDefault()
    if (!event.repeat) show(!enabled)
  })

  return (now: number, game: Game) => {
    if (!enabled) return
    const elapsed = now - start
    if (start) {
      frames++
      // 取半秒内的平均值，让数字稳定易读。
      if (elapsed < 500) return
    }
    const { backend, resolution, quality, particles } = renderer.diagnostics
    const ms = frames ? elapsed / frames : 0
    const timing = game.phase === 'ready' ? '等待部署' : ms ? `${Math.round(1000 / ms)} FPS   ${ms.toFixed(1)} ms` : '采样中…'
    panel.textContent = [
      timing, `${backend} · ${quality}`, resolution,
      `存活 ${game.livingEnemies}   粒子 ${particles}`,
    ].join('\n')
    start = now
    frames = 0
  }
}
