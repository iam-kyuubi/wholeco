# Set up wholeco in a project (written for a coding agent)

You are connecting wholeco to an app that takes one-time Stripe payments. Finish with one file, `wholeco.config.mjs`, and a run that passes `wholeco try`. Do not change the app's own code to make a run pass.

## 1. Read the app first

Find and note the file for each of these:

1. How a payment starts: the route that calls `checkout.sessions.create` or `paymentIntents.create`, what it needs (login, cart, order ID) and what it returns.
2. The webhook route, and every event type it handles.
3. Where an order lives: the table, the amount and its unit, the status values, and which column holds the Stripe ID.
4. Every route or job that refunds, cancels, or repairs payments.
5. How the app starts in production, and which environment variables it refuses to start without.

## 2. Write the config

```js
export default {
  name: 'my-shop', gateway: 'stripe',
  command: ['node', 'dist/server.js'],       // the built app; it must listen on PORT
  health: '/api/health', webhookPath: '/api/webhook',
  events: ['checkout.session.completed'],    // only the types the app handles or its docs ask for
  env: ({ app }) => ({ PUBLIC_URL: app }),   // the app's own address; Stripe keys are supplied for you
  async story({ app, pay, does, stock, accepted, settled }) { /* what customers do */ },
  settle: async ({ app }) => {},             // run the app's own repair jobs, if it has any
  orders: async ({ app }) => [{ ref, total, status, payment, refunded, fulfilled }],
}
```

- **story**: two customers buy, through the app's real routes. Put rows straight into the database only for things that existed before the purchase, such as products and accounts. If a request fails, try once more and then give up, like a person.
- **pay(x)**: `x` is a checkout URL, session ID or client secret. If the app has its own return step, pass `{ returned: () => fetch(...) }`.
- **accepted(ref, amount)**: call it only after the app said yes to a refund.
- **orders**: read the database, not a page. `total` and `refunded` are in cents. `status` is `pending`, `paid`, `fulfilled`, `returned` or `cancelled`. `payment` is the stored Stripe ID. `fulfilled` is how many times the goods were delivered. For a subscription, `paid_until` is when the paid time ends, in seconds since 1970. Leave out what the app does not store.
- **settle**: if the app has a scheduled repair job, run it here. Leaving it out reports losses the app would have fixed.

## 3. Offer what customers do

Each `does('name')` is false in the plain run; the hunt then tries it. Offer one only if a customer can reach it from the app's own pages.

| Name | The customer |
|---|---|
| `two_tabs` | opens payment twice for the same order or cart, and pays both |
| `edits_cart` | changes the cart after opening the payment page, then pays |
| `cancels_first` | cancels the order in the app, then pays in the page that is still open |
| `last_item` | set the stock to 1 and call `stock(1)`; both customers try to buy it |

Give a reason for anything the app has no place for: `notTried: { last_item: 'the app does not track stock' }`.

Dashboard refunds, delayed payments and network failures need nothing from you.

## 4. Check, then hunt

1. `wholeco try` runs the story once with nothing broken and prints the orders, the gateway log and what was not covered. Fix the config until both customers bought something and every order is right.
2. `wholeco hunt --out r.json` looks for losses.
3. For every finding, read the app's code and name the line that causes it. If you cannot, treat the config as the suspect first.
4. After fixing the app, `wholeco replay <number> --from r.json` must stop failing.
