export interface HealthResponse {
  ok: true;
}

export async function GET(): Promise<Response> {
  return Response.json({ ok: true } satisfies HealthResponse, { status: 200 });
}
