import { getSession, signIn, signOut } from "next-auth/react";
import { clearTokenCache } from "@/lib/api-client";

/**
 * Re-authenticates the NextAuth JWT session after a password change so
 * backend-revoked access and refresh tokens are replaced with fresh ones.
 */
export async function refreshSessionAfterPasswordChange(
  newPassword: string,
  explicitEmail?: string | null
): Promise<boolean> {
  clearTokenCache();
  const currentSession = explicitEmail ? null : await getSession().catch(() => null);
  const email = (explicitEmail ?? currentSession?.user?.email ?? "")
    .trim()
    .toLowerCase();

  if (email) {
    const res = await signIn("credentials", {
      redirect: false,
      email,
      password: newPassword,
    }).catch(() => null);

    if (res && !res.error) {
      return true;
    }
  }

  await signOut({ callbackUrl: "/login?error=SessionExpired", redirect: true });
  return false;
}
