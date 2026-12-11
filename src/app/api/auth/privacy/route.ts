import { getDb } from "@/db";
import {
  extractSessionTokenFromCookieHeader,
  getAuthenticatedUser,
  updateUserPrivacy,
  validatePrivacyInput,
} from "@/lib/auth";

export async function PATCH(request: Request): Promise<Response> {
  const token = extractSessionTokenFromCookieHeader(
    request.headers.get("cookie")
  );
  if (!token) {
    return Response.json({ error: "Unauthorized" }, { status: 401 });
  }

  const db = await getDb();
  const user = await getAuthenticatedUser(db, token);
  if (!user) {
    return Response.json({ error: "Unauthorized" }, { status: 401 });
  }

  let payload: unknown;
  try {
    payload = await request.json();
  } catch {
    return Response.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  const parsed = validatePrivacyInput(payload);
  if (!parsed.ok) {
    return Response.json({ error: parsed.error }, { status: 400 });
  }

  const updated = await updateUserPrivacy(db, user.id, parsed.data);
  if (!updated) {
    return Response.json({ error: "User not found" }, { status: 404 });
  }

  return Response.json({ user: updated }, { status: 200 });
}
