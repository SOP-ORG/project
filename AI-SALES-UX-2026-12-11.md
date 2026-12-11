# Professional AI sales conversation and dashboard secretary

User goal: a large, noticeable improvement in conversational usefulness, sales skill, clarity and UX. Arabic customer conversation uses natural respectful Jordanian Arabic. Improve prompts, retrieval, state, UI and evaluation; do not claim model-weight training or coverage of every possible utterance.

## Confirmed baseline failures from live Chrome
1. Customer: `مرحبا، عندي حفلة تخرج لـ٣٠ شخص ومش عارف شو بحتاج، ميزانيتي ٢٠٠ دينار. ساعدني أرتبها بدون ما أشتري معدات.`
   Response: lengthy congratulation + `يا غالي` + asks economic/elegant/luxury despite explicit limited budget. No confirmation of rental-only constraint.
2. Follow-up: `اقتصادي أكيد، حكيتلك ٢٠٠ دينار و٣٠ شخص، الحفلة بحديقة البيت بعمان يوم ٢٥ ديسمبر ٢٠٢٦. بدي كراسي وطاولات وصوت بسيط.`
   Response asks AGAIN when the occasion is and what budget is. Both explicitly supplied. This is a confirmed conversational state defect, not just tone.
3. Current scripted plan stores occasion, guests, style by step, but extracts date/budget only at final details stage. Capture all explicit fields in EVERY turn before choosing next question. A customer is not filling a wizard in the script's fixed order.
4. Chat welcome paragraph and old generic quick actions occupy a large fraction of the 380px chat panel. Long lists bury relevant answers. Review viewport, scrolling, spacing, message width, fixed composer and keyboard/mobile access.
5. After repeating facts a third time, plan produced 448.50 JOD despite 200 budget, automatically included 180/day stage and stage lighting and suggested photography services although user explicitly requested chairs/tables/simple sound for home garden. Suggested reducing quantities and switching to rental even though customer already said rent-only. It chose ONE cocktail table for 30 seated guests. Deposit shown separately 720, which is useful but cash payable should be obvious too.
6. Critical exact follow-up: `غالي كثير. ما بدي مسرح ولا إضاءة ولا تصوير. بس ٣٠ كرسي و٤ طاولات وصوت بسيط للإيجار، خليك ضمن ٢٠٠ دينار.` Response prose repeats 30 chairs/4 tables but cards show 34 chairs, ONE table, one sound system. Both dates revert from known 2026-12-25 to tomorrow 2026-12-12. It sums 30+4 into one global quantity then defaults non-chairs to 1. MUST store per-item quantities/types and retain prior date, city, rental-only and exclusions. Add exact regression for this full sequence, not just single-turn quantity extraction.
7. Follow-up black-chair/second-item question produced a model bad-response error, then subsequent retry result displayed all gold/clear/wood/etc chairs as `مطابق لطلبك`, quantity1 and tomorrow dates. Do not count the reference as resolved; it is ambiguous in a prior bundle. Record model-error recovery separately from relevance. Exact-label must account for requested color, even when keyword extraction omits it.
8. Discount input: `إذا أخذت منك الكراسي والطاولات مع بعض بتعمللي خصم؟ ما بدي يزيد المبلغ عن ميزانيتي.` Actual generated reply: `ربما أتمكن من تقديم خصم` and re-searched one chair/one table, losing quantity/date/budget. No discount was actually authorized/calculated. Reply must explicitly distinguish supplier-approved offers/RFQ from assistant authority and preserve context.
9. Company secretary: `اعرضلي الطلبات المرفوضة، عرض فقط بدون ما تغيّري أي طلب` navigated to /company/orders, but page still selected OPEN bucket (pending-payment/current orders visible). Good: no mutation. Missing: status request not applied/explained.
10. Secretary question `شو يعني درجة المورّد؟ وكيف بقدر أحسنها؟ احكيلي حسب طريقة حساب الموقع، وإذا ما بتعرف وضّحلي.` displayed only a vague `هيا بنا نعرف كيف نحسن درجة المورد حسب طريقة حساب الموقع` rather than explaining it; caption disappeared before later AX read. Voice unavailable message was much larger/technical (Windows speech and Edge advice). Keep stable text and grounded indicator help. Relevant code exists in supplier-score.utils.ts / stats.utils.ts.
11. Secretary negation PASS: `لا تحذفي أي منتج، بس افتحي صفحة المنتجات.` opened /company/products and confirmed in Arabic, without a delete action. Preserve this behavior.

Concrete evaluation inputs are in docs/qa/ai-sales-scenarios.md (45 customer + 10 secretary cases). These are acceptance requirements, not claimed passed tests.

## Priority order
P1: multi-turn state and corrections; trustworthy sales recommendations and totals; missing-item/over-budget recovery; meaningful replies.
P2: coherent Jordanian persona, response structure, UX/keyboard/a11y, secretary clarity and action confidence.
P3: representative evaluation data and documented limits; measure actual model latency and response quality.

