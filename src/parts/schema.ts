// vael-agent's own catalog parts, built from vael-ui: page shells that carry the look, and drawing parts
// (Canvas and its marks) for views no component covers. Same JSON form as the generated entries.
import { action, bool, ids, num, oneOf, part, ref, str, value } from './props'

const TONES = ['neutral', 'primary', 'success', 'warning', 'danger', 'info']

export const PART_COMPONENTS: Record<string, ReturnType<typeof part>> = {
  Page: part(
    'The whole screen: a header with the title on the left and the main actions on the right, then the content filling the rest. Use it as root.',
    {
      title: str('The screen title.'),
      description: str('One short line under the title.'),
      width: oneOf(
        ['full', 'medium', 'narrow'],
        'How wide the content runs, centred: narrow for a form, sign-in or settings, medium for reading, full (the default) for tables, boards and timelines.',
      ),
      actions: ids('Buttons on the right of the header: the screen’s main actions.'),
      children: ids('The content, top to bottom.'),
    },
    ['title'],
  ),
  Panes: part(
    'Side-by-side panes that fill the width and the height left on the screen, each scrolling on its own: a mailbox list, the messages, the open message. Children take their share with weight.',
    { children: ids('The panes, left to right. Give each a weight (e.g. 1, 2, 3).') },
  ),
  Pane: part(
    'One pane inside Panes: an optional title row with actions, then its content, scrolling on its own. No border of its own; Panes draws the lines between.',
    {
      title: str('Small heading at the top of the pane.'),
      actions: ids('Controls at the right of the title row.'),
      children: ids('The content.'),
    },
  ),
  NavList: part(
    'A vertical list of places to go (mailboxes, folders, views), one selected, with an optional count on each.',
    {
      items: {
        anyOf: [
          ref('DataBinding', 'Bound list.'),
          {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                label: { type: 'string' },
                value: { type: 'string' },
                count: { type: 'number' },
              },
              required: ['label', 'value'],
            },
          },
        ],
        description: 'The places: {label, value, count?}.',
      },
      modelValue: value('The selected value. Two-way: bind it to a path, e.g. "/filters/mailbox".'),
      onSelect: action('Runs when a place is picked; /event is its value.'),
    },
    ['items'],
  ),
  ListItem: part(
    'One row of a list: an optional avatar or icon, a title, a line under it, and a short meta on the right (a date, a count). Click opens it.',
    {
      title: str('The main line.'),
      description: str('The line under the title, cut to one line.'),
      meta: str('Short text on the right, e.g. a formatted date.'),
      leading: ids('Before the text: an Avatar.'),
      trailing: ids('After the meta: a Tag or a Badge.'),
      selected: bool('Marks the open item.'),
      emphasis: bool('Bold title, e.g. unread.'),
      onClick: action('Runs when the row is clicked; bind /event fields in its context.'),
    },
    ['title'],
  ),
  EmptyState: part(
    'What an area shows when it has nothing yet: a title, one line, and the next step as a Button.',
    {
      title: str('What is missing, e.g. "No message selected".'),
      description: str('One line on what to do.'),
      children: ids('The next step: one Button.'),
    },
    ['title'],
  ),
  Stat: part(
    'One headline figure with its label, for a row of KPIs. The value animates when it changes.',
    {
      label: str('What it counts.'),
      value: num('The figure; bind it to a query result.'),
      format: oneOf(['number', 'currency', 'percent'], 'How the figure is written.'),
      currency: str('ISO code when format is currency.'),
      delta: num('Change since last period, as a fraction (0.12 = +12%).'),
    },
    ['label', 'value'],
  ),
  Chart: part(
    'A chart from one list, with its own axes, legend, tooltip and keyboard: bars, lines, areas, a pie or a donut. Use it for every chart; a Canvas is for views no chart covers (Gantt, heatmap, schedule).',
    {
      type: oneOf(
        ['bar', 'line', 'area', 'pie', 'donut'],
        'bar for amounts per category or period, line for a trend, area for one trend with weight, donut for parts of a whole (five slices at most).',
      ),
      data: value('The list, one row per category or period, e.g. {"@path": "/byWeek"}.'),
      x: str(
        'The field across: the period ("start") or name ("host"). For pie and donut, the slice name.',
      ),
      y: value(
        'The value field, e.g. "count", or a list of fields, one series each: ["created", "done"].',
      ),
      names: value('Series names for the legend and tooltip, by field: {"created": "Created"}.'),
      stacked: bool('Stacks the series (bar, area) when their total matters.'),
      horizontal: bool('Bars across, for a ranking by name.'),
      format: oneOf(['number', 'currency', 'percent'], 'How values are written.'),
      currency: str('ISO code when format is currency.'),
      referenceLines: value(
        'Dashed lines at values that matter, named at their end: [{"y": 40, "label": "Target"}].',
      ),
      label: str('What it shows, for screen readers, e.g. "Bookings made per week".'),
      height: num('Height in pixels. Default 240.'),
    },
    ['type', 'data', 'x', 'y', 'label'],
  ),
  Show: part(
    'Shows its children only when "when" has a value (not null, false, 0, "" or an empty list), otherwise "otherwise". Use it for anything that needs a selection: the open message, its Reply and Delete buttons.',
    {
      when: value('Usually a binding, e.g. {"@path": "/selected"}.'),
      children: ids('Shown when "when" has a value.'),
      otherwise: ids('Shown when it doesn’t: usually an EmptyState.'),
    },
    ['when'],
  ),
  Canvas: part(
    'A drawing area that owns the scales, for views no component covers: timelines, Gantt charts, schedules, heatmaps (a bar, line, area or donut chart is a Chart). Marks inside give data values (dates, numbers, names), never pixels; the Canvas fits its domains to them when it is given none. A timeline reads its dates across the top and its rows down the left; a chart (yType linear) reads values up the left and x below. Its children are marks: Bar, Series, Label, Line.',
    {
      xType: oneOf(
        ['time', 'linear', 'band'],
        'time for dates (a date fills its whole day), linear for numbers, band for named columns (categories, people, weeks or months from a groupBy).',
      ),
      xDomain: value(
        'Optional: fitted to the marks when left out. time and linear: [first, last]; band: the list of names in order.',
      ),
      yType: oneOf(
        ['row', 'band', 'linear'],
        'row (default): one row per item, in order. band: one row per name (a person, a room). linear: values, for a chart.',
      ),
      yDomain: value('Optional: fitted to the marks. band: the names; linear: [low, high].'),
      rowHeight: { type: 'number', description: 'Height of a row in px. Default 36.' },
      height: {
        type: 'number',
        description: 'Plot height in px for yType linear. Default 220.',
      },
      xFormat: str(
        'Date pattern for the axis labels, e.g. "MMM d". Default picks one from the span.',
      ),
      today: bool('time: draws a line at now.'),
      children: ids('The marks.'),
    },
    ['xType'],
  ),
  Bar: part(
    'A mark in a Canvas, shaped by the axes: on a timeline a bar from x to x2 (a booking, a trip; x2 is its last day, included) or, with x alone, a milestone diamond; on a band x with x alone, the whole cell (a heatmap cell); on a chart (yType linear) a column at x up to the value y; on a linear x, a bar from x (0) to x2 (the amount).',
    {
      x: value(
        'Start, or the column\'s category: a date, number or band name; usually {"@path": "start"}.',
      ),
      x2: value('End: the last day of a span, or the amount of a bar from 0.'),
      y: value(
        'Row: a band name. On a chart: the value, e.g. {"@path": "count"}. Left out: the item\'s own row.',
      ),
      y2: value('On a chart, where the column starts. Default 0.'),
      text: str('Label: inside a span while it fits, else beside it; above a column (its value).'),
      tone: oneOf(
        [...TONES, 'series1', 'series2', 'series3', 'series4'],
        'Colour. Default the accent; use tones for status (success done, danger late), series colours for categories.',
      ),
      opacity: num("0–1, e.g. a heatmap's intensity via scale."),
      tooltip: str(
        'Shown next to the pointer while it is over the bar; use formatString for several fields.',
      ),
      editable: bool('Drag to move and resize. On by itself when onChange is set.'),
      onChange: action(
        'Makes the bar draggable and resizable; runs after a move or resize with /event {"x": new start, "x2": new end} in data values (ISO dates on time). Save it with the app\'s action.',
      ),
      onClick: action('Runs when the bar is clicked.'),
    },
    ['x'],
  ),
  Series: part(
    'A line (or area) through a whole list, in a Canvas with yType linear: one Series per line, NOT a template. data is the list, x and y name its fields. Several Series in one Canvas get a legend from their text.',
    {
      data: value('The list, e.g. {"@path": "/byWeek"}.'),
      x: str('The field across, e.g. "start" (a date or band name).'),
      y: str('The field with the value, e.g. "count".'),
      text: str('The series name, for the legend and tooltip.'),
      area: bool('Fills under the line with a light wash.'),
      tone: oneOf(
        [...TONES, 'series1', 'series2', 'series3', 'series4'],
        'Colour. Default: the accent for one series, categorical colours in order for several.',
      ),
    },
    ['data', 'x', 'y'],
  ),
  Label: part(
    'Text placed at a data position in a Canvas: a note on a date, a value over a cell.',
    {
      x: value('Where across.'),
      y: value("Which row, or the value on a chart. Left out: the item's own row."),
      text: str('The text.'),
      tone: oneOf(TONES, 'Colour. Default muted text.'),
    },
    ['x', 'text'],
  ),
  Line: part(
    'A straight connector in a Canvas, from (x, y) to (x2, y2): a dependency between bars, a target on a chart.',
    {
      x: value('From, across.'),
      y: value('From: the row, or the value on a chart.'),
      x2: value('To, across.'),
      y2: value('To.'),
      tone: oneOf(TONES, 'Colour. Default muted.'),
      dashed: bool('Dashed line.'),
    },
    ['x', 'x2'],
  ),
}

