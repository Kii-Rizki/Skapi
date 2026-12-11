import { getDbAndEnv } from "@/db";
import {
  extractUploadFilesFromFormData,
  uploadProofsToActivity,
} from "@/lib/activities";
import {
  authenticateRequest,
  extractSessionTokenFromCookieHeader,
} from "@/lib/auth";
import { createStorageAdapter } from "@/lib/storage";

export async function POST(request: Request): Promise<Response> {
  if (!extractSessionTokenFromCookieHeader(request.headers.get("cookie"))) {
    return Response.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { db, env } = await getDbAndEnv();
  const user = await authenticateRequest(db, request);
  if (!user) {
    return Response.json({ error: "Unauthorized" }, { status: 401 });
  }

  let formData: FormData;
  try {
    formData = await request.formData();
  } catch {
    return Response.json(
      { error: "Invalid multipart form data" },
      { status: 400 }
    );
  }

  const activityEntryId = formData.get("activityEntryId");
  if (typeof activityEntryId !== "string" || activityEntryId.trim().length === 0) {
    return Response.json(
      { error: "activityEntryId is required" },
      { status: 400 }
    );
  }

  const rawFiles = await extractUploadFilesFromFormData(formData);
  try {
    const storage = createStorageAdapter(env);
    const result = await uploadProofsToActivity(
      db,
      storage,
      user.id,
      activityEntryId.trim(),
      rawFiles
    );

    if (!result.ok) {
      return Response.json({ error: result.error }, { status: result.status });
    }

    return Response.json({ activity: result.data }, { status: 201 });
  } catch {
    return Response.json(
      { error: "Storage or database operation failed" },
      { status: 500 }
    );
  }
}
