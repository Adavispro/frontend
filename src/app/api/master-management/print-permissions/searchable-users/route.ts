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
  const search = url.searchParams.get("search") ?? "";
  const page = url.searchParams.get("page") ?? "0";
  const size = url.searchParams.get("size") ?? "50";
  const tenantId = url.searchParams.get("tenantId") ?? "";

  const queryParams = new URLSearchParams();
  if (search) queryParams.set("search", search);
  if (page) queryParams.set("page", page);
  if (size) queryParams.set("size", size);
  if (tenantId) queryParams.set("tenantId", tenantId);

  const endpoint = `/api/v1/mdm/print-permissions/searchable-users?${queryParams.toString()}`;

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

