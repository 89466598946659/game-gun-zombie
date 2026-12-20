import { defineConfig } from 'vite'

export default defineConfig({
  build: {
    // 小图标和短音效也单独输出，保持入口文件轻量。
    assetsInlineLimit: 0,
  },
})
