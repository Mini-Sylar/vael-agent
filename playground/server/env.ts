// Model settings. `.env.local` (git-ignored) names the file holding OPENAI_API_KEY; read on the server, never sent to the page.
import { existsSync, readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

const read = (file: string, key: string) =>
  existsSync(file)
    ? readFileSync(file, 'utf8')
        .match(new RegExp(`^${key}=(.*)$`, 'm'))?.[1]
        ?.trim()
        .replace(/^["']|["']$/g, '')
    : undefined
const LOCAL = fileURLToPath(new URL('../../.env.local', import.meta.url))

/** A setting from the environment, `.env.local`, or the key file `.env.local` points at. */
export function setting(key: string): string | undefined {
  if (process.env[key]) return process.env[key]
  const own = read(LOCAL, key)
  if (own) return own
  const file = read(LOCAL, 'OPENAI_KEY_FILE')
  return file ? read(file, key) : undefined
}
