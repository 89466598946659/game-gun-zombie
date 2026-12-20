// 声音混合。有录音时播放录音，没有时全部用合成音。
// 信号路径：音乐 / 环境 / 战斗 -> 压缩器 -> 淡出 -> 总音量。界面音效直接进入总音量。
import { shotgunIndex, weapons } from './config/weapons'
import type { BlastKind } from './explosion'
import type { EnemyKind, Game } from './game'
import { loopPadding, Samples } from './samples'

// sample 和 gain 用于录音，其余参数用于合成备用音。
const shotProfiles = [
  { sample: 'shot-carbine', gain: 0.36, crack: 2400, level: 0.48, weight: 118, tail: 0.21 },
  { sample: 'shot-burst', gain: 0.7, crack: 3150, level: 0.42, weight: 145, tail: 0.16 },
  { sample: 'shot-marksman', gain: 0.42, crack: 1750, level: 0.62, weight: 82, tail: 0.29 },
  { sample: 'shot-marksman', gain: .43, crack: 1340, level: .65, weight: 74, tail: .38 },
]
// 播放速率低于 1 时音调变低，让大型敌人听起来更沉重。
// 尖叫者有专属录音 groan-screamer。TODO: 补录 groan-spitter.mp3，缺失时沿用变调低吼。
const groans = {
  screamer: { sample: 'groan-runner', rate: 1.6 },
  spitter: { sample: 'groan-heavy', rate: .88 },
  bomber: { sample: 'groan-heavy', rate: 1.23 },
  shield: { sample: 'groan-walker', rate: .8 },
  walker: { sample: 'groan-walker', rate: 0.92 },
  runner: { sample: 'groan-runner', rate: 1.04 },
  heavy: { sample: 'groan-heavy', rate: 0.76 },
  boss: { sample: 'groan-heavy', rate: 0.6 },
}
const stepRates = { screamer: 1.1, spitter: .92, bomber: 1.05, shield: .86, walker: 0.95, runner: 1.12, heavy: 0.75, boss: 0.65 }

type Cue = 'metal' | 'pump-pull' | 'pump-lock' | 'click' | 'alarm' | 'freeze' | 'hit' | 'headshot' | 'reload' | 'empty' | 'loaded' | 'start'

export type Channel = 'music' | 'ambience' | 'combat'
// 界面音效不经过场景输出，暂停和补给时按钮仍有声音。
type Bus = Channel | 'ui'
export type Scene = 'cover' | 'battle' | 'silent'

export class GameAudio {
  private samples = new Samples()
  private levels: Record<Channel, number> = { music: 1, ambience: 1, combat: 1 }
  private buses?: Record<Bus, GainNode>
  private reloadSounds: AudioBufferSourceNode[] = []
  // 霰弹枪换弹正在用上膛录音。
  private racking = false

  constructor() {
    // 录音加载完成之前，或加载失败时，都使用合成音。
    void this.samples.load(() => this.syncOutput())
      .catch(error => console.warn('无法加载音效素材，使用合成音', error))
  }

  loadBattle() { this.samples.loadBattle() }

  setChannel(channel: Channel, value: number) {
    this.levels[channel] = value
    const bus = this.buses?.[channel]
    bus?.gain.setTargetAtTime(value, bus.context.currentTime, 0.015)
  }

  private silent = false
  private level = 1
  private master?: GainNode

  set volume(value: number) {
    this.level = value
    if (this.master) this.master.gain.setTargetAtTime(value, this.master.context.currentTime, 0.015)
  }
  private currentScene: Scene = 'silent'
  private nextStep = 0
  private nextGroan = 1
  private nextScream = 0
  private nextBeat = 0
  private windGain?: GainNode
  private wind?: AudioBufferSourceNode
  private rain?: AudioBufferSourceNode
  private rainGain?: GainNode
  private music?: AudioBufferSourceNode
  private musicGain?: GainNode
  private musicStart = 0
  private musicOffset = 0
  private nextNote = 0
  private note = 0
  private lastTime = 0

