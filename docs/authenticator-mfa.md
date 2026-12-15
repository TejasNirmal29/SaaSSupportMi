# Authenticator MFA

SupportMI uses six-digit TOTP codes with 30-second time steps. Platform administrators can enroll directly. Organization administrators and employees can enroll when their plan enables MFA. Existing enrolled accounts continue to require TOTP after a plan change and can disable it with their password and a current code.

Open Settings, then Security & connections and MFA authentication. Confirm your password, scan the QR code in an authenticator app or enter the manual key, then verify a current code. Setup expires after 10 minutes. To disable, confirm the password and a current authenticator code. Enabling or disabling rotates the current token and revokes other sessions.

Apply the Prisma migration before deploying the new backend. The migration clears unfinished legacy enrollments and preserves active secrets. Generate the Prisma client for the deployment build.

Set a strong, stable MFA_ENCRYPTION_KEY in the backend environment. Existing secrets use the key configured when they were created, or JWT_SECRET when MFA_ENCRYPTION_KEY was unset. Changing either effective key without re-encrypting existing secrets prevents verification. Preserve the existing effective key during deployment and plan a controlled re-encryption before rotation. Keep keys outside source control.

The QR and setup key are generated and displayed locally. Treat both as credentials. Do not record them in logs or analytics.

Run the backend MFA unit tests with `npm test -- src/modules/auth/security.test.mts src/modules/auth/totp.test.mts` from backend. Run the browser tests with `npx playwright test --config playwright.mfa.config.js` from frontend. Browser tests use mocked API responses. Database-backed validation requires the repository's isolated test database configuration.
