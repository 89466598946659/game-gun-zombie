import type { Renderer } from './render'
import type { Game } from './game'

// 性能面板（F3）。返回一个逐帧调用的函数，面板隐藏时直接跳过。
export function monitor() {
  const panel = document.querySelector<HTMLElement>('#diagnostics')!
  const toggle = document.querySelector<HTMLInputElement>('#show-diagnostics')!
  let start: number | undefined
  let firstFrame = 0
  let phase: Game['phase'] | undefined
  let enabled = false
  function reset() {
    start = undefined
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

  return (now: number, game: Game, renderer?: Renderer) => {
    if (!enabled) return
    if (!renderer) {
      if (panel.textContent !== '等待部署') panel.textContent = '等待部署'
      return
    }
    // RAF 在暂停时仍会回调，只有真正提交给 PixiJS 的画面才计入 FPS。
    const elapsed = start === undefined || phase !== game.phase ? 0 : now - start
    if (elapsed && elapsed < 500) return
    const frames = renderer.renderedFrames - firstFrame
    const { backend, resolution, quality, particles } = renderer.diagnostics
    let timing = '采样中…'
    if (game.phase === 'ready') timing = '等待部署'
    else if (elapsed && !frames) timing = '0 FPS   静止画面'
    else if (elapsed) timing = `${Math.round(frames * 1000 / elapsed)} FPS   ${(elapsed / frames).toFixed(1)} ms`
    panel.textContent = [
      timing, `${backend} · ${quality}`, resolution,
      `存活 ${game.livingEnemies}   粒子 ${particles}`,
    ].join('\n')
    start = now
    firstFrame = renderer.renderedFrames
    phase = game.phase
  }
}
