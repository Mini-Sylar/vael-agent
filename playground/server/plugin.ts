// The demo app's server, as Vite middleware (the OpenAI adapter is the playground's choice, not the library's): /api/chat runs the agent (TanStack AI), /api/data is the app's data API.
import type { IncomingMessage, ServerResponse } from 'node:http'
import type { Plugin } from 'vite'
import { chat, toServerSentEventsResponse } from '@tanstack/ai'
import { createOpenaiChat } from '@tanstack/ai-openai'
import { systemPrompt } from '../../src/prompt'
import { SCREEN_COMPONENTS } from '../screen-components'
import { renderOnServer } from '../tool'
import { ACTIONS, ACTION_NAMES, SOURCES, describeSources, runAction, runQuery } from './data'
import { setting } from './env'

const read = (req: IncomingMessage) =>
  new Promise<string>((ok, fail) => {
    let s = ''
    req
      .on('data', (c) => (s += c))
      .on('end', () => ok(s))
      .on('error', fail)
  })
const json = (res: ServerResponse, status: number, body: unknown) => {
  res.writeHead(status, { 'content-type': 'application/json' }).end(JSON.stringify(body))
}

/** The screens the conversation has so far, from its messages. */
const earlierCalls = (messages: any[] = []): unknown[] =>
  messages
    .flatMap((m) => m.parts ?? [])
    .filter((p) => p.type === 'tool-call' && p.name === 'render_a2ui')
    .map((p) => p.arguments)

let adapter: ReturnType<typeof createOpenaiChat> | undefined

async function runChat(body: any, res: ServerResponse) {
  adapter ??= createOpenaiChat(
    (setting('OPENAI_MODEL') ?? 'gpt-6-luna') as 'gpt-6-luna',
    setting('OPENAI_API_KEY')!,
  )
  const abort = new AbortController()
  res.on('close', () => abort.abort())
  const stream = chat({
    adapter,
    messages: body.messages,
    threadId: body.threadId,
    systemPrompts: [
      systemPrompt({
        sources: describeSources(),
        today: new Date().toISOString().slice(0, 10),
        locale: 'en-US',
        instructions: ACTIONS,
        own: SCREEN_COMPONENTS,
      }),
    ],
    tools: [renderOnServer(SOURCES, ACTION_NAMES, earlierCalls(body.messages))],
    reasoning: (setting('REASONING') ?? 'low') as never,
    promptCache: { key: 'vael-agent-a2ui' } as never,
    abortController: abort,
  })
  const response = toServerSentEventsResponse(stream, { abortController: abort })
  res.writeHead(response.status, Object.fromEntries(response.headers))
  for await (const chunk of response.body as unknown as AsyncIterable<Uint8Array>) res.write(chunk)
  res.end()
}

export function agentApi(): Plugin {
  return {
    name: 'agent-api',
    configureServer(server) {
      server.middlewares.use(async (req, res, next) => {
        if (req.method !== 'POST' || !req.url?.startsWith('/api/')) return next()
        // Another site open in the browser can post to localhost: it must not spend the API key.
        const site = req.headers['sec-fetch-site']
        if (site && site !== 'same-origin') return json(res, 403, { error: 'Not allowed' })
        try {
          const body = JSON.parse((await read(req)) || '{}')
          if (req.url === '/api/data') return json(res, 200, { result: runQuery(body) })
          if (req.url === '/api/action')
            return json(res, 200, runAction(body.name, body.context ?? {}))
          if (req.url === '/api/chat') return await runChat(body, res)
          json(res, 404, { error: 'Not found' })
        } catch (e) {
          if (!res.headersSent) json(res, 400, { error: (e as Error).message })
          else res.end()
        }
      })
    },
  }
}
