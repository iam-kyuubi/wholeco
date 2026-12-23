# wholeco (working name, early experiment)

Finds the ways your payment integration loses money. It runs your app against a simulated payment gateway, breaks the links on purpose, and checks rules that must always hold, such as "a return is never refunded twice".

| You are | Command |
|---|---|
| Backend developer | `wholeco hunt`, then `wholeco replay 1 --from r.json` |
| Freelancer or agency | `wholeco report --from r.json --lang ar` |
| Plugin maintainer | `wholeco check --base main.json --from pr.json` |
| Agent team | `wholeco agent -- node my-agent.mjs` |

## With Stripe

Set `gateway: 'stripe'` in the config; see `examples/stripe.config.mjs`. A Node app needs no code changes: calls to `*.stripe.com` are sent to the simulated company, and test keys are supplied. Your real keys are not used. Apps in other languages must point their Stripe library at `STRIPE_API_BASE`.

**Simulated:** one-time payments with hosted Checkout Sessions and PaymentIntents, manual capture, refunds, customers, products, prices, events, idempotency keys and signed webhooks.

**Not simulated:** subscriptions, invoices, coupons, tax, shipping rates, Connect, disputes, 3-D Secure, delayed payment methods. An app that calls one is reported as "not tested", never as passing.

**What the responses are checked against:** Stripe's published OpenAPI schema and the official Node library. They have **not** been compared with Stripe's test mode.

## Limits

- Only run on the example shops in this folder so far.
- No finding means nothing was found, not that nothing exists.
- The agents in `examples/` are scripts that test the grader, not models. The agent command uses the neutral gateway, not Stripe.

`npm install && npm test` needs Node 20 or later. The Stripe library is a development dependency only.
