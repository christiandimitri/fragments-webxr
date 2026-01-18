import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import path from 'path'

export default defineConfig({
  plugins: [react()],
  server: {
    port: 3000,
    host: true,
  },
  resolve: {
    // Dedupe to prevent multiple instances
    dedupe: ['three', '@react-three/fiber', 'react', 'react-dom'],
    // Resolve fragments-webxr to source files during development
    alias: {
      'fragments-webxr': path.resolve(__dirname, '../../src/index.ts'),
    },
  },
  optimizeDeps: {
    // Include in optimization
    include: ['three', '@react-three/fiber'],
    // Exclude fragments-webxr from pre-bundling since we're using source files
    exclude: ['fragments-webxr'],
  },
})

