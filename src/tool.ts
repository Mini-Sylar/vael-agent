// The render tool: AG-UI's render_a2ui, plus `queries` so the model asks for data instead of writing it.
// Plain JSON Schema: hand it to any agent (TanStack AI's toolDefinition, the OpenAI or Anthropic SDK, AG-UI).
export { CATALOG_ID, VERSION, type Query, type RenderInput } from './ids'

export const renderTool = {
  name: 'render_a2ui',
  description:
    "Render a dynamic A2UI 1.0 surface. The root component must have id 'root'. Use components from the available catalog only. Data comes from queries, loaded by the page.",
  inputSchema: {
    type: 'object',
    properties: {
      surfaceId: {
        type: 'string',
        description: 'Lowercase, hyphenated. Reuse it to change the screen already shown.',
      },
      data: {
        type: 'object',
        description:
          'Initial UI values only (filters, form fields, the selected tab). Never records or figures.',
      },
      queries: {
        type: 'array',
        description: 'Data the page loads into the data model. You never see the results.',
        items: {
          type: 'object',
          properties: {
            path: { type: 'string', description: 'Where the result goes, e.g. "/bookings".' },
            source: { type: 'string' },
            where: {
              type: 'object',
              description:
                'field → value, or → {"@path": "/filters/x"} to follow a control. Null or "" means no filter.',
            },
            groupBy: { anyOf: [{ type: 'string' }, { type: 'array', items: { type: 'string' } }] },
            measures: {
              type: 'array',
              items: {
                type: 'object',
                properties: {
                  op: { enum: ['count', 'sum', 'avg', 'min', 'max'] },
                  field: { type: 'string' },
                  as: { type: 'string' },
                },
                required: ['op', 'as'],
              },
            },
            sort: {
              type: 'array',
              items: {
                type: 'object',
                properties: { field: { type: 'string' }, dir: { enum: ['asc', 'desc'] } },
                required: ['field'],
              },
            },
            limit: { type: 'number' },
          },
          required: ['path', 'source'],
        },
      },
      // Written last, so data loads while the screen streams in.
      components: {
        type: 'array',
        description: "A2UI 1.0 components, a flat list. The root component has id 'root'.",
        items: { type: 'object' },
      },
    },
    required: ['surfaceId', 'components'],
  },
} as const
