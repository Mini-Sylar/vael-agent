// Where each vael-ui export stands in vael-agent. `pnpm check:exports` fails on any export missing
// here, any entry vael-ui no longer exports, and any `uses` that src/ doesn't import.
// Components in the catalog are found by the generator and need no entry.

/** vael-agent's own code uses it (checked against src/). */
type Uses = { uses: string }
/** It's the engine of a catalog component: the agent gets it by using that component. */
type Engine = { engine: string }
/** The app's part: mounted or configured once, and every agent screen inherits it. */
type App = { app: string }
/** No agent use, and why. */
type No = { no: string }
export type Coverage = Uses | Engine | App | No

const engine = (component: string): Engine => ({ engine: component })
const helper: No = { no: 'A helper for component authors; no agent-built screen calls it.' }
const vapor = (name: string): No => ({
  no: `The Vapor build of ${name}; vael-agent renders with the virtual DOM.`,
})
const theme: App = {
  app: 'Theming: the app’s ConfigProvider sets it once and every screen inherits it.',
}
const i18n: App = {
  app: 'Translations: the app configures messages once; screens use them through components.',
}
const motionSkills: No = {
  no: 'Agent screens are work surfaces opened many times a day: the motion skills say no extra animation there. Components keep their own motion (enter, press, indicator), and Stat uses AnimatedNumber.',
}

