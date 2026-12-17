# Account recovery

Organization administrators and employees can verify a separate recovery email under Settings → Security & connections. Platform accounts do not use this flow. Setting an address requires the current password and, when enabled, a fresh authenticator code. The existing address remains active until the new address is verified.

Enter either the login email or a verified recovery email on the Forgot Password screen. An eligible match receives an account-specific reset link at the entered address. Responses are identical for unknown addresses. A successful reset invalidates existing sessions and the reset link. MFA remains enabled and is still required at the next sign-in. Changing the recovery address invalidates outstanding reset links sent to the previous address.

## Configuration

- Set `RECOVERY_EMAIL_OTP_SECRET` to a separate cryptographically random secret of at least 32 characters on every backend instance. Rotating it invalidates pending verification codes.
- Configure the existing SMTP settings and public reset URL for email delivery. Verification codes are never returned by the API.
- After an approved rollout, set `security.recoveryEmailRequiredForAdmins` to `true` in the organization’s settings JSON to display the requirement banner to its organization administrators. The default is off. This policy is advisory and does not block access. Preserve other settings when updating the JSON.
- Deploy the Prisma migration before starting the updated backend. Existing accounts retain their current login and have no recovery address until verified.

## Policy and lost authenticators

The organization setting applies to all organization administrators. Enable it after an approved rollout and allow time for enrollment. The banner is advisory and does not enforce a mandatory enrollment policy. Employees can enroll voluntarily.

Recovery email does not disable MFA. For a lost authenticator, contact the organization’s authorized administrator or support. Before any MFA reset, use an approved identity-verification procedure, obtain the required independent approvals, notify previously verified channels, revoke existing sessions, and audit the action. Platform accounts require a separate controlled procedure. Support-assisted MFA reset is an operational process to establish before rollout; this feature does not provide a self-service bypass.
