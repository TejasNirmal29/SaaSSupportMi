-- Support bounded global cleanup of expired and revoked passwordless vendor access records.
CREATE INDEX "vendor_access_sessions_expiresAt_idx"
  ON "vendor_access_sessions"("expiresAt");
CREATE INDEX "vendor_access_sessions_revokedAt_idx"
  ON "vendor_access_sessions"("revokedAt");
CREATE INDEX "vendor_otp_challenges_expiresAt_idx"
  ON "vendor_otp_challenges"("expiresAt");
CREATE INDEX "vendor_otp_challenges_verifiedAt_idx"
  ON "vendor_otp_challenges"("verifiedAt");
