"use client";

import React, { useState, useEffect, useRef } from "react";
import {
  Printer,
  X,
  WarningCircle,
  CheckCircle,
  Prohibit,
  Info,
  UsersThree,
  User,
  Stack,
  ShieldCheck,
  MagnifyingGlass,
  ArrowCounterClockwise,
  Key,
  FolderOpen,
} from "@phosphor-icons/react";
import {
  savePrintPermission,
  getEffectivePrintAccess,
  getSearchablePrintUsers,
} from "../api/print-permissions.api";
import type {
  PrintAction,
  PrintPermission,
  SavePrintPermissionPayload,
  EffectivePrintAccess,
  PrintUserSearchItem,
} from "../api/types";
import {
  MODULE_OPTIONS,
  REPORT_TYPE_OPTIONS,
  ACTIONS,
  formatModuleName,
} from "../config/module-utils";

interface TargetOption {
  id: string;
  name: string;
  code?: string;
}

interface EditPrintPermissionDialogProps {
  isOpen: boolean;
  onClose: () => void;
  onSuccess: () => void;
  mode?: "ROLE" | "USER";
  initialPermission?: PrintPermission | null;
  rolesList?: TargetOption[];
  usersList?: TargetOption[];
}

export default function EditPrintPermissionDialog({
  isOpen,
  onClose,
  onSuccess,
  mode = "ROLE",
  initialPermission,
  rolesList = [],
  usersList = [],
}: EditPrintPermissionDialogProps) {
  const [targetType, setTargetType] = useState<"ROLE" | "USER">(mode);
  const [targetId, setTargetId] = useState("");
  const [targetName, setTargetName] = useState("");
  const [targetCode, setTargetCode] = useState("");
  const [module, setModule] = useState("IIOT");
  const [reportType, setReportType] = useState("*");
  const [allowedActions, setAllowedActions] = useState<Set<PrintAction>>(
    new Set(["VIEW"])
  );
  const [deniedActions, setDeniedActions] = useState<Set<PrintAction>>(new Set());
  const [remarks, setRemarks] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  // Searchable user state
  const [userSearchQuery, setUserSearchQuery] = useState("");
  const [userSearchResults, setUserSearchResults] = useState<PrintUserSearchItem[]>([]);
  const [isLoadingUsers, setIsLoadingUsers] = useState(false);
  const [isUserDropdownOpen, setIsUserDropdownOpen] = useState(false);
  const [selectedUserItem, setSelectedUserItem] = useState<PrintUserSearchItem | null>(null);
  const userSearchRef = useRef<HTMLDivElement>(null);

  // User override baseline resolution
  const [userEffective, setUserEffective] =
    useState<EffectivePrintAccess | null>(null);
  const [isLoadingUserAccess, setIsLoadingUserAccess] = useState(false);

  // Fetch searchable users with optional debounce
  const fetchUsers = async (query = "") => {
    setIsLoadingUsers(true);
    try {
      const results = await getSearchablePrintUsers(query, 0, 50);
      setUserSearchResults(results);
    } catch {
      setUserSearchResults([]);
    } finally {
      setIsLoadingUsers(false);
    }
  };

  useEffect(() => {
    if (isOpen && targetType === "USER") {
      fetchUsers(userSearchQuery);
    }
  }, [isOpen, targetType, userSearchQuery]);

  // Handle outside click for user combobox
  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (
        userSearchRef.current &&
        !userSearchRef.current.contains(event.target as Node)
      ) {
        setIsUserDropdownOpen(false);
      }
    };
    document.addEventListener("mousedown", handleClickOutside);
    return () => {
      document.removeEventListener("mousedown", handleClickOutside);
    };
  }, []);

  useEffect(() => {
    if (isOpen) {
      if (initialPermission) {
        setTargetType(initialPermission.targetType);
        setTargetId(initialPermission.targetId);
        setTargetName(initialPermission.targetName || "");
        setTargetCode(initialPermission.targetCode || "");
        const mod =
          initialPermission.module === "L2_INTEGRATION"
            ? "IIOT"
            : initialPermission.module || "IIOT";
        setModule(mod);
        setReportType(initialPermission.reportType || "*");
        setAllowedActions(new Set(initialPermission.allowedActions || []));
        setDeniedActions(new Set(initialPermission.deniedActions || []));
        setRemarks(initialPermission.remarks || "");
      } else {
        const currentMode = mode || "ROLE";
        setTargetType(currentMode);
        if (currentMode === "ROLE") {
          const first = rolesList[0];
          setTargetId(first?.id || "");
          setTargetName(first?.name || "");
          setTargetCode(first?.code || "");
          setSelectedUserItem(null);
        } else {
          setTargetId("");
          setTargetName("");
          setTargetCode("");
          setSelectedUserItem(null);
        }
        setModule("IIOT");
        setReportType("*");
        setAllowedActions(new Set(["VIEW"]));
        setDeniedActions(new Set());
        setRemarks("");
      }
      setUserSearchQuery("");
      setIsUserDropdownOpen(false);
      setErrorMessage(null);
      setIsSubmitting(false);
    }
  }, [isOpen, initialPermission, mode, rolesList]);

  // Load user's assigned roles and baseline access when target is USER
  useEffect(() => {
    let isCancelled = false;
    if (isOpen && targetType === "USER" && targetId) {
      setIsLoadingUserAccess(true);
      getEffectivePrintAccess(targetId, module, reportType)
        .then((data) => {
          if (!isCancelled) {
            setUserEffective(data || null);
          }
        })
        .catch(() => {
          if (!isCancelled) {
            setUserEffective(null);
          }
        })
        .finally(() => {
          if (!isCancelled) {
            setIsLoadingUserAccess(false);
          }
        });
    } else {
      setUserEffective(null);
    }
    return () => {
      isCancelled = true;
    };
  }, [isOpen, targetType, targetId, module, reportType]);

  if (!isOpen) return null;

  const handleTargetTypeChange = (type: "ROLE" | "USER") => {
    if (initialPermission) return;
    setTargetType(type);
    if (type === "ROLE") {
      const first = rolesList[0];
      setTargetId(first?.id || "");
      setTargetName(first?.name || "");
      setTargetCode(first?.code || "");
      setSelectedUserItem(null);
    } else {
      setTargetId("");
      setTargetName("");
      setTargetCode("");
      setSelectedUserItem(null);
      fetchUsers("");
    }
  };

  const handleRoleChange = (e: React.ChangeEvent<HTMLSelectElement>) => {
    const id = e.target.value;
    setTargetId(id);
    const selected = rolesList.find((item) => item.id === id);
    if (selected) {
      setTargetName(selected.name);
      setTargetCode(selected.code || "");
    }
  };

  const handleSelectUser = (user: PrintUserSearchItem) => {
    setTargetId(user.userId);
    setTargetName(user.fullName);
    setTargetCode(user.username);
    setSelectedUserItem(user);
    setIsUserDropdownOpen(false);
  };

  // 3-State Action Selection Handlers for User Overrides
  const setActionState = (action: PrintAction, state: "INHERIT" | "ALLOW" | "DENY") => {
    if (state === "ALLOW") {
      setAllowedActions((prev) => new Set(prev).add(action));
      setDeniedActions((prev) => {
        const next = new Set(prev);
        next.delete(action);
        return next;
      });
    } else if (state === "DENY") {
      setDeniedActions((prev) => new Set(prev).add(action));
      setAllowedActions((prev) => {
        const next = new Set(prev);
        next.delete(action);
        return next;
      });
    } else {
      // INHERIT (remove from both)
      setAllowedActions((prev) => {
        const next = new Set(prev);
        next.delete(action);
        return next;
      });
      setDeniedActions((prev) => {
        const next = new Set(prev);
        next.delete(action);
        return next;
      });
    }
  };

  const toggleRoleAction = (action: PrintAction) => {
    setAllowedActions((prev) => {
      const next = new Set(prev);
      if (next.has(action)) {
        next.delete(action);
      } else {
        next.add(action);
      }
      return next;
    });
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage(null);

    if (!targetId) {
      setErrorMessage(
        `Please select a valid ${targetType === "ROLE" ? "role" : "user account"}.`
      );
      return;
    }

    if (allowedActions.size === 0 && deniedActions.size === 0) {
      setErrorMessage("At least one action must be explicitly configured.");
      return;
    }

    if (!remarks.trim() || remarks.trim().length < 3) {
      setErrorMessage(
        "A valid justification reason (at least 3 characters) is required for print policy changes."
      );
      return;
    }

    setIsSubmitting(true);

    try {
      const payload: SavePrintPermissionPayload = {
        targetType,
        targetId,
        targetName: targetName || undefined,
        targetCode: targetCode || undefined,
        module,
        reportType,
        allowedActions: Array.from(allowedActions),
        deniedActions: Array.from(deniedActions),
        remarks: remarks.trim() || undefined,
      };

      await savePrintPermission(payload);
      onSuccess();
      onClose();
    } catch (err: unknown) {
      const msg =
        err instanceof Error
          ? err.message
          : "Failed to save print permission policy.";
      setErrorMessage(msg);
    } finally {
      setIsSubmitting(false);
    }
  };

  // Resolved labels for "Applies To" banner
  const selectedModuleObj = MODULE_OPTIONS.find((m) => m.value === module);
  const selectedReportObj = REPORT_TYPE_OPTIONS.find(
    (r) => r.value === reportType
  );

  const appliesToDisplay =
    targetType === "ROLE"
      ? targetName || targetId || "Selected Role"
      : selectedUserItem?.displayLabel ||
        (targetCode ? `${targetCode} — ${targetName} — ${targetId}` : targetId || "Selected User");

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs animate-in fade-in duration-200">
      <div
        className="bg-white border border-slate-200 rounded-2xl shadow-2xl w-full max-w-xl overflow-hidden flex flex-col max-h-[92vh] text-slate-900"
        role="dialog"
        aria-modal="true"
        aria-labelledby="permission-dialog-title"
      >
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-100 bg-white">
          <div className="flex items-center gap-3">
            <div className="p-2 rounded-xl bg-blue-50 text-[#0066CC] border border-blue-100">
              <Printer className="h-5 w-5" weight="bold" />
            </div>
            <div>
              <h2
                id="permission-dialog-title"
                className="text-sm font-bold text-slate-900"
              >
                {initialPermission ? "Edit Print Policy" : "Configure Print Policy"}
              </h2>
              <p className="text-[11px] text-slate-500 mt-0.5">
                Aurobindo GxP Controlled Document Print Access Control
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={isSubmitting}
            className="p-1 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition"
            aria-label="Close dialog"
          >
            <X className="h-4 w-4" weight="bold" />
          </button>
        </div>

        {/* Form Body */}
        <form
          onSubmit={handleSubmit}
          className="p-6 space-y-4 overflow-y-auto flex-1 text-xs"
        >
          {errorMessage && (
            <div className="p-3 bg-rose-50 border border-rose-200 rounded-xl text-rose-800 flex items-start gap-2 text-xs">
              <WarningCircle className="h-4 w-4 text-rose-600 flex-shrink-0 mt-0.5" />
              <div className="flex-1 font-medium">{errorMessage}</div>
            </div>
          )}

          {/* Info Banner */}
          <div className="p-2.5 bg-[#EBF5FC] border border-[#D5E8F8] rounded-xl text-[#00529B] text-xs flex items-center gap-2 font-medium">
            <Info className="h-4 w-4 shrink-0 text-[#0066CC]" weight="fill" />
            <span>User overrides take precedence over role policy.</span>
          </div>

          {/* Target Type 2-Card Selector */}
          <div className="space-y-1.5">
            <label className="block text-xs font-bold text-slate-800">
              Target Type <span className="text-rose-500">*</span>
            </label>
            <div className="grid grid-cols-2 gap-3">
              {/* Role Policy Card */}
              <button
                type="button"
                disabled={!!initialPermission || isSubmitting}
                onClick={() => handleTargetTypeChange("ROLE")}
                className={`p-3 rounded-xl border text-left transition flex flex-col justify-between ${
                  targetType === "ROLE"
                    ? "bg-[#F0F7FF] border-[#0066CC] ring-1 ring-[#0066CC] text-slate-900"
                    : "bg-white border-slate-200 text-slate-600 hover:border-slate-300"
                }`}
              >
                <div className="flex items-center gap-2">
                  <UsersThree
                    className={`h-4 w-4 ${
                      targetType === "ROLE" ? "text-[#0066CC]" : "text-slate-400"
                    }`}
                    weight={targetType === "ROLE" ? "bold" : "regular"}
                  />
                  <span
                    className={`font-bold text-xs ${
                      targetType === "ROLE" ? "text-[#0066CC]" : "text-slate-700"
                    }`}
                  >
                    Role Policy
                  </span>
                </div>
                <p className="text-[11px] text-slate-500 mt-1 leading-snug">
                  Define print permissions for a role (applies to all users in the role).
                </p>
              </button>

              {/* User Override Card */}
              <button
                type="button"
                disabled={!!initialPermission || isSubmitting}
                onClick={() => handleTargetTypeChange("USER")}
                className={`p-3 rounded-xl border text-left transition flex flex-col justify-between ${
                  targetType === "USER"
                    ? "bg-[#F0F7FF] border-[#0066CC] ring-1 ring-[#0066CC] text-slate-900"
                    : "bg-white border-slate-200 text-slate-600 hover:border-slate-300"
                }`}
              >
                <div className="flex items-center gap-2">
                  <User
                    className={`h-4 w-4 ${
                      targetType === "USER" ? "text-[#0066CC]" : "text-slate-400"
                    }`}
                    weight={targetType === "USER" ? "bold" : "regular"}
                  />
                  <span
                    className={`font-bold text-xs ${
                      targetType === "USER" ? "text-[#0066CC]" : "text-slate-700"
                    }`}
                  >
                    User Override
                  </span>
                </div>
                <p className="text-[11px] text-slate-500 mt-1 leading-snug">
                  Define print permissions for a specific user (overrides the role policy).
                </p>
              </button>
            </div>
          </div>

          {/* Target Selection: Role Select or Searchable User Combobox */}
          {targetType === "ROLE" ? (
            <div className="space-y-1.5">
              <label className="block text-xs font-bold text-slate-800">
                Select Role <span className="text-rose-500">*</span>
              </label>
              {initialPermission ? (
                <div className="p-2.5 bg-slate-50 border border-slate-200 rounded-xl font-medium text-slate-800">
                  {targetName || targetId} {targetCode ? `(${targetCode})` : ""}
                </div>
              ) : (
                <div className="relative">
                  <select
                    value={targetId}
                    onChange={handleRoleChange}
                    disabled={isSubmitting}
                    className="w-full appearance-none px-3 py-2.5 text-xs font-medium border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-[#0066CC] bg-white pr-8 text-slate-800"
                    required
                  >
                    <option value="">-- Select Role --</option>
                    {rolesList.map((item) => (
                      <option key={item.id} value={item.id}>
                        {item.name} {item.code ? `(${item.code})` : ""}
                      </option>
                    ))}
                  </select>
                  <div className="pointer-events-none absolute inset-y-0 right-0 flex items-center px-3 text-slate-400">
                    <svg className="h-4 w-4 fill-current" viewBox="0 0 20 20">
                      <path
                        fillRule="evenodd"
                        d="M5.293 7.293a1 1 0 011.414 0L10 10.586l3.293-3.293a1 1 0 111.414 1.414l-4 4a1 1 0 01-1.414 0l-4-4a1 1 0 010-1.414z"
                        clipRule="evenodd"
                      />
                    </svg>
                  </div>
                </div>
              )}
            </div>
          ) : (
            /* Searchable User Combobox (Requirement 2, 3, 4) */
            <div className="space-y-1.5" ref={userSearchRef}>
              <label className="block text-xs font-bold text-slate-800">
                Select User Account <span className="text-rose-500">*</span>
              </label>

              {initialPermission ? (
                <div className="p-2.5 bg-slate-50 border border-slate-200 rounded-xl font-medium text-slate-800 flex items-center justify-between">
                  <div>
                    <span className="font-bold text-slate-900">
                      {targetCode || targetId}
                    </span>
                    <span className="text-slate-500 text-[11px] ml-2">
                      — {targetName} — {targetId}
                    </span>
                  </div>
                  <span className="text-[10px] px-2 py-0.5 rounded bg-blue-50 text-blue-700 font-semibold border border-blue-200">
                    ID: {targetId}
                  </span>
                </div>
              ) : (
                <div className="relative">
                  {/* Selected User Display / Search Box */}
                  <div className="relative flex items-center">
                    <input
                      type="text"
                      value={userSearchQuery}
                      onChange={(e) => {
                        setUserSearchQuery(e.target.value);
                        setIsUserDropdownOpen(true);
                      }}
                      onFocus={() => setIsUserDropdownOpen(true)}
                      placeholder={
                        targetId
                          ? `${appliesToDisplay} (Type to change...)`
                          : "Search by User ID, username, name, or role..."
                      }
                      disabled={isSubmitting}
                      className="w-full pl-9 pr-8 py-2.5 text-xs font-medium border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-[#0066CC] bg-white text-slate-900 placeholder:text-slate-400"
                    />
                    <MagnifyingGlass className="h-4 w-4 text-slate-400 absolute left-3 pointer-events-none" />
                    {userSearchQuery && (
                      <button
                        type="button"
                        onClick={() => {
                          setUserSearchQuery("");
                          fetchUsers("");
                        }}
                        className="absolute right-2.5 text-slate-400 hover:text-slate-600 p-0.5"
                      >
                        <X className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>

                  {/* Dropdown Results List */}
                  {isUserDropdownOpen && (
                    <div className="absolute z-30 left-0 right-0 mt-1 max-h-60 overflow-y-auto bg-white border border-slate-200 rounded-xl shadow-xl divide-y divide-slate-100 animate-in fade-in-50 duration-150">
                      {isLoadingUsers ? (
                        <div className="p-3 text-center text-slate-400 text-xs flex items-center justify-center gap-2">
                          <ArrowCounterClockwise className="h-4 w-4 animate-spin text-[#0066CC]" />
                          <span>Searching users...</span>
                        </div>
                      ) : userSearchResults.length === 0 ? (
                        <div className="p-3 text-center text-slate-400 text-xs">
                          No users matching &quot;{userSearchQuery}&quot; found.
                        </div>
                      ) : (
                        userSearchResults.map((user) => {
                          const isSelected = targetId === user.userId;
                          return (
                            <button
                              key={user.userId}
                              type="button"
                              onClick={() => handleSelectUser(user)}
                              className={`w-full p-2.5 text-left hover:bg-blue-50/70 transition flex items-center justify-between gap-2 text-xs ${
                                isSelected ? "bg-blue-50 font-semibold" : ""
                              }`}
                            >
                              <div className="flex-1 truncate">
                                {/* Format: production_operator_1 — [Actual Full Name] — PRODUCTION_OPERATOR */}
                                <div className="font-semibold text-slate-900 flex items-center gap-1.5 truncate">
                                  <span className="text-[#0066CC] font-mono">
                                    {user.username}
                                  </span>
                                  <span className="text-slate-300">—</span>
                                  <span className="text-slate-800">
                                    {user.fullName}
                                  </span>
                                  <span className="text-slate-300">—</span>
                                  <span className="text-slate-500 font-mono text-[10px]">
                                    {user.assignedRoleCodes.join(", ") || "NO_ROLE"}
                                  </span>
                                </div>
                                <div className="text-[10px] text-slate-400 font-mono mt-0.5">
                                  ID: {user.userId} &bull; {user.email || "No email"}
                                </div>
                              </div>

                              <div className="flex items-center gap-1.5 shrink-0">
                                <span
                                  className={`px-1.5 py-0.5 rounded text-[9px] font-bold ${
                                    user.accountStatus === "ACTIVE"
                                      ? "bg-emerald-50 text-emerald-700 border border-emerald-200"
                                      : "bg-rose-50 text-rose-700 border border-rose-200"
                                  }`}
                                >
                                  {user.accountStatus}
                                </span>
                                {isSelected && (
                                  <CheckCircle
                                    className="h-4 w-4 text-[#0066CC]"
                                    weight="fill"
                                  />
                                )}
                              </div>
                            </button>
                          );
                        })
                      )}
                    </div>
                  )}
                </div>
              )}
            </div>
          )}

          {/* Once a user is selected: Rich Context Panel (Requirement 5) */}
          {targetType === "USER" && targetId && (
            <div className="p-3.5 bg-slate-50 border border-slate-200 rounded-xl space-y-2.5">
              <div className="flex items-center justify-between border-b border-slate-200/80 pb-2">
                <div className="flex items-center gap-2 text-xs">
                  <User className="h-4 w-4 text-[#0066CC]" weight="bold" />
                  <span className="font-bold text-slate-900">
                    Selected User Details & Scope Context
                  </span>
                </div>
                {isLoadingUserAccess && (
                  <span className="text-[10px] text-slate-400 italic flex items-center gap-1">
                    <ArrowCounterClockwise className="h-3 w-3 animate-spin" />
                    Calculating...
                  </span>
                )}
              </div>

              {/* User Identity & Assigned Roles */}
              <div className="grid grid-cols-2 gap-2 text-[11px]">
                <div>
                  <span className="text-slate-400 block text-[10px] uppercase font-bold">
                    User ID & Username
                  </span>
                  <span className="font-mono font-bold text-slate-800">
                    {targetId}
                  </span>
                  <span className="text-slate-500 font-mono ml-1.5 text-[10px]">
                    ({userEffective?.username || targetCode || targetId.toLowerCase()})
                  </span>
                </div>

                <div>
                  <span className="text-slate-400 block text-[10px] uppercase font-bold">
                    Full Name
                  </span>
                  <span className="font-semibold text-slate-800">
                    {userEffective?.fullName || targetName || targetId}
                  </span>
                  {userEffective?.department && (
                    <span className="text-slate-400 text-[10px] ml-1">
                      &bull; {userEffective.department}
                    </span>
                  )}
                </div>
              </div>

              {/* Roles & Module Access */}
              <div className="grid grid-cols-2 gap-2 text-[11px] pt-1 border-t border-slate-100">
                <div>
                  <span className="text-slate-400 block text-[10px] uppercase font-bold">
                    MDM Role Assignment
                  </span>
                  <div className="flex flex-wrap gap-1 mt-0.5">
                    {userEffective?.assignedRoles &&
                    userEffective.assignedRoles.length > 0 ? (
                      userEffective.assignedRoles.map((roleName) => (
                        <span
                          key={roleName}
                          className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-semibold bg-blue-50 text-blue-700 border border-blue-200"
                        >
                          <ShieldCheck className="h-3 w-3" />
                          <span>{roleName}</span>
                        </span>
                      ))
                    ) : (
                      <span className="text-slate-400 italic text-[10px]">
                        No role assigned
                      </span>
                    )}
                  </div>
                </div>

                <div>
                  <span className="text-slate-400 block text-[10px] uppercase font-bold">
                    Authorized Module Access
                  </span>
                  <span className="text-slate-700 font-medium text-[11px] mt-0.5 block">
                    {userEffective?.authorizedModules?.join(", ") ||
                      "L2 Integration (Manufacturing Operations)"}
                  </span>
                </div>
              </div>

              {/* Policy Traceability: Role Baseline vs User Overrides */}
              <div className="p-2 bg-white border border-slate-200 rounded-lg text-[10px] space-y-1">
                <div className="flex items-center justify-between text-slate-600">
                  <span className="font-bold">Role Baseline Access:</span>
                  <span className="font-mono text-emerald-700 font-semibold">
                    {userEffective?.roleBaselineActions &&
                    userEffective.roleBaselineActions.length > 0
                      ? userEffective.roleBaselineActions.join(", ")
                      : "None (Default Deny)"}
                  </span>
                </div>
                <div className="flex items-center justify-between text-slate-600">
                  <span className="font-bold">Existing User Overrides:</span>
                  <span className="font-mono text-slate-600">
                    {userEffective?.userOverrideAllowedActions?.length ||
                    userEffective?.userOverrideDeniedActions?.length ? (
                      <>
                        {userEffective.userOverrideAllowedActions?.length ? (
                          <span className="text-emerald-700 font-semibold mr-1.5">
                            ALLOW: {userEffective.userOverrideAllowedActions.join(", ")}
                          </span>
                        ) : null}
                        {userEffective.userOverrideDeniedActions?.length ? (
                          <span className="text-rose-700 font-semibold">
                            DENY: {userEffective.userOverrideDeniedActions.join(", ")}
                          </span>
                        ) : null}
                      </>
                    ) : (
                      <span className="text-slate-400 italic">
                        No overrides (inherits role policy)
                      </span>
                    )}
                  </span>
                </div>
              </div>
            </div>
          )}

          {/* Module Scope & Report Type (2-col grid) */}
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <label className="block text-xs font-bold text-slate-800">
                Module Scope <span className="text-rose-500">*</span>
              </label>
              <div className="relative">
                <select
                  value={module}
                  onChange={(e) => setModule(e.target.value)}
                  disabled={isSubmitting || !!initialPermission}
                  className="w-full appearance-none px-3 py-2.5 text-xs font-medium border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-[#0066CC] bg-white pr-8 text-slate-800 disabled:bg-slate-100"
                >
                  {MODULE_OPTIONS.map((m) => (
                    <option key={m.value} value={m.value}>
                      {m.label}
                    </option>
                  ))}
                </select>
                <div className="pointer-events-none absolute inset-y-0 right-0 flex items-center px-3 text-slate-400">
                  <svg className="h-4 w-4 fill-current" viewBox="0 0 20 20">
                    <path
                      fillRule="evenodd"
                      d="M5.293 7.293a1 1 0 011.414 0L10 10.586l3.293-3.293a1 1 0 111.414 1.414l-4 4a1 1 0 01-1.414 0l-4-4a1 1 0 010-1.414z"
                      clipRule="evenodd"
                    />
                  </svg>
                </div>
              </div>
            </div>

            <div className="space-y-1.5">
              <label className="block text-xs font-bold text-slate-800">
                Report Type <span className="text-rose-500">*</span>
              </label>
              <div className="relative">
                <select
                  value={reportType}
                  onChange={(e) => setReportType(e.target.value)}
                  disabled={isSubmitting || !!initialPermission}
                  className="w-full appearance-none px-3 py-2.5 text-xs font-medium border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-[#0066CC] bg-white pr-8 text-slate-800 disabled:bg-slate-100"
                >
                  {REPORT_TYPE_OPTIONS.map((r) => (
                    <option key={r.value} value={r.value}>
                      {r.label}
                    </option>
                  ))}
                </select>
                <div className="pointer-events-none absolute inset-y-0 right-0 flex items-center px-3 text-slate-400">
                  <svg className="h-4 w-4 fill-current" viewBox="0 0 20 20">
                    <path
                      fillRule="evenodd"
                      d="M5.293 7.293a1 1 0 011.414 0L10 10.586l3.293-3.293a1 1 0 111.414 1.414l-4 4a1 1 0 01-1.414 0l-4-4a1 1 0 010-1.414z"
                      clipRule="evenodd"
                    />
                  </svg>
                </div>
              </div>
            </div>
          </div>

          {/* Applies To Summary Banner */}
          <div className="p-2.5 bg-[#EBF5FC] border border-[#D5E8F8] rounded-xl text-[#00529B] text-xs flex items-center gap-2 font-medium">
            <Stack className="h-4 w-4 shrink-0 text-[#0066CC]" weight="bold" />
            <span className="font-bold">Applies To</span>
            <span className="text-slate-300">|</span>
            <span className="truncate max-w-xs">
              {targetType === "ROLE" ? "Role" : "User"}: {appliesToDisplay}
            </span>
            <span className="text-slate-300">|</span>
            <span>Module: {selectedModuleObj?.short || formatModuleName(module)}</span>
            <span className="text-slate-300">|</span>
            <span>Reports: {selectedReportObj?.short || reportType}</span>
          </div>

          {/* ACTION PERMISSIONS (3-State for User, 1-State Allow for Role) */}
          <div className="space-y-2 pt-1">
            <div className="flex items-center justify-between">
              <h3 className="text-[11px] font-bold text-slate-800 uppercase tracking-wider">
                Action Permissions
              </h3>
              {targetType === "USER" && (
                <span className="text-[10px] text-slate-400 italic">
                  Three States: Inherit &bull; Explicit Allow &bull; Explicit Deny
                </span>
              )}
            </div>

            <div className="divide-y divide-slate-100 border border-slate-200 rounded-xl overflow-hidden bg-white">
              {ACTIONS.map((action) => {
                const isExplicitAllow = allowedActions.has(action.key);
                const isExplicitDeny = deniedActions.has(action.key);
                const isInherit = !isExplicitAllow && !isExplicitDeny;

                const roleBaselineAllowed =
                  userEffective?.roleBaselineActions?.includes(action.key) ?? false;

                // Calculated Effective Result
                const effectiveResult = isExplicitDeny
                  ? false
                  : isExplicitAllow
                  ? true
                  : roleBaselineAllowed;

                return (
                  <div
                    key={action.key}
                    className="p-3 flex items-center justify-between gap-3 hover:bg-slate-50/50 transition"
                  >
                    <div className="flex-1 pr-2">
                      <div className="font-semibold text-slate-900 flex items-center gap-1.5 text-xs">
                        <span>{action.label}</span>
                        <span className="text-[10px] font-mono px-1 py-0.2 rounded bg-slate-100 text-slate-500 font-normal">
                          {action.key}
                        </span>

                        {/* Calculated Effective Result Badge */}
                        {targetType === "USER" && (
                          <span
                            className={`text-[10px] px-2 py-0.5 rounded-full font-bold inline-flex items-center gap-1 ${
                              effectiveResult
                                ? "bg-emerald-50 text-emerald-700 border border-emerald-200"
                                : "bg-rose-50 text-rose-700 border border-rose-200"
                            }`}
                          >
                            <span>Effective: {effectiveResult ? "ALLOWED" : "DENIED"}</span>
                            <span className="font-normal text-[9px] opacity-75">
                              (
                              {isExplicitAllow
                                ? "User Grant"
                                : isExplicitDeny
                                ? "User Deny"
                                : roleBaselineAllowed
                                ? "Role Baseline"
                                : "Default Deny"}
                              )
                            </span>
                          </span>
                        )}
                      </div>
                      <p className="text-[11px] text-slate-500 mt-0.5 leading-snug">
                        {action.desc}
                      </p>
                    </div>

                    {/* Action Controls */}
                    <div className="flex items-center gap-1.5 shrink-0">
                      {targetType === "ROLE" ? (
                        /* Role Policy: Single Allow Toggle (Matching Screenshot) */
                        <button
                          type="button"
                          onClick={() => toggleRoleAction(action.key)}
                          className={`inline-flex items-center gap-1.5 px-3.5 py-1 text-xs font-semibold rounded-full transition shadow-2xs ${
                            isExplicitAllow
                              ? "bg-[#059669] text-white"
                              : "bg-white border border-slate-300 text-slate-600 hover:border-slate-400"
                          }`}
                        >
                          <CheckCircle
                            className="h-3.5 w-3.5"
                            weight={isExplicitAllow ? "fill" : "regular"}
                          />
                          <span>Allow</span>
                        </button>
                      ) : (
                        /* User Override: 3-State Control (Inherit, Allow, Deny) */
                        <div className="inline-flex rounded-lg border border-slate-200 bg-slate-100 p-0.5 text-[11px] font-semibold">
                          {/* Inherit Button */}
                          <button
                            type="button"
                            onClick={() => setActionState(action.key, "INHERIT")}
                            className={`px-2.5 py-1 rounded-md transition ${
                              isInherit
                                ? "bg-white text-slate-800 shadow-2xs font-bold"
                                : "text-slate-500 hover:text-slate-800"
                            }`}
                            title="Inherit role baseline policy"
                          >
                            Inherit
                          </button>

                          {/* Explicit Allow Button */}
                          <button
                            type="button"
                            onClick={() => setActionState(action.key, "ALLOW")}
                            className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md transition ${
                              isExplicitAllow
                                ? "bg-[#059669] text-white shadow-2xs font-bold"
                                : "text-slate-600 hover:text-emerald-700"
                            }`}
                            title="Explicitly grant this action"
                          >
                            <CheckCircle
                              className="h-3 w-3"
                              weight={isExplicitAllow ? "fill" : "regular"}
                            />
                            <span>Allow</span>
                          </button>

                          {/* Explicit Deny Button */}
                          <button
                            type="button"
                            onClick={() => setActionState(action.key, "DENY")}
                            className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md transition ${
                              isExplicitDeny
                                ? "bg-rose-600 text-white shadow-2xs font-bold"
                                : "text-slate-600 hover:text-rose-700"
                            }`}
                            title="Explicitly revoke / deny this action (overrides role)"
                          >
                            <Prohibit
                              className="h-3 w-3"
                              weight={isExplicitDeny ? "fill" : "regular"}
                            />
                            <span>Deny</span>
                          </button>
                        </div>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Audit Justification / Remarks */}
          <div className="space-y-1.5">
            <label className="block text-xs font-bold text-slate-800">
              Audit Justification / Remarks <span className="text-rose-500">*</span>
            </label>
            <textarea
              rows={2}
              value={remarks}
              onChange={(e) => setRemarks(e.target.value)}
              placeholder="e.g. Authorized by QA Head for Batch Dossier physical signoff, change control #..."
              className="w-full px-3 py-2 text-xs border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-[#0066CC] placeholder:text-slate-400 text-slate-800"
              required
            />
          </div>

          {/* Dialog Footer Actions */}
          <div className="flex items-center justify-end gap-3 pt-3 border-t border-slate-100">
            <button
              type="button"
              onClick={onClose}
              disabled={isSubmitting}
              className="px-4 py-2 text-xs font-semibold text-slate-600 hover:text-slate-900 transition rounded-lg"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={isSubmitting}
              className="px-5 py-2 text-xs font-bold text-white bg-[#0052CC] hover:bg-[#0747A6] rounded-xl shadow-xs transition disabled:opacity-50"
            >
              {isSubmitting ? "Saving..." : "Save Print Policy"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
