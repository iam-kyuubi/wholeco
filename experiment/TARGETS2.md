# Second round: ten fresh projects, fixed before any of them was run (24 December 2026)

The first round ([TARGETS.md](TARGETS.md)) missed its bar: 2 of 10 projects showed a counted loss, and 2 of 5 findings were false. The cause was that only the network was broken. Customer and time faults were then added. Two of them were picked after reading the first ten projects, so those projects cannot prove anything about them. These ten can.

**Rule:** from the 115 licensed projects in `candidates2.txt` (5+ stars, active since June 2025, not in the first round's list), take the most-starred that have an open-source licence, sell something for a one-time Stripe payment into the owner's own account, record it in their own database, verify Stripe webhooks, and can run with only PostgreSQL, MongoDB or Redis. Only a list of matching lines was read to check this, not the payment logic.

| # | Project | Commit |
|---|---|---|
| 1 | arnobt78/Restaurant-Food-Ordering-Management-System--React-MERN-FullStack | 237322a9a2791293e5d0c06d9ef12f81305fb902 |
| 2 | openstarterkit/nextjs-saas-starter-kit | 98574a4836c1f9224ed157bd419486f9aba85667 |
| 3 | shahzadahamad/Instant | 25db2de3f6b303a6bc1cd6008d526c44358a4244 |
| 4 | hernanhawryluk/ecommerce-nextjs-app | 2313cd4893b319aa15eab1c1913ef762fee27344 |
| 5 | SatvikPraveen/Nextjs-Ecommerce | 5784eff28b60280ad6e711efe306e38eb8ded277 |
| 6 | euron-sde-team/euron-open-multi-tenant-lms | 0ff040b89f0424e6070b71621ed914d4c9ca7eaf |
| 7 | Hamzi-SE/nelami | c3cae9552fe4e27ee3e1c59f98023db397863ff3 |
| 8 | sayandedotcom/refhired.com | 53db54f15a0ea4221c562ed7e9d2680a25a3c6d9 |
| 9 | gr8monk3ys/link-flame | 6b4353d09c3c2b2f2790416bcb5e856f6be57b93 |
| 10 | Bit-Camp-IO/E-Fashion_BackEnd | 1e6ebfd9829529c6271f0703d19636cbb195149c |

**Reserves, in order.** Used only when a project cannot be set up. That is reported, and counts as over the time limit.

| # | Project | Commit |
|---|---|---|
| R1 | elyse502/QuickGPT | 68c055a8cd26eb3d847f2b127bdca15b5c6db878 |
| R2 | Sagargupta16/Lingua-Connect | 2225ac7d1154af40ee1363c95feef767af460b41 |
| R3 | HajibagheriLabs/Openings | 7d10660adb838978ba5ef3d6bda511f9045652ee |
| R4 | Clickdzpro1/ClickDz-FREE-SHOP-FULL-READY-Backend | af1f2c7438bc8f8a3d283413fe1fbef3e70aa924 |
| R5 | fazt/academia | e545bebf097969b0ca851f56f9dcc077a03573eb |
| R6 | Teloz1870/cartwright-template | 702253a57c7eb45adc17906b43907b5ab84e7319 |

**Same bar as before:** 3 or more projects show a loss that repeats 5 out of 5 times, at least half of the losses are missed by webhook-chaos and SandPay, fewer than 1 in 5 findings are false, and most projects take under 30 minutes to set up. A coding agent does the setup by following `SETUP.md`, timed by the clock from opening the project to a plain run that works. This time webhook-chaos is really run on the same projects.

**What counts, fixed now:**

- The fault list is frozen at this commit until the round ends. Fixing a bug in the simulator or the judge is allowed and is reported.
- `drop` alone: reported, not counted, as before.
- `dashboard_refund` alone: reported, not counted. Some owners expect to update the order by hand.
- `delayed_ok` and `delayed_fail`: reported, not counted, because they need the owner to switch on a slow payment method.
- `two_tabs`, `edits_cart`, `cancels_first`, `last_item`: counted only if the project's own pages let a customer get there.
- Every finding is read against the source before it counts as real. A finding caused by our config or simulator is false.

**Changed during the round:** project 8 could not be set up safely, so R1 took its place and 8 counts as over the time limit. Every project is now checked for hidden code before anything in it runs.

Being on this list says nothing about a project's quality. Results are encrypted, and maintainers hear first.