export const COVERAGE: Record<string, Coverage> = {
  // Used by vael-agent's parts and bridge.
  useResizable: { uses: 'Bar: drag to move, drag either end to resize.' },
  useSortableGroup: {
    uses: 'groups.ts: Sortable lists with the same group drag between each other.',
  },
  vTooltip: { uses: 'Bar: the tooltip that follows the pointer.' },
  vScrollMask: { uses: 'Pane: content fades at a scrolling edge.' },
  vHoverIndicator: { uses: 'Pane and NavList: one highlight slides between rows.' },

  // Not in the catalog on purpose.
  PasswordInput: {
    no: 'Secrets stay out of the data model: an unhandled action is forwarded to the model.',
  },
  OtpInput: { no: 'One-time codes are secrets; same reason as PasswordInput.' },
  FileUpload: {
    no: 'A file can’t live in the JSON data model, and uploads go to the app’s own API.',
  },
  useFileDrop: { no: 'FileUpload’s engine; see FileUpload.' },
  DialogHost: { app: 'Mount once at the app root, for openDialog; agent dialogs render in place.' },
  PopoverHost: { app: 'Mount once at the app root, for openPopover.' },
  TooltipHost: { app: 'Mount once at the app root; vTooltip shows through it.' },
  Toaster: { app: 'Mount once at the app root, for toast.' },
  toast: {
    app: 'The app’s action handler shows it once its save worked, with Undo for what left the view (see the playground). An action runs on the page or in the app, never both, so an agent-written toast would claim a save that hasn’t happened.',
  },
  useToastQueue: { app: 'Toaster’s queue; the app’s Toaster reads it.' },

  // Engines of catalog components.
  useDialog: engine('Dialog'),
  useDialogQueue: engine('Dialog'),
  useDialogRef: engine('Dialog'),
  openDialog: engine('Dialog'),
  dialogRefKey: engine('Dialog'),
  confirmAction: engine(
    'Dialog: the agent writes a confirm Dialog (title, line, Cancel, danger Button)',
  ),
  usePopover: engine('Popover'),
  usePopoverQueue: engine('Popover'),
  usePopoverRef: engine('Popover'),
  openPopover: engine('Popover'),
  popoverRefKey: engine('Popover'),
  useMenu: engine('Menu'),
  useTabs: engine('Tabs'),
  useTabIndicator: engine('Tabs'),
  useToolbar: engine('Toolbar'),
  useTour: engine('Tour'),
  useSlider: engine('Slider'),
  useDial: engine('Dial'),
  DIAL_DEFAULT_DEGREES_PER_STEP: engine('Dial'),
  useKnob: engine('Knob'),
  KNOB_SWEEP_DEG: engine('Knob'),
  KNOB_SWEEP_END_DEG: engine('Knob'),
  KNOB_SWEEP_START_DEG: engine('Knob'),
  useWheel: engine('Dial and Knob (wheel input)'),
  useDock: engine('Dock'),
  dockFalloff: engine('Dock'),
  dockItemSize: engine('Dock'),
  dockItemSizes: engine('Dock'),
  useSwipeReveal: engine('SwipeToReveal'),
  resolveSwipeCommit: engine('SwipeToReveal'),
  usePullToRefresh: engine('PullToRefresh'),
  useSheetDrag: engine('BottomSheet and Drawer'),
  useSortable: engine('Sortable'),
  resolveAdjacentGroup: engine('Sortable'),
  resolveHoveredGroup: engine('Sortable'),
  resolveDropPosition: engine('Sortable'),
  resolveInsertionIndex: engine('Sortable'),
  resolveRowShifts: engine('Sortable'),
  findTreeNode: engine('Tree'),
  findTreeParent: engine('Tree'),
  moveTreeNode: engine('Tree'),
  removeTreeNode: engine('Tree'),
  excludeSubtree: engine('Tree and TreeSelect'),
  useVirtualizer: engine('DataTable, Select and Tree (long lists)'),
  useListbox: engine('Select and Combobox'),
  useDataTableContext: engine('DataTable'),
  provideDataTableContext: engine('DataTable'),
  useCollapse: engine('Collapsible and Accordion'),
  useFieldControl: engine('Field'),
  fieldKey: engine('Field'),
  useNumberFormat: engine('InputNumber and AnimatedNumber'),
  quarterCirclePoint: engine('SpeedDial'),
  useAsyncLoading: engine('Button (loading)'),
  useHaptic: engine('every pressable component (haptics on touch)'),
  useTooltip: engine('Tooltip'),
  useTooltipCore: engine('Tooltip and vTooltip'),
  tooltipTargets: engine('vTooltip'),
  TOOLTIP_ATTR: engine('vTooltip'),
  useHoverIndicator: engine('vHoverIndicator (used by Pane and NavList)'),
  useFloatingPosition: engine('every overlay (placement)'),
  useLayer: engine('every overlay (stacking)'),
  useInert: engine('modal overlays'),
  useScrollLock: engine('modal overlays'),
  useOverlayState: engine('every overlay (open state)'),
  useCloseGuard: engine('Dialog, Drawer and BottomSheet (beforeClose)'),
  askGuard: engine('Dialog, Drawer and BottomSheet (beforeClose)'),
  closeContext: engine('every overlay'),
  useHistoryEntry: engine('overlays (back button closes them)'),
  clearFocusVisible: engine('every component (focus rings)'),
  focusIsFromKeyboard: engine('every component (focus rings)'),
  markFocusVisible: engine('every component (focus rings)'),
  showFocusVisible: engine('every component (focus rings)'),

  // Gestures with no data meaning on an agent screen.
  useDrag: {
    no: 'Free dragging moves nothing in the data; Bar moves with useResizable, lists with Sortable.',
  },
  vDraggable: { no: 'Same as useDrag: a dragged element’s position isn’t data.' },
  usePanZoom: {
    no: 'Canvas fits its range to the width; a narrower view is a new query, which the agent writes.',
  },
  useDragSelect: {
    no: 'Marquee selection has no agent case yet; DataTable selects rows with checkboxes.',
  },

  // Theme and translations: the app's.
  themeKey: theme,
  themeScopeKey: theme,
  defaultsKey: theme,
  classMergerKey: theme,
  useClassMerge: theme,
  useThemedUi: theme,
  withProviderDefaults: theme,
  resolveUiPart: theme,
  splitUiPart: theme,
  generateThemeCss: theme,
  useColorScheme: {
    app: 'Dark mode: the app’s ConfigProvider follows the system or the user’s choice.',
  },
  defaultMessages: i18n,
  mergeMessages: i18n,
  messagesKey: i18n,
  resolveMessagesFromI18n: i18n,
  useUiMessages: i18n,

  // Build setup: the app's.
  VaelUiResolver: { app: 'Auto-import for the app’s build; vael-agent imports what it draws.' },
  COMPONENT_NAMES: { app: 'The resolver’s name list; same as VaelUiResolver.' },
  'default (nuxt/index.d.ts)': { app: 'The Nuxt module: the app’s setup.' },

  // Helpers for component authors.
  isDescendantOf: helper,
  nativeTag: helper,
  normalizeText: helper,
  omitAttrs: helper,
  preventFocusZoom: helper,
  resolveDOMTarget: helper,
  useDOMTarget: helper,
  resolvePastDisplayContents: helper,
  ssrDocument: helper,
  ssrWindow: helper,
  useForwardedListener: helper,
  validLocale: helper,

  // Vapor builds.
  vHoverIndicatorVapor: vapor('vHoverIndicator'),
  vScrollMaskVapor: vapor('vScrollMask'),
  vTooltipVapor: vapor('vTooltip'),
  vDraggableVapor: vapor('vDraggable'),
  vAnimateVapor: vapor('vAnimate'),

  // vael-ui/motion.
  animate: motionSkills,
  vAnimate: motionSkills,
  useAnimate: motionSkills,
  useMotion: motionSkills,
  useTween: motionSkills,
  useSpringValue: motionSkills,
  createSpring: motionSkills,
  springEasing: motionSkills,
  stepSpring: motionSkills,
  settled: motionSkills,
  mapRange: motionSkills,
  parseMotionStyle: motionSkills,
  useScrollProgress: {
    no: 'Scroll-linked motion is for long pages, not work screens (motion skills).',
  },
  useScrollLength: {
    no: 'Scroll-linked motion is for long pages, not work screens (motion skills).',
  },
}
