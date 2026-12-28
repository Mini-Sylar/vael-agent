// Design checks on a render_a2ui call, returned as errors so the model fixes them in the same run.
// A check runs every time; a sentence in the prompt gets skipped. Each one names the fix.
type C = Record<string, any> & { id: string; component: string }

const isAction = (v: unknown): v is Record<string, any> =>
  !!v && typeof v === 'object' && ('event' in v || 'functionCall' in v)

/** A Text that starts with Markdown heading marks, # to `max` of them (A2UI 1.0 headings). */
const heading = (c: C | undefined, max: number): c is C => {
  if (c?.component !== 'Text') return false
  const text = typeof c.text === 'string' ? c.text : (c.text as any)?.args?.value
  return typeof text === 'string' && new RegExp(`^#{1,${max}}\\s`).test(text)
}

/** Every data path a value reads, at any depth. */
function pathsIn(v: unknown, out: string[] = []): string[] {
  if (Array.isArray(v)) v.forEach((x) => pathsIn(x, out))
  else if (v && typeof v === 'object') {
    const o = v as Record<string, unknown>
    // A binding, or a template's or query's collection.
    if (typeof o['@path'] === 'string') out.push(o['@path'])
    if (typeof o.path === 'string') out.push(o.path)
    Object.values(o).forEach((x) => pathsIn(x, out))
  }
  return out
}

/** Where setValue writes: the screen's own state, such as a selection. */
function setPaths(list: C[]): string[] {
  const out: string[] = []
  const walk = (v: unknown) => {
    if (Array.isArray(v)) v.forEach(walk)
    else if (v && typeof v === 'object') {
      const o = v as Record<string, any>
      if (o['@call'] === 'setValue' && typeof o.args?.to === 'string') out.push(o.args.to)
      Object.values(o).forEach(walk)
    }
  }
  list.forEach(walk)
  return out
}

/**
 * @param list The call's components.
 * @param childrenOf Child ids of a component (children, slots, templates), from web_core's model.
 * @param queries The call's queries: their where reads screen state too.
 */
