// Lists the model links by name (`"group": "board"`): one composable handle per name per screen,
// and the move between the lists' bound data that the handle asks its owner to make.
import { library } from './catalog'

type Key = string | number
type Item = Record<string, unknown>
export interface GroupMember {
  items: () => Item[] | undefined
  setItems: () => ((next: Item[]) => void) | undefined
  itemKey: () => string
  /** Runs this list's `onTransfer` action with the move at /event. */
  received: (move: { item: Item; from: Key; to: Key; index: number }) => void
}

const handles = new WeakMap<
  object,
  Map<string, { handle: unknown; members: Map<Key, GroupMember> }>
>()

/** The handle for `name` on `surface`, made once with `composable` (e.g. `useSortableGroup`). */
export function groupHandle(surface: object, composable: string, name: string) {
  let byName = handles.get(surface)
  if (!byName) handles.set(surface, (byName = new Map()))
  let group = byName.get(name)
  if (!group) {
    const members = new Map<Key, GroupMember>()
    const use = library[composable] as (o: object) => unknown
    const handle = use({
      onTransfer: (value: Key, from: { groupId: Key }, to: { groupId: Key; index: number }) => {
        const source = members.get(from.groupId)
        const target = members.get(to.groupId)
        if (!source || !target) return
        const key = source.itemKey()
        const list = [...(source.items() ?? [])]
        const at = list.findIndex((item) => item[key] === value)
        if (at === -1) return
        const [item] = list.splice(at, 1)
        const into = [...(target.items() ?? [])]
        into.splice(to.index, 0, item!)
        source.setItems()?.(list)
        target.setItems()?.(into)
        target.received({ item: item!, from: from.groupId, to: to.groupId, index: to.index })
      },
    })
    byName.set(name, (group = { handle, members }))
  }
  return {
    handle: group.handle,
    join: (id: Key, member: GroupMember) => {
      group.members.set(id, member)
      return () => group.members.get(id) === member && group.members.delete(id)
    },
  }
}
