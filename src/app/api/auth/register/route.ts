import { getDbAndEnv } from "@/db";
import {
  buildSessionCookieHeader,
  isSecureRequest,
  registerUser,
  validateRegisterInput,
} from "@/lib/auth";

export async function POST(request: Request): Promise<Response> {
  let payload: unknown;
  try {
    payload = await request.json();
  } catch {
    return Response.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  const parsed = validateRegisterInput(payload);
  if (!parsed.ok) {
    return Response.json({ error: parsed.error }, { status: 400 });
  }

  const { db, env } = await getDbAndEnv();
  const result = await registerUser(db, parsed.data, env.ADMIN_EMAILS);
  if (!result.ok) {
    return Response.json(
      { code: result.code, error: result.error },
      { status: 409 }
    );
  }

  return Response.json(
    { user: result.user },
    {
      status: 201,
      headers: {
        "Set-Cookie": buildSessionCookieHeader(
          result.sessionToken,
          isSecureRequest(request)
        ),
      },
    }
  );
}
