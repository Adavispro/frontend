export type PrintAction =
  | "VIEW"
  | "PRINT"
  | "REPRINT"
  | "MANAGE_PERMISSIONS"
  | "PRINT_AUDIT";

export type ModuleCode = "IIOT" | "L2_INTEGRATION" | "MDM" | "*";

export interface PrintPermission {
  id: string;
  tenantId: string;
  targetType: "ROLE" | "USER";
  targetId: string;
  targetName?: string;
  targetCode?: string;
  module: string;
  reportType: string;
  allowedActions: PrintAction[];
  deniedActions: PrintAction[];
  isActive: boolean;
  createdBy?: string;
  createdAt?: string;
  updatedBy?: string;
  updatedAt?: string;
  remarks?: string;
}

export interface SavePrintPermissionPayload {
  tenantId?: string;
  targetType: "ROLE" | "USER";
  targetId: string;
  targetName?: string;
  targetCode?: string;
  module: string;
  reportType: string;
  allowedActions: PrintAction[];
  deniedActions?: PrintAction[];
  remarks?: string;
}

export interface PrintDelegation {
  id: string;
  tenantId: string;
  delegateeType: "USER" | "ROLE";
  delegateeId: string;
  delegateeName?: string;
  allowedModules: string[];
  canSubDelegate: boolean;
  delegatedBy?: string;
  delegatedAt?: string;
  expiresAt?: string | null;
  isActive: boolean;
  remarks?: string;
}

export interface SavePrintDelegationPayload {
  tenantId?: string;
  delegateeType: "USER" | "ROLE";
  delegateeId: string;
  delegateeName?: string;
  allowedModules: string[];
  expiresAt?: string | null;
  remarks?: string;
}

export interface PrintUserSearchItem {
  userId: string;
  username: string;
  fullName: string;
  email?: string;
  department?: string;
  assignedRoleCodes: string[];
  assignedRoleNames: string[];
  isActive: boolean;
  isBlocked: boolean;
  accountStatus: string;
  displayLabel: string;
}

export interface EffectivePrintAccess {
  userId: string;
  username?: string;
  fullName?: string;
  department?: string;
  assignedRoles?: string[];
  authorizedModules?: string[];
  roleBaselineActions?: PrintAction[];
  userOverrideAllowedActions?: PrintAction[];
  userOverrideDeniedActions?: PrintAction[];
  tenantId: string;
  module: string;
  reportType: string;
  allowedActions: PrintAction[];
  deniedActions: PrintAction[];
  actionSources: Record<string, string>;
  isSuperAdmin: boolean;
  isDelegatedAdmin: boolean;
}

export interface PrintAuditLog {
  id: string;
  tenantId: string;
  plantId?: string;
  eventCategory: string;
  action: string;
  status: "AUTHORIZED" | "DENIED" | "SUCCESS" | "FAILED";
  userId: string;
  username?: string;
  userRole?: string;
  module?: string;
  reportType?: string;
  documentId?: string;
  copyNumber?: number | null;
  justificationReason?: string;
  denialReason?: string;
  metadata?: Record<string, unknown>;
  timestamp: string;
}

export interface PrintAccessCheckResult {
  allowed: boolean;
  action?: string;
  userId?: string;
  module?: string;
  reportType?: string;
  message?: string;
  source?: string;
  reason?: string;
}


