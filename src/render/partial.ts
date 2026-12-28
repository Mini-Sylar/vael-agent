// A tool call's arguments while they stream: JSON cut off anywhere. Closes what is open and drops a
// half-written key or value, so the screen can show what has arrived so far.

/** The text with its open strings, arrays and objects closed. */
function close(text: string) {
  const open: string[] = []
  let inString = false
  for (let i = 0; i < text.length; i++) {
    const c = text[i]
    if (inString) {
      if (c === '\\') i++
      else if (c === '"') inString = false
    } else if (c === '"') inString = true
    else if (c === '{') open.push('}')
    else if (c === '[') open.push(']')
    else if (c === '}' || c === ']') open.pop()
  }
  // A cut escape (a trailing backslash) can't be closed; the caller trims it.
  return (inString ? `${text}"` : text) + open.reverse().join('')
}

/** Parses JSON that may be cut off. `done` once the text is complete JSON. */
export function parsePartial(text: string): { value: unknown; done: boolean } {
  try {
    return { value: JSON.parse(text), done: true }
  } catch {}
  // Trim from the end until what's left closes into valid JSON: a dangling comma, key or number.
  // What's half-written is short; text broken further back than that isn't a cut, and looking would freeze the page.
  for (let end = text.length; end > Math.max(0, text.length - 300); end--) {
    const c = text[end - 1]
    if (c === ' ' || c === '\n' || c === '\t' || c === '\r') continue
    try {
      return { value: JSON.parse(close(text.slice(0, end).replace(/[,:]\s*$/, ''))), done: false }
    } catch {}
  }
  return { value: undefined, done: false }
}
