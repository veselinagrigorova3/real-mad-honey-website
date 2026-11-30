# Browser check results

Run: 2026-11-30T15:35:10.237Z · Chrome (headless) via playwright-core · simulator payments · in-memory data

**67/67 checks passed.**

| Result | Check | Detail |
|---|---|---|
| ✅ | Session reused (not on the gate page) |  |
| ✅ | Mobile 390×844: 'Поръчай сега' fully inside the first screen | bottom at 703 px |
| ✅ | Mobile: safety note above the order button |  |
| ✅ | Mobile: 'За дистрибутори' visible in the header |  |
| ✅ | Mobile: express wallet renders next to purchase info | bottom at 765 px |
| ✅ | Mobile: CTA ≥ 48 px tall | 56 px |
| ✅ | Mobile: no consent prompt over the first screen |  |
| ✅ | One tap on 'Поръчай сега' brings the order controls into view | focus=order-h |
| ✅ | No JavaScript errors on the product page |  |
| ✅ | Express wallet → confirmed test order | Тестовата поръчка е потвърдена. (1575 ms after navigation start, scripted) |
| ✅ | Receipt shows the measured timing |  |
| ✅ | Wallet cancel closes the sheet and keeps the page |  |
| ✅ | Wallet: unsupported postcode is explained before commitment |  |
| ✅ | Pending payment shows a refreshable reference | Поръчката е приета. Плащането се обработва. |
| ✅ | Pending payment later resolves to paid |  |
| ✅ | Empty submit shows a linked error summary |  |
| ✅ | Declined card: clear message, selection preserved |  |
| ✅ | Retry with a good card confirms |  |
| ✅ | Card needing bank confirmation → challenge → confirmed |  |
| ✅ | Courier office + COD → 'due on delivery' | total shown before commit: 39,70 € |
| ✅ | Locker: cash on delivery disabled with an explanation |  |
| ✅ | Locker: temporarily unavailable point cannot be selected |  |
| ✅ | Point that becomes unavailable at commit is refused, never switched to home delivery |  |
| ✅ | Distributor: phone and WhatsApp reachable in one navigation step |  |
| ✅ | Disabled live destination explains the preview state |  |
| ✅ | Distributor enquiry sent by keyboard (EN) |  |
| ✅ | First Tab reaches the skip link | Skip to content |
| ✅ | Keyboard-only order completes; focus moves to the confirmation | Your test order is confirmed. Pay on delivery. |
| ✅ | All lots held → no order button, clear notice |  |
| ✅ | Batch lookup shows the held state |  |
| ✅ | axe mobile / |  |
| ✅ | axe mobile /produkt-i-bezopasnost |  |
| ✅ | axe mobile /proverka-na-partida?lot=DEMO-NP-050 |  |
| ✅ | axe mobile /dostavka-i-vrashtane |  |
| ✅ | axe mobile /za-distributori |  |
| ✅ | axe mobile /poruchka |  |
| ✅ | axe mobile /otkaz |  |
| ✅ | axe mobile /targovets |  |
| ✅ | axe mobile /en/ |  |
| ✅ | axe mobile /en/batch-check?lot=nope |  |
| ✅ | axe mobile /en/distributors |  |
| ✅ | axe mobile /en/withdrawal |  |
| ✅ | axe mobile /en/privacy |  |
| ✅ | axe desktop / |  |
| ✅ | axe desktop /produkt-i-bezopasnost |  |
| ✅ | axe desktop /proverka-na-partida?lot=DEMO-NP-050 |  |
| ✅ | axe desktop /dostavka-i-vrashtane |  |
| ✅ | axe desktop /za-distributori |  |
| ✅ | axe desktop /poruchka |  |
| ✅ | axe desktop /otkaz |  |
| ✅ | axe desktop /targovets |  |
| ✅ | axe desktop /en/ |  |
| ✅ | axe desktop /en/batch-check?lot=nope |  |
| ✅ | axe desktop /en/distributors |  |
| ✅ | axe desktop /en/withdrawal |  |
| ✅ | axe desktop /en/privacy |  |
| ✅ | 320 px: no horizontal scrolling on / | overflow 0px |
| ✅ | 320 px: no horizontal scrolling on /en/distributors | overflow 0px |
| ✅ | 320 px: no horizontal scrolling on /proverka-na-partida?lot=DEMO-NP-050 | overflow 0px |
| ✅ | 320 px: no horizontal scrolling on /otkaz | overflow 0px |
| ✅ | 200% zoom: content reflows without horizontal scrolling | overflow 0px |
| ✅ | Reduced motion: light animation control hidden |  |
| ✅ | Consent prompt appears only after scrolling past the hero; sticky bar yields to it |  |
| ✅ | Sticky order bar appears after the hero and hides while typing | on=1 typing=0 |
| ✅ | No-JS: product information readable |  |
| ✅ | No-JS: changed total is shown again before commitment (re-quote) | new total 39,70 € |
| ✅ | No-JS: office + COD order completes via plain form posts |  |

Not covered here: real VoiceOver/Safari and TalkBack/Chrome sessions, real Apple Pay / Google Pay sheets and Stripe test-mode cards (no keys in this environment). See README → Testing.
