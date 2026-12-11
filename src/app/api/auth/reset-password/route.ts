import { getDb } from "@/db";
import { resetPasswordWithToken, validateResetPasswordInput } from "@/lib/auth";

export async function POST(request: Request): Promise<Response> {
  let payload: unknown;
  try {
    payload = await request.json();
  } catch {
    return Response.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  const parsed = validateResetPasswordInput(payload);
  if (!parsed.ok) {
    return Response.json({ error: parsed.error }, { status: 400 });
  }

  const db = await getDb();
  const result = await resetPasswordWithToken(db, parsed.data);
  if (!result.ok) {
    return Response.json({ error: result.error }, { status: 400 });
  }

  return Response.json({ ok: true }, { status: 200 });
}
