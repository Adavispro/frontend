"use client";

import React, { useState, useEffect } from "react";
import {
  ShieldCheck,
  UserGear,
  X,
  WarningCircle,
  Calendar,
  CheckCircle,
} from "@phosphor-icons/react";
import { createPrintDelegation } from "../api/print-permissions.api";
import type { SavePrintDelegationPayload } from "../api/types";

interface TargetOption {
  id: string;
  name: string;
  code?: string;
}

interface DelegateAdminDialogProps {
  isOpen: boolean;
  onClose: () => void;
  onSuccess: () => void;
  rolesList?: TargetOption[];
  usersList?: TargetOption[];
}

const MODULES = [
  { key: "IIOT", label: "L2 Integration (Manufacturing Operations)" },
  { key: "MDM", label: "MDM (Master Data Management)" },
  { key: "*", label: "* (All Modules Authority)" },
];

export default function DelegateAdminDialog({
  isOpen,
  onClose,
  onSuccess,
  rolesList = [],
  usersList = [],
}: DelegateAdminDialogProps) {
  const [delegateeType, setDelegateeType] = useState<"USER" | "ROLE">("USER");
  const [delegateeId, setDelegateeId] = useState("");
  const [delegateeName, setDelegateeName] = useState("");
  const [allowedModules, setAllowedModules] = useState<Set<string>>(
    new Set(["IIOT"])
  );
  const [expiresAt, setExpiresAt] = useState<string>("");
  const [remarks, setRemarks] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  useEffect(() => {
    if (isOpen) {
      setDelegateeType("USER");
      const first = usersList[0];
      setDelegateeId(first?.id || "");
      setDelegateeName(first?.name || "");
      setAllowedModules(new Set(["IIOT"]));
      setExpiresAt("");
      setRemarks("");
      setErrorMessage(null);
      setIsSubmitting(false);
    }
  }, [isOpen, usersList]);

  if (!isOpen) return null;

  const currentList = delegateeType === "USER" ? usersList : rolesList;

  const handleTypeChange = (type: "USER" | "ROLE") => {
    setDelegateeType(type);
    const list = type === "USER" ? usersList : rolesList;
    const first = list[0];
    setDelegateeId(first?.id || "");
    setDelegateeName(first?.name || "");
  };

  const handleTargetChange = (e: React.ChangeEvent<HTMLSelectElement>) => {
    const id = e.target.value;
    setDelegateeId(id);
    const selected = currentList.find((item) => item.id === id);
    if (selected) {
      setDelegateeName(selected.name);
    }
  };

  const toggleModule = (mod: string) => {
    setAllowedModules((prev) => {
      const next = new Set(prev);
      if (next.has(mod)) {
        next.delete(mod);
      } else {
        next.add(mod);
      }
      return next;
    });
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage(null);

    if (!delegateeId) {
      setErrorMessage("Please select a target user or role to delegate authority.");
      return;
    }

    if (allowedModules.size === 0) {
      setErrorMessage("Select at least one module scope for delegated authority.");
      return;
    }

    setIsSubmitting(true);

    try {
      const payload: SavePrintDelegationPayload = {
        delegateeType,
        delegateeId,
        delegateeName: delegateeName || undefined,
        allowedModules: Array.from(allowedModules),
        expiresAt: expiresAt ? new Date(expiresAt).toISOString() : null,
        remarks: remarks.trim() || undefined,
      };

      await createPrintDelegation(payload);
      onSuccess();
      onClose();
    } catch (err: unknown) {
      const msg =
        err instanceof Error ? err.message : "Failed to record delegation.";
      setErrorMessage(msg);
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-sm animate-in fade-in duration-200">
      <div
        className="bg-white border border-slate-200 rounded-2xl shadow-2xl w-full max-w-lg overflow-hidden flex flex-col max-h-[90vh] text-slate-900"
        role="dialog"
        aria-modal="true"
        aria-labelledby="delegate-dialog-title"
      >
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200 bg-slate-50">
          <div className="flex items-center gap-3">
            <div className="p-2.5 rounded-xl border bg-amber-50 text-amber-700 border-amber-200">
              <ShieldCheck className="h-5 w-5" />
            </div>
            <div>
              <h2
                id="delegate-dialog-title"
                className="text-base font-bold text-slate-900"
              >
                Delegate Print Administration Authority
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Grant scoped authority to manage print permissions
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={isSubmitting}
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-200 transition"
            aria-label="Close dialog"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Form Body */}
        <form onSubmit={handleSubmit} className="p-6 space-y-4 overflow-y-auto flex-1 text-xs">
          {errorMessage && (
            <div className="p-3 bg-rose-50 border border-rose-200 rounded-xl text-rose-800 flex items-start gap-2 text-xs">
              <WarningCircle className="h-4 w-4 text-rose-600 flex-shrink-0 mt-0.5" />
              <div className="flex-1 font-medium">{errorMessage}</div>
            </div>
          )}

          {/* Delegatee Type Toggle */}
          <div className="space-y-1.5">
            <label className="block text-xs font-bold text-slate-700">
              Delegate Authority To
            </label>
            <div className="flex rounded-lg border border-slate-200 p-0.5 bg-slate-50">
              <button
                type="button"
                onClick={() => handleTypeChange("USER")}
                className={`flex-1 py-1.5 text-xs font-semibold rounded-md transition ${
                  delegateeType === "USER"
                    ? "bg-white text-slate-900 shadow-xs"
                    : "text-slate-500 hover:text-slate-800"
                }`}
              >
                Specific User
              </button>
              <button
                type="button"
                onClick={() => handleTypeChange("ROLE")}
                className={`flex-1 py-1.5 text-xs font-semibold rounded-md transition ${
                  delegateeType === "ROLE"
                    ? "bg-white text-slate-900 shadow-xs"
                    : "text-slate-500 hover:text-slate-800"
                }`}
              >
                Entire Role Group
              </button>
            </div>
          </div>

          {/* Delegatee Selector */}
          <div className="space-y-1.5">
            <label className="block text-xs font-bold text-slate-700">
              Select {delegateeType === "USER" ? "User" : "Role"}{" "}
              <span className="text-rose-500">*</span>
            </label>
            <select
              value={delegateeId}
              onChange={handleTargetChange}
              disabled={isSubmitting}
              className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-amber-500 bg-white"
              required
            >
              <option value="">-- Select {delegateeType === "USER" ? "User" : "Role"} --</option>
              {currentList.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.name} {item.code ? `(${item.code})` : ""}
                </option>
              ))}
            </select>
          </div>

          {/* Allowed Modules */}
          <div className="space-y-2">
            <label className="block text-xs font-bold text-slate-700">
              Authorized Module Scopes <span className="text-rose-500">*</span>
            </label>
            <div className="space-y-1.5 border border-slate-200 rounded-xl p-3 bg-slate-50/50">
              {MODULES.map((mod) => {
                const isSelected = allowedModules.has(mod.key);
                return (
                  <label
                    key={mod.key}
                    className="flex items-center gap-2 cursor-pointer select-none text-xs text-slate-700 hover:text-slate-900"
                  >
                    <input
                      type="checkbox"
                      checked={isSelected}
                      onChange={() => toggleModule(mod.key)}
                      className="rounded border-slate-300 text-amber-600 focus:ring-amber-500 h-4 w-4"
                    />
                    <span className="font-medium">{mod.label}</span>
                  </label>
                );
              })}
            </div>
            <p className="text-[11px] text-slate-500">
              The delegated administrator will ONLY be authorized to configure print policies within these selected modules.
            </p>
          </div>

          {/* Expiration Date/Time */}
          <div className="space-y-1.5">
            <label className="block text-xs font-bold text-slate-700">
              Delegation Expiration (Optional)
            </label>
            <div className="relative">
              <input
                type="datetime-local"
                value={expiresAt}
                onChange={(e) => setExpiresAt(e.target.value)}
                className="w-full pl-9 pr-3 py-2 text-xs border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-amber-500 bg-white"
              />
              <Calendar className="h-4 w-4 text-slate-400 absolute left-3 top-2.5" />
            </div>
            <p className="text-[11px] text-slate-400">
              Leave blank for indefinite active delegation until manually revoked.
            </p>
          </div>

          {/* Remarks */}
          <div className="space-y-1.5">
            <label className="block text-xs font-bold text-slate-700">
              Delegation Purpose / Justification
            </label>
            <textarea
              rows={2}
              value={remarks}
              onChange={(e) => setRemarks(e.target.value)}
              placeholder="e.g. Delegated to Production Lead during Shift B validation phase..."
              className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-amber-500 placeholder:text-slate-400"
            />
          </div>

          {/* Footer */}
          <div className="flex items-center justify-end gap-3 pt-4 border-t border-slate-200">
            <button
              type="button"
              onClick={onClose}
              disabled={isSubmitting}
              className="px-4 py-2 text-xs font-semibold text-slate-600 hover:text-slate-800 hover:bg-slate-100 rounded-xl transition"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={isSubmitting}
              className="px-5 py-2 text-xs font-bold text-white bg-amber-600 hover:bg-amber-700 rounded-xl shadow-sm transition disabled:opacity-50"
            >
              {isSubmitting ? "Authorizing Delegation..." : "Authorize Delegation"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

