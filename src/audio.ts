import type { Game } from './game'

const shotProfiles = [
  { crack: 2400, level: 0.48, weight: 118, tail: 0.21 },
  { crack: 3150, level: 0.42, weight: 145, tail: 0.16 },
  { crack: 1750, level: 0.62, weight: 82, tail: 0.29 },
]

type Cue = 'alarm' | 'freeze' | 'hit' | 'headshot' | 'reload' | 'empty' | 'loaded' | 'start' | 'breach'

export class GameAudio {
  private silent = false
  private playing = false
  private nextStep = 0
  private nextGroan = 1
  private nextBeat = 0
  private wind?: AudioBufferSourceNode

  get muted() { return this.silent }
  set muted(value: boolean) {
    this.silent = value
    this.syncOutput()
  }

  set active(value: boolean) {
    this.playing = value
    this.syncOutput()
  }

  private syncOutput() {
    if (!this.context || !this.output) return
    this.output.disconnect()
    this.wind?.stop()
    this.wind = undefined
    if (this.silent || !this.playing) return
    const context = this.context
    this.output.connect(context.destination)
    const wind = context.createBufferSource()
    wind.buffer = this.noise!
    wind.loop = true
    const filter = context.createBiquadFilter()
    filter.type = 'lowpass'
    filter.frequency.value = 430
    const gain = context.createGain()
    gain.gain.value = 0.055
    wind.connect(filter).connect(gain).connect(this.output)
    wind.start()
    this.wind = wind
  }

  update(game: Game, dt: number) {
    const context = this.context
    if (!context || this.muted) return
    const now = context.currentTime
    if (this.wind) this.wind.playbackRate.value = 0.9 + 0.22 * Math.sin(now * 0.6)
    this.nextBeat -= dt
    this.nextGroan -= dt
    this.nextStep -= dt
    if (game.health <= 30 && this.nextBeat <= 0) {
      this.nextBeat = 0.56 + game.health / 100
      this.tone(context, now, 85, 45, 0.17, 0.13, 'sine')
      this.tone(context, now + 0.18, 72, 39, 0.16, 0.09, 'sine')
    }
    if (game.frozen > 0) return
    let nearest
    for (const enemy of game.enemies) {
      if (enemy.death === null && (!nearest || nearest.progress < enemy.progress)) nearest = enemy
    }
    if (!nearest) return
    const proximity = nearest.progress
    if (this.nextStep <= 0 && proximity > 0.42) {
      this.nextStep = nearest.kind === 'runner' ? 0.31 : nearest.kind === 'heavy' ? 0.74 : 0.53
      this.noiseBurst(context, now, 0.15, 'lowpass', 810, 105, proximity * 0.16)
      this.noiseBurst(context, now + 0.03, 0.18, 'bandpass', 2350, 680, proximity * 0.054)
    }
    if (this.nextGroan <= 0) {
      this.nextGroan = 2.4 + 3 * Math.random()
      const pitch = nearest.kind === 'heavy' ? 68 : 95 + Math.random() * 32
      const level = 0.018 + 0.05 * proximity
      this.tone(context, now, pitch, pitch * 0.68, 0.85, level, 'triangle')
      this.tone(context, now, pitch * 1.04, pitch * 0.66, 0.74, level, 'triangle')
      this.noiseBurst(context, now, 0.68, 'bandpass', 510, 240, level * 2)
    }
  }
  private context?: AudioContext
  private output?: DynamicsCompressorNode
  private noise?: AudioBuffer

  private audioContext() {
    if (this.muted || !window.AudioContext) return
    if (!this.context) {
      this.context = new AudioContext()
      this.output = this.context.createDynamicsCompressor()
      this.output.threshold.value = -14
      this.output.ratio.value = 5
      this.output.attack.value = 0.003
      this.output.release.value = 0.14
      this.noise = this.context.createBuffer(1, Math.ceil(this.context.sampleRate * 4), this.context.sampleRate)
      const samples = this.noise.getChannelData(0)
      for (let i = 0; i < samples.length; i++) samples[i] = Math.random() * 2 - 1
      this.syncOutput()
    }
    if (this.context.state === 'suspended') void this.context.resume().catch(() => {})
    return this.context
  }

