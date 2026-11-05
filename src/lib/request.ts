import { NextResponse } from "next/server";

export async function readJson(
  request: Request,
): Promise<Record<string, unknown> | null> {
  try {
    const body = await request.json();
    if (!body || typeof body !== "object" || Array.isArray(body)) return null;
    return body as Record<string, unknown>;
  } catch {
    return null;
  }
}

export function fail(message: string, status = 400) {
  return NextResponse.json({ error: message }, { status });
}

export function messageOf(error: unknown) {
  return error instanceof Error ? error.message : "操作失敗";
}
