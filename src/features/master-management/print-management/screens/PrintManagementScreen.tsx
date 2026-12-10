"use client";

import React, { useState, useEffect, useCallback } from "react";
import {
  Printer,
  ShieldCheck,
  User,
  UsersThree,
  Key,
  ClockCounterClockwise,
  Plus,
  ArrowsClockwise,
  WarningCircle,
  CheckCircle,
} from "@phosphor-icons/react";
import { useLoginContext } from "@/features/auth/hooks/useCurrentUser";
import { getRoles } from "../../role-management/api";
import { getUsers } from "../../user-management/api";
import {
  getAllPrintPermissions,
  getPrintDelegations,
  getPrintAuditLogs,
  getSearchablePrintUsers,
} from "../api/print-permissions.api";
import type {
  PrintPermission,
  PrintDelegation,
  PrintAuditLog,
} from "../api/types";
import RolePermissionsTab from "../components/RolePermissionsTab";
import UserPermissionsTab from "../components/UserPermissionsTab";
import EffectiveAccessTab from "../components/EffectiveAccessTab";
import DelegationsTab from "../components/DelegationsTab";
import PrintAuditLogsTab from "../components/PrintAuditLogsTab";
import EditPrintPermissionDialog from "../components/EditPrintPermissionDialog";
import DelegateAdminDialog from "../components/DelegateAdminDialog";

type ActiveTab =
  | "ROLES"
  | "USERS"
  | "EFFECTIVE"
  | "DELEGATIONS"
  | "AUDIT";

interface TargetOption {
  id: string;
  name: string;
  code?: string;
}