  // audible 可能变化时调用，包括浏览器解除自动播放限制的时候。
  onchange?: () => void

  get audible() { return !this.silent && this.context?.state === 'running' }
  get muted() { return this.silent }
  set muted(value: boolean) {
    this.silent = value
    this.syncOutput()
    this.onchange?.()
  }

  set scene(value: Scene) {
    if (value !== 'battle') this.stopReload()
    this.currentScene = value
    this.syncOutput()
  }

  // 浏览器在玩家操作之前会禁止发声，因此每次输入时都尝试恢复。
  // 跳过声音按钮：如果在点击生效前就恢复声音，这次点击反而会把音乐静音。
  unlock(toggle: HTMLElement) {
    const resume = () => {
      if (!document.hidden) this.audioContext()
    }
    for (const type of ['pointerdown', 'pointerup', 'keydown']) {
      window.addEventListener(type, event => {
        if (!(event.target instanceof Node && toggle.contains(event.target))) resume()
      }, true)
    }
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) void this.context?.suspend().catch(() => {})
      else resume()
    })
    resume()
  }

  restartMusic() {
    this.music?.stop()
    this.music = undefined
    this.musicOffset = 0
  }

  // 按当前场景重建循环音。场景、静音或加载状态变化时调用。
  private syncOutput() {
    if (!this.context || !this.output || !this.fade) return
    this.output.disconnect()
    this.fade.gain.cancelScheduledValues(this.context.currentTime)
    this.fade.gain.setValueAtTime(1, this.context.currentTime)
    this.wind?.stop()
    this.wind = undefined
    this.rain?.stop()
    this.rain = undefined
    this.rainGain = undefined
    if (this.music) {
      const length = this.music.loopEnd - this.music.loopStart
      this.musicOffset = (this.musicOffset + this.context.currentTime - this.musicStart) % length
      this.music.stop()
      this.music = undefined
    }
    if (this.silent || this.currentScene === 'silent') return
    const context = this.context
    this.output.connect(this.fade)
    this.startMusic(context)
    if (this.currentScene === 'cover') return
    this.windGain = context.createGain()
    this.windGain.connect(this.buses!.ambience)
    const windSample = this.samples.pick('wind-loop')
    this.wind = windSample
      ? this.loop(context, windSample.buffer, 0.2, undefined, 0, this.windGain)
      : this.loop(context, this.noise!, 0.055, 'lowpass', 430, this.windGain)

    this.rainGain = context.createGain()
    this.rainGain.gain.value = 0
    this.rainGain.connect(this.buses!.ambience)
    const rainSample = this.samples.pick('rain-loop')
    // 下面的各波音量是按原始噪声调的。录音轻得多，需要放大到相近的响度。
    this.rain = rainSample
      ? this.loop(context, rainSample.buffer, 8, undefined, 0, this.rainGain)
      : this.loop(context, this.noise!, 1, 'bandpass', 2200, this.rainGain)
    if (!rainSample) this.rain.playbackRate.value = 0.73
  }

  private startMusic(context: AudioContext) {
    const musicSample = this.samples.pick('music-loop')
    if (!musicSample) return
    this.musicGain = context.createGain()
    this.musicGain.gain.value = 0
    this.musicGain.connect(this.buses!.music)
    this.musicGain.gain.setTargetAtTime(this.currentScene === 'cover' ? 0.5 : 0.22, context.currentTime, 0.4)
    this.musicStart = context.currentTime
    // 从上次暂停的位置继续播放，不重复开头。
    this.music = this.loop(context, musicSample.buffer, 1, undefined, 0, this.musicGain, this.musicOffset)
  }

  // 原始噪声整段循环，需要滤波。录音只在首尾留白之间循环。
  private loop(
    context: AudioContext, buffer: AudioBuffer, level: number,
    filterType?: BiquadFilterType, frequency = 0, destination: AudioNode = this.buses!.ambience, offset = 0,
  ) {
    const source = context.createBufferSource()
    source.buffer = buffer
    source.loop = true
    const gain = context.createGain()
    gain.gain.value = level
    gain.connect(destination)
    if (filterType) {
      const filter = context.createBiquadFilter()
      filter.type = filterType
      filter.frequency.value = frequency
      source.connect(filter).connect(gain)
      source.start()
    } else {
      source.loopStart = loopPadding
      source.loopEnd = buffer.duration - loopPadding
      source.connect(gain)
      source.start(0, loopPadding + offset)
    }
    return source
  }

  // 战斗中每帧调用：处理环境声、雷声、音乐、心跳和最近敌人的声音。
  update(game: Game, dt: number) {
    const context = this.context
    if (!context || this.muted) return
    const now = context.currentTime
    if (this.wind) this.wind.playbackRate.value = 0.95 + 0.1 * Math.sin(now * 0.6)
    if (this.windGain) this.windGain.gain.value = game.plan.indoor ? 0 : 1
    const rain = game.plan.indoor ? 0 : game.plan.weather === 4 ? 0.052 : game.plan.weather === 3 ? 0.032 : 0
    if (this.rainGain) this.rainGain.gain.value = rain
    if (game.elapsed < this.lastTime) this.note = this.nextNote = 0
    if (!game.plan.indoor && game.plan.weather === 4 && game.elapsed % 9 >= 4.38 && this.lastTime % 9 < 4.38) {
      if (!this.sample(context, 'thunder', 0.6, 0.9 + Math.random() * 0.2, 'ambience')) {
        this.noiseBurst(context, now, 0.94, 'lowpass', 315, 60, 0.4, 'ambience')
        this.tone(context, now, 73, 32, 1.45, 0.11, 'sine', 'ambience')
      }
    }
    this.lastTime = game.elapsed
    const urgent = game.attackers > 0 || game.rushUntil > game.elapsed || !!game.boss
    this.nextNote -= dt
    if (this.music) {
      this.musicGain!.gain.setTargetAtTime(urgent ? 0.3 : 0.22, now, 0.6)
    } else if (this.nextNote <= 0) {
      this.nextNote = urgent ? 0.38 : 0.77 - game.plan.weather * 0.06
      const pitch = [73.42, 110, 146.83, 110, 69.3, 110, 130.81, 98][this.note % 8]
      this.tone(context, now, pitch, pitch * 0.99, 1.15, urgent ? 0.048 : 0.029, 'sine', 'music')
      if (this.note % 4 === 0) this.tone(context, now, pitch * 2, pitch * 2.01, 2.4, 0.019, 'triangle', 'music')
      this.note++
    }
    this.nextBeat -= dt
    this.nextGroan -= dt
    this.nextStep -= dt
    if (game.health <= 30 && this.nextBeat <= 0) {
      this.nextBeat = 0.56 + game.health / 100
      this.tone(context, now, 85, 45, 0.17, 0.13, 'sine')
      this.tone(context, now + 0.18, 72, 39, 0.16, 0.09, 'sine')
    }
    // 切枪会取消换弹，剩余的换弹声也不应再播放。
    if (!game.reloading) this.stopReload()
    if (game.frozen > 0) return
    let nearest
    let screamer
    for (const enemy of game.enemies) {
      if (enemy.death !== null) continue
      if (!nearest || nearest.progress < enemy.progress) nearest = enemy
      if (enemy.kind === 'screamer' && (!screamer || screamer.progress < enemy.progress)) screamer = enemy
    }
    // 尖叫者头顶的音波一直在扩散，叫声单独计时，不必等它成为最近的敌人。
    // 场上没有尖叫者时把计时压到 0.3 秒以内，新出现的尖叫者很快就会出声。
    this.nextScream -= dt
    if (!screamer) this.nextScream = Math.min(this.nextScream, .3)
    else if (this.nextScream <= 0) {
      this.nextScream = 2.4 + 1.6 * Math.random()
      const volume = .28 + .4 * screamer.progress
      const variation = .94 + Math.random() * .12
      if (!this.sample(context, 'groan-screamer', volume, variation)
        && !this.sample(context, groans.screamer.sample, volume, groans.screamer.rate * variation)) {
        this.tone(context, now, 760 * variation, 430, .8, .03 + .04 * screamer.progress, 'sawtooth')
      }
    }
    if (!nearest) return
    const proximity = nearest.progress
    if (this.nextStep <= 0 && proximity > 0.42) {
      this.nextStep = nearest.kind === 'runner' ? 0.31 : nearest.kind === 'heavy' ? 0.74 : 0.53
      const rate = stepRates[nearest.kind] * (0.94 + Math.random() * 0.12)
      if (!this.sample(context, 'step', proximity * 0.45, rate)) {
        this.noiseBurst(context, now, 0.15, 'lowpass', 810, 105, proximity * 0.16)
        this.noiseBurst(context, now + 0.03, 0.18, 'bandpass', 2350, 680, proximity * 0.054)
      }
    }
    // 尖叫者的叫声由上面单独处理。
    if (this.nextGroan <= 0 && nearest.kind !== 'screamer') {
      this.nextGroan = 1.8 + 2.4 * Math.random()
      const voice = groans[nearest.kind]
      const variation = 0.94 + Math.random() * 0.12
      const volume = 0.2 + 0.45 * proximity
      if (nearest.kind === 'spitter' && this.sample(context, 'groan-spitter', volume, variation)) return
      if (this.sample(context, voice.sample, volume, voice.rate * variation)) return
      const pitch = nearest.kind === 'heavy' ? 68 : 95 + Math.random() * 32
      const level = 0.018 + 0.05 * proximity
      this.tone(context, now, pitch, pitch * 0.68, 0.85, level, 'triangle')
      this.tone(context, now, pitch * 1.04, pitch * 0.66, 0.74, level, 'triangle')
      this.noiseBurst(context, now, 0.68, 'bandpass', 510, 240, level * 2)
    }
  }
  private context?: AudioContext
  private output?: DynamicsCompressorNode
  // 失守时把场景声整体淡出。切换场景时恢复为 1。
  private fade?: GainNode
  private noise?: AudioBuffer

  // 首次使用时创建音频节点；被浏览器挂起时将其恢复。
  private audioContext() {
    if (this.muted || !window.AudioContext) return
    if (!this.context) {
      this.context = new AudioContext()
      this.context.addEventListener('statechange', () => this.onchange?.())
      this.master = this.context.createGain()
      this.master.gain.value = this.level
      this.master.connect(this.context.destination)
      this.fade = this.context.createGain()
      this.fade.connect(this.master)
      this.output = this.context.createDynamicsCompressor()
      this.output.threshold.value = -14
      this.output.ratio.value = 5
      this.output.attack.value = 0.003
      this.output.release.value = 0.14
      const bus = (level: number, destination: AudioNode) => {
        const gain = this.context!.createGain()
        gain.gain.value = level
        gain.connect(destination)
        return gain
      }
      this.buses = {
        music: bus(this.levels.music, this.output),
        ambience: bus(this.levels.ambience, this.output),
        combat: bus(this.levels.combat, this.output),
        ui: bus(1, this.master),
      }
      this.noise = this.context.createBuffer(1, Math.ceil(this.context.sampleRate * 4), this.context.sampleRate)
      const samples = this.noise.getChannelData(0)
      for (let i = 0; i < samples.length; i++) samples[i] = Math.random() * 2 - 1
      this.syncOutput()
    }
    if (this.context.state === 'suspended') void this.context.resume().catch(() => {})
    return this.context
  }

  // 播放指定武器的一声枪响，音调略有变化。
  shot(weaponIndex: number) {
    const context = this.audioContext()
    if (!context) return
    const profile = shotProfiles[weaponIndex]
    const now = context.currentTime
    if (weaponIndex === shotgunIndex) {
      // 录音缺失时，改用降调的狙击枪录音，并叠加低频合成层。
      if (this.sample(context, 'shot-shotgun', .57, .98 + Math.random() * .04)) return
      this.noiseBurst(context, now, .26, 'lowpass', 2200, 120, .44)
      this.tone(context, now, 112, 36, .23, .3, 'sine')
    }
    const rate = weaponIndex === shotgunIndex ? .79 : .97
    if (this.sample(context, profile.sample, profile.gain, rate + Math.random() * .06)) return
    const variation = 0.91 + Math.random() * 0.18

    const ring = 2600 + Math.random() * 840
    this.tone(context, now + 0.28, ring, ring * 0.97, 0.09, 0.023, 'sine')
    this.tone(context, now + 0.37, ring, ring * 0.98, 0.055, 0.01, 'sine')
    // 先是短促的爆响，再是低沉的冲击，最后是采石场岩壁的微弱回声。
    this.noiseBurst(context, now, 0.075, 'highpass', profile.crack * variation, 800, profile.level)
    this.noiseBurst(context, now, 0.12, 'lowpass', 1130, 180, profile.level * 0.54)
    this.tone(context, now, profile.weight * variation, 41, 0.105, profile.level * 0.41, 'sine')
    this.noiseBurst(context, now + 0.061, profile.tail, 'lowpass', 940, 170, profile.level * 0.16)
    this.noiseBurst(context, now + 0.124, profile.tail, 'bandpass', 510, 170, profile.level * 0.085)
    this.noiseBurst(context, now + 0.035, 0.024, 'bandpass', 2100, 950, 0.12)
  }

  blast(kind: BlastKind) {
    const context = this.audioContext()
    if (!context) return
    // TODO: 补录 blast-bomber.mp3。缺失时用降调手雷声，听起来更闷。
    const variation = .96 + Math.random() * .08
    if (this.sample(context, `blast-${kind}`, .56, variation)) return
    if (kind === 'bomber' && this.sample(context, 'blast-grenade', .56, .8 * variation)) return
    const now = context.currentTime
    const fuel = kind === 'barrel'
    const shell = kind === 'grenade'
    this.noiseBurst(context, now, .08, 'highpass', shell ? 3500 : 1450, 370, shell ? .34 : .24)
    this.tone(context, now, shell ? 182 : 119, 34, fuel ? .68 : .4, .27, 'sine')
    this.noiseBurst(context, now, fuel ? 1.1 : .56, 'lowpass', fuel ? 2150 : 1650, 90, .42)
    if (fuel) {
      this.noiseBurst(context, now + .14, .86, 'bandpass', 1150, 240, .28)
    } else {
      for (const delay of [.046, .091, .148]) {
        this.noiseBurst(context, now + delay, shell ? .036 : .082, 'bandpass',
          (shell ? 4600 : 920) * (.8 + Math.random() * .4), shell ? 1200 : 135, .14)
      }
    }
  }

  play(cue: Cue, weaponIndex = 0, reloadTime: number = weapons[weaponIndex].reload) {
    const context = this.audioContext()
    if (!context) return
    const now = context.currentTime
    if (cue === 'metal') {
      // 晚于枪声约 0.09 秒，让枪响和打在盾上的金属声能分开听出来。
      const delay = .09
      if (this.sample(context, 'hit-metal', .37, .97 + Math.random() * .06, 'combat', delay)) return
      this.tone(context, now + delay, 1450, 920, .16, .1, 'triangle')
      this.noiseBurst(context, now + delay, .09, 'bandpass', 3800, 800, .22)
      return
    }
    if (cue === 'pump-pull' || cue === 'pump-lock') {
      // 后拉和闭锁分开播放，分别对齐护木动作的两个节点。
      const pull = cue === 'pump-pull'
      if (this.sample(context, cue, .33)) return
      this.noiseBurst(context, now, pull ? .15 : .07, 'bandpass', pull ? 2400 : 3900, 640, .19)
      this.tone(context, now, pull ? 255 : 360, 96, .054, .065, 'triangle')
      if (!pull) this.noiseBurst(context, now + .026, .04, 'highpass', 2900, 1300, .12)
      return
    }
    if (cue === 'freeze') {
      this.tone(context, now, 870, 160, 0.6, 0.07, 'sine')
      this.noiseBurst(context, now, 0.48, 'bandpass', 3200, 180, 0.14)
      return
    }
    if (cue === 'alarm') {
      for (const delay of [0, 0.32]) this.tone(context, now + delay, 156, 90, 0.3, 0.14, 'triangle')
      return
    }
    if (cue === 'loaded') {
      // 霰弹枪的闭锁声在换弹结束前开始，这里放它播完，不再叠加拉栓声。
      if (this.racking) {
        this.racking = false
        this.reloadSounds = []
        return
      }
      this.stopReload()
      if (this.sample(context, weaponIndex === 2 ? 'reload-bolt' : 'reload-charge', 0.28)) return
      this.noiseBurst(context, now, 0.085, 'bandpass', 1750, 420, 0.19)
      this.tone(context, now, 260, 85, 0.064, 0.07, 'triangle')
      return
    }
    if (cue === 'reload') {
      this.stopReload()
      if (weaponIndex === shotgunIndex) {
        // 用上膛录音：按下换弹时后拉护木，结束前 0.1 秒闭锁，让咔嗒声落在换弹完成时。
        const pull = this.sample(context, 'pump-pull', .33)
        const lock = this.sample(context, 'pump-lock', .33, 1, 'combat', Math.max(.3, reloadTime - .1))
        this.reloadSounds = [pull, lock].filter(source => !!source)
        if (pull && lock) {
          this.racking = true
          return
        }
        this.stopReload()
      }
      const set = weaponIndex === 1 ? 'reload-burst' : 'reload'
      const out = this.sample(context, `${set}-out`, 0.32)
      const into = this.sample(context, `${set}-in`, 0.26, 1, 'combat', reloadTime * .55)
      this.reloadSounds = [out, into].filter(source => !!source)
      if (out && into) return
      this.stopReload()
    }
    if (cue === 'reload' || cue === 'empty') {
      this.noiseBurst(context, now, 0.055, 'bandpass', 2300, 620, 0.19)
      this.tone(context, now, 180, 80, 0.04, 0.065, 'triangle')
      if (cue === 'reload') {
        this.noiseBurst(context, now + 0.28, 0.09, 'bandpass', 1200, 470, 0.13)
        this.noiseBurst(context, now + 0.61, 0.07, 'bandpass', 2850, 890, 0.17)
      }
      return
    }
    if (cue === 'hit' || cue === 'headshot') {
      // 录音只保留短起音，避免长尾遮盖连发枪声。TODO: 补录 hit-body.mp3，缺失时躯干命中用合成音。
      const head = cue === 'headshot'
      if (this.sample(context, head ? 'hit-head' : 'hit-body', .41, .96 + Math.random() * .08)) return
      this.tone(context, now + .012, head ? 224 : 152, 51, .1, .15, 'sine')
      this.noiseBurst(context, now + .013, .093, 'lowpass', 1450, 210, .32)
      this.noiseBurst(context, now + 0.017, 0.06, 'bandpass', head ? 2500 : 680, 360, head ? 0.34 : 0.28)
      if (head) this.tone(context, now + 0.019, 975, 530, 0.09, 0.11, 'triangle')
      return
    }
    if (cue === 'click') {
      if (this.sample(context, 'click', 0.6, 1, 'ui')) return
      this.tone(context, now, 420, 300, 0.05, 0.08, 'triangle', 'ui')
      return
    }
    if (this.sample(context, 'start', 0.85, 1, 'ui')) return
    this.tone(context, now, 320, 520, 0.18, 0.16, 'triangle', 'ui')
  }

  // 防线失守：保留致命一击的声音，随后音乐和战斗声在约一秒内淡出，失败音效走界面总线。
  // 场景保持不变，等结算面板出现、切到 silent 时再停掉循环音。
  defeat() {
    this.stopReload()
    const context = this.audioContext()
    if (!context || !this.fade) return
    const now = context.currentTime
    this.fade.gain.cancelScheduledValues(now)
    this.fade.gain.setValueAtTime(this.fade.gain.value, now)
    this.fade.gain.setTargetAtTime(0, now + .2, .3)
    if (this.sample(context, 'defeat', .55, 1, 'ui', .12)) return
    // 合成备用：两声下行的低音。
    this.tone(context, now + .12, 220, 110, 1.2, .2, 'triangle', 'ui')
    this.tone(context, now + .8, 165, 55, 2, .22, 'triangle', 'ui')
  }

  // 敌人攻击围栏。重型和首领更沉，跑者更脆，酸液落在围栏上较轻。
  fence(kinds: EnemyKind[]) {
    const context = this.audioContext()
    if (!context || !kinds.length) return
    const heavy = kinds.some(kind => kind === 'heavy' || kind === 'boss')
    const light = kinds.every(kind => kind === 'spitter' || kind === 'runner' || kind === 'screamer')
    const rate = (heavy ? .8 : light ? 1.1 : 1) * (.95 + Math.random() * .1)
    if (this.sample(context, 'hit-fence', heavy ? .58 : light ? .36 : .45, rate)) return
    const now = context.currentTime
    this.noiseBurst(context, now, 0.38, 'lowpass', 280, 80, 0.29)
    this.tone(context, now, 67, 31, 0.23, 0.16, 'sine')
  }

  private stopReload() {
    for (const source of this.reloadSounds) source.stop()
    this.reloadSounds = []
    this.racking = false
  }

  // 播放录音并返回声源。返回 undefined 时由调用方改用合成音。
  private sample(
    context: AudioContext, name: string, level: number, rate = 1, channel: Bus = 'combat', delay = 0,
  ) {
    const picked = this.samples.pick(name)
    if (!picked) return
    const source = context.createBufferSource()
    source.buffer = picked.buffer
    source.playbackRate.value = rate
    const gain = context.createGain()
    gain.gain.value = level
    source.connect(gain).connect(this.buses![channel])
    source.start(context.currentTime + delay, picked.start)
    return source
  }

  // 截止频率逐渐降低的滤波噪声，用于爆响、撞击和脚步。
  private noiseBurst(
    context: AudioContext, start: number, duration: number, filterType: BiquadFilterType,
    from: number, to: number, level: number, channel: Bus = 'combat',
  ) {
    const source = context.createBufferSource()
    source.buffer = this.noise!
    const filter = context.createBiquadFilter()
    filter.type = filterType
    filter.Q.value = filterType === 'bandpass' ? 1.5 : 0.55
    filter.frequency.setValueAtTime(from, start)
    filter.frequency.exponentialRampToValueAtTime(to, start + duration)
    source.connect(filter).connect(this.envelope(context, start, duration, level, channel))
    source.start(start, Math.random() * 3)
    source.stop(start + duration)
  }

  // 在两个频率之间滑动的振荡器。
  private tone(
    context: AudioContext, start: number, from: number, to: number,
    duration: number, level: number, type: OscillatorType, channel: Bus = 'combat',
  ) {
    const oscillator = context.createOscillator()
    oscillator.type = type
    oscillator.frequency.setValueAtTime(from, start)
    oscillator.frequency.exponentialRampToValueAtTime(to, start + duration)
    oscillator.connect(this.envelope(context, start, duration, level, channel))
    oscillator.start(start)
    oscillator.stop(start + duration)
  }

  // 起音极快，随后指数衰减。指数渐变不能到 0，所以用 0.0001。
  private envelope(context: AudioContext, start: number, duration: number, level: number, channel: Bus) {
    const gain = context.createGain()
    gain.gain.setValueAtTime(0.0001, start)
    gain.gain.exponentialRampToValueAtTime(level, start + 0.002)
    gain.gain.exponentialRampToValueAtTime(0.0001, start + duration)
    gain.connect(this.buses![channel])
    return gain
  }
}
