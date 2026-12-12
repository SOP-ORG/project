# Rattiya Stripe Sandbox Setup

This handoff reproduces Mohammad’s local Stripe setup on **http://localhost:4200**. It is for teammates and their coding assistants. It assumes the checkout already contains the Stripe integration. Run the existing integration on Windows with PowerShell.

## 1. Get access from Mohammad

Send Mohammad this message:

> Hi Mohammad, I’m setting up Rattiya’s Stripe checkout on localhost:4200. Please confirm which repository version contains the Stripe integration, send me the sandbox name and its publishable key, and share the sandbox secret key through our secure channel. Please also grant my Stripe account access to the same sandbox so I can authorize Stripe CLI. If I’m missing the project’s local Firebase and MockAPI settings, please share the test setup and tell me which customer account and request I can use.

| Setting | Source | Stored locally in |
| --- | --- | --- |
| `STRIPE_SECRET_KEY` (`sk_test_…`) | Mohammad, using a private secret share | `server/.env.local` |
| `STRIPE_PUBLISHABLE_KEY` (`pk_test_…`) | Mohammad, from the same sandbox | `server/.env.local` |
| `STRIPE_WEBHOOK_SECRET` (`whsec_…`) | The Stripe CLI listener on your own machine | `server/.env.local` |
| Firebase and MockAPI settings | Your existing Rattiya setup or Mohammad | `src/environments/environment.local.ts` |

