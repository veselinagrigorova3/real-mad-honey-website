# Checkout timing benchmark

Time from **navigation start** on the product page to **visible confirmation of a server-accepted order with a reference**, measured inside the page.

- **date**: 2026-11-29T16:13:52.731Z
- **node**: v22.23.5
- **chrome**: headless Chrome via playwright-core
- **viewport**: 390×844 @3x, touch, isMobile
- **network**: Lighthouse slow 4G: 150 ms RTT, 1.6 Mbit/s down, 750 kbit/s up (unless 'unthrottled')
- **cpu**: 4× slowdown (unless 'unthrottled')
- **payments**: built-in simulator (no Stripe keys)
- **analytics**: declined (consent cookie = denied)
- **server**: local, same machine (no real network distance to the server)
- **duration**: 133 s

| Scenario | n | Median | p75 | Min | Max | Failed |
|---|---:|---:|---:|---:|---:|---:|
| express · cold · slow 4G + 4× CPU | 10 | 1.54 s | 1.61 s | 1.28 s | 1.64 s | 0 |
| express · warm · slow 4G + 4× CPU | 10 | 1.31 s | 1.34 s | 1.26 s | 1.36 s | 0 |
| express · cold · unthrottled | 10 | 0.61 s | 0.62 s | 0.58 s | 0.68 s | 0 |
| card form · cold · slow 4G + 4× CPU | 10 | 2.30 s | 2.35 s | 2.17 s | 2.42 s | 0 |
| office + COD · cold · slow 4G + 4× CPU | 10 | 2.71 s | 3.13 s | 2.31 s | 3.26 s | 0 |
| card declined → retry · cold · slow 4G + 4× CPU | 5 | 3.42 s | 3.48 s | 3.29 s | 3.51 s | 0 |
| card + bank challenge · cold · slow 4G + 4× CPU | 5 | 2.92 s | 2.95 s | 2.82 s | 2.96 s | 0 |

## Page-load vitals (express scenarios)

| Scenario | LCP median | LCP p75 | FCP median | Max CLS | Wallet button ready (median) |
|---|---:|---:|---:|---:|---:|
| express · cold · slow 4G + 4× CPU | 0.55 s | 0.57 s | 0.55 s | 0 | 0.68 s |
| express · warm · slow 4G + 4× CPU | 0.42 s | 0.42 s | 0.42 s | 0 | — |
| express · cold · unthrottled | 0.15 s | 0.16 s | 0.15 s | 0 | — |

## How to read this

- These runs are **scripted**: clicks happen as soon as elements are ready and forms are filled instantly. They measure what the software and network contribute, not a person's reading, typing or Face ID time.
- The wallet is the **built-in simulator**. Real Apple Pay (iOS Safari) and Google Pay (Android Chrome) sheets, issuer challenges and Stripe test-mode latency are **not** included. The brief's ≤10 s target must be confirmed with at least ten runs per platform on real devices with eligible test wallets.
- INP needs real interaction data and is not reported here. Lab LCP/CLS come from the same throttled runs.
- Failures are counted, never dropped.
