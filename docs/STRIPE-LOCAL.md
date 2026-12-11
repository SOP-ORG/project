# Local Stripe Test Mode

Use a Stripe sandbox under the supervision of its eligible account owner. Configure a separate Firebase project and MockAPI resources containing synthetic users, catalog items, and requests.

## Local fixture alternative

For a self-contained sandbox on this PC, use Firebase's Auth emulator and the local fixture repository. In the ignored Stripe Angular configuration, use project ID `demo-rattiya-stripe`, API key `local-demo`, and `/api/stripe/fixtures/<resource>` for each application resource. Set `STRIPE_LOCAL_FIXTURES=1` and `STRIPE_APP_ORIGIN=http://localhost:4201` in `server/.env.local`.

```sh
npx --yes firebase-tools emulators:start --only auth --project demo-rattiya-stripe --config server/stripe-fixtures.firebase.json
```

Start the Stripe server after the emulator. The server seeds the local account `buyer@rattiya.test` with password `RattiyaSandbox42!` and creates synthetic purchase, rental, booking, package and rental balance fixtures. Open `http://localhost:4201/pay/booking/stripe-booking` for a first checkout. Keep the owner's Stripe listener running. Use the Stripe test card in the embedded form.

## Test Mode on the primary application

For a local preview at `localhost:4200`, explicitly set `STRIPE_PRIMARY_ENABLED=1` in `server/.env.local`. Create the ignored Angular file `src/environments/environment.stripe-primary.local.ts` by importing `environment` from `./environment.local` and exporting a copy with `production: false` and `stripePrimaryPayments: true`. Start Angular with `npm start -- --configuration stripe-primary --host localhost --port 4200`.

This mode uses the primary application's Firebase accounts and request data. Successful sandbox payments will confirm those orders and create their normal fulfillment records. The isolated application on port 4201 continues to use its own dataset and payment journal. Keep the existing local Stripe webhook listener on port 3001.

## Sandbox credentials and isolated cloud resources

1. Copy `src/environments/environment.local.example.ts` to `src/environments/environment.stripe-test.local.ts`. Set `stripeTestPayments: true` and fill in the isolated Firebase and MockAPI configuration, including deliveries and notifications. Git ignores this file.
2. Add the settings from `server/.env.example` to `server/.env.local`. Set `STRIPE_TEST_FIREBASE_PROJECT` to the isolated project ID and list the isolated MockAPI hostnames in `STRIPE_TEST_MOCKAPI_HOSTS`. Store the sandbox `sk_test_...` in `STRIPE_SECRET_KEY` and the same sandbox’s `pk_test_...` in `STRIPE_PUBLISHABLE_KEY`.
3. In the owner’s sandbox context, run the listener and put the `whsec_...` it prints in `STRIPE_WEBHOOK_SECRET`.

   ```sh
   stripe listen --events checkout.session.completed --forward-to http://127.0.0.1:3001/api/stripe/webhook
   ```

4. Set `STRIPE_APP_ORIGIN=http://localhost:4201`. Start one Node server and the isolated Angular configuration in separate terminals.

   ```sh
   npm run stripe:server
   npm start -- --configuration stripe-test --host localhost --port 4201
   ```

5. Sign in with the isolated customer. Open an eligible request from My requests and review the JOD total and sandbox USD charge. Open the embedded payment form and use a Stripe test card. Checkout runs on the local payment page, then shows Rattiya’s verified confirmation. Try success, decline, closing Checkout, refreshing the success page, and switching to COD on a separate order. Test both a signed rental and a nonzero balance after return. Verify that a package confirms all child requests and that a physical package creates one delivery.

The server captures after it checks the current request and deadline against the Checkout Session. The return page shows success after verification and fulfillment. Keep `server/.data/stripe-test-*.json` between restarts to recover interrupted transactions. If the isolated MockAPI schema filters writes, add `paymentSettlementKey`, `dueSettlementKey`, `stripePayment`, `stripeDuePayment`, `paymentSales`, and `paymentKey` to the relevant resources so they round-trip.

Run one local server with one test merchant. Refunds, booking-change differences, deposit releases, and delivery fee adjustments use the app’s existing bookkeeping. MockAPI writes are non-transactional. Reconcile a captured payment if its request was cancelled or edited during fulfillment. Existing settled records require no migration. Resolve previous gateway attempts before switching a dataset.

Run `npm run stripe:test` to use isolated fixtures with simulated provider responses. The supervised end-to-end test requires sandbox credentials and the isolated dataset.

[Stripe CLI forwarding](https://docs.stripe.com/stripe-cli/use-cli) · [Stripe test cards](https://docs.stripe.com/testing)
