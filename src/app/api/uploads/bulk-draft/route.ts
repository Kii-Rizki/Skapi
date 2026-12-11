import { getDbAndEnv } from "@/db";
import {
  bulkUploadDrafts,
  extractUploadFilesFromFormData,
} from "@/lib/activities";
import {
  authenticateRequest,
  extractSessionTokenFromCookieHeader,
} from "@/lib/auth";
import { createStorageAdapter } from "@/lib/storage";

function parseOptionalNumberField(value: FormDataEntryValue | null): number | undefined {
  if (typeof value !== "string" || value.trim().length === 0) {
    return undefined;
  }
  const parsed = Number(value.trim());
  return Number.isFinite(parsed) ? parsed : Number.NaN;
}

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

  const rawFiles = await extractUploadFilesFromFormData(formData);
  const defaults = {
    tahunAjaran: parseOptionalNumberField(formData.get("tahunAjaran")),
    semesterIndex: parseOptionalNumberField(formData.get("semesterIndex")),
  };

  try {
    const storage = createStorageAdapter(env);
    const result = await bulkUploadDrafts(
      db,
      storage,
      user.id,
      rawFiles,
      defaults
    );

    if (!result.ok) {
      return Response.json({ error: result.error }, { status: result.status });
    }

    return Response.json({ activities: result.data }, { status: 201 });
  } catch {
    return Response.json(
      { error: "Storage or database operation failed" },
      { status: 500 }
    );
  }
}
