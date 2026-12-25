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
| Plan change by `subscriptions.update` items (price, quantity, add, remove) | simulated, schema. The proration is added to the next invoice, by the second. Discounts and tax on it are approximate, and a negative balance is not carried over |
| `proration_behavior=always_invoice`, and a new billing interval (a new period, billed at once) | simulated, schema. The charge always succeeds. A credit is added to a later invoice. A month is 30 days and a year 365 |
| `subscriptions.create` with `default_incomplete` (the app confirms the PaymentIntent), a default payment method, or a trial in days | simulated, schema. `send_invoice`, billing anchors, `trial_end` and attaching payment methods are not |
| Promotion codes: create, list by code, on Checkout and `subscriptions.create` | simulated, schema. Limits on who may use a code, how often or until when are not |
| Card disputes: the money is taken, then the dispute is lost or won | simulated, schema. Fees, evidence, early warnings and disputes of renewals are not |
| Trials set on a price, `trial_end`, invoices an app creates | not simulated |
| Stripe Tax calculation (always zero), Connect, payouts | not simulated |

A call outside this list answers 501 and is reported as not tested.

## Renewals: what is judged

- `renewal_keeps_access`: an order that was live just before the renewal must still be live after it.
- `renewal_counted_once`: checked only if `orders()` returns `paid_until` (seconds since 1970). One renewal may move it by at most 45 days.
- A renewal that does **not** extend access cannot be judged by date: no time really passes in a run, so an app that counts from today looks the same as one that did nothing.
- A renewal charge is not a second charge for the order, so `charged_once` looks at the first purchase only. It does not compare a renewal's amount with anything.

## Disputes: what is judged

- `lost_dispute_ends_access`: after a lost dispute, an order with status `paid` and nothing delivered (`fulfilled` is 0 or not reported), or a membership that is still live, is a finding. A delivered order is not: the goods cannot be taken back. A membership with a later paid renewal is not judged.
- A dispute that the shop wins raises no finding, and neither does closing the order or ending access on any dispute.
- The app is only told if its `events` list names `charge.dispute.created` or `charge.dispute.closed`.

## Languages

- **Node:** calls to stripe.com are redirected in the app under test, with no code change.
- **Python:** the same, for libraries that use requests, httpx or urllib. Tested with the official library, in a plain server and in a one-file Django app (`runserver --noreload`) on the Linux CI runner.
- **PHP:** apps that install stripe-php with Composer are redirected with no code change. A small file runs before the app (`auto_prepend_file`, set through `PHP_INI_SCAN_DIR`), looks for `vendor/autoload.php` in the working folder or the script's folder and up to three folders above, and replaces the library's HTTP client. **Not** redirected: the library installed without Composer, direct curl calls, an app that sets its own Stripe HTTP client, a server that drops environment variables (such as a separate php-fpm). Those calls go to the real Stripe with the test key `sk_test_wholeco`, which is not a real key. It replaces an `auto_prepend_file` the app already uses. A plain example and a fresh Laravel app (served with `php -S`) run on the Linux CI runner; Windows and macOS have not been tried. `php artisan serve` drops environment variables unless started with `--no-reload`, so use that flag.
- **Others:** no redirect. The app has to read `STRIPE_API_BASE` itself.
