import { fileURLToPath } from 'node:url'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { randomBytes } from 'node:crypto'
export default {
  name: 'Example PHP shop', gateway: 'stripe',
  events: ['checkout.session.completed', 'checkout.session.async_payment_succeeded', 'charge.refunded'],
  cwd: fileURLToPath(new URL('.', import.meta.url)), command: ['php', '-S', '127.0.0.1:$PORT', 'shop.php'],
  // A fresh order file for every run, and several workers so two requests can overlap (not available on Windows).
  env: () => ({ SHOP_STORE: join(tmpdir(), `wholeco-php-${randomBytes(8).toString('hex')}.json`), PHP_CLI_SERVER_WORKERS: '4' }),
  // The workers are separate processes and must end with the server.
  helpers: true,
  async story({ app, pay }) {
    const r = await fetch(app + '/checkout', { method: 'POST', body: JSON.stringify({ ref: '1', total: 23000 }) })
    if (r.ok) await pay((await r.json()).url)
  },
  orders: async ({ app }) => (await fetch(app + '/orders')).json(),
}
