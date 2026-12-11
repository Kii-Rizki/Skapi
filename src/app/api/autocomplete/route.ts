import { getDb } from "@/db";
import {
  queryAutocompleteSuggestions,
  type AutocompleteField,
} from "@/lib/activities";
import {
  authenticateRequest,
  extractSessionTokenFromCookieHeader,
} from "@/lib/auth";

const VALID_AUTOCOMPLETE_FIELDS = new Set<AutocompleteField>([
  "namaKegiatan",
  "lokasi",
  "all",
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

  const params = new URL(request.url).searchParams;
  const query = params.get("q") ?? "";
  const rawField = params.get("field")?.trim() || "all";
  if (!VALID_AUTOCOMPLETE_FIELDS.has(rawField as AutocompleteField)) {
    return Response.json(
      { error: "field must be namaKegiatan, lokasi, or all" },
      { status: 400 }
    );
  }

  const rawLimit = params.get("limit");
  const parsedLimit = rawLimit ? Number.parseInt(rawLimit, 10) : 10;
  const limit = Number.isNaN(parsedLimit) ? 10 : parsedLimit;

  const suggestions = await queryAutocompleteSuggestions(db, {
    query,
    field: rawField as AutocompleteField,
    limit,
  });

  return Response.json({ suggestions }, { status: 200 });
}
