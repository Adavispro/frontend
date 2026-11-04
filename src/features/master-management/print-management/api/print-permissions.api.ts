import { apiClient } from "@/api";
import type { BackendApiResponse } from "@/api/types";
import type {
  EffectivePrintAccess,
  PrintAction,
  PrintAuditLog,
  PrintDelegation,
  PrintPermission,
  SavePrintDelegationPayload,
  SavePrintPermissionPayload,
  PrintUserSearchItem,
  PrintAccessCheckResult,
} from "./types";

export const getAllPrintPermissions = async (tenantId?: string) => {
  const query = tenantId ? `?tenantId=${encodeURIComponent(tenantId)}` : "";
  const res = await apiClient<BackendApiResponse<PrintPermission[]>>(
    `/api/master-management/print-permissions${query}`
  );
  return res.data ?? [];
};

export const getRolePrintPermissions = async (roleId: string, tenantId?: string) => {
  const query = tenantId ? `&tenantId=${encodeURIComponent(tenantId)}` : "";
  const res = await apiClient<BackendApiResponse<PrintPermission[]>>(
    `/api/master-management/print-permissions?roleId=${encodeURIComponent(roleId)}${query}`
  );
  return res.data ?? [];
};

export const getUserPrintPermissions = async (userId: string, tenantId?: string) => {
  const query = tenantId ? `&tenantId=${encodeURIComponent(tenantId)}` : "";
  const res = await apiClient<BackendApiResponse<PrintPermission[]>>(
    `/api/master-management/print-permissions?userId=${encodeURIComponent(userId)}${query}`
  );
  return res.data ?? [];
};

export const savePrintPermission = async (payload: SavePrintPermissionPayload) => {
  const res = await apiClient<BackendApiResponse<PrintPermission>, SavePrintPermissionPayload>(
    "/api/master-management/print-permissions",
    {
      method: "POST",
      body: payload,
    }
  );
  return res.data;
};

export const revokePrintPermission = async (id: string, reason?: string) => {
  const query = reason ? `?reason=${encodeURIComponent(reason)}` : "";
  const res = await apiClient<BackendApiResponse<void>>(
    `/api/master-management/print-permissions/${encodeURIComponent(id)}${query}`,
    {
      method: "DELETE",
    }
  );
  return res.success;
};

export const getEffectivePrintAccess = async (
  userId: string,
  module = "IIOT",
  reportType = "BATCH_DOSSIER",
  tenantId?: string
) => {
  const tQuery = tenantId ? `&tenantId=${encodeURIComponent(tenantId)}` : "";
  const res = await apiClient<BackendApiResponse<EffectivePrintAccess>>(
    `/api/master-management/print-permissions/effective?userId=${encodeURIComponent(
      userId
    )}&module=${encodeURIComponent(module)}&reportType=${encodeURIComponent(
      reportType
    )}${tQuery}`
  );
  return res.data;
};

export const getPrintDelegations = async (tenantId?: string) => {
  const query = tenantId ? `?tenantId=${encodeURIComponent(tenantId)}` : "";
  const res = await apiClient<BackendApiResponse<PrintDelegation[]>>(
    `/api/master-management/print-permissions/delegations${query}`
  );
  return res.data ?? [];
};

export const createPrintDelegation = async (payload: SavePrintDelegationPayload) => {
  const res = await apiClient<BackendApiResponse<PrintDelegation>, SavePrintDelegationPayload>(
    "/api/master-management/print-permissions/delegations",
    {
      method: "POST",
      body: payload,
    }
  );
  return res.data;
};

export const revokePrintDelegation = async (id: string, reason?: string) => {
  const query = reason ? `?reason=${encodeURIComponent(reason)}` : "";
  const res = await apiClient<BackendApiResponse<void>>(
    `/api/master-management/print-permissions/delegations/${encodeURIComponent(id)}${query}`,
    {
      method: "DELETE",
    }
  );
  return res.success;
};

export const getPrintAuditLogs = async (page = 0, size = 50, tenantId?: string) => {
  const tQuery = tenantId ? `&tenantId=${encodeURIComponent(tenantId)}` : "";
  const res = await apiClient<
    BackendApiResponse<{ content?: PrintAuditLog[]; totalElements?: number }>
  >(
    `/api/master-management/print-permissions/audit-logs?page=${page}&size=${size}${tQuery}`
  );
  return res.data?.content ?? [];
};

export interface CheckPrintAccessPayload {
  userId?: string;
  roleId?: string;
  action: PrintAction;
  module: string;
  reportType: string;
  tenantId?: string;
}

export const checkPrintAccess = async (
  payload: CheckPrintAccessPayload
): Promise<PrintAccessCheckResult> => {
  const res = await apiClient<
    BackendApiResponse<PrintAccessCheckResult>,
    CheckPrintAccessPayload
  >("/api/master-management/print-permissions/check", {
    method: "POST",
    body: payload,
  });
  if (res.data) {
    return {
      ...res.data,
      reason: res.data.message || res.data.reason || (res.data.allowed ? "Access Granted" : "Access Denied"),
    };
  }
  return {
    allowed: false,
    message: res.message || "No response received from backend evaluation engine",
    reason: res.message || "No response",
  };
};

export const getSearchablePrintUsers = async (
  search?: string,
  page = 0,
  size = 50,
  tenantId?: string,
): Promise<PrintUserSearchItem[]> => {
  const query = new URLSearchParams();
  if (search) query.set("search", search);
  query.set("page", String(page));
  query.set("size", String(size));
  if (tenantId) query.set("tenantId", tenantId);

  const res = await apiClient<
    BackendApiResponse<{ content?: PrintUserSearchItem[]; totalElements?: number }>
  >(
    `/api/master-management/print-permissions/searchable-users?${query.toString()}`
  );
  return res.data?.content ?? [];
};
