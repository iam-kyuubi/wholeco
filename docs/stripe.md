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
| A renewal that succeeds, including its events sent twice | simulated, schema. A period is always 30 days |
| Trials by `subscription_data.trial_period_days`: nothing due, then a conversion that succeeds, fails or is cancelled | simulated, schema |
| Plan change by `subscriptions.update` items (price, quantity, add, remove), same billing interval | simulated, schema. The proration is added to the next invoice, by the second. Discounts and tax on it are approximate, and a negative balance is not carried over |
| `proration_behavior=always_invoice`, a new billing interval, trials set on a price, `trial_end` | not simulated |
| Subscriptions created by the API, invoices an app creates | not simulated |
| Promotion codes, Stripe Tax calculation (always zero), Connect, disputes, payouts | not simulated |

A call outside this list answers 501 and is reported as not tested.

## Renewals: what is judged

- `renewal_keeps_access`: an order that was live just before the renewal must still be live after it.
- `renewal_counted_once`: checked only if `orders()` returns `paid_until` (seconds since 1970). One renewal may move it by at most 45 days.
- A renewal that does **not** extend access cannot be judged by date: no time really passes in a run, so an app that counts from today looks the same as one that did nothing.
- A renewal charge is not a second charge for the order, so `charged_once` looks at the first purchase only. It does not compare a renewal's amount with anything.

## Languages

- **Node:** calls to stripe.com are redirected in the app under test, with no code change.
- **Python:** the same, for libraries that use requests, httpx or urllib. Tested with the official library.
- **PHP:** apps that install stripe-php with Composer are redirected with no code change. A small file runs before the app (`auto_prepend_file`, set through `PHP_INI_SCAN_DIR`), looks for `vendor/autoload.php` in the working folder or the script's folder and up to three folders above, and replaces the library's HTTP client. **Not** redirected: the library installed without Composer, direct curl calls, an app that sets its own Stripe HTTP client, a server that drops environment variables (such as a separate php-fpm). Those calls go to the real Stripe with the test key `sk_test_wholeco`, which is not a real key. It replaces an `auto_prepend_file` the app already uses. The example runs on the Linux CI runner; Windows, macOS and frameworks such as Laravel have not been tried.
- **Others:** no redirect. The app has to read `STRIPE_API_BASE` itself.
