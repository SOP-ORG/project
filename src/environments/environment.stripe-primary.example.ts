import { environment as current } from './environment.local';
import { AppEnvironment } from './environment.model';

// Local preview with Stripe TEST credentials against the existing application dataset.
// No Stripe credentials belong in Angular. Copy to environment.stripe-primary.local.ts.
export const environment: AppEnvironment = {
  ...current,
  production: false,
  stripePrimaryPayments: true,
};
