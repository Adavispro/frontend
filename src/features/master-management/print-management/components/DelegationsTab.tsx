"use client";

import React, { useState } from "react";
import {
  ShieldCheck,
  Plus,
  Trash,
  ArrowsClockwise,
  User,
  UsersThree,
  Calendar,
  CheckCircle,
  XCircle,
  WarningCircle,
} from "@phosphor-icons/react";
import type { PrintDelegation } from "../api/types";
import { revokePrintDelegation } from "../api/print-permissions.api";
import { formatModuleName } from "../config/module-utils";

interface TargetOption {
  id: string;
  name: string;
  code?: string;
}

interface DelegationsTabProps {
  delegations: PrintDelegation[];
  rolesList: TargetOption[];
  usersList: TargetOption[];
  isLoading: boolean;
  onRefresh: () => void;
  onOpenDelegate: () => void;
  isSuperAdmin: boolean;
}

export default function DelegationsTab({
  delegations,
  rolesList,
  usersList,
  isLoading,
  onRefresh,
  onOpenDelegate,
  isSuperAdmin,
}: DelegationsTabProps) {
  const [revokingId, setRevokingId] = useState<string | null>(null);

  const handleRevoke = async (id: string) => {
    if (
      !window.confirm(
        "Are you sure you want to revoke this administrative print management delegation?"
      )
    ) {
      return;
    }
    setRevokingId(id);
    try {
      await revokePrintDelegation(id, "Administrative delegation revoked");
      onRefresh();
    } catch (err) {
      alert(err instanceof Error ? err.message : "Failed to revoke delegation");
    } finally {
      setRevokingId(null);
    }
  };

  return (
    <div className="space-y-4">
      {/* Header Info & Action */}
      <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3">
        <div>
          <h3 className="text-xs font-bold uppercase tracking-wider text-slate-800 flex items-center gap-2">
            <ShieldCheck className="h-4 w-4 text-amber-600" />
            Super Admin Delegated Authorities
          </h3>
          <p className="text-[11px] text-slate-500 mt-0.5">
            Non-Super Admins may only configure print permissions when explicitly delegated by Super Admin.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={onRefresh}
            className="p-2 border border-slate-300 rounded-xl hover:bg-slate-50 text-slate-600 transition"
            title="Refresh delegations"
          >
            <ArrowsClockwise className={`h-4 w-4 ${isLoading ? "animate-spin" : ""}`} />
          </button>
          {isSuperAdmin && (
            <button
              type="button"
              onClick={onOpenDelegate}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-bold text-white bg-amber-600 hover:bg-amber-700 rounded-xl shadow-xs transition"
            >
              <Plus className="h-4 w-4" weight="bold" />
              <span>Delegate Authority</span>
            </button>
          )}
        </div>
      </div>

      {/* Delegations Table */}
      <div className="border border-slate-200 rounded-2xl overflow-hidden bg-white shadow-xs">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50/70 text-slate-600 font-semibold uppercase tracking-wider text-[11px]">
                <th className="py-3 px-4">Delegatee</th>
                <th className="py-3 px-4">Type</th>
                <th className="py-3 px-4">Delegated Modules</th>
                <th className="py-3 px-4">Delegated By</th>
                <th className="py-3 px-4">Expires At</th>
                <th className="py-3 px-4">Status</th>
                <th className="py-3 px-4 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {delegations.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-8 text-center text-slate-400">
                    {isLoading
                      ? "Loading delegations..."
                      : "No active administrative print delegations found."}
                  </td>
                </tr>
              ) : (
                delegations.map((row) => {
                  const isExpired =
                    row.expiresAt && new Date(row.expiresAt) < new Date();
                  const isActive = row.isActive && !isExpired;

                  return (
                    <tr
                      key={row.id}
                      className="hover:bg-slate-50/50 transition-colors text-slate-800"
                    >
                      <td className="py-3 px-4">
                        <div className="font-bold text-slate-900">
                          {row.delegateeName || row.delegateeId}
                        </div>
                        <div className="text-[11px] font-mono text-slate-500">
                          {row.delegateeId}
                        </div>
                      </td>
                      <td className="py-3 px-4">
                        <span
                          className={`inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-bold ${
                            row.delegateeType === "ROLE"
                              ? "bg-purple-50 text-purple-700 border border-purple-200"
                              : "bg-blue-50 text-blue-700 border border-blue-200"
                          }`}
                        >
                          {row.delegateeType === "ROLE" ? (
                            <UsersThree className="h-3 w-3" />
                          ) : (
                            <User className="h-3 w-3" />
                          )}
                          <span>{row.delegateeType}</span>
                        </span>
                      </td>
                      <td className="py-3 px-4">
                        <div className="flex flex-wrap gap-1">
                          {row.allowedModules.map((mod) => (
                            <span
                              key={mod}
                              className="px-2 py-0.5 rounded text-[10px] font-mono font-bold bg-slate-100 text-slate-700 border border-slate-200"
                            >
                              {formatModuleName(mod)}
                            </span>
                          ))}
                        </div>
                      </td>
                      <td className="py-3 px-4 font-mono text-[11px] text-slate-600">
                        {row.delegatedBy || "SUPER_ADMIN"}
                      </td>
                      <td className="py-3 px-4 text-[11px] text-slate-600">
                        {row.expiresAt ? (
                          <div className="flex items-center gap-1">
                            <Calendar className="h-3.5 w-3.5 text-slate-400" />
                            <span>{new Date(row.expiresAt).toLocaleString()}</span>
                          </div>
                        ) : (
                          <span className="text-slate-400 italic">Indefinite (Permanent)</span>
                        )}
                      </td>
                      <td className="py-3 px-4">
                        <span
                          className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-medium ${
                            isActive
                              ? "bg-emerald-50 text-emerald-700"
                              : "bg-rose-50 text-rose-700"
                          }`}
                        >
                          <span
                            className={`h-1.5 w-1.5 rounded-full ${
                              isActive ? "bg-emerald-500" : "bg-rose-500"
                            }`}
                          />
                          {isActive ? "Active" : isExpired ? "Expired" : "Revoked"}
                        </span>
                      </td>
                      <td className="py-3 px-4 text-right">
                        {isSuperAdmin && isActive && (
                          <button
                            type="button"
                            disabled={revokingId === row.id}
                            onClick={() => handleRevoke(row.id)}
                            className="p-1.5 text-slate-400 hover:text-rose-600 hover:bg-rose-50 rounded-lg transition disabled:opacity-50"
                            title="Revoke Delegation"
                          >
                            <Trash className="h-4 w-4" />
                          </button>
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

