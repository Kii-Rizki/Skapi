import { getDb } from "@/db";
import type { TrustStatus } from "@/domain/skpi/types";
import {
  createActivity,
  listUserActivities,
  validateCreateActivityInput,
} from "@/lib/activities";
import {
  authenticateRequest,
  extractSessionTokenFromCookieHeader,
} from "@/lib/auth";

const VALID_TRUST_STATUSES = new Set<TrustStatus>([
  "draft",
  "simulation",
  "pending",
  "verified",
  "rejected",
]);

export async function GET(request: Request): Promise<Response> {
  if (!extractSessionTokenFromCookieHeader(request.headers.get("cookie"))) {
    return Response.json({ error: "Unauthorized" }, { status: 401 });
  }

  const db = await getDb();
  const user = await authenticateRequest(db, request);
  if (!user) {
    return Response.json({ error: "Unauthorized" }, { status: 401 });
  }

  const rawStatus = new URL(request.url).searchParams.get("status")?.trim();
  let statusFilter: TrustStatus | undefined;
  if (rawStatus && rawStatus.length > 0) {
    if (!VALID_TRUST_STATUSES.has(rawStatus as TrustStatus)) {
      return Response.json(
        { error: "Invalid status filter" },
        { status: 400 }
      );
    }
    statusFilter = rawStatus as TrustStatus;
  }

  const activities = await listUserActivities(db, user.id, statusFilter);
  return Response.json({ activities }, { status: 200 });
}

export async function POST(request: Request): Promise<Response> {
  if (!extractSessionTokenFromCookieHeader(request.headers.get("cookie"))) {
    return Response.json({ error: "Unauthorized" }, { status: 401 });
  }

  const db = await getDb();
  const user = await authenticateRequest(db, request);
  if (!user) {
    return Response.json({ error: "Unauthorized" }, { status: 401 });
  }

  let payload: unknown;
  try {
    payload = await request.json();
  } catch {
    return Response.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  const parsed = validateCreateActivityInput(payload);
  if (!parsed.ok) {
    return Response.json({ error: parsed.error }, { status: 400 });
  }

  const activity = await createActivity(db, user.id, parsed.data);
  return Response.json({ activity }, { status: 201 });
}
