import type { GameAudio } from './audio'
import type { Renderer } from './render'

const key = 'outpost-07.preferences-v1'

export function configure(shell: HTMLElement, renderer: Renderer, audio: GameAudio, pause: () => void) {
  const dialog = document.querySelector<HTMLDialogElement>('#preferences')!
  const volume = dialog.querySelector<HTMLInputElement>('#volume')!
  const sensitivity = dialog.querySelector<HTMLInputElement>('#sensitivity')!
  const quality = dialog.querySelector<HTMLSelectElement>('#quality')!
  const crosshair = dialog.querySelector<HTMLSelectElement>('#crosshair')!
  const fullscreen = document.querySelector<HTMLButtonElement>('#fullscreen')!
  const controls = [volume, sensitivity, quality, crosshair]
  try {
    const saved = JSON.parse(localStorage.getItem(key) ?? '{}')
    for (const field of controls) {
      if (typeof saved[field.id] !== 'string') continue
      field.value = saved[field.id]
      if (field instanceof HTMLSelectElement && !field.value) field.selectedIndex = 0
    }
  } catch {
    // Keep the HTML defaults if storage is blocked or damaged.
  }

  function apply() {
    audio.volume = volume.valueAsNumber / 100
    renderer.crosshair = crosshair.value
    renderer.setQuality(quality.value === 'low')
    for (const input of [volume, sensitivity]) {
      dialog.querySelector('output[for="' + input.id + '"]')!.textContent = input.value + '%'
    }
  }
  apply()
  dialog.addEventListener('input', apply)
  dialog.querySelector('#reset-settings')!.addEventListener('click', () => {
    dialog.querySelector('form')!.reset()
    apply()
  })
  dialog.addEventListener('close', () => {
    try {
      localStorage.setItem(key, JSON.stringify(Object.fromEntries(controls.map(f => [f.id, f.value]))))
    } catch {
      // Settings are still active for this session.
    }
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
  return { dialog, toggleScreen, get sensitivity() { return sensitivity.valueAsNumber / 100 } }
}
