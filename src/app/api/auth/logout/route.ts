import { getDb } from "@/db";
import {
  buildClearSessionCookieHeader,
  extractSessionTokenFromCookieHeader,
  isSecureRequest,
  logoutSession,
} from "@/lib/auth";

export async function POST(request: Request): Promise<Response> {
  const token = extractSessionTokenFromCookieHeader(
    request.headers.get("cookie")
  );
  if (token) {
    const db = await getDb();
    await logoutSession(db, token);
  }

  return Response.json(
    { ok: true },
    {
      status: 200,
      headers: {
        "Set-Cookie": buildClearSessionCookieHeader(isSecureRequest(request)),
      },
    }
  );
}
