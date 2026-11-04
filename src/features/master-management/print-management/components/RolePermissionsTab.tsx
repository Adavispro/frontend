"use client";

import React, { useState } from "react";
import {
  Plus,
  PencilSimple,
  Trash,
  MagnifyingGlass,
  Printer,
  ShieldCheck,
  CheckCircle,
  Eye,
  ArrowsClockwise,
  UserCheck,
} from "@phosphor-icons/react";
import type { PrintAction, PrintPermission } from "../api/types";
import { revokePrintPermission } from "../api/print-permissions.api";
import { formatModuleName, isModuleMatch } from "../config/module-utils";

interface TargetOption {
  id: string;
  name: string;
  code?: string;
}

interface RolePermissionsTabProps {
  permissions: PrintPermission[];
  rolesList: TargetOption[];
  isLoading: boolean;
  onRefresh: () => void;
  onOpenEdit: (permission?: PrintPermission) => void;
}

const ACTION_BADGES: Record<
  PrintAction,
  { label: string; bg: string; text: string; border: string }
> = {
  VIEW: {
    label: "View",
    bg: "bg-sky-50",
    text: "text-sky-700",
    border: "border-sky-200",
  },
  PRINT: {
    label: "Print",
    bg: "bg-emerald-50",
    text: "text-emerald-700",
    border: "border-emerald-200",
  },
  REPRINT: {
    label: "Reprint",
    bg: "bg-indigo-50",
    text: "text-indigo-700",
    border: "border-indigo-200",
  },
  MANAGE_PERMISSIONS: {
    label: "Admin",
    bg: "bg-purple-50",
    text: "text-purple-700",
    border: "border-purple-200",
  },
  PRINT_AUDIT: {
    label: "Audit",
    bg: "bg-amber-50",
    text: "text-amber-700",
    border: "border-amber-200",
  },
};

