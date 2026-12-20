import type { Channel, GameAudio } from './audio'
import type { Renderer } from './render'

const key = 'outpost-07.preferences-v1'

// 设置弹窗、音乐开关和全屏。控件 id 同时用作本地存储中的字段名。
export function configure(shell: HTMLElement, getRenderer: () => Renderer | undefined, audio: GameAudio, pause: () => void) {
  const dialog = document.querySelector<HTMLDialogElement>('#preferences')!
  const volume = dialog.querySelector<HTMLInputElement>('#volume')!
  const mix = (['music', 'ambience', 'combat'] as Channel[]).map(channel => ({
    channel, input: dialog.querySelector<HTMLInputElement>(`#${channel}-volume`)!,
  }))
  const sensitivity = dialog.querySelector<HTMLInputElement>('#sensitivity')!
  const quality = dialog.querySelector<HTMLSelectElement>('#quality')!
  const crosshair = dialog.querySelector<HTMLSelectElement>('#crosshair')!
  const musicButton = document.querySelector<HTMLButtonElement>('#music')!
  const music = mix[0].input
  const fullscreen = document.querySelector<HTMLButtonElement>('#fullscreen')!
  const sliders = [volume, ...mix.map(({ input }) => input), sensitivity]
  const controls = [...sliders, quality, crosshair]
  try {
    const saved = JSON.parse(localStorage.getItem(key) ?? '{}')
    for (const field of controls) {
      if (typeof saved[field.id] !== 'string') continue
      field.value = saved[field.id]
      if (field instanceof HTMLSelectElement && !field.value) field.selectedIndex = 0
    }
  } catch {
    // 存储不可用或数据损坏时，沿用 HTML 中的默认值。
  }

  let musicLevel = music.defaultValue
  function applyDisplay() {
    const renderer = getRenderer()
    if (!renderer) return
    renderer.crosshair = crosshair.value
    renderer.setQuality(quality.value === 'low')
  }
  function apply() {
    const musicOn = music.valueAsNumber > 0
    if (musicOn) musicLevel = music.value
    musicButton.textContent = musicOn ? '音乐 开' : '音乐 关'
    musicButton.setAttribute('aria-pressed', String(!musicOn))
    audio.volume = volume.valueAsNumber / 100
    for (const { channel, input } of mix) audio.setChannel(channel, input.valueAsNumber / 100)
    applyDisplay()
    for (const input of sliders) {
      dialog.querySelector('output[for="' + input.id + '"]')!.textContent = input.value + '%'
    }
  }
  apply()
  dialog.addEventListener('input', apply)
  dialog.querySelector('#reset-settings')!.addEventListener('click', () => {
    dialog.querySelector('form')!.reset()
    apply()
  })
  function save() {
    try {
      localStorage.setItem(key, JSON.stringify(Object.fromEntries(controls.map(f => [f.id, f.value]))))
    } catch {
      // 设置在本次打开期间仍然有效。
    }
  }
  dialog.addEventListener('close', save)
  // 音乐开关直接移动音乐滑块，两处始终一致，选择也会被记住。
  musicButton.addEventListener('click', () => {
    music.value = music.valueAsNumber > 0 ? '0' : musicLevel
    apply()
    save()
  })
  document.querySelector('#settings')!.addEventListener('click', () => {
    pause()
    dialog.showModal()
  })

  function syncScreen() {
    const full = document.fullscreenElement === shell || shell.classList.contains('expanded')
    fullscreen.textContent = full ? '退出全屏' : '全屏'
    fullscreen.setAttribute('aria-pressed', String(full))
  }
  // 浏览器不支持原生全屏时（如 iPhone），改为铺满窗口。
  async function toggleScreen() {
    if (document.fullscreenElement) {
      await document.exitFullscreen()
    } else if (shell.classList.contains('expanded')) {
      shell.classList.remove('expanded')
    } else {
      try {
        await shell.requestFullscreen()
      } catch {
        shell.classList.add('expanded')
      }
    }
    syncScreen()
  }
  fullscreen.addEventListener('click', toggleScreen)
  document.addEventListener('fullscreenchange', syncScreen)
  return { dialog, toggleScreen, applyDisplay, get sensitivity() { return sensitivity.valueAsNumber / 100 } }
}
