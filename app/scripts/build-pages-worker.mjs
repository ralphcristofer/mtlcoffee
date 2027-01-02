import { spawn } from 'node:child_process'
import { copyFile, mkdir, rm, stat } from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const scriptDir = path.dirname(fileURLToPath(import.meta.url))
const appDir = path.resolve(scriptDir, '..')
const distDir = path.resolve(appDir, 'dist')
const workerDir = path.resolve(distDir, '_worker.js')
const generatedFunctionsDir = path.resolve(workerDir, 'generated-functions')
const wrapperSourcePath = path.resolve(appDir, 'worker', 'index.js')
const wrapperDestPath = path.resolve(workerDir, 'index.js')
const wranglerBinPath = path.resolve(appDir, 'node_modules', 'wrangler', 'bin', 'wrangler.js')

function runWrangler(args) {
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [wranglerBinPath, ...args], {
      cwd: appDir,
      stdio: 'inherit',
    })

    child.on('error', reject)
    child.on('exit', (code) => {
      if (code === 0) {
        resolve()
        return
      }

      reject(new Error(`Wrangler exited with status ${code ?? 'unknown'}.`))
    })
  })
}

await stat(distDir)
await rm(workerDir, { recursive: true, force: true })

await runWrangler([
  'pages',
  'functions',
  'build',
  'functions',
  '--outdir',
  generatedFunctionsDir,
  '--build-output-directory',
  distDir,
])

await mkdir(workerDir, { recursive: true })
await copyFile(wrapperSourcePath, wrapperDestPath)