export default function PrintManagementScreen() {
  const loginContext = useLoginContext();
  const [activeTab, setActiveTab] = useState<ActiveTab>("ROLES");

  const [permissions, setPermissions] = useState<PrintPermission[]>([]);
  const [delegations, setDelegations] = useState<PrintDelegation[]>([]);
  const [auditLogs, setAuditLogs] = useState<PrintAuditLog[]>([]);

  const [rolesList, setRolesList] = useState<TargetOption[]>([]);
  const [usersList, setUsersList] = useState<TargetOption[]>([]);

  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Dialog states
  const [isEditModalOpen, setIsEditModalOpen] = useState(false);
  const [editMode, setEditMode] = useState<"ROLE" | "USER">("ROLE");
  const [selectedPermission, setSelectedPermission] =
    useState<PrintPermission | null>(null);

  const [isDelegateModalOpen, setIsDelegateModalOpen] = useState(false);

  // Check if current user is Super Admin
  const isSuperAdmin =
    String(loginContext?.user?.userId || "").toUpperCase() === "SUPER_ADMIN" ||
    (loginContext?.roles || []).some((r: any) =>
      ["SUPER_ADMIN", "PLATFORM_SUPER_ADMIN"].includes(
        String(r?.roleCode || "").toUpperCase()
      )
    );

  const loadData = useCallback(async () => {
    setIsLoading(true);
    setError(null);
    try {
      const [perms, dels, audits] = await Promise.all([
        getAllPrintPermissions(),
        getPrintDelegations(),
        getPrintAuditLogs(100),
      ]);
      setPermissions(perms || []);
      setDelegations(dels || []);
      setAuditLogs(audits || []);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Failed to load print management data."
      );
    } finally {
      setIsLoading(false);
    }
  }, []);

  const loadLookups = useCallback(async () => {
    try {
      const [rolesData, printUsersData] = await Promise.allSettled([
        getRoles(true),
        getSearchablePrintUsers("", 0, 100),
      ]);

      if (rolesData.status === "fulfilled" && rolesData.value) {
        const mapped = rolesData.value.map((r) => ({
          id: r.roleId,
          name: r.name || r.roleName || r.roleCode || r.roleId,
          code: r.roleCode || undefined,
        }));
        setRolesList(mapped);
      } else {
        // Fallback default Aurobindo roles
        setRolesList([
          { id: "ROLE-0001", name: "Platform Super Administrator", code: "SUPER_ADMIN" },
          { id: "ROLE-0002", name: "IT Administrator", code: "IT_ADMIN" },
          { id: "ROLE-0003", name: "Final Reviewer", code: "FINAL_REVIEWER" },
          { id: "ROLE-0004", name: "Production Reviewer", code: "PRODUCTION_REVIEWER" },
          { id: "ROLE-0005", name: "Shift Supervisor", code: "SHIFT_SUPERVISOR" },
          { id: "ROLE-0006", name: "Production Operator", code: "PRODUCTION_OPERATOR" },
          { id: "ROLE-0007", name: "Document Controller", code: "DOCUMENT_CONTROLLER" },
        ]);
      }

      if (printUsersData.status === "fulfilled" && printUsersData.value?.length > 0) {
        const mapped = printUsersData.value.map((u) => ({
          id: u.userId,
          name: u.displayLabel || `${u.username} — ${u.fullName} — ${u.assignedRoleCodes.join(", ") || "NO_ROLE"}`,
          code: u.username,
        }));
        setUsersList(mapped);
      } else {
        // Fallback to standard user management lookup
        try {
          const fallbackUsers = await getUsers({ page: 0, size: 200 });
          if (fallbackUsers?.content) {
            const mapped = fallbackUsers.content.map((u) => ({
              id: u.userId,
              name:
                [u.firstName, u.lastName].filter(Boolean).join(" ") ||
                u.username ||
                u.userId,
              code: u.username || undefined,
            }));
            setUsersList(mapped);
          }
        } catch {
          // Default Aurobindo users
          setUsersList([
            { id: "PRODUCTION_OPERATOR_1", name: "production_operator_1 — Production Operator 1 — PRODUCTION_OPERATOR", code: "production_operator_1" },
            { id: "FINAL_REVIEWER_1", name: "final_reviewer_1 — Final Reviewer 1 — FINAL_REVIEWER", code: "final_reviewer_1" },
            { id: "PRODUCTION_REVIEWER_1", name: "production_reviewer_1 — Production Reviewer 1 — PRODUCTION_REVIEWER", code: "production_reviewer_1" },
            { id: "SUPER_ADMIN", name: "super_admin — System Administrator — SUPER_ADMIN", code: "super_admin" },
          ]);
        }
      }
    } catch {
      // Ignored - fallbacks preserved
    }
  }, []);

  useEffect(() => {
    loadData();
    loadLookups();
  }, [loadData, loadLookups]);

  const handleOpenEdit = (mode: "ROLE" | "USER", perm?: PrintPermission) => {
    setEditMode(mode);
    setSelectedPermission(perm || null);
    setIsEditModalOpen(true);
  };

  const rolePoliciesCount = permissions.filter(
    (p) => p.targetType === "ROLE"
  ).length;
  const userOverridesCount = permissions.filter(
    (p) => p.targetType === "USER"
  ).length;
  const activeDelegationsCount = delegations.filter((d) => d.isActive).length;
  const auditLogsCount = auditLogs.length;

  return (
    <div className="space-y-6 p-6">
      {/* Header Banner */}
      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 pb-4 border-b border-slate-200">
        <div>
          <div className="flex items-center gap-2.5">
            <div className="p-2.5 rounded-xl bg-primary/10 text-primary border border-primary/20">
              <Printer className="h-6 w-6" weight="bold" />
            </div>
            <div>
              <h1 className="text-xl font-bold text-slate-900 tracking-tight">
                Print Management
              </h1>
              <p className="text-xs text-slate-500 mt-0.5">
                Centralized Role-Based & Controlled Print Authorization &bull; Aurobindo Client MDM
              </p>
            </div>
          </div>
        </div>

        <div className="flex items-center gap-2 self-stretch sm:self-auto">
          <button
            type="button"
            onClick={loadData}
            disabled={isLoading}
            className="p-2 border border-slate-300 rounded-xl hover:bg-slate-50 text-slate-600 transition shadow-2xs"
            title="Refresh All"
          >
            <ArrowsClockwise className={`h-4 w-4 ${isLoading ? "animate-spin" : ""}`} />
          </button>

          {isSuperAdmin && (
            <button
              type="button"
              onClick={() => setIsDelegateModalOpen(true)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-bold text-amber-800 bg-amber-50 hover:bg-amber-100 border border-amber-200 rounded-xl shadow-2xs transition"
            >
              <ShieldCheck className="h-4 w-4 text-amber-600" />
              <span>Delegate Admin</span>
            </button>
          )}

          <button
            type="button"
            onClick={() => handleOpenEdit("ROLE")}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-bold text-white bg-primary hover:bg-primary-dark rounded-xl shadow-xs transition"
          >
            <Plus className="h-4 w-4" weight="bold" />
            <span>New Print Policy</span>
          </button>
        </div>
      </div>

      {error && (
        <div className="p-4 bg-rose-50 border border-rose-200 rounded-2xl text-rose-800 text-xs flex items-center justify-between">
          <div className="flex items-center gap-2">
            <WarningCircle className="h-4 w-4 shrink-0 text-rose-600" />
            <span>{error}</span>
          </div>
          <button
            type="button"
            onClick={loadData}
            className="font-bold underline hover:text-rose-900"
          >
            Retry
          </button>
        </div>
      )}

      {/* Metric Cards */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        <div className="p-4 rounded-2xl border border-slate-200 bg-white shadow-xs">
          <div className="flex items-center justify-between text-slate-500 text-xs">
            <span className="font-medium">Role Policies</span>
            <UsersThree className="h-4 w-4 text-primary" />
          </div>
          <div className="mt-2 flex items-baseline gap-2">
            <span className="text-2xl font-bold font-mono text-slate-900">
              {rolePoliciesCount}
            </span>
            <span className="text-[11px] text-slate-400">rules active</span>
          </div>
        </div>

        <div className="p-4 rounded-2xl border border-slate-200 bg-white shadow-xs">
          <div className="flex items-center justify-between text-slate-500 text-xs">
            <span className="font-medium">User Overrides</span>
            <User className="h-4 w-4 text-indigo-600" />
          </div>
          <div className="mt-2 flex items-baseline gap-2">
            <span className="text-2xl font-bold font-mono text-slate-900">
              {userOverridesCount}
            </span>
            <span className="text-[11px] text-slate-400">explicit rules</span>
          </div>
        </div>

        <div className="p-4 rounded-2xl border border-slate-200 bg-white shadow-xs">
          <div className="flex items-center justify-between text-slate-500 text-xs">
            <span className="font-medium">Admin Delegations</span>
            <ShieldCheck className="h-4 w-4 text-amber-600" />
          </div>
          <div className="mt-2 flex items-baseline gap-2">
            <span className="text-2xl font-bold font-mono text-slate-900">
              {activeDelegationsCount}
            </span>
            <span className="text-[11px] text-slate-400">delegated scopes</span>
          </div>
        </div>

        <div className="p-4 rounded-2xl border border-slate-200 bg-white shadow-xs">
          <div className="flex items-center justify-between text-slate-500 text-xs">
            <span className="font-medium">Print Audits</span>
            <ClockCounterClockwise className="h-4 w-4 text-emerald-600" />
          </div>
          <div className="mt-2 flex items-baseline gap-2">
            <span className="text-2xl font-bold font-mono text-slate-900">
              {auditLogsCount}
            </span>
            <span className="text-[11px] text-slate-400">audit events</span>
          </div>
        </div>
      </div>

      {/* Tabs Navigation */}
      <div className="border-b border-slate-200">
        <nav className="flex space-x-2 -mb-px">
          {[
            {
              id: "ROLES",
              label: "Role Policies",
              icon: UsersThree,
              count: rolePoliciesCount,
            },
            {
              id: "USERS",
              label: "User Overrides",
              icon: User,
              count: userOverridesCount,
            },
            {
              id: "EFFECTIVE",
              label: "Effective Access Inspector",
              icon: Key,
            },
            {
              id: "DELEGATIONS",
              label: "Admin Delegations",
              icon: ShieldCheck,
              count: activeDelegationsCount,
            },
            {
              id: "AUDIT",
              label: "Print Audit Trail",
              icon: ClockCounterClockwise,
              count: auditLogsCount,
            },
          ].map((tab) => {
            const Icon = tab.icon;
            const isActive = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id as ActiveTab)}
                className={`flex items-center gap-2 py-3 px-4 border-b-2 font-semibold text-xs transition select-none ${
                  isActive
                    ? "border-primary text-primary"
                    : "border-transparent text-slate-500 hover:text-slate-800 hover:border-slate-300"
                }`}
              >
                <Icon className="h-4 w-4" weight={isActive ? "bold" : "regular"} />
                <span>{tab.label}</span>
                {tab.count !== undefined && (
                  <span
                    className={`ml-1 px-1.5 py-0.5 rounded-full text-[10px] font-mono font-bold ${
                      isActive
                        ? "bg-primary/10 text-primary"
                        : "bg-slate-100 text-slate-600"
                    }`}
                  >
                    {tab.count}
                  </span>
                )}
              </button>
            );
          })}
        </nav>
      </div>

      {/* Tab Panels */}
      <div>
        {activeTab === "ROLES" && (
          <RolePermissionsTab
            permissions={permissions}
            rolesList={rolesList}
            isLoading={isLoading}
            onRefresh={loadData}
            onOpenEdit={(perm) => handleOpenEdit("ROLE", perm)}
          />
        )}

        {activeTab === "USERS" && (
          <UserPermissionsTab
            permissions={permissions}
            usersList={usersList}
            isLoading={isLoading}
            onRefresh={loadData}
            onOpenEdit={(perm) => handleOpenEdit("USER", perm)}
          />
        )}

        {activeTab === "EFFECTIVE" && (
          <EffectiveAccessTab
            usersList={usersList}
            onOpenOverride={(userId) => {
              const existingOverride = permissions.find(
                (p) => p.targetType === "USER" && p.targetId === userId
              );
              handleOpenEdit("USER", existingOverride);
            }}
          />
        )}

        {activeTab === "DELEGATIONS" && (
          <DelegationsTab
            delegations={delegations}
            rolesList={rolesList}
            usersList={usersList}
            isLoading={isLoading}
            onRefresh={loadData}
            onOpenDelegate={() => setIsDelegateModalOpen(true)}
            isSuperAdmin={isSuperAdmin}
          />
        )}

        {activeTab === "AUDIT" && (
          <PrintAuditLogsTab
            auditLogs={auditLogs}
            isLoading={isLoading}
            onRefresh={loadData}
          />
        )}
      </div>

      {/* Edit Permission Modal */}
      <EditPrintPermissionDialog
        isOpen={isEditModalOpen}
        onClose={() => {
          setIsEditModalOpen(false);
          setSelectedPermission(null);
        }}
        onSuccess={loadData}
        mode={editMode}
        initialPermission={selectedPermission}
        rolesList={rolesList}
        usersList={usersList}
      />

      {/* Delegate Authority Modal */}
      <DelegateAdminDialog
        isOpen={isDelegateModalOpen}
        onClose={() => setIsDelegateModalOpen(false)}
        onSuccess={loadData}
        rolesList={rolesList}
        usersList={usersList}
      />
    </div>
  );
}

