import { NextResponse } from "next/server";
import { toApiError } from "@/lib/llm/errors";

export function jsonOk<T>(data: T, init?: ResponseInit) {
  return NextResponse.json({ data }, init);
}

export function jsonError(error: unknown) {
  const { status, body } = toApiError(error);
  return NextResponse.json(body, { status });
}
