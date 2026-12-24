# What the simulated Stripe does

**Compared with real Stripe test mode: nothing yet.** Every row below is built from Stripe's public OpenAPI description and documentation. "Schema" means the objects returned are checked against the published schema in the tests. It does not mean the behaviour is the same.

| Behaviour | State |
|---|---|
| Checkout Session, one-time payment | simulated, schema |
| PaymentIntent create, update, confirm, capture, cancel | simulated, schema |
| Refunds, full and partial | simulated, schema |
| Customers, products, prices | simulated, schema |
| Coupons, on Checkout: percent or amount, on goods only | simulated, schema |
| Tax rates on lines, inclusive and exclusive | simulated, schema. Rounding per line and rate is our choice |
| Subscriptions by Checkout: first invoice and charge, update, cancel | simulated, schema |
| Older pinned API versions (before 2025-03-31): billing period, `plan` on items, `invoice.subscription` | simulated, other differences between versions are not |
| A renewal that fails, then Stripe cancels | simulated, shortened: the retries are not spread over days |
| Cancellation from the Dashboard | simulated |
| Signed webhooks, retries, idempotency keys | simulated |
| Slow bank payments (one-time) | simulated |
| A renewal that succeeds | not simulated |
| Trials, proration, plan changes, subscriptions by the API, invoices an app creates | not simulated |
| Promotion codes, Stripe Tax calculation (always zero), Connect, disputes, payouts | not simulated |

A call outside this list answers 501 and is reported as not tested.

## Languages

- **Node:** calls to stripe.com are redirected in the app under test, with no code change.
- **Python:** the same, for libraries that use requests, httpx or urllib. Tested with the official library.
- **PHP and others:** no redirect. The app has to read `STRIPE_API_BASE` itself.
