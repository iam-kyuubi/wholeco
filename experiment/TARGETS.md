# The ten projects, fixed before any of them was run (23 December 2026)

**Rule:** from the 206 candidates in `candidates.txt` (20+ GitHub stars, active since June 2025), take the most-starred projects that are complete applications under an open-source licence, sell something for a one-time Stripe payment into the owner's own account, record it in their own database, verify Stripe webhooks, and run with only PostgreSQL, MongoDB or Redis. Payment platforms that split money between accounts, libraries, samples and near-copies of the same tutorial are left out.

| # | Project | Commit |
|---|---|---|
| 1 | evershopcommerce/evershop | 935c5b568c7aa281b9aa309bcf7ad6c3fb72d6fb |
| 2 | velobase/velobase-harness | a8dd7f5bf031bac16e17d4ebdd434d77142d2d94 |
| 3 | nateherkai/snagtime | 1c95490a4bfb498084fcb8295439befe194c229a |
| 4 | DevLoversTeam/devlovers.net | f29ba07a7148fd3e18f4076a65b7c8ec9ddd2077 |
| 5 | SamurAIGPT/ai-clipping-generator | e1448c915d8108bcca178e88a0d747b74579a2e9 |
| 6 | pararell/eshop_mean | b2ca7db75ff1dca57e0310e02da1070528a35f8c |
| 7 | RicardoGEsteves/next-digital-marketplace | 85af5b6a6772bae5369aaeb2a6e55ec2da698114 |
| 8 | mighty840/kitchenasty | d6af7237e9569ebeab19ccab375362f9d144e25e |
| 9 | Saif-Mohammed1/modern-shop-platform | 90328857db774a8d4fcee9afd282fbf59c2da772 |
| 10 | body-emad1223/ecommerce-platform | e0611a5d924e410f0bba40422eeb4a4e22c89d29 |

**Reserves, in order.** A reserve is used only when a project cannot be set up, and that is reported.

| # | Project | Commit |
|---|---|---|
| R1 | GhersonSA/Airbnb-Full-Clone | a0c6d3604d44f770498063e5dd242aa2819bfe57 |
| R2 | mbpictures/tessera | 055e941e4b12c1ed9f71487f2d11fbf745fd9ff6 |

Used so far: R1 for number 5 (no purchase could be completed in our setup), R2 for number 9 (needs hosted services we do not have accounts for).

**Continue only if:** 3 or more projects show a loss that repeats 5 out of 5 times, at least half of the losses are missed by webhook-chaos and SandPay, fewer than 1 in 5 findings are false, and most projects take under 30 minutes to set up.

Being on this list says nothing about a project's quality. Results are encrypted, and maintainers hear first.

**What counts (also fixed before the first run):** findings caused only by an event that never arrives (`drop`) are reported but not counted, because Stripe retries for up to three days. Findings that need the same event delivered twice at the same instant (`duplicate`) are listed apart from those where it is simply delivered again later (`repeat`). Every finding is read against the project's source before it counts as real.
