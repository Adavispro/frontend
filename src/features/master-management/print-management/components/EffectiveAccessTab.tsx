"use client";

import React, { useState, useEffect } from "react";
import {
  User,
  ShieldCheck,
  CheckCircle,
  XCircle,
  Prohibit,
  ArrowsClockwise,
  Info,
  Key,
  MagnifyingGlass,
  Printer,
  FileText,
} from "@phosphor-icons/react";
import type {
  EffectivePrintAccess,
  PrintAction,
  PrintAccessCheckResult,
} from "../api/types";
import {
  checkPrintAccess,
  getEffectivePrintAccess,
} from "../api/print-permissions.api";
import { formatModuleName } from "../config/module-utils";

interface TargetOption {
  id: string;
  name: string;
  code?: string;
}

interface EffectiveAccessTabProps {
  usersList: TargetOption[];
  onOpenOverride?: (userId?: string) => void;
}

const MODULE_OPTIONS = [
  { value: "IIOT", label: "L2 Integration (Manufacturing Operations)" },
  { value: "MDM", label: "MDM (Master Data Management)" },
];

const REPORT_TYPE_OPTIONS = [
  { value: "BATCH_DOSSIER", label: "Batch Dossier (eBPR GxP PDF)" },
  { value: "OEE_REPORT", label: "OEE Analytics Report" },
  { value: "CPP_TRENDS_REPORT", label: "CPP Trends Report" },
  { value: "L2_RECIPE_REPORT", label: "L2 Recipe Execution Report" },
  { value: "L2_BATCH_RECORD", label: "L2 Batch Automation Record" },
];

const ACTION_DESCRIPTIONS: Record<
  PrintAction,
  { label: string; description: string }
> = {
  VIEW: {
    label: "View Report (Read-Only)",
    description: "Inspect rendered PDF document on screen or in reports browser.",
  },
  PRINT: {
    label: "Controlled Print (Copy 1)",
    description: "Initiate physical print of Copy 1 with watermarking and audit.",
  },
  REPRINT: {
    label: "Controlled Reprint (Copy N)",
    description: "Authorize reprinting of duplicate physical copies with reason.",
  },
  MANAGE_PERMISSIONS: {
    label: "Manage Print Access",
    description: "Grant, modify, or delegate print policies in this module.",
  },
  PRINT_AUDIT: {
    label: "Print Audit Inspector",
    description: "Review authorized/denied print runs and copy-count history.",
  },
};

