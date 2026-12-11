# Password recovery

`/forgot-password` reuses the approved auth shell and decorative truck scene. The login password label links here. It has no public navbar/footer, supports Arabic/English, RTL, both themes, keyboard access and narrow screens.

The page validates and trims the address, calls `AuthService.sendPasswordReset`, disables duplicate submissions and shows a generic confirmation. Firebase `auth/user-not-found` is deliberately treated as success, so the UI does not disclose account existence. Network/rate-limit failures remain recoverable errors. A 60-second resend cooldown persists when editing the email within the page; Firebase enforces its own server limits. No account is signed in and no auth state changes.

Email uses the current app language. The reset link opens Firebase's existing hosted action handler, which validates the token and changes the password. No invented action URL or local password-reset token handling was added. Email template/delivery configuration belongs to the project's Firebase Authentication console.

Provider reference: https://firebase.google.com/docs/auth/web/manage-users#send_a_password_reset_email

## Verification

- Component tests exercise invalid addresses, trimming/localization, duplicate prevention, successful response/focus, resend/edit cooldown, network/quota/validation/general errors, retry, and subscription cleanup.
- Playwright intercepts `accounts:sendOobCode` at the HTTP boundary while using the real Firebase SDK. Tests cover request payload/locale, delayed success, missing-account privacy, quota errors and navigation. These tests never deliver a real email.
- Existing login tests, translation parity and production build pass.
- Actual inbox delivery and following a live reset link have not been tested.

## Existing integration limitation

Face login currently retrieves `User.password` from MockAPI and uses it to sign in to Firebase (`AuthService.signInWithFace`). Changing a password through Firebase's hosted handler does not update that separate record. Email/password login accepts the new Firebase password; face login may fail until that existing authentication design is corrected. This feature does not add further password copies or silently change that unrelated flow.
