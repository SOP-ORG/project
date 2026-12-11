# AI Sales & UX — implementation results (2026-12-11)

Companion report to `AI-SALES-UX-2026-12-11.md` (plan file left unchanged). Nothing committed or pushed.

## What changed

| Area | Change | Files |
|---|---|---|
| Session facts (P1) | Every turn extracts and merges facts (occasion, guests, budget, rent/buy, dates, city, indoor/outdoor/home, needs, per-type quantities, exclusions, «بس هيك»). Latest correction wins, unknown never overwrites. Glued numbers («تخرج30»، «ميزانية200») are split. Reset on new chat, logout or account switch (not on guest→login, so RFQ resume still works). | `core/utils/chat-session.utils.ts`, widget |
| Question choice (P1) | Next question comes from the missing facts only: occasion → guests → date+budget together → style only when no budget (budget/guest ≤ 25 ⇒ economy implied). Skipped questions are not asked again. «مش عارف…» with facts is not treated as skip. | same |
| Plan list (P1) | Explicit needs replace occasion defaults; exclusions respected; services only if asked or no explicit needs. Tables by real capacity (30 guests → 4), chairs = guests, explicit «100 كرسي» wins. | widget, `chat-bundle.ts` |
| Grounded replies (P1) | Shopping text is composed from catalog data, not model prose: one recommendation with a real reason, one cheaper option with computed saving and tradeoff, deposit separated, honest «X مش ظاهر» for missing specs, infeasible budget stated with the real gap, one next step. No discounts, availability or guarantees invented. | `core/utils/sales-reply.utils.ts` |
| References (P1) | On the last list: «الثاني/الأول»، «الأرخص»، «الأفضل»، «خليهم خمسين» (alternatives: quantity; event list: guest count re-derived per item)، «قصدي تأجير/شراء»، «نفسه بس أبيض» (same intent, new colour, no model call)، «قارن»، «غالي» (cheaper same-type options for the same quantity/period)، «في خصم؟» (honest no-discount). | widget |
| No unrelated fallback (P1) | Empty result shows same-type items only, or nothing plus the existing quote-request path. | widget |
| Support vs sales | Complaints/refunds/late/broken route to support before shopping. «إلغاء/خلص/وقف» stops the pending step. Greeting + request keeps the request (short «أهلًا وسهلًا» prefix). | chat-session utils, widget |
| Persona (P2) | Rewrote chat, planner, notification and page-hint texts in natural, polite Jordanian Arabic: no «يا غالي», no emoji, short. Professional English counterpart. RFQ promise limited to "if an offer arrives you'll get a notification" (backed by `rfq.service`). | `public/i18n/ar.json`, `en.json` |
| Chat UX (P2) | New-chat button, Escape closes and returns focus to the launcher, IME-safe Enter, `enterkeyhint=send`, auto-scroll only when already near the bottom (own message always scrolls). | widget template |
| Secretary (P2) | Negation («لا تحذف») = no action; view vs act («اعرض الطلبات المرفوضة» opens orders, never rejects); no arbitrary first target — ambiguous/missing target asks which one, «أقدم/آخر طلب» picks by date; confirmation bound to page + account + 2 minutes, stale «نعم» does nothing; readable text history of the last 8 commands with replay (display/speak only, no re-execution), cleared on account switch. | `core/utils/secretary.utils.ts`, `ai-secretary.component.ts`, new `secretary-history.component.ts` |

## Before / after (live, qwen2.5 via Ollama, preview on :4201)

**Chrome bug from the report**
- Before: «تخرج 30 ضيف ميزانية 200 إيجار فقط» → asked economy/luxury; after «اقتصادي، 25 ديسمبر 2026، حديقة البيت بعمان، 200، 30، كراسي وطاولات وصوت» → asked date and budget again.
- After turn 1: «ألف مبروك التخرج! تمام، سجّلت: حفل تخرج، 30 ضيف، ميزانية 200 دينار، إيجار فقط. إمتى المناسبة؟»
- After turn 2 (4 s): plan for «حفل تخرج، 30 ضيف، 2026-12-25، مكان خارجي بالبيت في عمّان، ميزانية 200 دينار، إيجار فقط»: 30 chairs, 4 tables, 1 sound system, 161.50 JOD rental+setup within 200, deposit 290 shown separately, delivery "calculated at checkout". No repeated question.

**Plan file M1 → M2**: same result; M1 got «أهلًا وسهلًا. ألف مبروك التخرج!» then only the date question (style inferred from budget).