export default function RolePermissionsTab({
  permissions,
  rolesList,
  isLoading,
  onRefresh,
  onOpenEdit,
}: RolePermissionsTabProps) {
  const [search, setSearch] = useState("");
  const [selectedModule, setSelectedModule] = useState("ALL");
  const [revokingId, setRevokingId] = useState<string | null>(null);

  const filteredPermissions = permissions
    .filter((p) => p.targetType === "ROLE")
    .filter((p) => {
      if (!isModuleMatch(p.module, selectedModule)) {
        return false;
      }
      if (!search.trim()) return true;
      const q = search.toLowerCase();
      const modDisplay = formatModuleName(p.module).toLowerCase();
      return (
        p.targetName?.toLowerCase().includes(q) ||
        p.targetCode?.toLowerCase().includes(q) ||
        p.targetId.toLowerCase().includes(q) ||
        p.module.toLowerCase().includes(q) ||
        modDisplay.includes(q) ||
        p.reportType.toLowerCase().includes(q)
      );
    });

  const handleRevoke = async (id: string) => {
    if (
      !window.confirm(
        "Are you sure you want to deactivate/revoke this role print policy?"
      )
    ) {
      return;
    }
    setRevokingId(id);
    try {
      await revokePrintPermission(id, "Deactivated via MDM Print Management");
      onRefresh();
    } catch (err) {
      alert(err instanceof Error ? err.message : "Failed to revoke permission");
    } finally {
      setRevokingId(null);
    }
  };

  return (
    <div className="space-y-4">
      {/* Action and Filter Bar */}
      <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3">
        <div className="flex items-center gap-2 flex-1">
          <div className="relative flex-1 max-w-md">
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search by role name, code, module..."
              className="w-full pl-9 pr-3 py-2 text-xs border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-primary bg-white shadow-2xs"
            />
            <MagnifyingGlass className="h-4 w-4 text-slate-400 absolute left-3 top-2.5" />
          </div>

          <select
            value={selectedModule}
            onChange={(e) => setSelectedModule(e.target.value)}
            className="px-3 py-2 text-xs border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-primary bg-white shadow-2xs"
          >
            <option value="ALL">All Modules</option>
            <option value="IIOT">L2 Integration</option>
            <option value="MDM">MDM</option>
            <option value="*">* (Wildcard)</option>
          </select>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={onRefresh}
            className="p-2 border border-slate-300 rounded-xl hover:bg-slate-50 text-slate-600 transition"
            title="Refresh policies"
          >
            <ArrowsClockwise className={`h-4 w-4 ${isLoading ? "animate-spin" : ""}`} />
          </button>
          <button
            type="button"
            onClick={() => onOpenEdit()}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-bold text-white bg-primary hover:bg-primary-dark rounded-xl shadow-xs transition"
          >
            <Plus className="h-4 w-4" weight="bold" />
            <span>Configure Print Policy</span>
          </button>
        </div>
      </div>

      {/* Role Policy Table */}
      <div className="border border-slate-200 rounded-2xl overflow-hidden bg-white shadow-xs">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50/70 text-slate-600 font-semibold uppercase tracking-wider text-[11px]">
                <th className="py-3 px-4">Role</th>
                <th className="py-3 px-4">Module Scope</th>
                <th className="py-3 px-4">Report Type</th>
                <th className="py-3 px-4">Allowed Actions</th>
                <th className="py-3 px-4">Status</th>
                <th className="py-3 px-4">Updated</th>
                <th className="py-3 px-4 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filteredPermissions.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-8 text-center text-slate-400">
                    {isLoading ? "Loading role permissions..." : "No role print policies found."}
                  </td>
                </tr>
              ) : (
                filteredPermissions.map((row) => (
                  <tr
                    key={row.id}
                    className="hover:bg-slate-50/50 transition-colors text-slate-800"
                  >
                    <td className="py-3 px-4">
                      <div className="font-bold text-slate-900">
                        {row.targetName || row.targetId}
                      </div>
                      <div className="text-[11px] font-mono text-slate-500">
                        {row.targetCode || row.targetId}
                      </div>
                    </td>
                    <td className="py-3 px-4">
                      <span className="inline-flex items-center px-2 py-0.5 rounded text-[10px] font-mono font-bold bg-slate-100 text-slate-700">
                        {formatModuleName(row.module)}
                      </span>
                    </td>
                    <td className="py-3 px-4 font-mono text-[11px] text-slate-600">
                      {row.reportType}
                    </td>
                    <td className="py-3 px-4">
                      <div className="flex flex-wrap gap-1">
                        {row.allowedActions.map((action) => {
                          const badge = ACTION_BADGES[action] || {
                            label: action,
                            bg: "bg-slate-100",
                            text: "text-slate-700",
                            border: "border-slate-200",
                          };
                          return (
                            <span
                              key={action}
                              className={`inline-flex items-center px-2 py-0.5 rounded text-[10px] font-semibold border ${badge.bg} ${badge.text} ${badge.border}`}
                            >
                              {badge.label}
                            </span>
                          );
                        })}
                      </div>
                    </td>
                    <td className="py-3 px-4">
                      <span
                        className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-medium ${
                          row.isActive
                            ? "bg-emerald-50 text-emerald-700"
                            : "bg-slate-100 text-slate-500"
                        }`}
                      >
                        <span
                          className={`h-1.5 w-1.5 rounded-full ${
                            row.isActive ? "bg-emerald-500" : "bg-slate-400"
                          }`}
                        />
                        {row.isActive ? "Active" : "Inactive"}
                      </span>
                    </td>
                    <td className="py-3 px-4 text-slate-500 text-[11px]">
                      {row.updatedAt
                        ? new Date(row.updatedAt).toLocaleDateString()
                        : "-"}
                    </td>
                    <td className="py-3 px-4 text-right">
                      <div className="inline-flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => onOpenEdit(row)}
                          className="p-1.5 text-slate-500 hover:text-primary hover:bg-primary/5 rounded-lg transition"
                          title="Edit Policy"
                        >
                          <PencilSimple className="h-4 w-4" />
                        </button>
                        <button
                          type="button"
                          disabled={revokingId === row.id}
                          onClick={() => handleRevoke(row.id)}
                          className="p-1.5 text-slate-400 hover:text-rose-600 hover:bg-rose-50 rounded-lg transition disabled:opacity-50"
                          title="Revoke / Deactivate Policy"
                        >
                          <Trash className="h-4 w-4" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}

