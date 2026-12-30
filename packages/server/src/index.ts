import { serve } from '@hono/node-server'
import { createApp } from './app.js'

const app = createApp()
const port = Number(process.env.PORT ?? 10500)
serve({ fetch: app.fetch, port }, (info) => {
  console.log(`perorian server listening on http://localhost:${info.port}`)
})
