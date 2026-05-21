import { ZodError } from "zod";

export type ApiErrorBody = {
  error: {
    code: string;
    message: string;
    details?: unknown;
  };
};

export function toApiError(error: unknown): { status: number; body: ApiErrorBody } {
  if (error instanceof ZodError) {
    return {
      status: 400,
      body: {
        error: {
          code: "BAD_REQUEST",
          message: "Invalid request body.",
          details: error.flatten()
        }
      }
    };
  }

  if (error instanceof Error && error.message.startsWith("Missing required environment variable")) {
    return {
      status: 500,
      body: {
        error: {
          code: "SERVER_MISCONFIGURED",
          message: error.message
        }
      }
    };
  }

  return {
    status: 500,
    body: {
      error: {
        code: "INTERNAL_ERROR",
        message: error instanceof Error ? error.message : "Unknown error."
      }
    }
  };
}
