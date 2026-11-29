# Open launch decisions

This build is a **private concept**. It authorises no live payments, no real cash-on-delivery bookings, no public brand representation and no messages to real contacts. Each of those needs a separate release decision. This file collects what must be settled first. It is drawn from the founder brief (29 November 2026) and is not legal advice.

## Stop conditions (resolve before any sale or procurement for resale)

| # | Issue | Why it blocks | Owner |
|---|---|---|---|
| 1 | **Lawful EU entry of a Nepal-origin product.** The brief found that Nepal does not appear in the reviewed Annex I table for honey under Implementing Regulation (EU) 2021/405 (version effective 4 November 2026). | A Netherlands dispatch address alone does not establish lawful entry into the EU, lawful sale in Bulgaria or the correct sales name. An unresolved or negative answer is a stop. A cosmetic relabelling is not enough. | Local operator, Bulgarian food-law specialist, competent food safety directorate |
| 2 | **Species and sales name.** The supplier describes the Nepal product as coming from *Apis laboriosa*. The EU honey directive and the Bulgarian ordinance define honey by reference to *Apis mellifera*. | The legal sales name, and whether the word "мед" may be used at all, is open. The site uses the brand as an internal identifier and marks the sales name "awaiting approval". | Qualified reviewer, translator |
| 3 | **Czech inspection notice 26-000683-SZPI-CZ** (best before 01/2029), and the supplier's newer certificate 2603923 (sample L NP2610B, best before 10/2029). | You need the link between the actual 50 g jars, their filling run and the tested material, plus authority to display the report. A generic "lab tested" badge answers neither question. | Nick, local food operator |
| 4 | **Grayanotoxin safety information.** EFSA links grayanotoxin-containing honey to acute poisoning. BfR says the data do not establish a safe intake level. | The safety copy in this build is a **draft**. It needs local expert review before any purchase action goes public. No serving figure, dosing calculator, tasting challenge or health claim may be added. | Food-safety specialist |

## Commercial and operational decisions

| Owner | Evidence or decision required | Where it plugs into the code |
|---|---|---|
| Filip and Nick | A signed scope for Bulgarian retail, website naming, logos, territory, imagery and any wholesale or sub-distribution. Confirm who is seller of record. | `src/content/site.ts` → `seller` |
| Nick and the local food operator | Lot identifiers and dates, affected territories and corrective action for the Czech reference; the exact 50 g lot and its current report; a process to hold or withdraw lots | `src/content/seed.ts` lots → replace the DEMO lots; ops console holds and withdrawals |
| Local operator and reviewer | The documentary basis for EU entry, the importer and establishment, traceability, species identification, the Bulgarian sales name and a food-safety assessment | `product.salesName`, `info.*` copy |
| Bulgarian seller | Registered entity, operating facility and distance food-trade registration with the regional directorate (administrative service 3181) | `seller.registration`, `seller.foodRegistration` |
| Seller, food adviser and translator | Approved Bulgarian pack and online food particulars (name, operator, net quantity, origin, storage, warnings) | `info.particulars.*`, `particulars()` component |
| Seller and consumer-law reviewer | Seller identity, VAT-inclusive price, unit price, all delivery and COD fees, terms, returns and complaints; the final wallet and COD commitment wording (Art. 49); the withdrawal function and its exceptions for these goods (Art. 52a) | `order.submit`, `order.walletCommitment`, `withdraw.*`, `legal.*` |
| Filip, Stripe and the courier | Stripe's written support for this exact product and its marketing (account availability is not SKU approval); courier coverage, contracted fees, COD collection and returns | `.env` Stripe keys; `src/domain/delivery.ts` adapter (Econt or Speedy) |
| Website owner | Real contacts, stock, imagery (with rights recorded per asset) and policies; tests in both languages with assistive technology; an assessment of whether the European Accessibility Act applies | `contacts.approved`, `product.sellableStatus`, hero art |

## What the code enforces today

- Live Stripe keys are refused at start-up (`src/config.ts`). No configuration turns the preview into an order-taking site.
- Every page sends `X-Robots-Tag: noindex` and a `robots` meta tag. `robots.txt` disallows everything and there is no sitemap.
- Every order is tagged `test: true`. Courier bookings are simulated (`TEST-BOOKING-…`) and never leave the server.
- Transactional emails are rendered into an outbox and never sent.
- Phone and WhatsApp actions explain the preview state until `contacts.approved` is true and real numbers are set.
- No structured data, review markup or price feeds are emitted.

## Questions to put to Nick

1. Which production or filling lots were associated with Czech reference **26-000683-SZPI-CZ** and best-before **01/2029**? Which territories received them, and what corrective measures or notices followed?
2. Which exact 50 g lot would you supply to Bulgaria? Please send front and back pack images, species, origin, filling records, the best-before date and the laboratory report tied to that lot. If the material was repacked, please show that relationship.
3. Which operator and establishment brought this Nepal-origin product into the EU, under which product category and on what legal basis? Please supply the consignment, border-entry or equivalent records for the offered lot, and explain how the species and origin requirements were addressed.
4. What retail and wholesale activity may the Bulgarian partner carry out? Which names, domains and assets may it use, and which rights extend to local distributors? Please list any existing Bulgarian stockists and any online channel restrictions.
5. What are the per-unit wholesale tiers, minimum order, replenishment lead time, freight, payment terms, shelf life on receipt, and arrangements for damaged stock or withdrawals? Which documents may be given to retailers or shown on the website?

## Economics to settle before choosing a real price

Contribution per delivered order = revenue excluding VAT + net shipping income − landed jar cost − packaging − courier cost − payment/COD fees − expected refusal, return and damage cost. Keep customer-acquisition spend and distributor margin as separate inputs. Nick's wholesale price, minimum order, lead time, credit terms and territorial rights are unknown. The fixture price (€35.00 + €4.00 delivery) exists only to test totals and translations.
