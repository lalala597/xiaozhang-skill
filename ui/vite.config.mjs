import { defineConfig } from 'vite'
import { resolve } from 'node:path'
export default defineConfig({
 build:{outDir:resolve('..'),emptyOutDir:false,cssCodeSplit:false,reportCompressedSize:true,
 lib:{entry:resolve('studio.jsx'),formats:['es'],fileName:()=> 'board.js',cssFileName:'board'},
 rollupOptions:{output:{assetFileNames:'board.[ext]'}}},
 define:{'process.env.NODE_ENV':'"production"'}
})
