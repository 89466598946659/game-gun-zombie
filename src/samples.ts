const files = import.meta.glob<string>('../assets/audio/*.mp3', { eager: true, query: '?url', import: 'default' })

// Ambience files repeat the loop's own edges as padding, which hides any MP3 encoder delay at the seam.
export const loopPadding = 0.25

export interface Sample { buffer: AudioBuffer, start: number }

async function read(url: string) {
  if (!url.startsWith('data:')) {
    const response = await fetch(url)
    if (!response.ok) throw new Error(`HTTP ${response.status}`)
    return response.arrayBuffer()
  }
  // The single-file build runs in WebViews that may block fetch, even for inline data.
  const binary = atob(url.slice(url.indexOf(',') + 1))
  return Uint8Array.from(binary, char => char.charCodeAt(0)).buffer
}

// Some decoders keep the encoder delay, so find where the sound really begins.
function onset(buffer: AudioBuffer) {
  const data = buffer.getChannelData(0)
  let peak = 0
  for (const value of data) peak = Math.max(peak, Math.abs(value))
  const first = data.findIndex(value => Math.abs(value) > peak * 0.02)
  return Math.max(0, first / buffer.sampleRate - 0.002)
}

// Recorded sounds, grouped by file name: "step-1.mp3" and "step-2.mp3" are variants of "step".
export class Samples {
  private groups = new Map<string, Sample[]>()
  private last = new Map<string, Sample>()

  async load() {
    // An offline context can decode before the first click unlocks audio output.
    const decoder = new OfflineAudioContext(1, 1, 44100)
    await Promise.all(Object.entries(files).map(async ([path, url]) => {
      const name = path.slice(path.lastIndexOf('/') + 1, -'.mp3'.length)
      try {
        const buffer = await decoder.decodeAudioData(await read(url))
        const group = name.replace(/-\d+$/, '')
        this.groups.set(group, [...this.groups.get(group) ?? [], { buffer, start: onset(buffer) }])
      } catch (error) {
        console.warn(`音效 ${name} 加载失败，使用合成音`, error)
      }
    }))
  }

  // Returns a random variant, avoiding an immediate repeat. Undefined means the caller should synthesize.
  pick(name: string) {
    const group = this.groups.get(name)
    if (!group) return
    const choices = group.length > 1 ? group.filter(sample => sample !== this.last.get(name)) : group
    const sample = choices[Math.floor(Math.random() * choices.length)]
    this.last.set(name, sample)
    return sample
  }
}
