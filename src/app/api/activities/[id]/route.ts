import { getDb, getDbAndEnv } from "@/db";
import {
  deleteUserActivity,
  getUserActivityById,
  updateUserActivity,
  validatePatchActivityInput,
} from "@/lib/activities";
import {
  authenticateRequest,
  extractSessionTokenFromCookieHeader,
} from "@/lib/auth";
import { createStorageAdapter } from "@/lib/storage";

type RouteContext = { params: Promise<{ id: string }> };

export async function GET(
  request: Request,
  context: RouteContext
): Promise<Response> {
  if (!extractSessionTokenFromCookieHeader(request.headers.get("cookie"))) {
    return Response.json({ error: "Unauthorized" }, { status: 401 });
  }

  const db = await getDb();
  const user = await authenticateRequest(db, request);
  if (!user) {
    return Response.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { id } = await context.params;
  if (!id || id.trim().length === 0) {
    return Response.json({ error: "Activity ID is required" }, { status: 400 });
  }

  const activity = await getUserActivityById(db, user.id, id);
  if (!activity) {
    return Response.json({ error: "Activity not found" }, { status: 404 });
  }

  return Response.json({ activity }, { status: 200 });
}

export async function PATCH(
  request: Request,
  context: RouteContext
): Promise<Response> {
  if (!extractSessionTokenFromCookieHeader(request.headers.get("cookie"))) {
    return Response.json({ error: "Unauthorized" }, { status: 401 });
  }

  const db = await getDb();
  const user = await authenticateRequest(db, request);
  if (!user) {
    return Response.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { id } = await context.params;
  if (!id || id.trim().length === 0) {
    return Response.json({ error: "Activity ID is required" }, { status: 400 });
  }

  let payload: unknown;
  try {
    payload = await request.json();
  } catch {
    return Response.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  const parsed = validatePatchActivityInput(payload);
  if (!parsed.ok) {
    return Response.json({ error: parsed.error }, { status: 400 });
  }

  const result = await updateUserActivity(db, user.id, id, parsed.data);
  if (!result.ok) {
    return Response.json({ error: result.error }, { status: result.status });
  }

  return Response.json({ activity: result.data }, { status: 200 });
}

export async function DELETE(
  request: Request,
  context: RouteContext
): Promise<Response> {
  if (!extractSessionTokenFromCookieHeader(request.headers.get("cookie"))) {
    return Response.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { db, env } = await getDbAndEnv();
  const user = await authenticateRequest(db, request);
  if (!user) {
    return Response.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { id } = await context.params;
  if (!id || id.trim().length === 0) {
    return Response.json({ error: "Activity ID is required" }, { status: 400 });
  }

  try {
    const storage = createStorageAdapter(env);
    const result = await deleteUserActivity(db, storage, user.id, id);
    if (!result.ok) {
      return Response.json({ error: result.error }, { status: result.status });
    }

    return Response.json({ deletedId: result.data.deletedId }, { status: 200 });
  } catch {
    return Response.json(
      { error: "Storage or database operation failed" },
      { status: 500 }
    );
  }
}