  shot(weaponIndex: number) {
    const context = this.audioContext()
    if (!context) return
    const profile = shotProfiles[weaponIndex]
    const now = context.currentTime
    const variation = 0.91 + Math.random() * 0.18

    const ring = 2600 + Math.random() * 840
    this.tone(context, now + 0.28, ring, ring * 0.97, 0.09, 0.023, 'sine')
    this.tone(context, now + 0.37, ring, ring * 0.98, 0.055, 0.01, 'sine')
    // Short crack, low impact, then faint reflections from the quarry walls.
    this.noiseBurst(context, now, 0.075, 'highpass', profile.crack * variation, 800, profile.level)
    this.noiseBurst(context, now, 0.12, 'lowpass', 1130, 180, profile.level * 0.54)
    this.tone(context, now, profile.weight * variation, 41, 0.105, profile.level * 0.41, 'sine')
    this.noiseBurst(context, now + 0.061, profile.tail, 'lowpass', 940, 170, profile.level * 0.16)
    this.noiseBurst(context, now + 0.124, profile.tail, 'bandpass', 510, 170, profile.level * 0.085)
    this.noiseBurst(context, now + 0.035, 0.024, 'bandpass', 2100, 950, 0.12)
  }

  play(cue: Cue) {
    const context = this.audioContext()
    if (!context) return
    const now = context.currentTime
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
      this.noiseBurst(context, now, 0.085, 'bandpass', 1750, 420, 0.19)
      this.tone(context, now, 260, 85, 0.064, 0.07, 'triangle')
      return
    }
    if (cue === 'breach') {
      this.noiseBurst(context, now, 0.38, 'lowpass', 280, 80, 0.29)
      this.tone(context, now, 67, 31, 0.23, 0.16, 'sine')
      return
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
      const head = cue === 'headshot'
      this.noiseBurst(context, now + 0.017, 0.06, 'bandpass', head ? 2500 : 680, 360, head ? 0.17 : 0.12)
      if (head) this.tone(context, now + 0.019, 975, 530, 0.09, 0.055, 'triangle')
      return
    }
    this.tone(context, now, 320, 520, 0.18, 0.05, 'triangle')
  }

  private noiseBurst(
    context: AudioContext, start: number, duration: number, filterType: BiquadFilterType,
    from: number, to: number, level: number,
  ) {
    const source = context.createBufferSource()
    source.buffer = this.noise!
    const filter = context.createBiquadFilter()
    filter.type = filterType
    filter.Q.value = filterType === 'bandpass' ? 1.5 : 0.55
    filter.frequency.setValueAtTime(from, start)
    filter.frequency.exponentialRampToValueAtTime(to, start + duration)
    source.connect(filter).connect(this.envelope(context, start, duration, level))
    source.start(start, Math.random() * 3)
    source.stop(start + duration)
  }

  private tone(
    context: AudioContext, start: number, from: number, to: number,
    duration: number, level: number, type: OscillatorType,
  ) {
    const oscillator = context.createOscillator()
    oscillator.type = type
    oscillator.frequency.setValueAtTime(from, start)
    oscillator.frequency.exponentialRampToValueAtTime(to, start + duration)
    oscillator.connect(this.envelope(context, start, duration, level))
    oscillator.start(start)
    oscillator.stop(start + duration)
  }

  private envelope(context: AudioContext, start: number, duration: number, level: number) {
    const gain = context.createGain()
    gain.gain.setValueAtTime(0.0001, start)
    gain.gain.exponentialRampToValueAtTime(level, start + 0.002)
    gain.gain.exponentialRampToValueAtTime(0.0001, start + duration)
    gain.connect(this.output!)
    return gain
  }
}