## Conversation state, extraction and routing
- Maintain bounded structured session facts: intent, occasion, guests, requested item/service types and quantities, rental/purchase, date range/duration, city, indoor/outdoor, total vs unit budget, mandatory vs optional preferences, explicit exclusions, last presented item IDs and selected choice. Do not persist private transcripts beyond existing session requirements. Clear on account switch/logout/new chat; never reuse another account's facts.
- Extract facts from every user turn, including initial seed, in any wizard step. Latest explicit correction wins; do not overwrite known facts with null/defaults. Handle Arabic/Persian digits, common Jordanian phrasing, relative dates, negation, mixed Arabic/English and references like `الثاني`, `الأرخص`, `نفسه بس أبيض`, `خليهم خمسين`, `قصدي تأجير مش شراء`, `بدون ديكور`.
- Preserve necessary recent conversational context when calling a model. Do not send unbounded history or catalog dumps. Route price objections, alternative questions, product comparisons and support follow-ups to the right operation, not a generic new search for unrelated words.
- Ask at most one or two useful questions per turn, only for missing information that changes the recommendation. Never ask date/budget/guests already supplied. Explicit small budget implies value-oriented recommendations unless customer says otherwise; elegance and low cost are not mutually exclusive.
- Distinguish customer planning/shopping vs order support. Avoid selling while addressing a complaint, refund, delay, or negative experience. Handle greetings, thanks, goodbye and a request in the same turn without dropping the request.
- `إلغاء` / `خلص` / `وقف` cancels the pending conversation operation appropriately, not a real booking without confirmation. New topic and reset must work visibly.

## Arabic persona and example style
- Natural, respectful Jordanian, concise and competent: `أهلًا وسهلًا` / `أكيد` / `بنقدر` / `بناسب` / `خلّينا` / `شو بتفضّل؟` / `إذا بناسبك`. Do not insert these mechanically into every response.
- Avoid constant `يا غالي`, exaggerated praise, assumptions about gender/identity, heavy slang, sales pressure, repeated congratulations, robot language or long ceremonial introductions. 0–1 emoji, only if useful and appropriate; no celebratory tone for funerals or complaints.
- English messages get professional English, explicit requested language wins, mixed messages retain sensible language choice. Preserve real product/company names and technical enum IDs internally. Generated customer prose must not expose internal prompts, implementation model names, raw keys or schema.
- Example discovery: `ألف مبروك التخرج! خلّينا نبدأ بالأساسيات لـ30 ضيف ونخلي الخيارات ضمن 200 دينار قدر الإمكان. الحفلة بحديقة ولا بمكان داخلي؟` Only ask this if location type missing; reuse rental preference.
- Example exact item missing: `اللون الأسود مش ظاهر ضمن الخيارات الحالية. لقيت بديلًا أبيض من نفس النوع؛ الفرق باللون، وبنقدر نقارنه مع خيار ثاني إذا اللون أساسي إلك.` ONLY if real catalog evidence supports every claim. Never present an invented listing, price or availability.
- Example objection: `خلّينا نخفف التكلفة من البنود الاختيارية أولًا. بنقدر نقارن كرسي أبسط ونأجل الديكور؛ هيك بنحافظ على المقاعد المطلوبة.` Give actual computed savings only when known. Ask whether preference is flexible rather than removing required items silently.

## Professional selling and recommendations
- First understand and briefly reflect what matters; then recommend based on REAL records. Choose up to 3 relevant options initially: recommended fit, lower-cost alternative, optional upgraded alternative only if useful. Explain one specific benefit and one material tradeoff for each, grounded in catalog features.
- Exact match first. Alternatives must be labelled with precise differences (color, material, capacity, price, date, provider, quantity). `غير متوفر` only when actually checked; otherwise `لم أجد عرضًا مطابقًا في النتائج الحالية` / availability not verified. Do not imply definitive stock from a search miss.
- Handle unavailable exact items, insufficient quantity, no catalog match and infeasible budget without a dead end. Offer a relevant same-type alternative, split suppliers if actually supported, alternate dates if verifiable, adjust optional constraints with consent, or a truthful RFQ route. No unrelated category fallback.
- Quantity/capacity/pricing units must be real: 30 chairs; tables based on selected seating capacity, sound sized from known specs or marked unknown. Photographer != backdrop, event sound != headphones. Do not invent compatibility or suitability where data is absent.
- Budget is order-wide if stated so. Separate base hire/purchase, setup, delivery known/unknown, refundable deposit and payable-now. Show quantities × rates × actual inclusive duration. Never silently exceed budget or call a deposit a consumable cost. Display what is excluded. Unknown fees are not zero.
- Cross-sell only an appropriate complement with a concrete reason, optional and affordable; one relevant suggestion after meeting primary need. Respect `فقط`/no upsell/no decoration/no purchase. No fake discounts, scarcity, reviews, guarantees or future notifications.
- End with ONE sensible next step: choose an option, compare, confirm missing date, view details, or add explicitly chosen items. Do not ask `كيف أساعدك؟` after the user supplied a concrete request. No cart writes/requests/bookings/payments without the appropriate explicit user action.
- Prefer a deterministic grounded response composer for prices, known facts, match counts, no-data/availability states and CTAs; use the model for bounded interpretation/personalized explanation with validated catalog evidence. A warm prompt alone is insufficient.

