# Subscription round (phase 2)

Fixed before any of these projects was run.

**Rule:** open-source Node apps from a GitHub search (and the earlier pools) that verify Stripe webhooks, sell a subscription by Checkout, handle `customer.subscription.deleted`, use PostgreSQL or MongoDB, with no hosted auth or database. Walk the list from the top; skip one only if on reading it is a library or plugin, does not record the subscription in its own database, pays out to another account, or cannot be set up; write why. The first 8 that remain are the round.

**What counts:** as in [the third round](TARGETS3.md). `renewal_fails` and `cancelled_outside` count. **Bar:** fewer than 1 in 10 counted findings are false.

| # | Project | Commit |
|---|---|---|
| 1 | noahtan915/TenantCore-SaaS | 98464bfc745784738a371ff601670fa0c4547e09 |
| 2 | nmarijane/saas-boilerplate | 3c1d066949aa97eb6599cb68d1bf07b70fba50c0 |
| 3 | chipp-ai/alchemist-template | d8b010b9070e394e4e42c4de5c5f6dbbb261c21e |
| 4 | Nour-yahyaoui/agencyos | bc775ca70b5debf81c393998041f974a5389feb2 |
| 5 | Momen-devv/multitenant-ecommerce | 80e225bd5e04c2bb09c2cd98635bc8daf0144fad |
| 6 | subscrio/subscrio-typescript | b8369f4c7b567e1d7c77a23d6a2da4e19d39afb6 |
| 7 | Abdallemo/solveit | 00e0bfeb433c5f7bf9f3519b43ccd34dc8669af7 |
| 8 | Agentic-Packs/agenticpacks-oss | 49d88e4fdc1545472a974c529fbe7c2dfd41b552 |
| 9 | UNC-GDSC/Micro-SaaS-Starter-Kit | 96a68ad7967b112a75956d37a51b3bef30c717c7 |
| 10 | ahmadsurti/SaaS-Starter-MERN-Kit-w--Payment-GAuth-Emails | b95388d9c5998b1f593ced9a3daa35dec9536556 |
| 11 | jamalnasir/team-inbox | 3c6d4da841d28f2918feff2cdd145bef45e21016 |
| 12 | realejeh/zenportal | 2adaabdc1e1f12c03292648be44ba9136049c085 |
| 13 | Afz07/OperationalKit | 4c63d30c34941608e2d41373e79f196f9c937261 |
| 14 | ExtantApe/payload-plugin-membership | 968863653a7ba08ab07224775a91727fdc57e3ea |
| 15 | GamePlayer-1001/stripe-billing-kit | 1b4c66ea595f60e8a136322a7e2a2a66604c45ec |
| 16 | VISHALLkandharee/Task-Flow | 66d6937ccb1471d0d1b1db49670fb8df129204d4 |
| 17 | ahmifte/distill | 93f81ea5119b884f3bfb5e4a183da11abd7eb70c |
| 18 | arturtec006/saas-starter-kit | c8e550ac7deeffdd50dcb41e8eedebe3317dc468 |
| 19 | bylava995/saas-starter | fda8bf48874b95841d55c4a086d75a4b5012d678 |
| 20 | dougwithseismic/react-saas-starter | 90a31f74c31c2f83ccea74390ec7cbe380ba7023 |
| 21 | faizkhairi/next-boilerplate | c72cdba801cc6cf7b1c6e7a9a83a32b38917b3f7 |
| 22 | hexrift/zentla | e755c0fcd53c546f0b09fc5a29427bc875d2bed7 |
| 23 | m-usamashoaib/launchkit | 711a3cefc101f208ef1ab5c2be1d513ed3c79a01 |
| 24 | platusforge/baseware | 80f6f49d14fb7c240780d7e9b50d83e4043f2780 |
| 25 | realtoheed/launchforge-saas-starter | f51f870eab4a9456887d27a9bf8c76eae373c853 |
| 26 | surfing-coder/ai-saas-starter | a34b1559962b6e5f10a960874249a04c99d1acef |
