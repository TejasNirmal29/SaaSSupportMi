ALTER TABLE "auth_sessions" DROP CONSTRAINT "auth_sessions_userId_fkey";
ALTER TABLE "auth_sessions" ADD CONSTRAINT "auth_sessions_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
