import test from 'node:test'
import assert from 'node:assert/strict'
import { groundOffset, lowerEdge } from '../src/grounding.ts'

test('死亡帧忽略底部透明留白、微弱毛边和空列', () => {
  const rgba = new Uint8ClampedArray(4 * 6 * 4)
  rgba[(3 * 4 + 1) * 4 + 3] = 255
  rgba[(5 * 4 + 2) * 4 + 3] = 20
  const edge = lowerEdge(rgba, 4, 6, 2)
  assert.deepEqual(edge, [{ x: -.5, y: -2 }])
  assert.equal(groundOffset(edge, .01, .01, 0), .02)
  assert.equal(groundOffset([], .01, .01, 0), 0)
})

test('左右翻转、倾斜、受击缩放后，最低像素贴地且没有像素穿过地面', () => {
  const rows = [2, 4, 1, 4, 5, 3, 3, 4, 4, 2]
  const rgba = new Uint8ClampedArray(rows.length * 8 * 4)
  rows.forEach((y, x) => { rgba[(y * rows.length + x) * 4 + 3] = 255 })
  const edge = lowerEdge(rgba, rows.length, 8, 3)
  for (const sx of [-.01, .01]) {
    for (const angle of [-.14, -.08, 0, .08, .14]) {
      const sy = .0096
      const offset = groundOffset(edge, sx, sy, angle)
      const bottom = Math.max(...rows.map((y, x) =>
        offset + (x + .5 - 3) * sx * Math.sin(angle) + (y + 1 - 8) * sy * Math.cos(angle)))
      assert.ok(Math.abs(bottom) < 1e-10)
    }
  }
})
