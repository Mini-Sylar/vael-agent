// The prop shapes every catalog entry uses (vael-agent's parts and an app's own components), in A2UI's JSON form.
export const T = 'common_types.json#/$defs/'
export const ref = (kind: string, description: string) => ({ $ref: `${T}${kind}`, description })
export const str = (d: string) => ref('DynamicString', d)
export const num = (d: string) => ref('DynamicNumber', d)
export const bool = (d: string) => ref('DynamicBoolean', d)
export const value = (d: string) => ref('DynamicValue', d)
export const action = (d: string) => ref('Action', d)
export const ids = (d: string) => ref('ChildList', d)
export const oneOf = (values: string[], description: string) => ({
  type: 'string',
  enum: values,
  description,
})

export const part = (
  description: string,
  properties: Record<string, object>,
  required: string[] = [],
) => ({
  type: 'object',
  description,
  properties: {
    weight: { type: 'number', description: 'Share of the free space in a Row or Column.' },
    ...properties,
  },
  required,
  additionalProperties: false,
})
