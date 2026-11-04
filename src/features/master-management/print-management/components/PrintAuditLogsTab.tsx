"use client";

import React, { useState } from "react";
import {
  MagnifyingGlass,
  ArrowsClockwise,
  ShieldCheck,
  CheckCircle,
  XCircle,
  Printer,
  FileText,
  Key,
  Info,
} from "@phosphor-icons/react";
import type { PrintAuditLog } from "../api/types";
import { formatModuleName } from "../config/module-utils";

interface PrintAuditLogsTabProps {
  auditLogs: PrintAuditLog[];
  isLoading: boolean;
  onRefresh: () => void;
}

export default function PrintAuditLogsTab({
  auditLogs,
  isLoading,
  onRefresh,
}: PrintAuditLogsTabProps) {
  const [search, setSearch] = useState("");
  const [categoryFilter, setCategoryFilter] = useState("ALL");
  const [statusFilter, setStatusFilter] = useState("ALL");

  const filteredLogs = auditLogs.filter((log) => {
    if (categoryFilter !== "ALL" && log.eventCategory !== categoryFilter) {
      return false;
    }
    if (statusFilter !== "ALL" && log.status !== statusFilter) {
      return false;
    }
    if (!search.trim()) return true;
    const q = search.toLowerCase();
    return (
      log.username?.toLowerCase().includes(q) ||
      log.userId?.toLowerCase().includes(q) ||
      log.action?.toLowerCase().includes(q) ||
      log.documentId?.toLowerCase().includes(q) ||
      log.denialReason?.toLowerCase().includes(q) ||
      log.justificationReason?.toLowerCase().includes(q) ||
      log.module?.toLowerCase().includes(q)
    );
  });

  return (
    <div className="space-y-4">
      {/* Filters Bar */}
      <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2 flex-1">
          <div className="relative flex-1 min-w-[200px] max-w-sm">
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search user, batch, action, reason..."
              className="w-full pl-9 pr-3 py-2 text-xs border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-primary bg-white shadow-2xs"
            />
            <MagnifyingGlass className="h-4 w-4 text-slate-400 absolute left-3 top-2.5" />
          </div>

          <select
            value={categoryFilter}
            onChange={(e) => setCategoryFilter(e.target.value)}
            className="px-3 py-2 text-xs border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-primary bg-white shadow-2xs"
          >
            <option value="ALL">All Event Categories</option>
            <option value="PRINT_ATTEMPT">Print Attempts (GxP)</option>
            <option value="PERMISSION_CHANGE">Permission Policy Changes</option>
            <option value="DELEGATION_CHANGE">Delegation Changes</option>
          </select>

          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="px-3 py-2 text-xs border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-primary bg-white shadow-2xs"
          >
            <option value="ALL">All Statuses</option>
            <option value="AUTHORIZED">AUTHORIZED</option>
            <option value="DENIED">DENIED</option>
            <option value="SUCCESS">SUCCESS</option>
            <option value="FAILED">FAILED</option>
          </select>
        </div>

        <button
          type="button"
          onClick={onRefresh}
          className="p-2 border border-slate-300 rounded-xl hover:bg-slate-50 text-slate-600 transition flex items-center gap-1.5 self-end sm:self-auto"
          title="Refresh audit logs"
        >
          <ArrowsClockwise className={`h-4 w-4 ${isLoading ? "animate-spin" : ""}`} />
          <span className="text-xs font-semibold">Refresh</span>
        </button>
      </div>

      {/* Audit Log Table */}
      <div className="border border-slate-200 rounded-2xl overflow-hidden bg-white shadow-xs">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50/70 text-slate-600 font-semibold uppercase tracking-wider text-[11px]">
                <th className="py-3 px-4">Timestamp</th>
                <th className="py-3 px-4">Event Category / Action</th>
                <th className="py-3 px-4">User & Role</th>
                <th className="py-3 px-4">Scope</th>
                <th className="py-3 px-4">Document / Copy</th>
                <th className="py-3 px-4">Status</th>
                <th className="py-3 px-4">Reason / Notes</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filteredLogs.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-8 text-center text-slate-400">
                    {isLoading
                      ? "Loading audit history..."
                      : "No matching print audit records found."}
                  </td>
                </tr>
              ) : (
                filteredLogs.map((log) => {
                  const isAuth =
                    log.status === "AUTHORIZED" || log.status === "SUCCESS";
                  const isDenied =
                    log.status === "DENIED" || log.status === "FAILED";

                  return (
                    <tr
                      key={log.id}
                      className="hover:bg-slate-50/50 transition-colors text-slate-800"
                    >
                      <td className="py-3 px-4 whitespace-nowrap text-slate-600 font-mono text-[11px]">
                        {new Date(log.timestamp).toLocaleString()}
                      </td>

                      <td className="py-3 px-4">
                        <div className="font-bold text-slate-900 flex items-center gap-1.5">
                          {log.eventCategory === "PRINT_ATTEMPT" ? (
                            <Printer className="h-3.5 w-3.5 text-emerald-600" />
                          ) : (
                            <ShieldCheck className="h-3.5 w-3.5 text-primary" />
                          )}
                          <span>{log.action}</span>
                        </div>
                        <div className="text-[10px] font-mono text-slate-400">
                          {log.eventCategory}
                        </div>
                      </td>

                      <td className="py-3 px-4">
                        <div className="font-semibold text-slate-800">
                          {log.username || log.userId}
                        </div>
                        <div className="text-[10px] text-slate-500 font-mono">
                          {log.userRole || log.userId}
                        </div>
                      </td>

                      <td className="py-3 px-4">
                        <div className="font-mono text-[11px] text-slate-700 font-medium">
                          {formatModuleName(log.module)}
                        </div>
                        <div className="text-[10px] text-slate-400 font-mono">
                          {log.reportType || "-"}
                        </div>
                      </td>

                      <td className="py-3 px-4">
                        {log.documentId ? (
                          <div>
                            <span className="font-mono font-bold text-slate-800">
                              {log.documentId}
                            </span>
                            {log.copyNumber !== undefined &&
                              log.copyNumber !== null && (
                                <span className="block text-[10px] text-indigo-700 font-semibold font-mono">
                                  Copy #{log.copyNumber}
                                </span>
                              )}
                          </div>
                        ) : (
                          <span className="text-slate-400">-</span>
                        )}
                      </td>

                      <td className="py-3 px-4">
                        <span
                          className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-bold ${
                            isAuth
                              ? "bg-emerald-100 text-emerald-800 border border-emerald-200"
                              : isDenied
                              ? "bg-rose-100 text-rose-800 border border-rose-200"
                              : "bg-slate-100 text-slate-700"
                          }`}
                        >
                          {isAuth ? (
                            <CheckCircle weight="fill" className="h-3 w-3" />
                          ) : (
                            <XCircle weight="fill" className="h-3 w-3" />
                          )}
                          <span>{log.status}</span>
                        </span>
                      </td>

                      <td className="py-3 px-4 max-w-xs">
                        {log.denialReason ? (
                          <span className="text-rose-700 font-medium text-[11px] block">
                            {log.denialReason}
                          </span>
                        ) : log.justificationReason ? (
                          <span className="text-slate-600 text-[11px] block truncate" title={log.justificationReason}>
                            {log.justificationReason}
                          </span>
                        ) : (
                          <span className="text-slate-400">-</span>
                        )}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}

