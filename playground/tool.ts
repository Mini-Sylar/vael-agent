// The playground's agent is TanStack AI: vael-agent's plain tool spec as a server tool whose execute is the A2UI check.
import { toolDefinition, type JSONSchema } from '@tanstack/ai'
import { renderTool } from '../src/tool'
import { validateRender } from '../src/validate'
import { readCall, screenOf } from '../src/changes'
import type { KnownSources } from '../src/names'
import { SCREEN_COMPONENTS } from './screen-components'

export const render = toolDefinition({
  name: renderTool.name,
  description: renderTool.description,
  inputSchema: renderTool.inputSchema as unknown as JSONSchema,
})

/** On the server: a bad call goes back to the model with every error, and it retries in the same run. */
export const renderOnServer = (
  sources: KnownSources,
  actions: string[] = [],
  previous: unknown[] = [],
) =>
  render.server(async (input) => {
    const call = readCall(input)
    const screen = screenOf([...previous.map(readCall), call])
    previous.push(input)
    const result = screen
      ? validateRender(screen, {
          sources,
          actions,
          own: SCREEN_COMPONENTS,
          sent: call?.update ? new Set(call.components?.map((c) => c.id)) : undefined,
        })
      : {
          ok: false as const,
          errors: ['There is no such screen to change. Send the whole screen.'],
        }
    console.log(
      `[render_a2ui] ${result.ok ? `ok, ${result.components} components` : `refused: ${result.errors.join(' / ').slice(0, 400)}`}`,
    )
    return result
  })