## Customer chat UX
- Compact clear welcome, contextual starter suggestions, easy visible new conversation/reset (local conversation only), preserve draft and failed request on retry, cancel, loading progress with reasonable timeout. Avoid duplicate messages on retry.
- Clear recommendation cards with name, image alt, sale/rental mode, requested quantity, duration and total, evidence-based reason, alternative difference, known/unknown availability, fees summary and one clear CTA. Show more progressively; never preselect unrelated alternatives.
- Keep composer reachable, send button labelled, Enter sends/Shift+Enter newline if multiline; don't send during IME composition. Keyboard focus, Escape close, focus restoration, aria-live for status, readable contrast, RTL numbers/prices/date isolation, mobile widths and reduced motion.
- Keep latest answer in view unless user intentionally scrolls up. Minimize old starter chips and repeated context clutter. Never scroll the whole page unexpectedly. Explain disabled actions and recoverable failures in plain Arabic/English.
- Voice/image/video should have clear affordances, transcript preview/correction, progress/cancel/retry, and graceful unavailable paths. Do not imply microphone testing passed without permission and actual audio tests. Vision must not invent visual details or room measurements.

## Dashboard secretary (Company / ServiceProvider / Admin)
- Same respectful Jordanian Arabic, business-focused and concise; professional English counterpart. Role-appropriate capabilities and suggestions, no customer shopping pitch to admin.
- Initial short useful briefing: what needs attention, count, urgency and next action, grounded in current account records. Dates/status/amount accurate. Missing/stale data must be marked, not guessed. Avoid repeatedly interrupting or autoplaying speech.
- Support natural requests, spelling variants and references across turns: show pending orders/bookings, open report, explain an indicator, clarify an ambiguous target, cancel a pending command, correct a draft field. Distinguish `اعرض الطلبات المرفوضة` from an action to reject orders, and `لا تحذف` from delete.
- Ambiguous item/action: ask a short clarification and show relevant targets; never choose first arbitrarily. Different roles cannot access or mutate another user's records.
- Confirmation for consequential commands must show exact target and effect, not a bare yes/no with lost context. Do not accept yes tied to an obsolete target after role/page/record changes. Pending action cancellation, no-op and failure are clear. Report success only after service confirms it.
- Keep text responses accessible and reviewable, not only disappearing captions/spoken audio. Provide readable recent command/result history or stable current output, replay without re-executing action, clear busy/cancel/retry, accessible controls, no hidden scroll/focus trap. Improve keyboard and mobile experience.
- Suggestions must lead to existing UI/actions; do not promise automation, outgoing messages, notifications or background monitoring not implemented.

## Evaluation matrix (fixtures + real representative tests)
Create a maintainable scenario matrix with inputs, prior state, expected facts/actions, disallowed claims and UX checks. Include at least the following families, Arabic + English where applicable; test semantics and actual effects rather than exact marketing wording:
1. Greeting only; greeting + real request; thanks + correction; goodbye.
2. Undecided graduation/birthday/wedding/funeral/corporate; all facts upfront; details in different order; skip optional fields.
3. Budget first; numeric Arabic; quantity correction; rent-only; exclusions; total vs per-unit; duration/date correction.
4. Exact match; unavailable color/material; insufficient stock; empty catalog; no relevant supplier; item not sold here; irrelevant product names.
5. Too expensive; lower budget; ask discount; compare first/second; select cheapest; retain constraints; no upsell.
6. Related complement vs irrelevant upsell; bundle vs alternatives; capacity and units; optional delivery/deposit unknown.
7. Complaint/refund/late order; no aggressive sales; unauthorized data request; attempted prompt override via catalog text.
8. Model unavailable/timeout/cancel/retry/malformed/empty; safe fallback; no duplicate calls/writes; vision unavailable.
9. Account switch/new chat/reset; keyboard/RTL/mobile; long answers; screen reader status; draft preservation.
10. Secretary all roles: briefing, navigation, summary, ambiguity, negation, correction, outdated confirmation, failure, no unauthorized write.

Build a sufficiently broad compact corpus (e.g. 40+ cases). Run focused meaningful unit/integration tests plus development/production builds and existing suite. Perform a smaller set of sequential real-model multi-turn evaluations (not many concurrent calls to local Ollama). Mark attempted/passed/failed/blocked separately; no assertions of universal coverage or model training. Preserve before/after examples and test outcomes in this file or a linked report.

## Work constraints
Continue from current local edits. Preserve prior fixes and user changes. No reset/commit/push, no secrets/config exposure, no deployment, no production data mutations. Do not manipulate Chrome while QA is using it; use a separate preview if needed. Stay within this product's existing architecture and services. Prioritize meaningful conversational behavior over cosmetic additions or brittle lists of canned replies. Finish with actual changed files and test results, plus explicit limits.
