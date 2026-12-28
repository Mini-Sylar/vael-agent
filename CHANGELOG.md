# vael-agent

## 0.0.2

### Patch Changes

- [#2](https://github.com/Mini-Sylar/vael-agent/pull/2) [`2acdb48`](https://github.com/Mini-Sylar/vael-agent/commit/2acdb489194c683253bd884abc16339f59b28ea5) Thanks [@Mini-Sylar](https://github.com/Mini-Sylar)! - Still experimental: the API can change before 1.0.

  ## Changing a screen
  - "Make it a line chart" now sends one component instead of the whole screen. Pass the chat's earlier calls to `catalog.check(args, { previous })`, and every call so far to `<AgentScreen :args>`. Rows stay loaded and what people typed stays.

  ## New
  - `AgentDevtools`, from `vael-agent/devtools`: a screen's parts, data, queries, actions and the model's calls. Empty in a production build.
  - Five ready-made views: `Record`, `Agenda`, `Activity`, `Compare` and `Ranking`.
  - Your own components' props take a `description`, `min` and `max`.
  - Pass `undefined` while rows load and `[]` when there are none. A loader that fails offers to try again.

  ## Smaller
  - The renderer is about 38 KB gzipped, down from 142 KB. A2UI's library now runs only in `catalog.check` and `catalog.prompt`.

  ## Safer
  - A picture or link made from your rows can't go to another site.
  - Only the actions you listed reach `@action`, and only after a click or a change.
  - `catalog.check` refuses a screen over 300 KB.

  ## Fixed
  - Rows with no value count as nothing, not as 0.
  - A field that lists its values sorts in the order you list them.
  - Dates with a time compare correctly with plain days.
  - Two catalogs on one page keep their own components.
