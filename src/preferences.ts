import type { Channel, GameAudio } from './audio'
import type { Renderer } from './render'

const key = 'outpost-07.preferences-v1'

export function configure(shell: HTMLElement, renderer: Renderer, audio: GameAudio, pause: () => void) {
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
    // Keep the HTML defaults if storage is blocked or damaged.
  }

  let musicLevel = music.defaultValue
  function apply() {
    const musicOn = music.valueAsNumber > 0
    if (musicOn) musicLevel = music.value
    musicButton.textContent = musicOn ? '音乐 开' : '音乐 关'
    musicButton.setAttribute('aria-pressed', String(!musicOn))
    audio.volume = volume.valueAsNumber / 100
    for (const { channel, input } of mix) audio.setChannel(channel, input.valueAsNumber / 100)
    renderer.crosshair = crosshair.value
    renderer.setQuality(quality.value === 'low')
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
      // Settings are still active for this session.
    }
  }
  dialog.addEventListener('close', save)
  // The toggle moves the music slider, so both controls always agree and the choice is remembered.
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
