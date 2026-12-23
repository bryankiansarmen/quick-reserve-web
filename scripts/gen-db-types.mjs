// Regenerates lib/supabase/database.types.ts from the local database.
//
// The CLI's output goes to a temporary file that replaces the real one only
// when the CLI succeeds and printed something, so a failed run never empties
// the committed types. The CLI's own messages stay on stderr, and a failure
// exits non-zero. Works the same on Windows and Ubuntu.
//
// Any extra arguments replace `--local`, e.g. `--db-url <url>`.
import { spawnSync } from 'node:child_process'
import { renameSync, rmSync, writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

// Keep in step with the CLI version in .github/workflows/ci.yml.
const CLI = 'supabase@3.8.0'

const target = fileURLToPath(new URL('../lib/supabase/database.types.ts', import.meta.url))
const temp = `${target}.tmp`

const extra = process.argv.slice(2)
const result = spawnSync(
  'npx',
  ['--yes', CLI, 'gen', 'types', 'typescript', ...(extra.length > 0 ? extra : ['--local'])],
  {
    // npx is npx.cmd on Windows.
    shell: process.platform === 'win32',
    encoding: 'utf8',
    maxBuffer: 64 * 1024 * 1024,
    stdio: ['ignore', 'pipe', 'inherit'],
  },
)

if (result.error) {
  console.error(`db:types: could not run the CLI: ${result.error.message}`)
  process.exit(1)
}
if (result.status !== 0) {
  console.error(`db:types: the CLI exited with ${result.status}; ${target} was not changed.`)
  process.exit(result.status ?? 1)
}
if (!result.stdout.trim()) {
  console.error(`db:types: the CLI printed nothing; ${target} was not changed.`)
  process.exit(1)
}

try {
  writeFileSync(temp, result.stdout)
  renameSync(temp, target)
} catch (error) {
  rmSync(temp, { force: true })
  throw error
}
