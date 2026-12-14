// The playground app's own components, as the model knows them. The server and the page both import this.
import { defineComponents, prop } from '../src/app'

export const SCREEN_COMPONENTS = defineComponents({
  SpaceSummary: {
    description:
      "The app's summary of one space: its requested, upcoming and done bookings. Use it for how busy a space is at a glance.",
    props: { space: prop.string('The space\'s name, e.g. "Studio A".') },
    required: ['space'],
  },
})
