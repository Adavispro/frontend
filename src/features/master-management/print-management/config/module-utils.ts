import type { PrintAction } from "../api/types";

export interface ModuleOption {
  value: string;
  label: string;
  short: string;
}

export interface ReportTypeOption {
  value: string;
  label: string;
  short: string;
}

/**
 * Aurobindo client module options.
 * Note: IIoT and L2 Integration refer to the same manufacturing operations module.
 * For Aurobindo, only "L2 Integration" is shown in UI dropdowns, mapped canonically to "IIOT".
 */
export const MODULE_OPTIONS: ModuleOption[] = [
  {
    value: "IIOT",
    label: "L2 Integration (Manufacturing Operations)",
    short: "L2 Integration",
  },
  {
    value: "MDM",
    label: "MDM (Master Data Management)",
    short: "MDM",
  },
  {
    value: "*",
    label: "* (All Modules)",
    short: "All",
  },
];

export const REPORT_TYPE_OPTIONS: ReportTypeOption[] = [
  {
    value: "*",
    label: "* (All Report Types)",
    short: "All",
  },
  {
    value: "BATCH_DOSSIER",
    label: "Batch Dossier (eBPR GxP PDF)",
    short: "Batch Dossier",
  },
  {
    value: "OEE_REPORT",
    label: "OEE Analytics Report",
    short: "OEE Report",
  },
  {
    value: "CPP_TRENDS_REPORT",
    label: "CPP Trends Report",
    short: "CPP Trends",
  },
  {
    value: "L2_RECIPE_REPORT",
    label: "L2 Recipe Report",
    short: "L2 Recipe",
  },
  {
    value: "L2_BATCH_RECORD",
    label: "L2 Batch Automation Record",
    short: "L2 Batch Record",
  },
];

export const ACTIONS: { key: PrintAction; label: string; desc: string }[] = [
  {
    key: "VIEW",
    label: "View Report",
    desc: "Permission to open, preview, or view rendered PDF reports on screen",
  },
  {
    key: "PRINT",
    label: "Controlled Print",
    desc: "Permission to initiate initial (Copy 1) controlled physical print run",
  },
  {
    key: "REPRINT",
    label: "Controlled Reprint",
    desc: "Permission to dispatch subsequent copies (Copy 2+) requiring reprint justification",
  },
  {
    key: "MANAGE_PERMISSIONS",
    label: "Manage Print Access",
    desc: "Administrative authority to configure print rules within delegated module",
  },
  {
    key: "PRINT_AUDIT",
    label: "View Print Audits",
    desc: "Authority to inspect GxP print audit logs and copy-count histories",
  },
];

/**
 * Format module code for client-facing display.
 * Maps both IIOT and L2_INTEGRATION to "L2 Integration".
 */
export function formatModuleName(module?: string): string {
  if (!module) return "-";
  const m = module.trim().toUpperCase();
  if (
    m === "IIOT" ||
    m === "L2_INTEGRATION" ||
    m === "MOD-IIOT" ||
    m === "MOD-L2-INTEGRATION"
  ) {
    return "L2 Integration";
  }
  if (m === "MDM" || m === "MOD-MDM") {
    return "MDM";
  }
  if (m === "*") {
    return "All Modules";
  }
  return module;
}

/**
 * Test whether a policy's module matches a filter selection.
 * Handles IIOT and L2_INTEGRATION equivalence.
 */
export function isModuleMatch(policyModule: string, filterModule: string): boolean {
  if (!filterModule || filterModule === "ALL") return true;
  if (filterModule === "IIOT" || filterModule === "L2_INTEGRATION") {
    return policyModule === "IIOT" || policyModule === "L2_INTEGRATION";
  }
  return policyModule.toUpperCase() === filterModule.toUpperCase();
}

