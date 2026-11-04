import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { serverApiClient } from "@/api/server-client";
import { SERVER_API_CONFIG } from "@/api/server-config";
import type { BackendApiResponse } from "@/api/types";
import { AUTH_COOKIE_NAMES } from "@/features/auth/api/auth.server";

const INTERNAL_AUTH_HEADER = "X-Internal-Auth";
const INTERNAL_AUTH_VALUE =
  process.env.INTERNAL_AUTH_HEADER_VALUE ??
  process.env.SECURITY_INTERNAL_AUTH_HEADER ??
  "adavis-internal-auth-key";

const unauthorizedResponse = () =>
  NextResponse.json(
    {
      success: false,
      message: "Not authenticated.",
      errorCode: "UNAUTHORIZED",
      timestamp: new Date().toISOString(),
    } satisfies BackendApiResponse<never>,
    { status: 401 }
  );

export async function GET(request: Request) {
  const cookieStore = await cookies();
  const accessToken = cookieStore.get(AUTH_COOKIE_NAMES.accessToken)?.value;

  if (!accessToken) return unauthorizedResponse();

  const url = new URL(request.url);
  const userId = url.searchParams.get("userId");
  const moduleParam = url.searchParams.get("module") ?? "IIOT";
  const reportTypeParam = url.searchParams.get("reportType") ?? "ALL";
  const tenantId = url.searchParams.get("tenantId") ?? "";

  if (!userId) {
    return NextResponse.json(
      {
        success: false,
        message: "userId query parameter is required.",
        errorCode: "VALIDATION_ERROR",
        timestamp: new Date().toISOString(),
      } satisfies BackendApiResponse<never>,
      { status: 400 }
    );
  }

  const endpoint = `/api/v1/mdm/print-permissions/effective?userId=${encodeURIComponent(
    userId
  )}&module=${encodeURIComponent(moduleParam)}&reportType=${encodeURIComponent(
    reportTypeParam
  )}${tenantId ? `&tenantId=${encodeURIComponent(tenantId)}` : ""}`;

  try {
    const { response, result } = await serverApiClient<unknown>(
      SERVER_API_CONFIG.mdmServiceUrl,
      endpoint,
      {
        headers: {
          Authorization: `Bearer ${accessToken}`,
          [INTERNAL_AUTH_HEADER]: INTERNAL_AUTH_VALUE,
        },
      }
    );

    return NextResponse.json(result, { status: response.status });
  } catch (error) {
    return NextResponse.json(
      {
        success: false,
        message: "The print permission service is unavailable.",
        errorCode: "SERVICE_UNAVAILABLE",
        timestamp: new Date().toISOString(),
      } satisfies BackendApiResponse<never>,
      { status: 503 }
    );
  }
}