const fn = (
  description: string,
  args: Record<string, object>,
  required: string[],
  returnType: string,
) => ({
  type: 'object',
  description,
  properties: {
    '@call': { const: '' },
    args: { type: 'object', properties: args, required, unevaluatedProperties: false },
  },
  required: ['@call', 'args'],
  returnType,
})

const list = value('A list, usually a binding such as {"@path": "/bookings"}.')
const where = {
  type: 'object',
  description:
    'field → value; relative paths in values read the current item, e.g. {"day": {"@path": "day"}}.',
}

const FUNCTIONS: Record<string, ReturnType<typeof fn>> = {
  span: fn(
    'The [lowest, highest] of some fields across a list: a Canvas xDomain. Dates come back as dates.',
    {
      of: list,
      fields: { type: 'array', items: { type: 'string' } },
      pad: num('Extra on each side: days for dates.'),
    },
    ['of', 'fields'],
    'array',
  ),
  pluck: fn(
    'One field of every item, each value once, in order: a band domain (people, rooms).',
    { of: list, field: str('The field.') },
    ['of', 'field'],
    'array',
  ),
  filter: fn('The items that match where.', { of: list, where }, ['of', 'where'], 'array'),
  join: fn(
    'One field of the items as text, one per line, at most limit (then "+3 more"): a calendar day\'s bookings, {"of": {"@call": "filter", …}, "field": "title", "limit": 3}.',
    { of: list, field: str('The field.'), limit: num('Most items shown. Default 3.') },
    ['of', 'field'],
    'string',
  ),
  count: fn(
    'How many items match where (all, without where).',
    { of: list, where },
    ['of'],
    'number',
  ),
  scale: fn(
    'Maps a value from domain onto range, e.g. a count onto an opacity: {"value": {"@path": "count"}, "domain": [0, 10], "range": [0.15, 1]}.',
    { value: value('The value.'), domain: value('[low, high]'), range: value('[low, high]') },
    ['value', 'domain', 'range'],
    'number',
  ),
  setValue: fn(
    'Writes a value into the data model, on the page, with no round trip: as an action, {"functionCall": {"@call": "setValue", "args": {"to": "/selected", "value": {"@path": "/event"}}}}. Use it to select a row, open a pane, switch a view.',
    { to: str('The data path to write, e.g. "/selected".'), value: value('What to write.') },
    ['to'],
    'any',
  ),
  equals: fn(
    'Whether two values are the same: e.g. a row is the selected one, {"a": {"@path": "id"}, "b": {"@path": "/selected/id"}}.',
    { a: value('One value.'), b: value('The other.') },
    ['a', 'b'],
    'boolean',
  ),
  addDays: fn(
    'A date moved by some days (negative goes back).',
    { value: value('The date.'), days: num('Days.') },
    ['value', 'days'],
    'string',
  ),
}

/** Each function's entry, its name filled in from its key. */
export const PART_FUNCTIONS = Object.fromEntries(
  Object.entries(FUNCTIONS).map(([name, f]) => [
    name,
    { ...f, properties: { ...f.properties, '@call': { const: name } } },
  ]),
)