export default function EffectiveAccessTab({
  usersList,
  onOpenOverride,
}: EffectiveAccessTabProps) {
  const [selectedUserId, setSelectedUserId] = useState<string>("");
  const [selectedModule, setSelectedModule] = useState<string>("IIOT");
  const [selectedReportType, setSelectedReportType] =
    useState<string>("BATCH_DOSSIER");
  const [effectiveData, setEffectiveData] =
    useState<EffectivePrintAccess | null>(null);
  const [isLoading, setIsLoading] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);

  // Live test verification check
  const [testAction, setTestAction] = useState<PrintAction>("PRINT");
  const [testResult, setTestResult] = useState<PrintAccessCheckResult | null>(null);
  const [isTesting, setIsTesting] = useState(false);

  useEffect(() => {
    if (usersList.length > 0 && !selectedUserId) {
      setSelectedUserId(usersList[0].id);
    }
  }, [usersList, selectedUserId]);

  const fetchEffective = async () => {
    if (!selectedUserId) return;
    setIsLoading(true);
    setError(null);
    setTestResult(null);
    try {
      const data = await getEffectivePrintAccess(
        selectedUserId,
        selectedModule,
        selectedReportType
      );
      setEffectiveData(data || null);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Failed to resolve effective permissions"
      );
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    if (selectedUserId) {
      fetchEffective();
    }
  }, [selectedUserId, selectedModule, selectedReportType]);

  const handleRunLiveCheck = async () => {
    if (!selectedUserId) return;
    setIsTesting(true);
    setTestResult(null);
    try {
      const result = await checkPrintAccess({
        userId: selectedUserId,
        action: testAction,
        module: selectedModule,
        reportType: selectedReportType,
      });
      setTestResult(result);
    } catch (err) {
      setTestResult({
        allowed: false,
        action: testAction,
        userId: selectedUserId,
        module: selectedModule,
        reportType: selectedReportType,
        message:
          err instanceof Error
            ? err.message
            : "Access check rejected by backend.",
        source: "SYSTEM_REJECTED",
      });
    } finally {
      setIsTesting(false);
    }
  };

  const selectedUser = usersList.find((u) => u.id === selectedUserId);

  return (
    <div className="space-y-5">
      {/* Target Selector Card */}
      <div className="p-5 border border-slate-200 rounded-2xl bg-white shadow-xs space-y-4">
        <div className="flex items-center gap-2 pb-3 border-b border-slate-100">
          <Key className="h-5 w-5 text-primary" weight="bold" />
          <h3 className="text-xs font-bold uppercase tracking-wider text-slate-800">
            Effective Access Inspector & Provenance Calculator
          </h3>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
          <div className="space-y-1.5">
            <label className="block text-xs font-bold text-slate-700">
              Select User
            </label>
            <select
              value={selectedUserId}
              onChange={(e) => setSelectedUserId(e.target.value)}
              className="w-full px-3 py-2 text-xs border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-primary bg-white"
            >
              {usersList.map((u) => (
                <option key={u.id} value={u.id}>
                  {u.name} ({u.id})
                </option>
              ))}
            </select>
          </div>

          <div className="space-y-1.5">
            <label className="block text-xs font-bold text-slate-700">
              Target Module
            </label>
            <select
              value={selectedModule}
              onChange={(e) => setSelectedModule(e.target.value)}
              className="w-full px-3 py-2 text-xs border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-primary bg-white"
            >
              {MODULE_OPTIONS.map((m) => (
                <option key={m.value} value={m.value}>
                  {m.label}
                </option>
              ))}
            </select>
          </div>

          <div className="space-y-1.5">
            <label className="block text-xs font-bold text-slate-700">
              Report Type
            </label>
            <select
              value={selectedReportType}
              onChange={(e) => setSelectedReportType(e.target.value)}
              className="w-full px-3 py-2 text-xs border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-primary bg-white"
            >
              {REPORT_TYPE_OPTIONS.map((r) => (
                <option key={r.value} value={r.value}>
                  {r.label}
                </option>
              ))}
            </select>
          </div>
        </div>

        {error && (
          <div className="p-3 bg-rose-50 border border-rose-200 rounded-xl text-rose-800 text-xs flex items-center gap-2">
            <XCircle className="h-4 w-4 shrink-0 text-rose-600" />
            <span>{error}</span>
          </div>
        )}
      </div>

      {/* Results / Access Matrix */}
      {effectiveData && (
        <div className="space-y-4">
          {/* User Privilege Summary Banner */}
          <div className="p-4 bg-slate-50 border border-slate-200 rounded-2xl flex flex-wrap items-center justify-between gap-3 text-xs">
            <div className="flex items-center gap-3">
              <div className="p-2.5 rounded-xl bg-white border border-slate-200 text-slate-700 shadow-2xs">
                <User className="h-5 w-5" />
              </div>
              <div>
                <div className="font-bold text-slate-900 flex items-center gap-2 flex-wrap">
                  <span>
                    {effectiveData.fullName ||
                      selectedUser?.name ||
                      effectiveData.username ||
                      selectedUserId}
                  </span>
                  {effectiveData.assignedRoles &&
                    effectiveData.assignedRoles.map((role) => (
                      <span
                        key={role}
                        className="px-2 py-0.5 rounded text-[10px] font-semibold bg-blue-50 text-blue-700 border border-blue-200"
                      >
                        {role}
                      </span>
                    ))}
                  {effectiveData.department && (
                    <span className="text-[11px] text-slate-500 font-normal">
                      &bull; {effectiveData.department}
                    </span>
                  )}
                </div>
                <div className="text-[11px] text-slate-500 font-mono mt-0.5">
                  ID: {selectedUserId} &bull; Scope:{" "}
                  {formatModuleName(selectedModule)} : {selectedReportType}
                </div>
              </div>
            </div>

            <div className="flex items-center gap-2">
              {effectiveData.isSuperAdmin && (
                <span className="inline-flex items-center gap-1 px-3 py-1 rounded-full text-[11px] font-bold bg-purple-100 text-purple-800 border border-purple-200 shadow-2xs">
                  <ShieldCheck className="h-4 w-4" />
                  SUPER_ADMIN (Bypass Rules)
                </span>
              )}
              {effectiveData.isDelegatedAdmin && (
                <span className="inline-flex items-center gap-1 px-3 py-1 rounded-full text-[11px] font-bold bg-amber-100 text-amber-800 border border-amber-200 shadow-2xs">
                  <ShieldCheck className="h-4 w-4" />
                  DELEGATED ADMIN ({formatModuleName(selectedModule)})
                </span>
              )}
            </div>
          </div>

          {/* Action Resolution Cards */}
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
            {(
              [
                "VIEW",
                "PRINT",
                "REPRINT",
                "MANAGE_PERMISSIONS",
                "PRINT_AUDIT",
              ] as PrintAction[]
            ).map((action) => {
              const isAllowed = effectiveData.allowedActions.includes(action);
              const source = effectiveData.actionSources[action] || "DEFAULT_DENY";
              const isRevoked = source.includes("USER_OVERRIDE_REVOKE");
              const meta = ACTION_DESCRIPTIONS[action];

              return (
                <div
                  key={action}
                  className={`p-4 rounded-2xl border transition shadow-xs flex flex-col justify-between ${
                    isAllowed
                      ? "bg-white border-emerald-200 ring-1 ring-emerald-100"
                      : isRevoked
                      ? "bg-rose-50/40 border-rose-200"
                      : "bg-slate-50/70 border-slate-200"
                  }`}
                >
                  <div className="space-y-2">
                    <div className="flex items-center justify-between">
                      <span className="font-mono font-bold text-xs text-slate-800">
                        {action}
                      </span>
                      {isAllowed ? (
                        <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-emerald-100 text-emerald-800 border border-emerald-300">
                          <CheckCircle weight="fill" className="h-3.5 w-3.5" />
                          AUTHORIZED
                        </span>
                      ) : isRevoked ? (
                        <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-rose-100 text-rose-800 border border-rose-300">
                          <Prohibit weight="fill" className="h-3.5 w-3.5" />
                          EXPLICIT REVOKE
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-slate-200 text-slate-700">
                          <XCircle weight="fill" className="h-3.5 w-3.5" />
                          DENIED
                        </span>
                      )}
                    </div>

                    <div className="text-xs font-semibold text-slate-900">
                      {meta.label}
                    </div>
                    <p className="text-[11px] text-slate-500 leading-relaxed">
                      {meta.description}
                    </p>
                  </div>

                  {/* Provenance Badge */}
                  <div className="mt-4 pt-3 border-t border-slate-100 text-[11px]">
                    <span className="text-slate-400 block text-[10px] uppercase font-bold tracking-wider">
                      Access Origin / Rule
                    </span>
                    <span
                      className={`font-mono font-semibold ${
                        isAllowed
                          ? "text-emerald-700"
                          : isRevoked
                          ? "text-rose-700"
                          : "text-slate-500"
                      }`}
                    >
                      {source}
                    </span>
                  </div>
                </div>
              );
            })}
          </div>

          {/* Interactive Live Access Test Bar */}
          <div className="p-4 border border-slate-200 rounded-2xl bg-white shadow-xs space-y-3">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Printer className="h-4 w-4 text-primary" />
                <h4 className="text-xs font-bold uppercase tracking-wider text-slate-800">
                  Live Backend Evaluation Verification
                </h4>
              </div>
              <span className="text-[11px] text-slate-400">
                Simulates real-time GxP authorization check
              </span>
            </div>

            <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3">
              <span className="text-xs text-slate-600 whitespace-nowrap">Simulate request for:</span>
              <select
                value={testAction}
                onChange={(e) => setTestAction(e.target.value as PrintAction)}
                className="px-3 py-1.5 text-xs border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-primary bg-white"
              >
                <option value="VIEW">VIEW (Read PDF bytes)</option>
                <option value="PRINT">PRINT (Initiate Copy 1)</option>
                <option value="REPRINT">REPRINT (Subsequent Copy)</option>
                <option value="MANAGE_PERMISSIONS">MANAGE_PERMISSIONS</option>
                <option value="PRINT_AUDIT">PRINT_AUDIT</option>
              </select>

              <button
                type="button"
                onClick={handleRunLiveCheck}
                disabled={isTesting}
                className="px-4 py-1.5 text-xs font-bold text-white bg-slate-900 hover:bg-slate-800 rounded-lg transition disabled:opacity-50 whitespace-nowrap shadow-xs"
              >
                {isTesting ? "Evaluating Backend..." : "Simulate Authorization"}
              </button>
            </div>

            {testResult && (
              <div
                className={`p-3.5 rounded-xl text-xs flex flex-col md:flex-row md:items-center justify-between gap-3 border ${
                  testResult.allowed
                    ? "bg-emerald-50/70 text-emerald-900 border-emerald-200"
                    : "bg-rose-50/70 text-rose-900 border-rose-200"
                }`}
              >
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    {testResult.allowed ? (
                      <CheckCircle className="h-4 w-4 text-emerald-600 shrink-0" weight="fill" />
                    ) : (
                      <XCircle className="h-4 w-4 text-rose-600 shrink-0" weight="fill" />
                    )}
                    <span className="font-bold">
                      Backend Verdict:{" "}
                      <span className={testResult.allowed ? "text-emerald-700" : "text-rose-700"}>
                        {testResult.allowed ? "ACCESS GRANTED" : "ACCESS DENIED"}
                      </span>
                    </span>
                    {testResult.source && (
                      <span
                        className={`px-2 py-0.5 rounded text-[10px] font-mono font-bold ${
                          testResult.allowed
                            ? "bg-emerald-100 text-emerald-800 border border-emerald-300"
                            : "bg-rose-100 text-rose-800 border border-rose-300"
                        }`}
                      >
                        Rule: {testResult.source}
                      </span>
                    )}
                  </div>
                  <div className="text-[11px] text-slate-700 pl-6">
                    {testResult.message || testResult.reason || (testResult.allowed ? "Action is permitted by policy." : "Action is not permitted for this user.")}
                  </div>
                </div>

                {!testResult.allowed && onOpenOverride && (
                  <button
                    type="button"
                    onClick={() => onOpenOverride(selectedUserId)}
                    className="self-start md:self-center px-3 py-1.5 text-xs font-semibold rounded-lg bg-white text-rose-700 border border-rose-300 hover:bg-rose-50 shadow-2xs whitespace-nowrap transition"
                  >
                    Configure User Override
                  </button>
                )}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