Mohammad’s CLI was authorized for **WebSite sandbox**. Select the sandbox he confirms and use its matching API keys. Your CLI prints the signing secret for your local listener. Use that value. Keep secret values in local ignored files and out of Git, chat, screenshots, logs, and Angular code. Use test-mode credentials only. [Stripe API keys](https://docs.stripe.com/keys) · [CLI login](https://docs.stripe.com/cli/login) · [Local webhook listener](https://docs.stripe.com/cli/listen)

## 2. Prepare the repository and the CLI

1. Open PowerShell at the Rattiya repository root. Confirm `package.json` defines `stripe:server` and `angular.json` defines `stripe-primary`. If either is missing, ask Mohammad for the checkout that contains the integration. Mohammad’s machine used Node.js 26.
2. Install the locked application dependencies and create the ignored server environment file if it is missing.

   ```powershell
   npm ci
   if (-not (Test-Path 'server/.env.local')) {
     Copy-Item 'server/.env.example' 'server/.env.local'
   }
   ```

3. Install [Stripe CLI](https://docs.stripe.com/cli/install), open a new PowerShell window, and run `stripe login`. Confirm the pairing code in the browser and authorize the sandbox. If the CLI has access to multiple environments, run `stripe switch` and select the matching sandbox. If authorization is unavailable, ask Mohammad to verify your sandbox permissions and CLI access. [CLI authorization](https://docs.stripe.com/cli/login)
4. Start the listener and leave this terminal open.

   ```powershell
   stripe listen --events checkout.session.completed --forward-to http://127.0.0.1:3001/api/stripe/webhook
   ```

   If you have the CLI as a standalone executable instead of a PATH install, invoke its actual path in PowerShell. For example, replace `stripe` above with `& "$env:USERPROFILE\Desktop\stripe-rattiya.exe"` if that file exists. When the listener prints `Ready!`, put its `whsec_…` value in the local server file. [Stripe CLI listen](https://docs.stripe.com/cli/listen)

## 3. Configure and start localhost:4200

Open `server/.env.local` in an editor and update the matching lines. Replace all three placeholders privately. Preserve any unrelated settings already in the file.

```dotenv
STRIPE_SECRET_KEY=sk_test_REPLACE_ME
STRIPE_PUBLISHABLE_KEY=pk_test_REPLACE_ME
STRIPE_WEBHOOK_SECRET=whsec_REPLACE_ME
STRIPE_PORT=3001
STRIPE_APP_ORIGIN=http://localhost:4200
STRIPE_PRIMARY_ENABLED=1
```

Confirm that `src/environments/environment.local.ts` already contains working Firebase and MockAPI settings. Create `src/environments/environment.stripe-primary.local.ts` with the following content. If it exists, verify that it exports these settings.

```ts
import { environment as localEnvironment } from './environment.local';

export const environment = {
  ...localEnvironment,
  production: false,
  stripePrimaryPayments: true,
};
```

Run the commands below in **two separate PowerShell windows** from the repository root. Keep the listener running in its own window. If you already have a dev server on port 4200, stop that Angular process with `Ctrl+C` in its terminal before starting the configured version.

```powershell
npm run stripe:server
```

```powershell
npm start -- --configuration stripe-primary --host localhost --port 4200
```

Use the exact `localhost:4200` address in your browser. Angular’s existing proxy forwards `/api/stripe` calls to the local Node server on port 3001. Check the configured flag through Angular. The command should print `True`.

```powershell
(Invoke-RestMethod 'http://localhost:4200/api/stripe/primary/config').configured
```

## 4. Verify a payment

1. Open [Rattiya](http://localhost:4200), sign in as the customer who owns the agreed test request, and open it from **My Requests**. Use a request that is still eligible for payment. An initial equipment rental requires a signed contract. For a rental balance, use a returned rental with a positive amount due.
2. Select **Stripe** and open the payment form on the Rattiya page. Use the test Visa `4242 4242 4242 4242`, a future date such as `12/34`, and any three-digit CVC such as `123`. [Stripe test cards](https://docs.stripe.com/testing)
3. Confirm the Rattiya success page and the request status in **My Requests**. Check for a successful `checkout.session.completed` delivery in the CLI terminal. Refresh the success page to confirm the payment stays confirmed. If confirmation is delayed, check the existing payment status before attempting another payment.

Sandbox payments move no real money. On port 4200, a successful test can still confirm a request and create fulfillment records in the Firebase/MockAPI workspace configured for Rattiya. Use only a test customer and request that Mohammad has designated. The automated suite can be run without submitting a payment.

```powershell
npm run stripe:test
npm test -- --watch=false
```

## How we set it up on Mohammad’s machine

- We paired Stripe CLI with **WebSite sandbox**, forwarded `checkout.session.completed` to port 3001, and put the two sandbox API keys and the listener signing secret in `server/.env.local`.
- We enabled the primary workspace with `STRIPE_PRIMARY_ENABLED=1` on the server and `stripePrimaryPayments: true` in the local Angular wrapper. This kept the existing Firebase login, data, and checkout pages on port 4200. The card form renders inside the existing payment page.
- We first verified a sandbox payment end to end on order **#11**. Then we enabled the same route for all eligible equipment purchases, rentals, bookings, and applicable package payments. Cash on delivery remained available where the request allows it. After that expansion, **27 server tests and 469 frontend tests passed**, and the port 4200 configuration check succeeded. We did not submit another end-to-end payment against shared request data after the expansion.

## Troubleshooting

| Symptom | What to check |
| --- | --- |
| `stripe` is not recognized | Open a new terminal after installing Stripe CLI, or use the verified executable path. |
| `npm run stripe:server` is missing | Ask Mohammad for the project version that contains the Stripe integration. |
| Config endpoint is unreachable or returns a proxy error | Check that Angular is on 4200, the Node payment server is listening on 3001, and the Angular proxy is active. |
| Config endpoint returns `False` | Check both enable flags, the local environment files, and the three sandbox key prefixes. Restart the Node server after changing `.env.local`; restart Angular after changing its environment file. |
| Stripe is configured but payment is unavailable | Check the customer account, request status, deadline, and rental contract. |
| Webhook fails signature verification | Use the `whsec_…` from the listener that is running now. Confirm the CLI and API keys use the same sandbox. Restart the Node server after updating the secret. |

## Copy-paste prompt for a coding assistant

```text
Use STRIPE-TEAM-SETUP.md to reproduce Mohammad’s existing Stripe Sandbox
checkout on localhost:4200 in my local Rattiya checkout. Verify package.json,
angular.json, proxy.conf.json, and server/stripe-server.mjs before starting.
Keep changes limited to local setup and preserve project code, payment rules,
UI, existing records, and Git state. Ask me for confirmation after I obtain
the matching sandbox keys from Mohammad and enter them privately in
server/.env.local. I will authorize Stripe CLI in the browser if needed.
Show only whether settings are present and correctly configured.
Start or verify the Stripe listener, Node server on 3001, and Angular on
4200. Check that /api/stripe/primary/config reports configured: true.
Run the repository tests. Wait for me to identify the test request before
any checkout that changes request data. Report which checks passed and
which steps still need my input. Keep all credentials out of your output.
```
