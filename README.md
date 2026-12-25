# wholeco (working name, early experiment)

**[Live example](https://iam-kyuubi.github.io/wholeco/):** watch a shop lose money, step by step.

Finds the ways your payment integration loses money. It runs your app against a simulated payment gateway, breaks the links on purpose, and checks rules that must always hold, such as "a return is never refunded twice".

| You are | Command |
|---|---|
| Backend developer | `wholeco hunt`, then `wholeco replay 1 --from r.json` |
| Freelancer or agency | `wholeco report --from r.json --lang ar` |
| Plugin maintainer | `wholeco check --base main.json --from pr.json` |
| Agent team | `wholeco agent -- node my-agent.mjs` |

## Set it up with a coding agent

Tell your agent: "run `wholeco setup` and follow it". It reads your app, writes `wholeco.config.mjs`, and checks it with `wholeco try`. The same instructions are in [SETUP.md](SETUP.md).

## What it breaks

| Family | Examples |
|---|---|
| Network | a lost reply, a failed request, an event that is early, late, repeated or missing |
| People | paying from two tabs, changing the cart during payment, cancelling and then paying, two buyers for the last item |
| Time and owners | a payment that takes days and then succeeds or fails, a refund made in the Stripe Dashboard, a card dispute that is lost or won |

Every result also lists what was not covered.

## With Stripe

Set `gateway: 'stripe'` in the config; see `examples/stripe.config.mjs`. A Node app needs no code changes: calls to `*.stripe.com` are sent to the simulated company, and test keys are supplied. Your real keys are not used. Python and Composer-based PHP apps are redirected too; others must point their Stripe library at `STRIPE_API_BASE`.

**Simulated:** one-time payments with hosted Checkout Sessions and PaymentIntents, manual capture, refunds, customers, products, prices, coupons, promotion codes, tax rates, subscriptions started by Checkout or the API (renewal, trial, plan and interval change, proration on the next invoice or at once, cancellation), card disputes, events, idempotency keys and signed webhooks. Details in [docs/stripe.md](docs/stripe.md).

**Not simulated:** invoices an app creates, tax calculation, saved shipping rates, Connect, payouts, 3-D Secure. An app that calls one is reported as "not tested", never as passing.

**What the responses are checked against:** Stripe's published OpenAPI schema and the official Node library. They have **not** been compared with Stripe's test mode.

## Limits

- Tried on a small number of open-source shops so far. Success criteria that were not met in the first round are recorded in `experiment/`.
- No finding means nothing was found, not that nothing exists.
- The agents in `examples/` are scripts that test the grader, not models. The agent command uses the neutral gateway, not Stripe.

`npm install && npm test` needs Node 20 or later. The Stripe library is a development dependency only.
