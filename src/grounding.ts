// 死亡帧的支撑点以图集轴心为原点，向下为正。忽略压缩噪点和半透明毛边。
export interface Support { x: number; y: number }

export function lowerEdge(rgba: Uint8ClampedArray, width: number, height: number, pivotX: number) {
  const edge: Support[] = []
  for (let x = 0; x < width; x++) {
    for (let y = height - 1; y >= 0; y--) {
      if (rgba[(y * width + x) * 4 + 3] < 100) continue
      const point = { x: x + .5 - pivotX, y: y + 1 - height }
      // 只留下下凸包。两端连线之上的点在倾斜时也不可能先触地。
      while (edge.length >= 2) {
        const a = edge[edge.length - 2], b = edge[edge.length - 1]
        if ((b.x - a.x) * (point.y - a.y) < (b.y - a.y) * (point.x - a.x)) break
        edge.pop()
      }
      edge.push(point)
      break
    }
  }
  return edge
}

// 先应用左右翻转、受击缩放和旋转，再把最低可见像素的下边缘对齐地面。
export function groundOffset(edge: readonly Support[], scaleX: number, scaleY: number, angle: number) {
  const dx = scaleX * Math.sin(angle)
  const dy = scaleY * Math.cos(angle)
  let bottom = -Infinity
  for (const point of edge) bottom = Math.max(bottom, point.x * dx + point.y * dy)
  return edge.length ? -bottom : 0
}
