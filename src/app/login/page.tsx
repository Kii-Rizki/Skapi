import { getCloudflareContext } from "@opennextjs/cloudflare";
import { LoginForm } from "@/components/LoginForm";
import { DEFAULT_ADMIN_CONTACT_INFO } from "@/lib/auth-forms";

export const dynamic = "force-dynamic";

async function resolveAdminContactInfo(): Promise<string> {
  try {
    const { env } = await getCloudflareContext({ async: true });
    if (env?.ADMIN_CONTACT_INFO && env.ADMIN_CONTACT_INFO.trim().length > 0) {
      return env.ADMIN_CONTACT_INFO.trim();
    }
  } catch {
    // Fallback to process.env or default when outside Cloudflare runtime.
  }

  if (
    typeof process !== "undefined" &&
    process.env.ADMIN_CONTACT_INFO &&
    process.env.ADMIN_CONTACT_INFO.trim().length > 0
  ) {
    return process.env.ADMIN_CONTACT_INFO.trim();
  }

  return DEFAULT_ADMIN_CONTACT_INFO;
}

export default async function LoginPage() {
  const adminContactInfo = await resolveAdminContactInfo();
  return <LoginForm adminContactInfo={adminContactInfo} />;
}