**Follow-ups on the same list**
- «خليهم خمسين» → first run set chairs to 53 while saying "50"; after the fix (re-run live): «حدّثت العدد لـ50 ضيف…», quantities 50 chairs / 7 tables / 1 sound system.
- «الأرخص» on an event list → first run «selected» the table while the other items stayed selected (misleading); after the fix it means «cheaper options» like «غالي» (re-run live in English: «the cheapest» → cheaper chair saving 21 JOD). On an alternatives list it still selects the cheapest option.
- «قصدي شراء» → «حوّلت 2 من 3 بنود للشراء (اللي ما بنباع بقي إيجار)» with the new total; the budget warning appears on the card.
- «غالي» → «خلّينا نخفف التكلفة: «كرسي مؤتمرات مبطن» … أوفر بـ55.65 دينار من «كرسي شيافاري خشبي» لنفس الكمية والمدة» + 2 real alternatives.
- «في خصم؟» → «ما عندي معلومات عن خصومات … فما بقدر أوعدك بخصم.»
- «الثاني» → selects the second option and offers one add button (no cart write).
- «نفسه بس أبيض» → recommends «كرسي تيفاني ذهبي» (white seat in its description) with the cheaper non-matching option and the saving.
- «نفسه بس أسود» → ««اسود» مش ظاهر ضمن خيارات كراسي الحالية، فهاي أقرب البدائل من نفس النوع».
- «الطلب اللي وصلني امبارح كان فيه كراسي مكسورة» → routed to support (no products sold).
- «إلغاء» → «تمام، وقفنا.»

**English**: «Hi, I need to rent 40 chairs and 5 tables for a birthday on 20 December 2026, budget 200 JOD» → plan with 40 chairs/5 tables, 140 JOD within budget (the facts line used an Arabic comma; fixed and re-checked: «birthday party, 20 guests, 2026-12-20, in Amman, budget 150 JOD, rental only»); «too expensive» → cheaper chair saving 42 JOD; «compare them» → price and deposit differences, one question.

## Scenario matrix (automated)

`src/app/core/utils/ai-sales-scenarios.spec.ts` — 66 cases across the plan's families:

| Family | Cases | Result |
|---|---|---|
| Facts captured, merged, never re-asked (incl. baseline M1/M2, glued numbers, corrections, skip, purchase without date, exclusions, unit price vs budget) | 18 | passed |
| Greeting / small talk / support / cancel routing | 17 | passed |
| References and objections (الثاني، الأرخص، خليهم خمسين، قصدي تأجير، نفسه بس أبيض، غالي، خصم، قارن) | 15 | passed |
| Grounded replies (recommend + cheaper + deposit + one next step, missing spec, infeasible budget, empty result, compare, facts line) | 8 | passed |
| Secretary (negation, view vs act, target resolution, oldest/newest, stale confirmation incl. query-string change on the same page) | 8 | passed |

## Verification after the last edit

- Unit tests: 106 files, **801 passed**, 0 failed.
- `ng build --configuration development`: success.
- `ng build` (production): success, warnings only (existing size budgets; no new errors; widget and secretary styles unchanged at 9.93/9.92 kB).

## Not verified (neither passed nor failed)

- Secretary in the browser (history panel, clarification, stale confirm, negation): needs a company/provider/admin login through Firebase; covered by unit tests only.
- Other AI tools (designer, risks, sustainability, contract analyzer, repeat event) were not re-run in this round; their earlier fixes are unchanged and their tests pass.
- Mobile width, screen reader output and real keyboard IME composition were not exercised in a browser.
- Microphone, image/video in chat, and add-to-cart writes were not exercised (no cart writes by design).
- The support answer for "broken chairs" came from the existing support assistant and talked about deposit deductions; it no longer sells, but the support wording itself was not reworked.
- The colour in the "not shown" sentence is printed in its normalised form («اسود» not «أسود»).
- «غالي» or «الأرخص» on an event list replaces the remembered list with the chair alternatives, so later references («الثاني») point to those alternatives, not the event list.
- The «جهّز طلب عرض باكيج» chip appears on completed plans even when nothing is missing.
- An empty result for a type with no products shows the honest quote-request offer and alerts the admin (code path read and unit-tested); not exercised live to avoid writing a MissingDemand record.
- No model weights were trained; behaviour comes from the conversation policy, deterministic composers and the tests above.

## Data

Read-only GET of the Notifications resource after the dialogs: 27 MissingDemand records and 4 market-signals records. The newest of each was created at 14:13Z (balloon request) — before this round's dialogs (about 17:45–18:25Z), so none can be attributed to this round; the increase from 24/3 reported in the previous round came from testing between rounds and is not attributable to a specific session. The dialogs in this round only requested items that exist in the catalog. No bookings, payments, cart writes or deletions.
