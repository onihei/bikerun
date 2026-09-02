import { serve } from '@hono/node-server'
import { createApp } from './app.js'

const app = createApp()
const port = Number(process.env.PORT ?? 10170)
serve({ fetch: app.fetch, port }, (info) => {
  console.log(`bikerun server listening on http://localhost:${info.port}`)
})