export function tasteErrors(
  list: C[],
  childrenOf: (id: string) => string[],
  queries: unknown[] = [],
): string[] {
  const errors: string[] = []
  const byId = new Map(list.map((c) => [c.id, c]))
  const parent = new Map<string, string>()
  for (const c of list) for (const child of childrenOf(c.id)) parent.set(child, c.id)
  const ancestors = (id: string) => {
    const out: C[] = []
    for (let p = parent.get(id); p && out.length < 50; p = parent.get(p)) {
      const c = byId.get(p)
      if (c) out.push(c)
    }
    return out
  }

  // Relative paths read the item a template draws; outside a template there is no item.
  const templated = new Set<string>()
  const mark = (id: string) => {
    if (templated.has(id)) return
    templated.add(id)
    childrenOf(id).forEach(mark)
  }
  for (const c of list)
    for (const [k, v] of Object.entries(c)) {
      if (v && typeof v === 'object' && !Array.isArray(v) && typeof v.componentId === 'string')
        mark(v.componentId)
      if (k.endsWith('Template') && typeof v === 'string') mark(v)
    }
  for (const c of list) {
    if (templated.has(c.id)) continue
    const relative = Object.entries(c)
      .filter(([k]) => k !== 'id')
      .flatMap(([, v]) => pathsIn(v))
      .find((p) => !p.startsWith('/'))
    if (relative == null) continue
    const holder = list.find((p) => [p.children].flat().includes(c.id))
    errors.push(
      holder
        ? `"${c.id}" reads "${relative}" of an item, but "${holder.id}" lists it as a plain child, so it draws once with no item. Repeat it per item: "${holder.id}".children = {"componentId": "${c.id}", "path": "/your-list"}.`
        : `"${c.id}" reads "${relative}" of an item but isn't inside a template; use an absolute path such as "/view/open/${relative}".`,
    )
  }

  // Cells (a shade per value) on a time axis come out as milestone diamonds: a grid needs band axes.
  for (const c of list)
    if (c.component === 'Bar' && c.x2 == null && c.opacity != null) {
      const canvas =
        [c, ...ancestors(c.id)].find((a) => a.component === 'Canvas') ??
        list.find(
          (k) =>
            k.component === 'Canvas' &&
            [k.children].flat().some((ch: any) => ch === c.id || ch?.componentId === c.id),
        )
      if (canvas && canvas.xType !== 'band')
        errors.push(
          `"${c.id}" is a shaded cell on a ${canvas.xType} axis, which draws a milestone diamond. For a grid (heatmap, calendar), set "${canvas.id}".xType "band" with xDomain {"@call": "pluck", …}.`,
        )
    }

  // Charts: a Series draws a whole list from inside a chart Canvas; columns need their value.
  const canvasOf = (c: C) =>
    list.find(
      (k) =>
        k.component === 'Canvas' &&
        [k.children].flat().some((ch: any) => ch === c.id || ch?.componentId === c.id),
    )
  for (const c of list) {
    if (c.component === 'Series') {
      const canvas = canvasOf(c)
      if (list.some((k) => (k.children as any)?.componentId === c.id))
        errors.push(
          `Series "${c.id}" is a template, so it draws once per item. A Series draws the whole list itself: list it as a plain child, children ["${c.id}"], with data {"@path": "/your-list"}.`,
        )
      for (const k of ['x', 'y'] as const)
        if (typeof c[k] !== 'string')
          errors.push(
            `Series "${c.id}".${k} names a field of each item, as plain text: "${k}": "${k === 'x' ? 'start' : 'count'}", not a binding.`,
          )
      if (canvas && canvas.yType !== 'linear')
        errors.push(
          `Series "${c.id}" is in Canvas "${canvas.id}", whose yType is ${canvas.yType ?? 'row'}. A chart's Canvas has yType "linear".`,
        )
    }
    if (c.component === 'Bar' && c.y == null && canvasOf(c)?.yType === 'linear')
      errors.push(
        `Bar "${c.id}" is a column in a chart but has no y, so it has no height. Set y to its value, e.g. {"@path": "count"}.`,
      )
  }

  for (const c of list)
    if (/^(Bar|Label|Line|Series)$/.test(c.component)) {
      const holder = list.find((k) =>
        [k.children].flat().some((ch: any) => ch === c.id || ch?.componentId === c.id),
      )
      if (holder && holder.component !== 'Canvas')
        errors.push(
          `"${c.id}" is a ${c.component}, a Canvas mark, but sits in a ${holder.component}. Put it in a Canvas's children.`,
        )
    }

  for (const c of list)
    if (c.component === 'Bar' && c.editable && !c.onChange)
      errors.push(
        `Bar "${c.id}" is editable but has no onChange, so a drag is never saved. Add onChange with the app's action.`,
      )

  // The ready-made views read fields by name; a binding there is a value, so every row shows the same.
  const NAMED = /^(date|end|start|title|description|status|person|kind|before|after|value|split)$/
  for (const c of list)
    if (/^(Record|Agenda|Activity|Compare|Ranking)$/.test(c.component)) {
      for (const [k, v] of Object.entries(c))
        if (NAMED.test(k) && v != null && typeof v !== 'string')
          errors.push(
            `${c.component} "${c.id}".${k} names a field of each item, as plain text: "${k}": "${k === 'person' ? 'host' : k}", not a binding.`,
          )
      if (c.component === 'Activity' && !c.date && !(Array.isArray(c.events) && c.events.length))
        errors.push(
          `Activity "${c.id}" doesn't say when things happened. Give events, one per date field: [{"date": "created", "label": "Created"}].`,
        )
      if (list.some((k) => (k.children as any)?.componentId === c.id))
        errors.push(
          `${c.component} "${c.id}" is a template, so it draws once per item. It reads the whole list itself: list it as a plain child with ${c.component === 'Record' ? 'item' : 'items'} bound to the query's path.`,
        )
    }

  // A query without measures (or with groupBy) is a list of rows: a field is read from a row.
  const lists = (queries as { path?: string; measures?: unknown[]; groupBy?: unknown }[])
    .filter((q) => typeof q?.path === 'string' && (q.groupBy || !q.measures?.length))
    .map((q) => q.path!)
  for (const c of list) {
    if (templated.has(c.id)) continue
    for (const p of Object.values(c).flatMap((v) => pathsIn(v))) {
      const listPath = lists.find((l) => p.startsWith(`${l}/`))
      const field = listPath && p.slice(listPath.length + 1).split('/')[0]
      if (field && !/^\d+$/.test(field)) {
        errors.push(
          `"${c.id}" reads ${p}, but ${listPath} is a list of rows. Read a row's field: ${listPath}/0/${field} (the first row), or repeat a template over ${listPath}.`,
        )
        break
      }
    }
  }

  const root = byId.get('root')
  // One title per box: the Page's names the screen, so the box right under it needs none.
  if (root?.component === 'Page') {
    const top = childrenOf('root').map((id) => byId.get(id))
    const first = top[0]
    if (top.length === 1 && first?.component === 'Card' && first.title)
      errors.push(
        `Card "${first.id}" is the page's only box and has its own title under the page title. Drop the Card's title (the page's says it).`,
      )
    if (heading(first, 3))
      errors.push(
        `"${first.id}" is a heading right under the page title. Drop it: the Page's title is the heading.`,
      )
    // A form or settings screen is narrow and centred; full width stretches its fields.
    const all = list.map((c) => c.component)
    const formish = all.some((n) => /^(Field|Switch)$/.test(n))
    const wide = all.some((n) => /^(DataTable|Canvas|Panes|Sortable|Calendar|ProjectView)$/.test(n))
    if (formish && !wide && root.width !== 'narrow' && root.width !== 'medium')
      errors.push(
        `This screen is a form or settings, so it reads best narrow: set root's width "narrow".`,
      )
  }
  for (const c of list) {
    // An error before anything happened tells people they did something wrong when they didn't.
    if (c.component === 'Field' && typeof c.error === 'string' && c.error.trim())
      errors.push(
        `Field "${c.id}" shows the error "${c.error}" before anyone typed. Bind error to a path ({"@path": "/form/errors/x"}) the app fills after a try, or drop it.`,
      )
    if (c.invalid === true)
      errors.push(
        `"${c.id}" is invalid before anyone touched it. Bind invalid to a path, or drop it.`,
      )
    // A form card holds the form; the pitch (features, quotes) goes beside it or nowhere.
    if (c.component === 'Card') {
      const inside = new Set<string>()
      const walk = (id: string) =>
        childrenOf(id).forEach((k) => (inside.has(k) ? null : (inside.add(k), walk(k))))
      walk(c.id)
      const kids = [...inside].map((id) => byId.get(id)).filter(Boolean) as C[]
      const long = kids.find(
        (k) => k.component === 'Text' && typeof k.text === 'string' && k.text.length > 140,
      )
      if (kids.some((k) => k.component === 'Field') && long)
        errors.push(
          `Card "${c.id}" is a form but also holds a long text ("${long.id}"). Keep the form card to the form: one short line at most; drop the rest or put it outside the Card.`,
        )
    }
  }
  if (root && root.component !== 'Page')
    errors.push(
      `root is a ${root.component}; make it a Page with the title and the main actions (Page.actions), and put the content in its children.`,
    )

  for (const c of list) {
    const up = ancestors(c.id)
    if (c.component === 'Card' && up.some((a) => a.component === 'Card'))
      errors.push(
        `"${c.id}" is a Card inside a Card. Use one box: drop the inner Card and give its content a Text heading (\"### Title\"), or move it out.`,
      )
    if (c.component === 'Card' && up.some((a) => a.component === 'Panes'))
      errors.push(
        `"${c.id}" is a Card inside Panes. Panes draws the frame; use a Pane (title, actions, children) instead.`,
      )
    if (c.component === 'Panes')
      for (const child of childrenOf(c.id))
        if (byId.get(child) && byId.get(child)!.component !== 'Pane')
          errors.push(
            `Panes "${c.id}" holds a ${byId.get(child)!.component} ("${child}"); each pane is a Pane.`,
          )
    if (c.component === 'Card' && c.title) {
      const only = childrenOf(c.id)
      if (only.length === 1 && byId.get(only[0]!)?.component === 'Stat')
        errors.push(
          `Card "${c.id}" has a title and holds one Stat; drop the title, the Stat's label says it.`,
        )
      const first = byId.get(childrenOf(c.id)[0] ?? '')
      if (heading(first, 4))
        errors.push(
          `Card "${c.id}" has a title and starts with heading "${first.id}"; drop the heading.`,
        )
    }
    if (c.component === 'Button' && c.variant === 'danger') {
      const inConfirm = up.some((a) => a.component === 'Dialog' || a.component === 'Popover')
      const isTrigger = list.some(
        (d) =>
          (d.component === 'Dialog' || d.component === 'Popover') &&
          [d.trigger].flat().includes(c.id),
      )
      if (!inConfirm && !isTrigger)
        errors.push(
          `"${c.id}" is a danger Button on the screen. Make it the trigger of a confirm Dialog (title, one line, Cancel and the danger Button inside), or use variant ghost.`,
        )
    }
  }

  // Cards side by side share the row; without weight they shrink to their content.
  for (const c of list)
    if (c.component === 'Row') {
      const cards = childrenOf(c.id)
        .map((id) => byId.get(id))
        .filter((k) => k?.component === 'Card')
      if (cards.length >= 2 && cards.some((k) => k!.weight == null))
        errors.push(
          `Row "${c.id}" holds Cards without weight, so they shrink to their content. Give each weight 1.`,
        )
    }

  const primaries = list.filter((c) => c.component === 'Button' && c.variant === 'primary')
  const outsideOverlays = primaries.filter(
    (c) => !ancestors(c.id).some((a) => /^(Dialog|Drawer|BottomSheet|Popover)$/.test(a.component)),
  )
  if (outsideOverlays.length > 1)
    errors.push(
      `${outsideOverlays.length} primary Buttons (${outsideOverlays.map((c) => c.id).join(', ')}); keep one, the screen's main action, and make the others outline or ghost.`,
    )

  // Something that acts on the selection must only show once there is one.
  const state = setPaths(list)
  if (state.length)
    for (const c of list) {
      if (c.component === 'Show' || ancestors(c.id).some((a) => a.component === 'Show')) continue
      const actions = Object.values(c).filter(isAction)
      const reads = actions.flatMap((a) => pathsIn(a.event?.context ?? a.functionCall?.args?.value))
      const needs = reads.find((p) => state.some((s) => p === s || p.startsWith(`${s}/`)))
      if (needs)
        errors.push(
          `"${c.id}" acts on ${needs}, which is empty until something is picked. Put it inside a Show with when {"@path": "${state.find((s) => needs.startsWith(s))}"}.`,
        )
    }
  // A setValue nobody reads is a button that does nothing.
  const read = pathsIn(queries).concat(
    list.flatMap((c) =>
      Object.entries(c)
        .filter(([k, v]) => !isAction(v) && k !== 'id')
        .flatMap(([, v]) => pathsIn(v)),
    ),
  )
  for (const to of new Set(state))
    if (!read.some((p) => p === to || p.startsWith(`${to}/`) || to.startsWith(`${p}/`)))
      errors.push(
        `setValue writes ${to}, but nothing on the screen reads it, so it does nothing. Bind something to it (a Show's when, a Dialog's open, a query's where), or drop it.`,
      )
  return errors
}
