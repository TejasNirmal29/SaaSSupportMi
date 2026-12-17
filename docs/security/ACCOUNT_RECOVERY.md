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

Recovery email does not disable MFA. MFA enrollment displays ten single-use backup codes once. Store them securely offline. Users with an existing authenticator can regenerate codes in MFA authentication settings after confirming their password and a fresh authenticator code. Regeneration invalidates all previous codes.

At sign-in, use a saved backup code or select **Lost authenticator?** after entering the correct password. The latter creates a request valid for 24 hours. An independent organization system administrator reviews it under Settings → Security & connections → MFA authentication. The administrator must verify the requester’s identity through the organization’s approved independent procedure, enter a case reference, and confirm their own password and MFA code. Do not enter identity documents or sensitive details in the reference. Approval revokes all sessions and requires enrollment of a new authenticator before dashboard access. Administrators cannot approve their own requests. Platform accounts and organizations without another authorized system administrator require a separately controlled support procedure.

Temporary MFA attempt lockouts expire after five minutes. Password reset and recovery email cannot clear MFA lockouts, reactivate disabled accounts, or bypass organization suspension. Security alerts go to the primary email and verified organization recovery email for password changes/resets, MFA changes, backup-code regeneration and newly observed browser/network sign-ins. Delivery uses the configured SMTP service on a best-effort basis. New browser/network detection is a signal and may produce alerts on changing networks.

Existing MFA users can generate backup codes in settings. Keep `MFA_ENCRYPTION_KEY` stable and secret across backend instances, and configure SMTP for alerts and recovery email delivery.
