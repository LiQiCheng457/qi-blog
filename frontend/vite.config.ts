import { defineConfig, loadEnv } from 'vite'
import vue from '@vitejs/plugin-vue'
import UnoCSS from 'unocss/vite'
import { fileURLToPath, URL } from 'node:url'
import { cpSync, existsSync, createReadStream } from 'node:fs'
import { join, relative, sep } from 'node:path'

const publicRoot = fileURLToPath(new URL('./public/', import.meta.url))
const legacy = 'games/qi-after-work/v2'
const archive = fileURLToPath(new URL('../../个人作品集博客-素材归档/frontend/public/', import.meta.url))

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '')
  return {
    base: env.VITE_BASE || '/',
    plugins: [
      vue(),
      UnoCSS(),
      {
        name: 'qi-public-assets',
        // Keep the optional V2 preview available locally without shipping its images.
        configureServer(server) {
          const oldRoom = join(archive, legacy)
          if (!existsSync(oldRoom)) return
          server.middlewares.use(server.config.base + legacy + '/', (req, res, next) => {
            const name = req.url?.split('?')[0] ?? ''
            if (!/^\/(?:[\w-]+\/)*[\w-]+\.png$/.test(name)) return next()
            const file = join(oldRoom, name)
            if (!existsSync(file)) return next()
            res.setHeader('Content-Type', 'image/png')
            createReadStream(file).on('error', next).pipe(res)
          })
        },
        // Uploaded media is served from persistent directories by nginx.
        writeBundle({ dir }) {
          if (!dir) return
          cpSync(publicRoot, dir, {
            recursive: true,
            filter(source) {
              const path = relative(publicRoot, source).split(sep).join('/')
              return !['photos', 'exes', '.gitignore', legacy, 'games/qi-after-work/v1'].includes(path)
            },
          })
        },
      },
    ],
    resolve: {
      alias: {
        '@': fileURLToPath(new URL('./src', import.meta.url))
      }
    },
    build: {
      copyPublicDir: false,
      chunkSizeWarningLimit: 700,
      rollupOptions: {
        output: {
          manualChunks(id) {
            if (id.includes('node_modules/echarts') || id.includes('node_modules/vue-echarts')) {
              return 'vendor-echarts'
            }
            if (id.includes('node_modules/marked')) {
              return 'vendor-marked'
            }
          },
        },
      },
    }
  }
})
