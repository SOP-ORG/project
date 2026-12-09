# Local PayPal Sandbox implementation plan

Goal: prepare checkout locally without credentials, real payments, Git commands, or changes to existing records during development.

Design: Angular renders the official PayPal buttons. A loopback-only Node server verifies the existing Firebase login, reads request totals from MockAPI, creates and captures Sandbox orders, and applies the existing payment effects. Secrets and the recovery journal stay outside the browser. Live payments are deliberately disabled.

The approved scope includes purchases, rentals, bookings, bundles and rental amounts due. Cash and existing simulated methods retain their behavior. USD uses a configurable local test rate, shown before checkout. A single Sandbox merchant receives test funds; merchant payouts are outside this scope.

Implementation:

- [x] Add payment-engine tests for ownership, expiry, signatures, amounts, capture verification, retry and recovery.
- [x] Implement the Sandbox gateway, persistent local journal and authenticated local HTTP server without new runtime dependencies.
- [x] Add an Angular PayPal component and connect the existing payment page and rental amount-due flow.
- [x] Add local configuration, startup commands and an Arabic setup guide.
- [x] Run isolated tests, TypeScript/build checks and a local missing-credentials smoke check. No payment writes or real PayPal calls during verification.

Validation: 14 Node tests passed; 20 targeted Angular payment/request-flow tests passed; development build passed. Browser verification showed PayPal selected and the missing-credentials message on a real unpaid booking, with no console errors. Full Angular suite: 234 passed, 3 failed in the untouched Face++ enrollment tests. The optional payment-purpose route default was corrected and covered by a regression test after browser verification exposed it.

Review focus: payment must not be marked paid on approval alone; failed persistence must recover without collecting twice; bundle members must belong to the same customer and merchant; secrets must not enter Angular; no-key checkout must remain usable.

Local limitation: MockAPI has public mutable data and no transactions. This is Sandbox preparation, not production payment infrastructure. A production rollout needs trusted storage, atomic updates, webhooks/reconciliation and a settlement/refund policy.
