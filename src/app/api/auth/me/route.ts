import { getDb } from "@/db";
import {
  extractSessionTokenFromCookieHeader,
  getAuthenticatedUser,
} from "@/lib/auth";

export async function GET(request: Request): Promise<Response> {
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

  return Response.json({ user }, { status: 200 });
}
