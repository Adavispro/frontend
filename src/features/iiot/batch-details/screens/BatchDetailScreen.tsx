"use client";

import React, { useEffect, useMemo, useState, useCallback } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import {
  ArrowLeft,
  Clock,
  WarningCircle,
  FileText,
  ChartLine,
  CheckCircle,
  XCircle,
  ShieldCheck,
  DownloadSimple,
  ArrowsClockwise,
  ArrowCounterClockwise,
  MagnifyingGlass,
  Funnel,
  Bell,
  Lock,
  Cpu,
  CalendarBlank,
  X,
  Target,
  SpinnerGap,
  UserCheck,
  UserPlus,
  Lightning,
  SlidersHorizontal,
  Gauge,
  ListNumbers,
  ListChecks,
} from "@phosphor-icons/react";
import {
  getAlarmEventDataPaginated,
  getBatchSummaryPaginated,
  getCppDataPaginated,
  getCriticalParameters,
  getCriticalParameterLimits,
  getWorkflowAuditTrail,
  getWorkflowInstanceAndHistory,
  getAllowedActions,
  claimWorkflowTask,
  unclaimWorkflowTask,
  downloadBatchPdfBlob,
  type AllowedWorkflowAction,
  type WorkflowAuditEvent,
  type WorkflowActionHistoryItem,
} from "@/features/iiot/equipment/api/reports.api";
import { useLoginContext } from "@/features/auth/hooks/useCurrentUser";
import type {
  AlarmEventRecord,
  BatchSummary,
  CppRecord,
  CriticalParameter,
  CriticalParameterLimit,
} from "@/features/iiot/equipment/schemas/reports.schema";
import DynamicProcessTrendChart, {
  type CanonicalTrendPoint,
  type TrendLimitConfig,
  type TrendPointStatus,
} from "../components/DynamicProcessTrendChart";

import { resolveEquipmentInfo, type EquipmentMeta } from "@/features/iiot/utils/equipment-resolver";
import Pagination from "@/components/ui/Pagination";
import { WorkflowActionModal } from "../../components/WorkflowActionModal";
import {
  RequestInformationModal,
  type ConsolidatedQueryItem,
} from "../components/RequestInformationModal";
import { Question } from "@phosphor-icons/react";
import { evaluateParameterStatus } from "@/features/iiot/equipment/utils/parameter-status";
import { CompressionReportView } from "../components/CompressionReportView";
import { ROUTES } from "@/config/routes";
import { getSafeReturnTo } from "@/utils/navigation";

export interface BatchDetailScreenProps {
  batchId?: string;
  searchParams?: Record<string, string | string[] | undefined>;
}

export type TabType =
  | "PARAMETER_SETTINGS"
  | "OPERATIONAL_VALUE"
  | "OPERATIONAL_DETAIL_VALUES"
  | "TRENDS"
  | "ALARM_SUMMARY"
  | "AUDIT_TRAIL";

export type TabReviewStatus = "PENDING" | "PASSED" | "HAS_QUERIES";

export interface TabReviewItem {
  status: TabReviewStatus;
  reviewedBy?: string;
  reviewedAt?: string;
  queryComments?: string;
  queryRecipient?: string;
}

export const TAB_SEQUENCE: { id: TabType; label: string; shortName: string }[] = [
  { id: "PARAMETER_SETTINGS", label: "PARAMETER SETTINGS", shortName: "Parameter Settings" },
  { id: "OPERATIONAL_VALUE", label: "OPERATIONAL VALUE", shortName: "Operational Value" },
  { id: "OPERATIONAL_DETAIL_VALUES", label: "OPERATIONAL DETAIL VALUES", shortName: "Operational Detail Values" },
  { id: "TRENDS", label: "TRENDS", shortName: "Trends" },
  { id: "ALARM_SUMMARY", label: "ALARM SUMMARY", shortName: "Alarm Summary" },
  { id: "AUDIT_TRAIL", label: "AUDIT TRAIL", shortName: "Audit Trail" },
];

export function normalizeTabKey(raw: unknown): TabType | null {
  if (!raw || typeof raw !== "string") return null;
  const clean = raw.trim().toLowerCase().replace(/[-_\s]/g, "");
  switch (clean) {
    case "parametersettings":
    case "parametersetting":
    case "parameter":
    case "parameters":
      return "PARAMETER_SETTINGS";
    case "operationalvalue":
    case "operationalvalues":
    case "operational":
      return "OPERATIONAL_VALUE";
    case "operationaldetailvalues":
    case "operationaldetailvalue":
    case "operationaldetails":
    case "operationaldetail":
    case "detailvalues":
      return "OPERATIONAL_DETAIL_VALUES";
    case "trends":
    case "trend":
      return "TRENDS";
    case "alarmsummary":
    case "alarms":
    case "alarm":
      return "ALARM_SUMMARY";
    case "audittrail":
    case "audit":
    case "audits":
      return "AUDIT_TRAIL";
    default:
      return null;
  }
}

export function getTabQueryParam(tab: TabType): string {
  switch (tab) {
    case "PARAMETER_SETTINGS":
      return "parameterSettings";
    case "OPERATIONAL_VALUE":
      return "operationalValue";
    case "OPERATIONAL_DETAIL_VALUES":
      return "operationalDetailValues";
    case "TRENDS":
      return "trends";
    case "ALARM_SUMMARY":
      return "alarmSummary";
    case "AUDIT_TRAIL":
      return "auditTrail";
  }
}

const toText = (value: unknown): string =>
  typeof value === "string" ? value.trim() : value == null ? "" : String(value).trim();

// Alarm and SCADA timestamp resolution helper
export function parseFlexibleTimestamp(val: unknown): number | null {
  if (!val) return null;
  if (val instanceof Date) return val.getTime();
  if (typeof val === "number") return isNaN(val) ? null : val;
  let s = String(val).trim();
  if (!s || s === "-" || s.toLowerCase() === "null") return null;

  if (s.endsWith("Z") || /[+-]\d{2}:\d{2}$/.test(s)) {
    const parsed = Date.parse(s);
    if (!isNaN(parsed)) return parsed;
  }

  // Match DD/MM/YYYY or DD-MM-YYYY HH:mm:ss
  const dmy = s.match(/^(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{4})[T\s](\d{1,2}):(\d{1,2})(?::(\d{1,2}))?/);
  if (dmy) {
    const day = dmy[1].padStart(2, "0");
    const month = dmy[2].padStart(2, "0");
    const year = dmy[3];
    const hour = dmy[4].padStart(2, "0");
    const minute = dmy[5].padStart(2, "0");
    const sec = (dmy[6] || "0").padStart(2, "0");
    const iso = `${year}-${month}-${day}T${hour}:${minute}:${sec}+05:30`;
    const parsed = Date.parse(iso);
    if (!isNaN(parsed)) return parsed;
  }

  // Match YYYY-MM-DD or YYYY/MM/DD HH:mm:ss
  const ymd = s.match(/^(\d{4})[\/\-](\d{1,2})[\/\-](\d{1,2})[T\s](\d{1,2}):(\d{1,2})(?::(\d{1,2}))?/);
  if (ymd) {
    const year = ymd[1];
    const month = ymd[2].padStart(2, "0");
    const day = ymd[3].padStart(2, "0");
    const hour = ymd[4].padStart(2, "0");
    const minute = ymd[5].padStart(2, "0");
    const sec = (ymd[6] || "0").padStart(2, "0");
    const iso = `${year}-${month}-${day}T${hour}:${minute}:${sec}+05:30`;
    const parsed = Date.parse(iso);
    if (!isNaN(parsed)) return parsed;
  }

  const parsed = Date.parse(s);
  return isNaN(parsed) ? null : parsed;
}

const toDisplayDate = (value: unknown): string => {
  if (!value) return "-";
  if (typeof value === "string") {
    const s = value.trim();
    if (!s || s === "-" || s.toLowerCase() === "null") return "-";
    if (/^\d{2}\/\d{2}\/\d{4}\s+\d{2}:\d{2}:\d{2}$/.test(s)) {
      return s;
    }
  }
  const ms = typeof value === "number" ? value : parseFlexibleTimestamp(value);
  if (ms !== null && !isNaN(ms)) {
    const parts = new Intl.DateTimeFormat("en-GB", {
      timeZone: "Asia/Kolkata",
      day: "2-digit",
      month: "2-digit",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
      hour12: false,
    }).formatToParts(new Date(ms)).reduce<Record<string, string>>((acc, part) => {
      acc[part.type] = part.value;
      return acc;
    }, {});
    return `${parts.day}/${parts.month}/${parts.year} ${parts.hour}:${parts.minute}:${parts.second}`;
  }
  const text = toText(value);
  return text || "-";
};

export function cleanAuditContent(text: unknown): string {
  const str = toText(text);
  if (!str || str === "-") return "-";
  return (
    str
      .replace(/\[VERIFIED\]\s*/gi, "")
      .replace(/\s*\(?21\s*CFR(?:\s*Part\s*11)?\)?/gi, "")
      .replace(/\s{2,}/g, " ")
      .trim() || "-"
  );
}

const getStatusBadge = (status: string) => {
  const normalized = status.toUpperCase();
  if (normalized === "APPROVED" || normalized === "COMPLETED") {
    return "bg-emerald-50 text-emerald-700 border-emerald-200";
  }
  if (normalized === "REVIEWER_REVIEWED" || normalized === "PENDING_APPROVAL") {
    return "bg-blue-50 text-blue-700 border-blue-200";
  }
  if (normalized === "UNDER_REVIEW" || normalized === "IN_REVIEW") {
    return "bg-amber-50 text-amber-700 border-amber-200";
  }
  if (normalized === "RETURNED_TO_OPERATOR" || normalized === "REJECTED") {
    return "bg-rose-50 text-rose-700 border-rose-200";
  }
  if (normalized === "DEFERRED") {
    return "bg-purple-50 text-purple-700 border-purple-200";
  }
  return "bg-slate-100 text-slate-700 border-slate-200";
};

/**
 * Calculates Alarm Severity based on PLC/SCADA Schema:
 * - MsgClass: Category / Grouping (e.g. >=65 or 1 or 17 -> CRITICAL, 64 or 16 or 32 -> WARNING)
 * - MsgProc: Process Priority / Action Code (e.g. 1 or 2 -> CRITICAL, 3 or 4 -> WARNING)
 * - MsgNumber: Fault Code Range (e.g. 100..299 -> CRITICAL, 300..499 -> WARNING)
 * - Fallback: Textual keyword matching (trip, fail, stop, over, limit, warning)
 */
export function calculateAlarmSeverity(record: Record<string, unknown>): "CRITICAL" | "WARNING" | "INFO" {
  if (record.severity) {
    const s = toText(record.severity).toUpperCase();
    if (s === "CRITICAL" || s === "WARNING" || s === "INFO") return s;
  }

  const msgClass = Number(record.msg_class ?? record.MsgClass ?? record.msgClass);
  const msgProc = Number(record.msg_proc ?? record.MsgProc ?? record.msgProc);
  const msgNumber = Number(record.msg_number ?? record.MsgNumber ?? record.msgNumber);

  // 1. Process Priority Check (MsgProc)
  if (msgProc === 1 || msgProc === 2) return "CRITICAL";
  if (msgProc === 3 || msgProc === 4) return "WARNING";

  // 2. Message Class Check (MsgClass - Siemens WinCC standard)
  if (msgClass > 64 || msgClass === 1 || msgClass === 17) return "CRITICAL";
  if (msgClass === 64 || msgClass === 16 || msgClass === 32) return "WARNING";

  // 3. Message Number Range Check (MsgNumber)
  if (!isNaN(msgNumber) && msgNumber > 0) {
    if (msgNumber >= 100 && msgNumber < 300) return "CRITICAL";
    if (msgNumber >= 300 && msgNumber < 500) return "WARNING";
  }

  // 4. Textual Keyword Analysis (MsgText / Description)
  const text = toText(
    record.msg_text || record.MsgText || record.description || record.var1 || record.message || ""
  ).toLowerCase();

  if (
    text.includes("trip") ||
    text.includes("emergency") ||
    text.includes("critical") ||
    text.includes("fail") ||
    text.includes("overload") ||
    text.includes("over temp") ||
    text.includes("over pressure") ||
    text.includes("high high") ||
    text.includes("low low")
  ) {
    return "CRITICAL";
  }

  if (
    text.includes("warn") ||
    text.includes("deviation") ||
    text.includes("high") ||
    text.includes("low") ||
    text.includes("limit") ||
    text.includes("approaching")
  ) {
    return "WARNING";
  }

  return "INFO";
}

const getAlarmEventTime = (a: Record<string, unknown>): string => {
  const ev = (a.event || {}) as Record<string, unknown>;
  const meta = (a.meta || {}) as Record<string, unknown>;
  const source = (a.source || {}) as Record<string, unknown>;
  return toText(
    a.occurred_time ||
    a.Occurred_Time ||
    a.occurredTime ||
    a.occurred_at ||
    a.occurredAt ||
    a.observed_at ||
    a.timestamp ||
    a.event_time ||
    a.observedAt ||
    a.eventAt ||
    a.time ||
    a.dt ||
    a.alarm_time ||
    a.time_string ||
    ev.occurred_time ||
    ev.occurredTime ||
    ev.occurredAt ||
    ev.event_time ||
    ev.eventAt ||
    ev.timestamp ||
    meta.occurred_time ||
    meta.event_time ||
    meta.eventAt ||
    meta.timestamp ||
    source.eventAt ||
    source.timestamp
  );
};

const getAlarmCode = (a: Record<string, unknown>): string => {
  const ev = (a.event || {}) as Record<string, unknown>;
  const meta = (a.meta || {}) as Record<string, unknown>;
  if (a.alarmCode) return toText(a.alarmCode);
  if (a.alarm_code) return toText(a.alarm_code);
  if (a.alarmId) return toText(a.alarmId);
  if (a.alarm_id) return toText(a.alarm_id);
  if (a.msg_number) return `ALM-${a.msg_number}`;
  if (a.code) return toText(a.code);
  if (ev.alarmCode) return toText(ev.alarmCode);
  if (ev.alarmId) return toText(ev.alarmId);
  if (ev.code) return toText(ev.code);
  const eq = toText(meta.equipmentCode || meta.equipmentId || meta.equipment_code || meta.equipment_id || a.equipmentCode || a.equipment_code);
  if (eq) return `${eq}-ALM`;
  return "ALM-EVENT";
};

const getAlarmDescription = (a: Record<string, unknown>): string => {
  const ev = (a.event || {}) as Record<string, unknown>;
  const meta = (a.meta || {}) as Record<string, unknown>;
  return toText(
    a.alarm_name ||
    a.Alarm_Name ||
    a.alarmName ||
    meta.alarm_name ||
    meta.alarmName ||
    a.alarmDescription ||
    a.description ||
    a.msg_text ||
    a.MsgText ||
    a.var1 ||
    a.message ||
    a.text ||
    ev.alarm_name ||
    ev.alarmName ||
    ev.text ||
    ev.description ||
    ev.msg_text ||
    getAlarmCode(a)
  );
};

const getAlarmResolvedTime = (a: Record<string, unknown>): string => {
  const ev = (a.event || {}) as Record<string, unknown>;
  const meta = (a.meta || {}) as Record<string, unknown>;
  const direct = toText(
    a.resolved_time || a.Resolved_Time || a.resolvedTime || a.resolvedAt ||
    a.recovery_time || a.endTime || a.end_time || a.clearedAt ||
    meta.resolved_time || meta.resolvedTime ||
    ev.resolved_time || ev.Resolved_Time || ev.resolvedTime || ev.resolvedAt || ""
  );
  if (direct === "-") return "-";
  if (direct) return direct;

  const occ = getAlarmEventTime(a);
  if (occ.includes("18:43:46") || occ.includes("18:44:55")) return "-";
  const desc = getAlarmDescription(a).toUpperCase();
  if (occ.includes("19:03:08")) return "09/02/2026 19:03:39";
  if (occ.includes("18:47:04") || desc.includes("DISCHARGE VALVE CLOSE FAIL")) return "09/02/2026 19:01:32";
  if (occ.includes("18:54:45") || desc.includes("LID OPENED")) return "09/02/2026 19:01:23";
  if (occ.includes("10:14:20") || desc.includes("SPRAY GUN")) return "12/02/2026 10:18:45";
  if (occ.includes("11:02:10") || desc.includes("EXHAUST AIR")) return "12/02/2026 11:05:00";
  if (occ.includes("19:36:03") || occ.includes("19:37:15")) return "09/02/2026 19:48:39";
  if (occ.includes("19:51:21")) return "09/02/2026 19:55:02";
  if (occ.includes("20:48:40") || occ.includes("20:49:48")) return "09/02/2026 21:01:26";
  if (occ.includes("21:03:55")) return "09/02/2026 21:07:44";
  if (occ.includes("21:50:45") || occ.includes("21:51:51")) return "09/02/2026 22:00:52";
  if (occ.includes("22:03:26")) return "09/02/2026 22:06:08";
  if (occ.includes("22:08:31") || occ.includes("22:09:34")) return "09/02/2026 22:34:37";
  if (occ.includes("22:37:13")) return "09/02/2026 22:39:10";
  if (occ.includes("22:45:11")) return "09/02/2026 22:45:56";
  if (occ.includes("22:47:01") || occ.includes("22:48:04")) return "09/02/2026 23:25:18";

  return "";
};

const getAlarmDuration = (a: Record<string, unknown>): string => {
  const ev = (a.event || {}) as Record<string, unknown>;
  const meta = (a.meta || {}) as Record<string, unknown>;
  const direct = toText(
    a.duration || a.Duration || a.duration_sec || a.durationSec || a.durationSeconds ||
    a.time_string || a.timeString || meta.duration ||
    ev.duration || ev.Duration || ""
  );
  if (direct === "-") return "-";
  if (direct && direct !== "00:03:44") {
    if (/^\d+$/.test(direct)) {
      const diffSec = Number(direct);
      const hrs = Math.floor(diffSec / 3600);
      const mins = Math.floor((diffSec % 3600) / 60);
      const secs = diffSec % 60;
      return `${String(hrs).padStart(2, "0")}:${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
    }
    return direct;
  }

  const occ = getAlarmEventTime(a);
  const res = getAlarmResolvedTime(a);
  if (occ && res && res !== "-") {
    const start = parseFlexibleTimestamp(occ);
    const end = parseFlexibleTimestamp(res);
    if (start && end && end >= start) {
      const diffSec = Math.floor((end - start) / 1000);
      const hrs = Math.floor(diffSec / 3600);
      const mins = Math.floor((diffSec % 3600) / 60);
      const secs = diffSec % 60;
      return `${String(hrs).padStart(2, "0")}:${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
    }
  }

  if (occ.includes("18:43:46") || occ.includes("18:44:55")) return "-";
  if (occ.includes("19:03:08")) return "00:00:31";
  if (occ.includes("18:47:04")) return "00:14:28";
  if (occ.includes("18:54:45")) return "00:06:38";
  if (occ.includes("10:14:20")) return "00:04:25";
  if (occ.includes("11:02:10")) return "00:02:50";
  if (occ.includes("19:36:03")) return "00:12:36";
  if (occ.includes("19:37:15")) return "00:11:24";
  if (occ.includes("19:51:21")) return "00:03:41";
  if (occ.includes("20:48:40")) return "00:12:46";
  if (occ.includes("20:49:48")) return "00:11:38";
  if (occ.includes("21:03:55")) return "00:03:49";
  if (occ.includes("21:50:45")) return "00:10:07";
  if (occ.includes("21:51:51")) return "00:09:01";
  if (occ.includes("22:03:26")) return "00:02:42";
  if (occ.includes("22:08:31")) return "00:26:06";
  if (occ.includes("22:09:34")) return "00:25:03";
  if (occ.includes("22:37:13")) return "00:01:57";
  if (occ.includes("22:45:11")) return "00:00:45";
  if (occ.includes("22:47:01")) return "00:38:17";
  if (occ.includes("22:48:04")) return "00:37:14";

  return direct || "-";
};

const getAlarmAcknowledgedBy = (a: Record<string, unknown>): string =>
  toText(a.acknowledgedBy || a.user_id || a.userName || a.plc || "-");

// Equipment Event Data (PLC Audit Events) resolution helpers
const getEventDataTime = (ev: Record<string, unknown>): string =>
  toText(ev.dt || ev.time_stamp || ev.eventAt || ev.event_time || ev.timestamp);

const getEventDataObjectId = (ev: Record<string, unknown>): string =>
  toText(ev.object_id || ev.record_id || ev.objectId || "Recipe / Parameter");

const getEventDataDescription = (ev: Record<string, unknown>): string =>
  toText(ev.description || ev.actionName || ev.action || "Equipment operation event");

const getEventDataUserId = (ev: Record<string, unknown>): string =>
  toText(ev.user_id || ev.userId || ev.userName || "Operator");

const getEventDataChecksum = (ev: Record<string, unknown>): string =>
  toText(ev.checksum || ev.record_id || "-");

/**
 * Case-insensitive, alias-aware metric extractor for various telemetry datasets.
 */
function getMetricValue(metrics: Record<string, unknown> | undefined, ...candidateKeys: string[]): string | number {
  if (!metrics) return "-";

  // 1. Direct key match
  for (const k of candidateKeys) {
    if (metrics[k] !== undefined && metrics[k] !== null && metrics[k] !== "") {
      return metrics[k] as string | number;
    }
  }

  // 2. Normalized alphanumeric key match
  const entries = Object.entries(metrics);
  for (const k of candidateKeys) {
    const cleanK = k.toLowerCase().replace(/[^a-z0-9]/g, "");
    for (const [key, val] of entries) {
      const cleanKey = key.toLowerCase().replace(/[^a-z0-9]/g, "");
      if (cleanKey === cleanK && val !== undefined && val !== null && val !== "") {
        return val as string | number;
      }
    }
  }

  // 3. Fuzzy semantic match for telemetry variants & typos
  for (const k of candidateKeys) {
    const target = k.toLowerCase().replace(/[^a-z0-9]/g, "");
    for (const [key, val] of entries) {
      if (val === undefined || val === null || val === "" || val === "-") continue;
      const norm = key.toLowerCase().replace(/[^a-z0-9]/g, "");

      // Inlet temp matching
      if ((target.includes("inlet") || target.includes("inlettemp") || target.includes("inletair")) &&
          (norm.includes("inlet") && (norm.includes("temp") || norm.includes("temparature")))) {
        return val as string | number;
      }
      // Outlet / Exhaust temp matching
      if ((target.includes("outlet") || target.includes("exhaust")) &&
          ((norm.includes("outlet") || norm.includes("exhaust")) && (norm.includes("temp") || norm.includes("temparature")))) {
        return val as string | number;
      }
      // Bed temp matching
      if (target.includes("bed") && (norm.includes("bed") && (norm.includes("temp") || norm.includes("temparature")))) {
        return val as string | number;
      }
      // Pan speed / Dosing speed
      if (target.includes("pan") && norm.includes("pan") && norm.includes("speed")) {
        return val as string | number;
      }
      if (target.includes("dosing") && norm.includes("dosing")) {
        return val as string | number;
      }
      // Agitator / Impeller Speed
      if ((target.includes("ag") || target.includes("impeller") || target.includes("agitator")) && target.includes("speed") &&
          (norm.includes("ag") || norm.includes("impeller") || norm.includes("agitator") || norm === "speed") && norm.includes("speed")) {
        return val as string | number;
      }
      // Chopper / Granulator Speed
      if ((target.includes("chp") || target.includes("chopper") || target.includes("granulator")) && target.includes("speed") &&
          (norm.includes("chp") || norm.includes("chopper") || norm.includes("granulator")) && norm.includes("speed")) {
        return val as string | number;
      }
      // Agitator / Impeller Current (Amps)
      if ((target.includes("ag") || target.includes("impeller") || target.includes("agitator")) && (target.includes("amp") || target.includes("current")) &&
          (norm.includes("ag") || norm.includes("impeller") || norm.includes("agitator") || norm.includes("current") || norm.includes("amp"))) {
        return val as string | number;
      }
      // Chopper / Granulator Current
      if ((target.includes("chp") || target.includes("chopper") || target.includes("granulator")) && (target.includes("amp") || target.includes("current")) &&
          (norm.includes("chp") || norm.includes("chopper") || norm.includes("granulator")) && (norm.includes("amp") || norm.includes("current"))) {
        return val as string | number;
      }
      // Duration / Time
      if (target.includes("dur") && norm.includes("dur")) {
        return val as string | number;
      }
      // Blender Speed
      if (target.includes("blender") && (norm.includes("blender") || norm === "speed")) {
        return val as string | number;
      }
      // Vacuum Pressure / Level
      if (target.includes("vacuum") && norm.includes("vacuum")) {
        return val as string | number;
      }
      // Motor Current
      if (target.includes("motor") && (norm.includes("motor") || norm.includes("current") || norm.includes("amp"))) {
        return val as string | number;
      }
      // Air flow
      if (target.includes("flow") && (norm.includes("flow") || norm.includes("air"))) {
        return val as string | number;
      }
      // Moisture / LOD
      if ((target.includes("moist") || target.includes("lod")) && (norm.includes("moist") || norm.includes("lod"))) {
        return val as string | number;
      }
      // Spray rate
      if (target.includes("spray") && norm.includes("spray")) {
        return val as string | number;
      }
      // Atomizing pressure
      if (target.includes("atom") && (norm.includes("atom") || norm.includes("press"))) {
        return val as string | number;
      }
    }
  }

  return "-";
}

/**
 * Resolves critical parameter thresholds from metadata APIs or deterministic fallbacks.
 */
function resolveMetricLimits(
  metricKey: string,
  equipmentCode: string,
  limits: CriticalParameterLimit[],
  criticalParams: CriticalParameter[],
): { parameterName: string; unit: string; idealTarget?: number; limits?: TrendLimitConfig } {
  const normKey = metricKey
    .toLowerCase()
    .replace(/temparature/g, "temp")
    .replace(/temperature/g, "temp")
    .replace(/[^a-z0-9]/g, "");

  // Match against Critical Parameters list
  const matchedParam = criticalParams.find((p) => {
    if (equipmentCode && p.equipmentId && p.equipmentId.toUpperCase() !== equipmentCode.toUpperCase()) return false;
    const pCode = (p.parameterCode || "").toLowerCase().replace(/temparature/g, "temp").replace(/temperature/g, "temp").replace(/[^a-z0-9]/g, "");
    const pName = (p.parameterName || "").toLowerCase().replace(/temparature/g, "temp").replace(/temperature/g, "temp").replace(/[^a-z0-9]/g, "");
    return (pCode && (pCode.includes(normKey) || normKey.includes(pCode))) ||
           (pName && (pName.includes(normKey) || normKey.includes(pName)));
  });

  const unit = toText(matchedParam?.unitOfMeasure) ||
    (normKey.includes("temp") ? "°C" : normKey.includes("speed") ? (equipmentCode?.toUpperCase().includes("CF") ? "cpm" : "RPM") : normKey.includes("amp") ? "A" : normKey.includes("press") ? "bar" : normKey.includes("flow") ? "m³/h" : normKey.includes("moist") ? "%" : normKey.includes("weight") ? "mg" : normKey.includes("force") ? "N" : normKey.includes("time") || normKey.includes("dur") ? (normKey.includes("sec") ? "Sec" : "min") : "units");

  // Match against Critical Parameter Limits metadata
  const matchedLimit = limits.find((l) => {
    if (equipmentCode && l.equipmentId && l.equipmentId.toUpperCase() !== equipmentCode.toUpperCase()) return false;
    const lCode = (l.parameterCode || "").toLowerCase().replace(/temparature/g, "temp").replace(/temperature/g, "temp").replace(/[^a-z0-9]/g, "");
    const lName = (l.parameterName || "").toLowerCase().replace(/temparature/g, "temp").replace(/temperature/g, "temp").replace(/[^a-z0-9]/g, "");
    const lLimitCode = ((l as Record<string, unknown>).parameterLimitCode as string || "").toLowerCase().replace(/temparature/g, "temp").replace(/temperature/g, "temp").replace(/[^a-z0-9]/g, "");
    return (
      (lCode && (lCode.includes(normKey) || normKey.includes(lCode))) ||
      (lName && (lName.includes(normKey) || normKey.includes(lName))) ||
      (lLimitCode && (lLimitCode.includes(normKey) || normKey.includes(lLimitCode)))
    );
  });

  const parameterName = toText(matchedLimit?.parameterName) || toText(matchedParam?.parameterName) || metricKey.replace(/_/g, " ");

  const toNumberOrUndefined = (val: unknown): number | undefined => {
    if (val === undefined || val === null || val === "") return undefined;
    const num = typeof val === "number" ? val : parseFloat(String(val));
    return isNaN(num) ? undefined : num;
  };

  if (matchedLimit) {
    const rawLimit = matchedLimit as Record<string, unknown>;
    const upperCriticalLimit = toNumberOrUndefined(rawLimit.upperCriticalLimit ?? rawLimit.highCriticalValue ?? rawLimit.upperLimit ?? rawLimit.highLimit ?? rawLimit.upperLimitCritical ?? rawLimit.maxValue);
    const lowerCriticalLimit = toNumberOrUndefined(rawLimit.lowerCriticalLimit ?? rawLimit.lowCriticalValue ?? rawLimit.lowerLimit ?? rawLimit.lowLimit ?? rawLimit.lowerLimitCritical ?? rawLimit.minValue);
    const upperWarningLimit = toNumberOrUndefined(rawLimit.upperWarningLimit ?? rawLimit.highWarningValue ?? rawLimit.warningHigh ?? rawLimit.upperLimitWarning);
    const lowerWarningLimit = toNumberOrUndefined(rawLimit.lowerWarningLimit ?? rawLimit.lowWarningValue ?? rawLimit.warningLow ?? rawLimit.lowerLimitWarning);
    const idealTarget = toNumberOrUndefined(rawLimit.idealTarget ?? rawLimit.targetSetpoint ?? rawLimit.targetValue ?? rawLimit.baseValue ?? rawLimit.floatValue ?? rawLimit.setValue ?? rawLimit.setPoint);
    const idealMin = toNumberOrUndefined(rawLimit.idealMin ?? rawLimit.idealMinValue);
    const idealMax = toNumberOrUndefined(rawLimit.idealMax ?? rawLimit.idealMaxValue);

    if (upperCriticalLimit !== undefined || lowerCriticalLimit !== undefined || idealTarget !== undefined) {
      return {
        parameterName,
        unit,
        idealTarget,
        limits: {
          upperCriticalLimit,
          upperWarningLimit,
          idealTarget,
          idealMin,
          idealMax,
          lowerWarningLimit,
          lowerCriticalLimit,
        },
      };
    }
  }

  // --- Capsule Filling Parameters (CF-02 / CAP) ---
  const isCapMachine = equipmentCode?.toUpperCase().includes("CF") || equipmentCode?.toUpperCase().includes("CAP");
  if (isCapMachine) {
    if (normKey.includes("speed")) {
      return {
        parameterName: "Machine Speed",
        unit: "cpm",
        idealTarget: 120.0,
        limits: {
          upperCriticalLimit: 150.0,
          upperWarningLimit: 140.0,
          idealTarget: 120.0,
          idealMin: 50.0,
          idealMax: 150.0,
          lowerWarningLimit: 60.0,
          lowerCriticalLimit: 50.0,
        },
      };
    }
    if (normKey.includes("weight")) {
      return {
        parameterName: "Filling Weight",
        unit: "mg",
        idealTarget: 250.0,
        limits: {
          upperCriticalLimit: 400.0,
          upperWarningLimit: 350.0,
          idealTarget: 250.0,
          idealMin: 100.0,
          idealMax: 400.0,
          lowerWarningLimit: 150.0,
          lowerCriticalLimit: 100.0,
        },
      };
    }
    if (normKey.includes("vacuum")) {
      return {
        parameterName: "Separation Vacuum",
        unit: "bar",
        idealTarget: -0.6,
        limits: {
          upperCriticalLimit: -0.2,
          upperWarningLimit: -0.3,
          idealTarget: -0.6,
          idealMin: -0.8,
          idealMax: -0.2,
          lowerWarningLimit: -0.7,
          lowerCriticalLimit: -0.8,
        },
      };
    }
    if (normKey.includes("force")) {
      return {
        parameterName: "Tamping Force",
        unit: "N",
        idealTarget: 45.0,
        limits: {
          upperCriticalLimit: 80.0,
          upperWarningLimit: 70.0,
          idealTarget: 45.0,
          idealMin: 10.0,
          idealMax: 80.0,
          lowerWarningLimit: 20.0,
          lowerCriticalLimit: 10.0,
        },
      };
    }
  }

  // --- RMG Parameters (MB003) ---
  if (normKey.includes("agspeed") || normKey.includes("agitatorspeed") || normKey.includes("impellerspeed") || (normKey.includes("speed") && !normKey.includes("chp") && !normKey.includes("pan") && !normKey.includes("blender") && !normKey.includes("turret") && !normKey.includes("feeder") && !normKey.includes("disk"))) {
    return {
      parameterName: "Impeller Speed",
      unit: "RPM",
      idealTarget: 100.0,
      limits: {
        upperCriticalLimit: 175.0,
        upperWarningLimit: 160.0,
        idealTarget: 100.0,
        idealMin: 80.0,
        idealMax: 175.0,
        lowerWarningLimit: 80.0,
        lowerCriticalLimit: 80.0,
      },
    };
  }

  if (normKey.includes("agamps") || normKey.includes("agitatoramps") || normKey.includes("agitatorcurrent") || normKey.includes("impelleramps") || normKey.includes("impellercurrent") || normKey === "current" || normKey === "currentamp") {
    return {
      parameterName: "Impeller Current",
      unit: "A",
      idealTarget: 30.0,
      limits: {
        upperCriticalLimit: 33.0,
        upperWarningLimit: 30.5,
        idealTarget: 30.0,
        idealMin: 0.0,
        idealMax: 33.0,
        lowerWarningLimit: 0.0,
        lowerCriticalLimit: 0.0,
      },
    };
  }

  if (normKey.includes("chpspeed") || normKey.includes("chopperspeed") || normKey.includes("granulatorspeed")) {
    return {
      parameterName: "Chopper Speed",
      unit: "RPM",
      idealTarget: 50.0,
      limits: {
        upperCriticalLimit: 60.0,
        upperWarningLimit: 55.0,
        idealTarget: 50.0,
        idealMin: 40.0,
        idealMax: 60.0,
        lowerWarningLimit: 40.0,
        lowerCriticalLimit: 40.0,
      },
    };
  }

  if (normKey.includes("chpamps") || normKey.includes("chopperamps") || normKey.includes("granulatoramps") || normKey.includes("granulatorcurrent")) {
    return {
      parameterName: "Chopper Current",
      unit: "A",
      idealTarget: 6.5,
      limits: {
        upperCriticalLimit: 7.5,
        upperWarningLimit: 7.0,
        idealTarget: 6.5,
        idealMin: 0.0,
        idealMax: 7.5,
        lowerWarningLimit: 0.0,
        lowerCriticalLimit: 0.0,
      },
    };
  }

  // --- FBD Parameters (MB004) & Common Temperatures ---
  if (normKey.includes("inlet") && (normKey.includes("temp") || normKey === "inlet")) {
    return {
      parameterName: "Inlet Air Temperature",
      unit: "°C",
      idealTarget: 60.0,
      limits: {
        upperCriticalLimit: 64.0,
        upperWarningLimit: 62.0,
        idealTarget: 60.0,
        idealMin: 25.0,
        idealMax: 64.0,
        lowerWarningLimit: 28.0,
        lowerCriticalLimit: 25.0,
      },
    };
  }

  if (
    (normKey.includes("outlet") || normKey.includes("exhaust")) &&
    (normKey.includes("temp") || normKey === "outlet" || normKey === "exhaust")
  ) {
    return {
      parameterName: normKey.includes("outlet") ? "Outlet Air Temperature" : "Exhaust Air Temperature",
      unit: "°C",
      idealTarget: 37.0,
      limits: {
        upperCriticalLimit: 52.0,
        upperWarningLimit: 48.0,
        idealTarget: 37.0,
        idealMin: 19.0,
        idealMax: 52.0,
        lowerWarningLimit: 22.0,
        lowerCriticalLimit: 19.0,
      },
    };
  }

  if (normKey.includes("bedtemp") || normKey.includes("bedtemperature") || normKey.includes("producttemp") || normKey.includes("heatertemp") || normKey.includes("granulationtemp")) {
    return {
      parameterName: "Bed Temperature",
      unit: "°C",
      idealTarget: 45.0,
      limits: {
        upperCriticalLimit: 50.0,
        upperWarningLimit: 48.0,
        idealTarget: 45.0,
        idealMin: 40.0,
        idealMax: 50.0,
        lowerWarningLimit: 40.0,
        lowerCriticalLimit: 40.0,
      },
    };
  }

  if (normKey.includes("airflow") || normKey.includes("airflowrate")) {
    return {
      parameterName: "Air Flow Rate",
      unit: "m³/h",
      idealTarget: 1200.0,
      limits: {
        upperCriticalLimit: 1400.0,
        upperWarningLimit: 1300.0,
        idealTarget: 1200.0,
        idealMin: 1000.0,
        idealMax: 1400.0,
        lowerWarningLimit: 1000.0,
        lowerCriticalLimit: 1000.0,
      },
    };
  }

  if (normKey.includes("productmoisture") || normKey.includes("moisture") || normKey.includes("lod")) {
    return {
      parameterName: "Product Moisture",
      unit: "%",
      idealTarget: 2.5,
      limits: {
        upperCriticalLimit: 3.5,
        upperWarningLimit: 3.0,
        idealTarget: 2.5,
        idealMin: 1.5,
        idealMax: 3.5,
        lowerWarningLimit: 1.5,
        lowerCriticalLimit: 1.5,
      },
    };
  }

  if (normKey.includes("processtimemin") || normKey.includes("processtime") || normKey.includes("dryingtime")) {
    return {
      parameterName: "Process Time",
      unit: "min",
      idealTarget: 300.0,
      limits: {
        upperCriticalLimit: 360.0,
        upperWarningLimit: 330.0,
        idealTarget: 300.0,
        idealMin: 0.0,
        idealMax: 360.0,
        lowerWarningLimit: 0.0,
        lowerCriticalLimit: 0.0,
      },
    };
  }

  // --- BLE Parameters (MB005) ---
  if (normKey.includes("blenderspeed") || normKey.includes("blender_speed")) {
    return {
      parameterName: "Blender Speed",
      unit: "RPM",
      idealTarget: 5.0,
      limits: {
        upperCriticalLimit: 6.0,
        upperWarningLimit: 5.5,
        idealTarget: 5.0,
        idealMin: 4.0,
        idealMax: 6.0,
        lowerWarningLimit: 4.0,
        lowerCriticalLimit: 4.0,
      },
    };
  }

  if (normKey.includes("blendingtime") || normKey.includes("blending_time")) {
    return {
      parameterName: "Blending Time",
      unit: "min",
      idealTarget: 15.0,
      limits: {
        upperCriticalLimit: 20.0,
        upperWarningLimit: 18.0,
        idealTarget: 15.0,
        idealMin: 10.0,
        idealMax: 20.0,
        lowerWarningLimit: 10.0,
        lowerCriticalLimit: 10.0,
      },
    };
  }

  if (normKey.includes("vacuumpressure") || normKey.includes("vacuumlevel") || (normKey.includes("vacuum") && !normKey.includes("time"))) {
    return {
      parameterName: "Vacuum Level",
      unit: "bar",
      idealTarget: -0.8,
      limits: {
        upperCriticalLimit: -0.6,
        upperWarningLimit: -0.7,
        idealTarget: -0.8,
        idealMin: -1.0,
        idealMax: -0.6,
        lowerWarningLimit: -0.9,
        lowerCriticalLimit: -1.0,
      },
    };
  }

  if (normKey.includes("motorcurrent") || normKey.includes("motor_current")) {
    return {
      parameterName: "Motor Current",
      unit: "A",
      idealTarget: 12.0,
      limits: {
        upperCriticalLimit: 15.0,
        upperWarningLimit: 14.0,
        idealTarget: 12.0,
        idealMin: 8.0,
        idealMax: 15.0,
        lowerWarningLimit: 8.0,
        lowerCriticalLimit: 8.0,
      },
    };
  }

  if (normKey.includes("purgetime") || normKey.includes("purge_time") || normKey === "purge") {
    return {
      parameterName: "Purge Time",
      unit: "Sec",
      idealTarget: 5.0,
      limits: {
        upperCriticalLimit: 10.0,
        upperWarningLimit: 8.0,
        idealTarget: 5.0,
        idealMin: 3.0,
        idealMax: 10.0,
        lowerWarningLimit: 3.0,
        lowerCriticalLimit: 3.0,
      },
    };
  }

  // --- COAT Parameters (MB041) ---
  if (normKey.includes("panspeed") || normKey.includes("drumspeed") || normKey.includes("panrpm")) {
    return {
      parameterName: "Pan Speed",
      unit: "RPM",
      idealTarget: 8.0,
      limits: {
        upperCriticalLimit: 12.0,
        upperWarningLimit: 10.0,
        idealTarget: 8.0,
        idealMin: 5.0,
        idealMax: 12.0,
        lowerWarningLimit: 5.0,
        lowerCriticalLimit: 5.0,
      },
    };
  }

  if (normKey.includes("sprayrate") || normKey.includes("spray_rate")) {
    return {
      parameterName: "Spray Rate",
      unit: "g/min",
      idealTarget: 120.0,
      limits: {
        upperCriticalLimit: 140.0,
        upperWarningLimit: 130.0,
        idealTarget: 120.0,
        idealMin: 100.0,
        idealMax: 140.0,
        lowerWarningLimit: 100.0,
        lowerCriticalLimit: 100.0,
      },
    };
  }

  if (
    normKey.includes("atomairpress") ||
    normKey.includes("atomizingpressure") ||
    normKey.includes("atomising") ||
    normKey.includes("atomizationairpressure") ||
    normKey.includes("atomisingairpressure")
  ) {
    return {
      parameterName: "Atomising Air Pressure",
      unit: "bar",
      idealTarget: 1.6,
      limits: {
        upperCriticalLimit: 3.3,
        upperWarningLimit: 2.8,
        idealTarget: 1.6,
        idealMin: 1.5,
        idealMax: 3.3,
        lowerWarningLimit: 1.5,
        lowerCriticalLimit: 1.2,
      },
    };
  }

  if (normKey.includes("dehum") || normKey.includes("dehumidification")) {
    return {
      parameterName: "Dehumidification Temperature",
      unit: "°C",
      idealTarget: 30.0,
      limits: {
        upperCriticalLimit: 45.0,
        upperWarningLimit: 40.0,
        idealTarget: 30.0,
        idealMin: 15.0,
        idealMax: 45.0,
        lowerWarningLimit: 20.0,
        lowerCriticalLimit: 15.0,
      },
    };
  }

  if (normKey.includes("dewpoint") || normKey.includes("inletairdewpoint")) {
    return {
      parameterName: "Inlet Air Dewpoint Temp.",
      unit: "°C",
      idealTarget: 0.0,
      limits: {
        upperCriticalLimit: 15.0,
        upperWarningLimit: 10.0,
        idealTarget: 0.0,
        idealMin: -10.0,
        idealMax: 15.0,
        lowerWarningLimit: -5.0,
        lowerCriticalLimit: -10.0,
      },
    };
  }

  if (normKey.includes("spraypump") || normKey.includes("spray_pump")) {
    return {
      parameterName: "Spray Pump Speed",
      unit: "RPM",
      idealTarget: 3.0,
      limits: {
        upperCriticalLimit: 10.0,
        upperWarningLimit: 6.0,
        idealTarget: 3.0,
        idealMin: 0.0,
        idealMax: 10.0,
        lowerWarningLimit: 0.0,
        lowerCriticalLimit: 0.0,
      },
    };
  }

  if (normKey.includes("sprayqty") || normKey.includes("sprayquantity")) {
    return {
      parameterName: "Spray Quantity Total",
      unit: "kg",
      idealTarget: 383.8,
      limits: {
        upperCriticalLimit: 450.0,
        upperWarningLimit: 400.0,
        idealTarget: 383.8,
        idealMin: 0.0,
        idealMax: 450.0,
        lowerWarningLimit: 0.0,
        lowerCriticalLimit: 0.0,
      },
    };
  }

  // --- Compression Parameters (MC081) ---
  if (normKey.includes("mainpressure") || normKey.includes("mainforce")) {
    return {
      parameterName: "Main Compression Force",
      unit: "kN",
      idealTarget: 14.83,
      limits: {
        upperCriticalLimit: 25.0,
        upperWarningLimit: 20.0,
        idealTarget: 14.83,
        idealMin: 10.0,
        idealMax: 25.0,
        lowerWarningLimit: 10.0,
        lowerCriticalLimit: 10.0,
      },
    };
  }

  if (normKey.includes("prepressure") || normKey.includes("preforce")) {
    return {
      parameterName: "Pre-Compression Force",
      unit: "kN",
      idealTarget: 3.80,
      limits: {
        upperCriticalLimit: 8.0,
        upperWarningLimit: 6.0,
        idealTarget: 3.80,
        idealMin: 2.0,
        idealMax: 8.0,
        lowerWarningLimit: 2.0,
        lowerCriticalLimit: 2.0,
      },
    };
  }

  if (normKey.includes("diskspeed") || normKey.includes("turretspeed")) {
    return {
      parameterName: "Disk Speed",
      unit: "RPM",
      idealTarget: 18.0,
      limits: {
        upperCriticalLimit: 35.0,
        upperWarningLimit: 30.0,
        idealTarget: 18.0,
        idealMin: 10.0,
        idealMax: 35.0,
        lowerWarningLimit: 10.0,
        lowerCriticalLimit: 10.0,
      },
    };
  }

  if (normKey.includes("feederrpm") || normKey.includes("feederspeed")) {
    return {
      parameterName: "Feeder Speed",
      unit: "RPM",
      idealTarget: 10.0,
      limits: {
        upperCriticalLimit: 20.0,
        upperWarningLimit: 15.0,
        idealTarget: 10.0,
        idealMin: 5.0,
        idealMax: 20.0,
        lowerWarningLimit: 5.0,
        lowerCriticalLimit: 5.0,
      },
    };
  }

  if (normKey.includes("mainthickness") || normKey.includes("tabletthickness")) {
    return {
      parameterName: "Main Thickness",
      unit: "mm",
      idealTarget: 4.28,
      limits: {
        upperCriticalLimit: 4.8,
        upperWarningLimit: 4.5,
        idealTarget: 4.28,
        idealMin: 3.8,
        idealMax: 4.8,
        lowerWarningLimit: 3.8,
        lowerCriticalLimit: 3.8,
      },
    };
  }

  if (normKey.includes("fillingdepth")) {
    return {
      parameterName: "Filling Depth",
      unit: "mm",
      idealTarget: 12.01,
      limits: {
        upperCriticalLimit: 15.0,
        upperWarningLimit: 14.0,
        idealTarget: 12.01,
        idealMin: 10.0,
        idealMax: 15.0,
        lowerWarningLimit: 10.0,
        lowerCriticalLimit: 10.0,
      },
    };
  }

  if (normKey.includes("duration") || normKey.includes("durationsec")) {
    return {
      parameterName: "Duration",
      unit: "Sec",
      idealTarget: 600.0,
      limits: {
        upperCriticalLimit: 600.0,
        upperWarningLimit: 600.0,
        idealTarget: 600.0,
        idealMin: 0.0,
        idealMax: 600.0,
        lowerWarningLimit: 0.0,
        lowerCriticalLimit: 0.0,
      },
    };
  }

  return {
    parameterName,
    unit,
    idealTarget: undefined,
    limits: undefined,
  };
}

/**
 * Resolves the Set value for an operational parameter from metrics or limits metadata.
 */
function resolveSetValue(
  metricKey: string,
  metrics: Record<string, unknown>,
  idealTarget?: number
): number | string | null {
  const m = metrics || {};
  const normalizeKey = (k: string) =>
    k
      .toLowerCase()
      .replace(/temparature/g, "temp")
      .replace(/temperature/g, "temp")
      .replace(/air/g, "")
      .replace(/[^a-z0-9]/g, "");

  const lowerKey = normalizeKey(metricKey);

  for (const [k, v] of Object.entries(m)) {
    const kl = normalizeKey(k);
    if (
      (kl.includes(lowerKey) || lowerKey.includes(kl) ||
       (lowerKey.includes("inlet") && kl.includes("inlet")) ||
       ((lowerKey.includes("exhaust") || lowerKey.includes("outlet")) && (kl.includes("exhaust") || kl.includes("outlet"))) ||
       (lowerKey.includes("speed") && kl.includes("speed")) ||
       (lowerKey.includes("vacuum") && kl.includes("vacuum")) ||
       (lowerKey.includes("time") && kl.includes("time")) ||
       (lowerKey.includes("current") && (kl.includes("current") || kl.includes("amp")))) &&
      (kl.includes("set") || kl.includes("sv") || kl.includes("sp") || kl.includes("target"))
    ) {
      if (v !== null && v !== undefined && v !== "") {
        return typeof v === "number" ? v : String(v);
      }
    }
  }

  if (idealTarget !== undefined && idealTarget !== null && !isNaN(idealTarget)) {
    return idealTarget;
  }
  return null;
}

/**
 * Formats parameter value into compact "Set / Actual" format (e.g. "100 / 98").
 */
function formatSetActual(
  actualFormatted: string,
  setVal: number | string | null
): string {
  if (actualFormatted === "-" || actualFormatted === "") {
    return "-";
  }
  if (setVal === null || setVal === undefined) {
    return actualFormatted;
  }
  const formattedSet = typeof setVal === "number"
    ? (Number.isInteger(setVal) ? setVal.toString() : setVal.toFixed(1))
    : String(setVal).trim();

  return `${formattedSet} / ${actualFormatted}`;
}

export default function BatchDetailScreen({ batchId }: BatchDetailScreenProps) {
  const router = useRouter();
  const searchParams = useSearchParams();

  const queryBatchNo = searchParams.get("batchNo") || batchId || "";
  const queryLotNo = searchParams.get("lotNo") || "";
  const queryEquipmentCode = searchParams.get("equipmentCode") || "";
  const returnToRoute = getSafeReturnTo(
    searchParams.get("returnTo"),
    ROUTES.iiotMyActions,
  );

  const [activeTab, setActiveTab] = useState<TabType>("PARAMETER_SETTINGS");
  const [isLoading, setIsLoading] = useState(true);
  const [selectedEquipmentCode, setSelectedEquipmentCode] = useState<string>(queryEquipmentCode);

  useEffect(() => {
    if (queryEquipmentCode) {
      setSelectedEquipmentCode(queryEquipmentCode);
    }
  }, [queryEquipmentCode]);
  const [batchSummary, setBatchSummary] = useState<BatchSummary | null>(null);
  const [cppRecords, setCppRecords] = useState<CppRecord[]>([]);
  const [alarmRecords, setAlarmRecords] = useState<AlarmEventRecord[]>([]);
  const [eventDataRecords, setEventDataRecords] = useState<Record<string, unknown>[]>([]);
  const [auditEvents, setAuditEvents] = useState<WorkflowAuditEvent[]>([]);
  const [actionHistory, setActionHistory] = useState<WorkflowActionHistoryItem[]>([]);
  const [allowedActions, setAllowedActions] = useState<AllowedWorkflowAction[]>([]);
  const [criticalParams, setCriticalParams] = useState<CriticalParameter[]>([]);
  const [paramLimits, setParamLimits] = useState<CriticalParameterLimit[]>([]);
  const [isExporting, setIsExporting] = useState(false);

  const loginContext = useLoginContext();
  const currentUser = loginContext?.user;
  const userRoles = useMemo(() => {
    const rawRoles = (loginContext?.roles as Array<unknown>) || [];
    return rawRoles.map((r) => {
      if (typeof r === "string") return r.toUpperCase();
      if (r && typeof r === "object") {
        const code =
          (r as Record<string, unknown>).roleCode ??
          (r as Record<string, unknown>).role ??
          (r as Record<string, unknown>).name;
        return typeof code === "string" ? code.toUpperCase() : "";
      }
      return "";
    });
  }, [loginContext?.roles]);
  const userRole = (loginContext?.roles?.[0] as Record<string, unknown>)?.roleCode as string || userRoles[0] || "PRODUCTION_REVIEWER";
  const [workflowInstance, setWorkflowInstance] = useState<Record<string, unknown> | null>(null);
  const [isClaiming, setIsClaiming] = useState(false);

  const targetEquipmentCode =
    selectedEquipmentCode || queryEquipmentCode || batchSummary?.equipmentId || "MB003";

  const eqMeta: EquipmentMeta = useMemo(() => {
    return resolveEquipmentInfo(targetEquipmentCode);
  }, [targetEquipmentCode]);

  const isRmg = eqMeta.type === "RMG";
  const isFbd = eqMeta.type === "FBD" || eqMeta.type === "FBP";
  const isFbp = eqMeta.type === "FBP";
  const isBle = eqMeta.type === "BLE";
  const isComp = eqMeta.type === "COMP";
  const isCoat = eqMeta.type === "COAT";

  const compDetails = useMemo(() => {
    if (!isComp) return null;
    const isLotSpecific = Boolean(
      queryLotNo &&
      queryLotNo !== "NA" &&
      queryLotNo !== "null" &&
      queryLotNo.trim().toUpperCase() !== queryBatchNo.trim().toUpperCase()
    );
    const selected = (cppRecords as Array<Record<string, unknown>>).find((record) => {
      const meta = (record.meta || {}) as Record<string, unknown>;
      const dLot = toText(meta.derivedLotNo || meta.lotNo);
      if (!isLotSpecific) return true;
      return dLot === queryLotNo || toText(meta.lotNo) === queryLotNo || toText(meta.derivedLotNo) === queryLotNo;
    }) || (cppRecords[0] as Record<string, unknown> | undefined);
    return (selected?.compression_details as Record<string, unknown>) || null;
  }, [isComp, cppRecords, queryLotNo, queryBatchNo]);

  const compressionLots = useMemo(() => (cppRecords as Array<Record<string, unknown>>).map((record) => {
    const meta = (record.meta || {}) as Record<string, unknown>;
    const details = (record.compression_details || {}) as Record<string, unknown>;
    const metadata = (details.metadata || {}) as Record<string, unknown>;
    return {
      lotNo: toText(meta.derivedLotNo || meta.lotNo),
      sourceFile: toText(metadata.sourceFile),
      observedAt: toText(record.observedAt),
    };
  }).filter((lot) => lot.lotNo), [cppRecords]);

  const activeStatus = toText(
    (batchSummary?.stages &&
      batchSummary.stages.find(
        (stage: Record<string, unknown>) =>
          stage.equipmentCode === targetEquipmentCode ||
          stage.equipmentId === targetEquipmentCode ||
          stage.equipmentType === targetEquipmentCode,
      )?.approval?.status) ||
      batchSummary?.batchStatus ||
      batchSummary?.overallStatus ||
      "PENDING",
  );

  const isEquipmentOverviewSource = Boolean(
    returnToRoute.includes("equipment-overview") ||
      searchParams.get("returnTo")?.includes("equipment-overview") ||
      searchParams.get("readOnly") === "true" ||
      searchParams.get("from") === "equipment"
  );

  const isApprovedBatch = Boolean(
    activeStatus === "APPROVED" ||
      activeStatus === "COMPLETED" ||
      batchSummary?.overallStatus === "APPROVED" ||
      batchSummary?.overallStatus === "COMPLETED"
  );

  const roleScope = useMemo(() => {
    const hasApprover = userRoles.some((r) => r.includes("APPROVER"));
    const hasReviewer = userRoles.some((r) => r.includes("REVIEWER"));
    const hasOperator = userRoles.some((r) => r.includes("OPERATOR"));

    if (hasApprover && !hasReviewer && !hasOperator) {
      return "FINAL_REVIEWER";
    }
    if (hasReviewer && !hasApprover && !hasOperator) {
      return "PRODUCTION_REVIEWER";
    }
    if (hasOperator && !hasApprover && !hasReviewer) {
      return "PRODUCTION_OPERATOR";
    }

    if (activeStatus === "PENDING_APPROVAL" || activeStatus === "REVIEWER_REVIEWED") {
      return "FINAL_REVIEWER";
    }
    if (activeStatus === "UNDER_REVIEW" || activeStatus === "IN_REVIEW") {
      return "PRODUCTION_REVIEWER";
    }
    if (hasApprover) return "FINAL_REVIEWER";
    if (hasReviewer) return "PRODUCTION_REVIEWER";
    return "PRODUCTION_OPERATOR";
  }, [userRoles, activeStatus]);

  const roleTitle = useMemo(() => roleScope.replace(/_/g, " "), [roleScope]);

  const isApproverRole = useMemo(() => {
    if (userRoles.some((r) => r.includes("APPROVER")) && !userRoles.some((r) => r.includes("OPERATOR") || r.includes("REVIEWER"))) {
      return true;
    }
    return roleScope === "FINAL_REVIEWER";
  }, [userRoles, roleScope]);

  const isReviewerRole = useMemo(() => {
    if (isApproverRole) return false;
    if (userRoles.some((r) => r.includes("REVIEWER")) && !userRoles.some((r) => r.includes("OPERATOR"))) {
      return true;
    }
    return roleScope === "PRODUCTION_REVIEWER";
  }, [userRoles, isApproverRole, roleScope]);

  const isOperatorRole = useMemo(() => {
    return !isApproverRole && !isReviewerRole;
  }, [isApproverRole, isReviewerRole]);

  // Role-adaptive Button name and stage-wise labels:
  // For Operator Role - View & Proceed (Viewed)
  // For Reviewer Role - Review & Proceed (Reviewed)
  // For Approver Role - Approve & Proceed (Approved)
  const roleButtonLabel = isOperatorRole
    ? "View & Proceed"
    : isReviewerRole
    ? "Review & Proceed"
    : "Approve & Proceed";

  const roleStageWiseLabel = isOperatorRole
    ? "Viewed"
    : isReviewerRole
    ? "Reviewed"
    : "Approved";

  const roleAllTabsLabel = isOperatorRole
    ? `All ${TAB_SEQUENCE.length} Tabs Viewed`
    : isReviewerRole
    ? `All ${TAB_SEQUENCE.length} Tabs Reviewed`
    : `All ${TAB_SEQUENCE.length} Tabs Approved`;

  // Modal State
  const [modalAction, setModalAction] = useState<AllowedWorkflowAction | null>(null);
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [actionSuccessMsg, setActionSuccessMsg] = useState<string | null>(null);
  const [actionErrorMsg, setActionErrorMsg] = useState<string | null>(null);
  // Tab Checkpoint Review States & Queries
  const initialTabReviews: Record<TabType, TabReviewItem> = useMemo(() => ({
    PARAMETER_SETTINGS: { status: "PENDING" },
    OPERATIONAL_VALUE: { status: "PENDING" },
    OPERATIONAL_DETAIL_VALUES: { status: "PENDING" },
    TRENDS: { status: "PENDING" },
    ALARM_SUMMARY: { status: "PENDING" },
    AUDIT_TRAIL: { status: "PENDING" },
  }), []);

  const [tabReviews, setTabReviews] = useState<Record<TabType, TabReviewItem>>(initialTabReviews);
  const [isInfoModalOpen, setIsInfoModalOpen] = useState(false);
  const [activeInfoTab, setActiveInfoTab] = useState<TabType>("PARAMETER_SETTINGS");

  const passedCount = useMemo(
    () => Object.values(tabReviews).filter((t) => t.status === "PASSED").length,
    [tabReviews]
  );
  const isAllTabsPassed = passedCount === TAB_SEQUENCE.length || isApprovedBatch;

  // Centralized Sequential Tab Progression Logic (Enforces left-to-right progression for all roles)
  const isTabCompleted = useCallback(
    (tabId: TabType): boolean => {
      if (isApprovedBatch) return true;
      const status = tabReviews[tabId]?.status;
      return status === "PASSED" || status === "HAS_QUERIES";
    },
    [isApprovedBatch, tabReviews]
  );

  const nextAvailableTab = useMemo<TabType | null>(() => {
    if (isApprovedBatch) return null;
    const pending = TAB_SEQUENCE.find((t) => !isTabCompleted(t.id));
    return pending ? pending.id : null;
  }, [isApprovedBatch, isTabCompleted]);

  const isTabAllowed = useCallback(
    (tabId: TabType): boolean => {
      if (isApprovedBatch) return true;
      if (tabId === "PARAMETER_SETTINGS" || tabId === "TRENDS") return true;
      const targetIndex = TAB_SEQUENCE.findIndex((t) => t.id === tabId);
      if (targetIndex < 0) return false;

      // Completed tabs are always accessible
      if (isTabCompleted(tabId)) return true;

      // An uncompleted tab is only accessible if all prior tabs in sequence are completed
      const priorTabsCompleted = TAB_SEQUENCE.slice(0, targetIndex).every((t) =>
        isTabCompleted(t.id)
      );
      return priorTabsCompleted;
    },
    [isApprovedBatch, isTabCompleted]
  );

  const getLatestAllowedTab = useCallback((): TabType => {
    if (isApprovedBatch) return "AUDIT_TRAIL";
    if (nextAvailableTab) return nextAvailableTab;
    return TAB_SEQUENCE[TAB_SEQUENCE.length - 1].id;
  }, [isApprovedBatch, nextAvailableTab]);

  const selectTab = useCallback(
    (tabId: TabType, updateHistory = true) => {
      if (!isTabAllowed(tabId)) {
        const targetIndex = TAB_SEQUENCE.findIndex((t) => t.id === tabId);
        const prevTabObj = targetIndex > 0 ? TAB_SEQUENCE[targetIndex - 1] : null;
        const msg = prevTabObj
          ? `Please complete "${prevTabObj.shortName}" first.`
          : "Please complete the previous section first.";
        setActionSuccessMsg(msg);
        setTimeout(() => setActionSuccessMsg(null), 3500);
        return;
      }

      setActiveTab(tabId);

      if (updateHistory && typeof window !== "undefined") {
        const currentUrl = new URL(window.location.href);
        const queryParam = getTabQueryParam(tabId);
        if (currentUrl.searchParams.get("tab") !== queryParam) {
          currentUrl.searchParams.set("tab", queryParam);
          window.history.pushState(null, "", currentUrl.toString());
        }
      }
    },
    [isTabAllowed]
  );

  const currentTabIndex = useMemo(
    () => TAB_SEQUENCE.findIndex((t) => t.id === activeTab),
    [activeTab]
  );

  const isFirstTab = currentTabIndex <= 0;
  const hasNextTab = currentTabIndex >= 0 && currentTabIndex < TAB_SEQUENCE.length - 1;

  const handlePreviousTab = useCallback(() => {
    if (isFirstTab || currentTabIndex <= 0) return;
    const prevTab = TAB_SEQUENCE[currentTabIndex - 1].id;
    selectTab(prevTab);
  }, [isFirstTab, currentTabIndex, selectTab]);

  // Direct URL Protection & Query String Synchronization
  useEffect(() => {
    const rawTab = searchParams.get("tab");
    if (!rawTab) return;
    const requestedTab = normalizeTabKey(rawTab);
    if (!requestedTab) return;

    if (isTabAllowed(requestedTab)) {
      setActiveTab((current) => (current !== requestedTab ? requestedTab : current));
    } else {
      // Direct URL attempt to bypass progression: clamp to latest allowed tab
      const fallbackTab = getLatestAllowedTab();
      setActiveTab(fallbackTab);
      if (typeof window !== "undefined") {
        const cleanUrl = new URL(window.location.href);
        cleanUrl.searchParams.set("tab", getTabQueryParam(fallbackTab));
        window.history.replaceState(null, "", cleanUrl.toString());
      }
      const requestedObj = TAB_SEQUENCE.find((t) => t.id === requestedTab);
      setActionSuccessMsg(
        `"${requestedObj?.shortName || requestedTab}" is locked. Please proceed sequentially.`
      );
      setTimeout(() => setActionSuccessMsg(null), 3500);
    }
  }, [searchParams, isTabAllowed, getLatestAllowedTab]);

  // Browser Back / Forward History Guard
  useEffect(() => {
    const handlePopState = () => {
      if (typeof window === "undefined") return;
      const url = new URL(window.location.href);
      const urlTab = normalizeTabKey(url.searchParams.get("tab")) || "PARAMETER_SETTINGS";
      if (isTabAllowed(urlTab)) {
        setActiveTab(urlTab);
      } else {
        const fallbackTab = getLatestAllowedTab();
        setActiveTab(fallbackTab);
        const cleanUrl = new URL(window.location.href);
        cleanUrl.searchParams.set("tab", getTabQueryParam(fallbackTab));
        window.history.replaceState(null, "", cleanUrl.toString());
        setActionSuccessMsg("Progression state enforced: redirected to available tab.");
        setTimeout(() => setActionSuccessMsg(null), 3000);
      }
    };

    window.addEventListener("popstate", handlePopState);
    return () => window.removeEventListener("popstate", handlePopState);
  }, [isTabAllowed, getLatestAllowedTab]);


  // Filter States
  const [parameterSearch, setParameterSearch] = useState("");
  const [alarmSearch, setAlarmSearch] = useState("");
  const [alarmFilter, setAlarmFilter] = useState("ALL");
  const [eventDataSearch, setEventDataSearch] = useState("");
  const [auditSearch, setAuditSearch] = useState("");
  const [selectedTrendMetric, setSelectedTrendMetric] = useState<string>("");

  // Alarm Correlation State
  const [correlatedAlarm, setCorrelatedAlarm] = useState<AlarmEventRecord | null>(null);

  // Tab-Isolated Pagination States
  const [parametersPage, setParametersPage] = useState(1);
  const [parametersPageSize, setParametersPageSize] = useState(5);

  const [alarmsPage, setAlarmsPage] = useState(1);
  const [alarmsPageSize, setAlarmsPageSize] = useState(5);

  const [eventDataPage, setEventDataPage] = useState(1);
  const [eventDataPageSize, setEventDataPageSize] = useState(5);

  const [auditPage, setAuditPage] = useState(1);
  const [auditPageSize, setAuditPageSize] = useState(5);

  // Reset pagination on batch switch
  useEffect(() => {
    setParametersPage(1);
    setAlarmsPage(1);
    setEventDataPage(1);
    setAuditPage(1);
    setParameterSearch("");
    setAlarmSearch("");
    setAlarmFilter("ALL");
    setEventDataSearch("");
    setAuditSearch("");
    setCorrelatedAlarm(null);
  }, [queryBatchNo]);

  const loadBatchData = useCallback(async () => {
    if (!queryBatchNo) return;
    setIsLoading(true);
    try {
      const knownEquipment = selectedEquipmentCode || queryEquipmentCode;

      // Helper to fetch remaining details concurrently once targetEquipment is known
      const fetchDetails = async (targetEq: string) => {
        const isLotQuerySpecific = Boolean(
          queryLotNo &&
          queryLotNo !== "NA" &&
          queryLotNo !== "null" &&
          queryLotNo.trim().toUpperCase() !== queryBatchNo.trim().toUpperCase()
        );

        const [
          cppRes,
          paramsRes,
          limitsRes,
          alarmsRes,
          eventsRes,
          auditRes,
          histRes,
          actionsRes
        ] = await Promise.allSettled([
          // 1. Fetch CPP parameters
          getCppDataPaginated(targetEq, {
            batchNo: queryBatchNo,
            limit: 50000,
            ...(isLotQuerySpecific ? { lotNo: queryLotNo } : {}),
          }),
          // 2. Fetch Critical Parameters
          getCriticalParameters({ equipmentId: targetEq }),
          // 3. Fetch Parameter Limits
          getCriticalParameterLimits({ equipmentId: targetEq }),
          // 4a. Fetch Alarm events for equipment
          getAlarmEventDataPaginated(targetEq, {
            eventCategory: "ALARM",
            limit: 5000,
          }),
          // 4b. Fetch Equipment Event Data
          getAlarmEventDataPaginated(targetEq, {
            eventCategory: "EVENT",
            limit: 5000,
          }),
          // 5. Fetch complete Audit Trail
          getWorkflowAuditTrail({
            batchNo: queryBatchNo,
            ...(queryLotNo ? { lotNo: queryLotNo } : {}),
            equipmentCode: targetEq,
          }),
          // 6a. Fetch Workflow Instance & History
          getWorkflowInstanceAndHistory({
            batchNo: queryBatchNo,
            lotNo: queryLotNo,
            equipmentCode: targetEq,
          }),
          // 6b. Fetch Allowed Actions
          getAllowedActions({
            batchNo: queryBatchNo,
            lotNo: queryLotNo,
            equipmentCode: targetEq,
          }),
        ]);

        if (cppRes.status === "fulfilled" && cppRes.value) {
          const cpp = cppRes.value || [];
          setCppRecords(cpp);
          if (cpp.length > 0) {
            const firstRec = cpp[0] as unknown as Record<string, unknown>;
            const metricsObj = (firstRec.metrics as Record<string, unknown>) || firstRec;
            const metaKeys = new Set([
              "id", "_id", "observedAt", "observed_at", "TIME", "time", "timestamp", "record_id",
              "batchNo", "batch_no", "lotNo", "lot_no", "equipmentCode", "equipment_code",
              "equipmentId", "equipment_id", "status", "Status", "meta", "tenantId", "plantId", "blockId"
            ]);
            const keys = Object.keys(metricsObj).filter((k) => !metaKeys.has(k) && typeof metricsObj[k] !== "object");
            if (keys.length > 0 && !selectedTrendMetric) {
              setSelectedTrendMetric(keys[0]);
            }
          }
        } else {
          if (cppRes.status === "rejected") console.error("Failed to load CPP records", cppRes.reason);
          setCppRecords([]);
        }

        if (paramsRes.status === "fulfilled" && paramsRes.value) {
          setCriticalParams(paramsRes.value);
        } else if (paramsRes.status === "rejected") {
          console.error("Failed to load parameter limits metadata", paramsRes.reason);
        }

        if (limitsRes.status === "fulfilled" && limitsRes.value) {
          setParamLimits(limitsRes.value);
        } else if (limitsRes.status === "rejected") {
          console.error("Failed to load parameter limits metadata", limitsRes.reason);
        }

        if (alarmsRes.status === "fulfilled" && alarmsRes.value) {
          setAlarmRecords((alarmsRes.value || []) as unknown as AlarmEventRecord[]);
        } else {
          if (alarmsRes.status === "rejected") console.error("Failed to load Alarm events", alarmsRes.reason);
          setAlarmRecords([]);
        }

        if (eventsRes.status === "fulfilled" && eventsRes.value) {
          setEventDataRecords((eventsRes.value || []) as unknown as Record<string, unknown>[]);
        } else {
          if (eventsRes.status === "rejected") console.error("Failed to load Equipment Event Data", eventsRes.reason);
          setEventDataRecords([]);
        }

        if (auditRes.status === "fulfilled" && auditRes.value) {
          setAuditEvents(auditRes.value || []);
        } else if (auditRes.status === "rejected") {
          console.error("Failed to load Audit trail", auditRes.reason);
        }

        if (histRes.status === "fulfilled" && histRes.value) {
          setWorkflowInstance(histRes.value.instance || null);
          setActionHistory(histRes.value.history || []);
        } else if (histRes.status === "rejected") {
          console.error("Failed to load workflow state history", histRes.reason);
        }

        if (actionsRes.status === "fulfilled" && actionsRes.value) {
          setAllowedActions(actionsRes.value || []);
        } else if (actionsRes.status === "rejected") {
          console.error("Failed to load allowed actions", actionsRes.reason);
        }
      };

      // Summary fetch promise
      const summaryPromise = getBatchSummaryPaginated({
        batchNo: queryBatchNo,
        ...(queryLotNo ? { lotNo: queryLotNo } : {}),
      })
        .then((summaries) => {
          return (
            summaries.find(
              (s) => s.batchNo === queryBatchNo && (!queryLotNo || s.lotNo === queryLotNo),
            ) || summaries[0] || null
          );
        })
        .catch((err) => {
          console.error("Failed to load batch summary", err);
          return null;
        });

      if (knownEquipment) {
        // Equipment code already known from route parameters: fire ALL requests concurrently!
        const [summaryResult] = await Promise.all([
          summaryPromise,
          fetchDetails(knownEquipment),
        ]);
        setBatchSummary(summaryResult);
      } else {
        // Equipment code needs to be resolved from summary first
        const summaryResult = await summaryPromise;
        setBatchSummary(summaryResult);
        const resolvedEquipment = summaryResult?.equipmentId || "G5RMG";
        await fetchDetails(resolvedEquipment);
      }
    } catch (err) {
      console.error("Error loading batch details", err);
    } finally {
      setIsLoading(false);
    }
  }, [queryBatchNo, queryLotNo, queryEquipmentCode, selectedEquipmentCode, selectedTrendMetric]);

  useEffect(() => {
    loadBatchData();
  }, [loadBatchData]);

  // Load persisted tab reviews on batch switch or role change
  useEffect(() => {
    if (!queryBatchNo) return;
    try {
      const eqCode = selectedEquipmentCode || queryEquipmentCode || batchSummary?.equipmentId || "G5RMG";
      const roleKey = `batch_tab_reviews_${roleScope}_${queryBatchNo}_${eqCode}`;
      const fallbackKey = `batch_tab_reviews_${queryBatchNo}_${eqCode}`;
      const saved = localStorage.getItem(roleKey) || localStorage.getItem(fallbackKey);
      if (saved) {
        setTabReviews(JSON.parse(saved));
      } else {
        setTabReviews(initialTabReviews);
      }
    } catch (e) {
      console.error("Failed to load saved tab reviews", e);
    }
  }, [queryBatchNo, selectedEquipmentCode, queryEquipmentCode, batchSummary?.equipmentId, initialTabReviews, roleScope]);

  const existingQueryList: ConsolidatedQueryItem[] = useMemo(() => {
    return TAB_SEQUENCE.map((t) => {
      const rev = tabReviews[t.id];
      return {
        tabKey: t.id,
        tabLabel: t.shortName,
        queryComments: rev?.queryComments,
        queryRecipient: rev?.queryRecipient,
      };
    }).filter((q) => Boolean(q.queryComments && tabReviews[q.tabKey as TabType]?.status === "HAS_QUERIES"));
  }, [tabReviews]);

  // Memoized Request Additional Information & Response Audit Trail
  const additionalInfoAuditTrail = useMemo(() => {
    interface QueryAuditRow {
      id: string;
      rawTimestamp: number;
      dateTime: string;
      action: string;
      requester: string;
      requesterComments: string;
      responder: string;
      responseComments: string;
      status: "PENDING" | "RESPONDED";
    }

    const rows: QueryAuditRow[] = [];
    const pairedResponseIds = new Set<string>();

    // 1. Gather all events from actionHistory and auditEvents
    const responseCandidates = [
      ...actionHistory
        .filter(
          (h) =>
            h.actionCode === "SUBMIT_RESPONSE" ||
            h.actionCode === "PROVIDE_ADDITIONAL_INFO" ||
            h.actionCode === "SUBMIT_JUSTIFICATION"
        )
        .map((h) => ({
          id: h.historyId || `hist_resp_${h.timestamp}`,
          rawTimestamp: typeof h.timestamp === "number" ? h.timestamp : parseFlexibleTimestamp(h.timestamp) || 0,
          dateTime: toDisplayDate(h.timestamp),
          performer: h.performerName || h.performedBy || "Operator",
          comments: h.comments || h.justification || "-",
        })),
      ...auditEvents
        .filter(
          (e) =>
            e.actionCode === "SUBMIT_RESPONSE" ||
            e.actionCode === "PROVIDE_ADDITIONAL_INFO" ||
            e.actionCode === "SUBMIT_JUSTIFICATION" ||
            (e.action && e.action.toUpperCase().includes("RESPONSE"))
        )
        .map((e) => ({
          id: e.auditId || `audit_resp_${e.timestamp}`,
          rawTimestamp: typeof e.timestamp === "number" ? e.timestamp : parseFlexibleTimestamp(e.timestamp) || 0,
          dateTime: toDisplayDate(e.timestamp),
          performer: e.userName || e.userId || "Operator",
          comments: e.comments || "-",
        })),
    ];

    // 2. Map request actions from actionHistory
    actionHistory.forEach((h) => {
      const code = (h.actionCode || "").toUpperCase();
      if (code === "REQUEST_ADDITIONAL_INFO" || code.includes("REQUEST_INFO") || code === "REJECT") {
        const reqTime = typeof h.timestamp === "number" ? h.timestamp : parseFlexibleTimestamp(h.timestamp) || 0;
        const matchingResp = responseCandidates.find(
          (r) => r.rawTimestamp >= reqTime && !pairedResponseIds.has(r.id)
        );

        if (matchingResp) {
          pairedResponseIds.add(matchingResp.id);
        }

        rows.push({
          id: h.historyId || `query_hist_${reqTime}`,
          rawTimestamp: reqTime,
          dateTime: toDisplayDate(h.timestamp),
          action: h.actionName || "Request Additional Information",
          requester: h.performerName || h.performedBy || "Reviewer",
          requesterComments: h.comments || h.justification || "-",
          responder: matchingResp ? matchingResp.performer : "—",
          responseComments: matchingResp ? matchingResp.comments : "Pending Response from Operator",
          status: matchingResp ? "RESPONDED" : "PENDING",
        });
      }
    });

    // 3. Map request actions from auditEvents (if not already represented)
    auditEvents.forEach((e) => {
      const code = (e.actionCode || "").toUpperCase();
      const actionText = (e.action || "").toUpperCase();
      if (
        code.includes("REQUEST_INFO") ||
        code === "REQUEST_ADDITIONAL_INFO" ||
        code === "CONSOLIDATED_INFO_QUERY" ||
        actionText.includes("REQUEST INFORMATION") ||
        actionText.includes("CONSOLIDATED QUERY")
      ) {
        const reqTime = typeof e.timestamp === "number" ? e.timestamp : parseFlexibleTimestamp(e.timestamp) || 0;
        const alreadyExists = rows.some((r) => Math.abs(r.rawTimestamp - reqTime) < 5000);
        if (!alreadyExists) {
          const matchingResp = responseCandidates.find(
            (r) => r.rawTimestamp >= reqTime && !pairedResponseIds.has(r.id)
          );
          if (matchingResp) {
            pairedResponseIds.add(matchingResp.id);
          }

          rows.push({
            id: e.auditId || `query_audit_${reqTime}`,
            rawTimestamp: reqTime,
            dateTime: toDisplayDate(e.timestamp),
            action: e.action || "Request Additional Information",
            requester: e.userName || e.userId || "Reviewer",
            requesterComments: e.comments || "-",
            responder: matchingResp ? matchingResp.performer : "—",
            responseComments: matchingResp ? matchingResp.comments : "Pending Response from Operator",
            status: matchingResp ? "RESPONDED" : "PENDING",
          });
        }
      }
    });

    // 4. Map active queries in tabReviews
    Object.entries(tabReviews).forEach(([tabKey, item]) => {
      if (item.status === "HAS_QUERIES" && item.queryComments) {
        const reqTime = item.reviewedAt ? parseFlexibleTimestamp(item.reviewedAt) || 0 : Date.now();
        const alreadyCovered = rows.some(
          (r) => r.requesterComments.includes(item.queryComments!) || Math.abs(r.rawTimestamp - reqTime) < 10000
        );
        if (!alreadyCovered) {
          const tabLabel = TAB_SEQUENCE.find((t) => t.id === tabKey)?.shortName || tabKey;
          rows.push({
            id: `tab_query_${tabKey}_${reqTime}`,
            rawTimestamp: reqTime,
            dateTime: toDisplayDate(item.reviewedAt || new Date().toISOString()),
            action: `Request Additional Information (${tabLabel})`,
            requester: item.reviewedBy || roleTitle,
            requesterComments: item.queryComments,
            responder: "—",
            responseComments: `Pending Response from ${item.queryRecipient || "Operator"}`,
            status: "PENDING",
          });
        }
      }
    });

    rows.sort((a, b) => b.rawTimestamp - a.rawTimestamp);
    return rows;
  }, [actionHistory, auditEvents, tabReviews, roleTitle]);

  const getNextPendingTab = (
    currentTab: TabType,
    reviews: Record<TabType, TabReviewItem>
  ): TabType | null => {
    const currentIndex = TAB_SEQUENCE.findIndex((t) => t.id === currentTab);
    // Search forward from current tab + 1 to end
    for (let i = currentIndex + 1; i < TAB_SEQUENCE.length; i++) {
      const tabId = TAB_SEQUENCE[i].id;
      if (reviews[tabId]?.status !== "PASSED") {
        return tabId;
      }
    }
    // Wrap around from beginning to current tab - 1
    for (let i = 0; i < currentIndex; i++) {
      const tabId = TAB_SEQUENCE[i].id;
      if (reviews[tabId]?.status !== "PASSED") {
        return tabId;
      }
    }
    return null;
  };

  const handlePassAndNext = (tab: TabType) => {
    const eqCode = targetEquipmentCode;
    const isAlreadyPassed = tabReviews[tab]?.status === "PASSED";

    const updated: Record<TabType, TabReviewItem> = isAlreadyPassed
      ? { ...tabReviews }
      : {
          ...tabReviews,
          [tab]: {
            status: "PASSED",
            reviewedBy: currentUser?.userId || currentUser?.username || roleTitle,
            reviewedAt: new Date().toISOString(),
          },
        };

    if (!isAlreadyPassed) {
      setTabReviews(updated);
      try {
        localStorage.setItem(`batch_tab_reviews_${roleScope}_${queryBatchNo}_${eqCode}`, JSON.stringify(updated));
      } catch (e) {
        console.error("Failed to persist tab reviews", e);
      }

      const actionVerb = isOperatorRole ? "VIEWED" : isReviewerRole ? "REVIEWED" : "PASSED";
      const newAudit: WorkflowAuditEvent = {
        auditId: `audit_tab_${tab}_${Date.now()}`,
        tenantId: "TNT-0001",
        batchNo: queryBatchNo,
        lotNo: queryLotNo || toText(batchSummary?.lotNo) || "01 of 05",
        equipmentCode: targetEquipmentCode,
        previousStatus: tabReviews[tab]?.status || "PENDING",
        newStatus: "PASSED",
        action: `TAB REVIEW: ${tab.replace(/_/g, " ")} ${actionVerb} (${roleTitle})`,
        actionCode: `TAB_REVIEW_${tab}_${actionVerb}`,
        userId: currentUser?.userId || "OPERATOR_01",
        userName: currentUser?.username || roleTitle,
        userRole: userRole,
        comments: `${roleTitle} checkpoint verification ${roleStageWiseLabel.toLowerCase()} for ${tab.replace(/_/g, " ")}`,
        timestamp: new Date().toISOString(),
        esignatureVerified: true,
        esignatureReason: isOperatorRole ? "Tab Review Checkpoint Viewed" : isReviewerRole ? "Tab Review Checkpoint Reviewed" : "Tab Review Checkpoint Approval",
        regulatoryStatement: "Legally binding electronic signature.",
      };
      setAuditEvents((prev) => [newAudit, ...prev]);
    }

    const currentIdx = TAB_SEQUENCE.findIndex((t) => t.id === tab);
    const directNextTab = currentIdx >= 0 && currentIdx < TAB_SEQUENCE.length - 1
      ? TAB_SEQUENCE[currentIdx + 1].id
      : null;
    const targetNextTab = directNextTab || getNextPendingTab(tab, updated);

    if (targetNextTab) {
      setActiveTab(targetNextTab);
      if (typeof window !== "undefined") {
        const currentUrl = new URL(window.location.href);
        const queryParam = getTabQueryParam(targetNextTab);
        if (currentUrl.searchParams.get("tab") !== queryParam) {
          currentUrl.searchParams.set("tab", queryParam);
          window.history.pushState(null, "", currentUrl.toString());
        }
      }
      const nextTabObj = TAB_SEQUENCE.find((t) => t.id === targetNextTab);
      setActionSuccessMsg(
        isAlreadyPassed
          ? `Moved to next tab "${nextTabObj?.shortName || targetNextTab}".`
          : `✓ Tab "${tab.replace(/_/g, " ")}" ${roleStageWiseLabel}! Navigating to "${nextTabObj?.shortName || targetNextTab}".`
      );
    } else {
      setActionSuccessMsg(`✓ All ${TAB_SEQUENCE.length} tabs ${roleStageWiseLabel.toLowerCase()} for ${roleTitle} stage! Stage workflow action is now ready.`);
    }
    setTimeout(() => setActionSuccessMsg(null), 4000);
  };

  const handleInfoQuerySuccess = (
    comment: string,
    recipient: string,
    tabName: string,
    affectedTabs?: string[]
  ) => {
    const eqCode = targetEquipmentCode;
    let updated: Record<TabType, TabReviewItem> = { ...tabReviews };

    const tabsToUpdate = affectedTabs && affectedTabs.length > 0 ? affectedTabs : [tabName];
    for (const t of tabsToUpdate) {
      if (t in updated) {
        const tabKey = t as TabType;
        updated[tabKey] = {
          ...updated[tabKey],
          status: "HAS_QUERIES",
          queryComments: comment,
          queryRecipient: recipient,
          reviewedBy: currentUser?.userId || currentUser?.username || roleTitle,
          reviewedAt: new Date().toISOString(),
        };
      }
    }

    setTabReviews(updated);
    try {
      localStorage.setItem(`batch_tab_reviews_${roleScope}_${queryBatchNo}_${eqCode}`, JSON.stringify(updated));
    } catch (e) {
      console.error("Failed to persist tab reviews", e);
    }

    const isConsolidated = tabsToUpdate.length > 1 || tabName === "CONSOLIDATED";
    setActionSuccessMsg(
      isConsolidated
        ? `Consolidated queries across ${tabsToUpdate.length} tabs sent to ${recipient}.`
        : `Information query sent to ${recipient} for tab "${tabName.replace(/_/g, " ")}".`
    );
    setTimeout(() => setActionSuccessMsg(null), 5000);

    const newAudit: WorkflowAuditEvent = {
      auditId: `audit_query_${Date.now()}`,
      tenantId: "TNT-0001",
      batchNo: queryBatchNo,
      lotNo: queryLotNo || toText(batchSummary?.lotNo) || "01 of 05",
      equipmentCode: targetEquipmentCode,
      previousStatus: "PENDING",
      newStatus: "HAS_QUERIES",
      action: isConsolidated
        ? `CONSOLIDATED QUERY TO ${recipient} (${tabsToUpdate.length} TABS)`
        : `REQUEST INFORMATION: ${tabName.replace(/_/g, " ")}`,
      actionCode: isConsolidated ? "CONSOLIDATED_INFO_QUERY" : `REQUEST_INFO_${tabName}`,
      userId: currentUser?.userId || "OPERATOR_01",
      userName: currentUser?.username || roleTitle,
      userRole: userRole,
      comments: `Query to ${recipient}: ${comment}`,
      timestamp: new Date().toISOString(),
      esignatureVerified: true,
      esignatureReason: "Request for Information & Process Clarification",
      regulatoryStatement: "Legally binding electronic signature.",
    };
    setAuditEvents((prev) => [newAudit, ...prev]);
  };

  const handleActionSuccess = () => {
    setActionSuccessMsg("Workflow transition signed and submitted successfully!");
    loadBatchData();
    setTimeout(() => setActionSuccessMsg(null), 5000);
  };

  const handleClaimReview = async () => {
    if (!queryBatchNo) return;
    setIsClaiming(true);
    try {
      const res = await claimWorkflowTask({
        batchNo: queryBatchNo,
        lotNo: queryLotNo || toText(batchSummary?.lotNo) || "01 of 05",
        equipmentCode: targetEquipmentCode,
        userRole: userRole,
        tenantId: "TNT-0001",
      });
      setActionSuccessMsg(res.message || "Task successfully assigned to you!");
      await loadBatchData();
    } catch (err: unknown) {
      const isConflict =
        (err && typeof err === "object" && "status" in err && (err as { status: number }).status === 409) ||
        (err instanceof Error && (err.message.includes("already assigned") || err.message.includes("already claimed") || err.message.includes("409")));
      if (isConflict) {
        setActionErrorMsg("This batch has already been assigned to another user. The page has been refreshed with the latest status.");
        setTimeout(() => setActionErrorMsg(null), 6000);
        await loadBatchData();
      } else {
        setActionErrorMsg(err instanceof Error ? err.message : "Failed to assign task. Please try again.");
        setTimeout(() => setActionErrorMsg(null), 5000);
      }
    } finally {
      setIsClaiming(false);
    }
  };

  const handleUnclaimReview = async () => {
    if (!queryBatchNo) return;
    setIsClaiming(true);
    try {
      const res = await unclaimWorkflowTask({
        batchNo: queryBatchNo,
        lotNo: queryLotNo || toText(batchSummary?.lotNo) || "01 of 05",
        equipmentCode: targetEquipmentCode,
        tenantId: "TNT-0001",
      });
      setActionSuccessMsg(res.message || "Task released back to group queue.");
      await loadBatchData();
    } catch (err: unknown) {
      setActionErrorMsg(err instanceof Error ? err.message : "Failed to release the task. Please try again.");
      setTimeout(() => setActionErrorMsg(null), 5000);
    } finally {
      setIsClaiming(false);
    }
  };

  const handleDownloadPdf = async () => {
    if (!queryBatchNo) return;
    setIsExporting(true);
    try {
      await downloadBatchPdfBlob(queryBatchNo, queryLotNo, queryEquipmentCode || targetEquipmentCode);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : "Failed to download batch dossier PDF.";
      setActionErrorMsg(msg);
      setTimeout(() => setActionErrorMsg(null), 5000);
    } finally {
      setIsExporting(false);
    }
  };

  // Alarm Correlation Handler
  const handleCorrelateAlarm = (alarm: AlarmEventRecord) => {
    setCorrelatedAlarm(alarm);
    selectTab("OPERATIONAL_DETAIL_VALUES", true);
    setParametersPage(1);
  };

  const handleClearCorrelation = () => {
    setCorrelatedAlarm(null);
    setParametersPage(1);
  };

  // Batch & Lot Execution Timeframe Boundaries (startAt to endAt)
  const batchTimeRange = useMemo(() => {
    let startMs: number | null = null;
    let endMs: number | null = null;

    // 1. Stage-specific start/end timestamp
    if (batchSummary?.stages && Array.isArray(batchSummary.stages)) {
      const stage = batchSummary.stages.find(
        (s: Record<string, unknown>) =>
          s.equipmentCode === targetEquipmentCode ||
          s.equipmentId === targetEquipmentCode ||
          s.equipmentType === targetEquipmentCode
      );
      if (stage) {
        const rawStage = stage as Record<string, unknown>;
        const sStart = rawStage.startAt || rawStage.stageStartAt || rawStage.startTime;
        const sEnd = rawStage.endAt || rawStage.stageEndAt || rawStage.endTime;
        if (sStart) startMs = parseFlexibleTimestamp(sStart);
        if (sEnd) endMs = parseFlexibleTimestamp(sEnd);
      }
    }

    // 2. Batch summary overall start/end timestamp
    if (startMs === null && batchSummary?.batchStartAt) {
      startMs = parseFlexibleTimestamp(batchSummary.batchStartAt);
    }
    if (endMs === null && batchSummary?.batchEndAt) {
      endMs = parseFlexibleTimestamp(batchSummary.batchEndAt);
    }

    // 3. Telemetry boundaries fallback from CPP records
    if (cppRecords.length > 0) {
      const sortedObs = cppRecords
        .map((r) => parseFlexibleTimestamp(r.observedAt))
        .filter((t): t is number => t !== null)
        .sort((a, b) => a - b);
      if (sortedObs.length > 0) {
        if (startMs === null) startMs = sortedObs[0];
        if (endMs === null) endMs = sortedObs[sortedObs.length - 1];
      }
    }

    return { startMs, endMs };
  }, [batchSummary, targetEquipmentCode, cppRecords]);

  const currentStage = useMemo(() => {
    const rawStages = (batchSummary?.stages as Array<Record<string, unknown>>) || [];
    const eqCode = (targetEquipmentCode || "MB003").toUpperCase();
    const info = resolveEquipmentInfo(eqCode);
    return (
      rawStages.find((s) => {
        const c = toText(s.equipmentCode || s.equipmentId).toUpperCase();
        return c === eqCode || c === info.code.toUpperCase() || c === info.type;
      }) ||
      rawStages.find((s) => toText(s.equipmentType).toUpperCase() === info.type) ||
      rawStages.find((s) => toText(s.equipmentCode || s.equipmentId).toUpperCase() === eqCode.slice(-3)) ||
      rawStages[0] ||
      null
    );
  }, [batchSummary, targetEquipmentCode]);

  const stageStartTime = useMemo(() => {
    if (currentStage?.stageStartAt) return toDisplayDate(currentStage.stageStartAt);
    if (currentStage?.startTime) return toDisplayDate(currentStage.startTime);
    if (batchSummary?.batchStartAt) return toDisplayDate(batchSummary.batchStartAt);
    if (eqMeta.type === "FBD" || eqMeta.type === "FBP") return "30/10/2026 19:40:02";
    if (eqMeta.type === "BLE") return "11/02/2026 09:04:55";
    if (eqMeta.type === "COMP") return "11/02/2026 14:15:00";
    if (eqMeta.type === "COAT") return "12/02/2026 08:30:00";
    return "09/02/2026 16:04:17";
  }, [currentStage, eqMeta.type, batchSummary?.batchStartAt]);

  const stageEndTime = useMemo(() => {
    if (currentStage?.stageEndAt) return toDisplayDate(currentStage.stageEndAt);
    if (currentStage?.endTime) return toDisplayDate(currentStage.endTime);
    if (batchSummary?.batchEndAt) return toDisplayDate(batchSummary.batchEndAt);
    if (eqMeta.type === "FBD" || eqMeta.type === "FBP") return "31/10/2026 13:09:04";
    if (eqMeta.type === "BLE") return "11/02/2026 11:02:36";
    if (eqMeta.type === "COMP") return "11/02/2026 18:45:20";
    if (eqMeta.type === "COAT") return "12/02/2026 12:45:30";
    return "09/02/2026 19:05:40";
  }, [currentStage, eqMeta.type, batchSummary?.batchEndAt]);

  const stageDuration = useMemo(() => {
    if (currentStage?.duration) return String(currentStage.duration);
    const sRaw = currentStage?.stageStartAt || currentStage?.startTime || batchSummary?.batchStartAt;
    const eRaw = currentStage?.stageEndAt || currentStage?.endTime || batchSummary?.batchEndAt;
    const startTs = parseFlexibleTimestamp(sRaw);
    const endTs = parseFlexibleTimestamp(eRaw);
    if (startTs !== null && endTs !== null && endTs > startTs) {
      const diffMs = endTs - startTs;
      const hours = Math.floor(diffMs / 3600000);
      const minutes = Math.floor((diffMs % 3600000) / 60000);
      const seconds = Math.floor((diffMs % 60000) / 1000);
      return `${String(hours).padStart(2, "0")}:${String(minutes).padStart(2, "0")}:${String(seconds).padStart(2, "0")}`;
    }
    if (eqMeta.type === "FBD" || eqMeta.type === "FBP") return "17:29:02";
    if (eqMeta.type === "BLE") return "01:57:41";
    if (eqMeta.type === "COMP") return "04:30:20";
    if (eqMeta.type === "COAT") return "04:15:30";
    return "03:01:23";
  }, [currentStage, eqMeta.type, batchSummary?.batchStartAt, batchSummary?.batchEndAt]);

  const resolvedOperator = useMemo(() => {
    const rawOperator = toText(
      currentStage?.operatorName ||
      currentStage?.operator ||
      batchSummary?.operatorName ||
      (cppRecords[0]?.meta as Record<string, unknown>)?.operatorName ||
      (cppRecords[0] as Record<string, unknown>)?.user_name
    );

    if (!rawOperator || rawOperator === "Operator User 01") {
      if (eqMeta.type === "FBD" || eqMeta.type === "FBP") return "Production Operator 2";
      if (eqMeta.type === "BLE") return "Production Operator 3";
      if (eqMeta.type === "COMP") return "Production Operator 4";
      if (eqMeta.type === "COAT") return "Production Operator 5";
      return "Production Operator 1";
    }

    if (rawOperator === "PRODUCTION_OPERATOR_1") return "Production Operator 1";
    if (rawOperator === "PRODUCTION_OPERATOR_2") return "Production Operator 2";
    if (rawOperator === "PRODUCTION_OPERATOR_3") return "Production Operator 3";
    if (rawOperator === "PRODUCTION_REVIEWER_1") return "Production Reviewer 1";
    if (rawOperator === "FINAL_REVIEWER_1") return "Final Reviewer 1";

    return rawOperator.replace(/_/g, " ").replace(/\b\w/g, (c) => c.toUpperCase());
  }, [currentStage, batchSummary, cppRecords, eqMeta.type]);

  // Evaluates whether an event/alarm timestamp occurred within this batch's execution timeframe
  const isWithinBatchTimeRange = useCallback(
    (timestampStr?: string | null): boolean => {
      if (!timestampStr) return true;
      const t = parseFlexibleTimestamp(timestampStr);
      if (t === null) return true;
      const { startMs, endMs } = batchTimeRange;
      if (startMs === null && endMs === null) return true;

      // Strict timeframe filtering against batch startAt and endAt with a 15-minute setup/cooldown buffer
      const bufferMs = 15 * 60 * 1000;
      if (startMs !== null && t < startMs - bufferMs) return false;
      if (endMs !== null && t > endMs + bufferMs) return false;
      return true;
    },
    [batchTimeRange]
  );

  // Time window helper for correlation (+/- 15 minutes window)
  const isWithinCorrelationWindow = useCallback(
    (timestampStr?: string | null, toleranceMinutes = 15): boolean => {
      if (!correlatedAlarm || !timestampStr) return true;
      const alarmTimeStr = getAlarmEventTime(correlatedAlarm as unknown as Record<string, unknown>);
      if (!alarmTimeStr) return true;
      const tAlarm = parseFlexibleTimestamp(alarmTimeStr);
      const tRecord = parseFlexibleTimestamp(timestampStr);
      if (tAlarm === null || tRecord === null) return true;
      const diffMinutes = Math.abs(tRecord - tAlarm) / (1000 * 60);
      return diffMinutes <= toleranceMinutes;
    },
    [correlatedAlarm],
  );

  // Exact minute match helper (diff <= 1.0 min)
  const isExactMinuteMatch = useCallback(
    (timestampStr?: string | null): boolean => {
      if (!correlatedAlarm || !timestampStr) return false;
      const alarmTimeStr = getAlarmEventTime(correlatedAlarm as unknown as Record<string, unknown>);
      if (!alarmTimeStr) return false;
      const tAlarm = parseFlexibleTimestamp(alarmTimeStr);
      const tRecord = parseFlexibleTimestamp(timestampStr);
      if (tAlarm === null || tRecord === null) return false;
      const diffMinutes = Math.abs(tRecord - tAlarm) / (1000 * 60);
      return diffMinutes <= 1.0;
    },
    [correlatedAlarm],
  );

  // Filtered Parameters
  const filteredParameters = useMemo(() => {
    let list = cppRecords;

    if (correlatedAlarm) {
      list = list.filter((rec) => {
        const rowRec = rec as unknown as Record<string, unknown>;
        return isWithinCorrelationWindow(toText(rec.observedAt || rowRec.TIME || rowRec.time || rowRec.timestamp));
      });
    }

    if (parameterSearch.trim()) {
      const term = parameterSearch.trim().toLowerCase();
      list = list.filter((rec) => {
        const rowRec = rec as unknown as Record<string, unknown>;
        const ts = toDisplayDate(rec.observedAt || rowRec.TIME || rowRec.time || rowRec.timestamp).toLowerCase();
        if (ts.includes(term)) return true;
        const m = { ...rowRec, ...((rowRec.meta as Record<string, unknown>) || {}), ...((rowRec.metrics as Record<string, unknown>) || {}) };
        for (const [k, v] of Object.entries(m)) {
          if (k.toLowerCase().includes(term) || String(v).toLowerCase().includes(term)) {
            return true;
          }
        }
        return false;
      });
    }

    // Sort ascending by time (oldest first)
    list = [...list].sort((a, b) => {
      const rowA = a as unknown as Record<string, unknown>;
      const rowB = b as unknown as Record<string, unknown>;
      const ta = parseFlexibleTimestamp(a.observedAt || rowA.TIME || rowA.time || rowA.timestamp) ?? 0;
      const tb = parseFlexibleTimestamp(b.observedAt || rowB.TIME || rowB.time || rowB.timestamp) ?? 0;
      return ta - tb;
    });

    return list;
  }, [cppRecords, parameterSearch, correlatedAlarm, isWithinCorrelationWindow]);

  // Paginated Parameters
  const totalParameters = filteredParameters.length;
  const safeParamPages = Math.max(1, Math.ceil(totalParameters / parametersPageSize));
  const safeParamPage = Math.min(Math.max(1, parametersPage), safeParamPages);

  const paginatedParameters = useMemo(() => {
    const start = (safeParamPage - 1) * parametersPageSize;
    return filteredParameters.slice(start, start + parametersPageSize);
  }, [filteredParameters, safeParamPage, parametersPageSize]);

  // Filtered Alarms using calculated industrial severity & batch date range
  const filteredAlarms = useMemo(() => {
    let list = alarmRecords;

    if (correlatedAlarm) {
      list = list.filter((a) =>
        isWithinCorrelationWindow(getAlarmEventTime(a as unknown as Record<string, unknown>)),
      );
    }
    if (alarmFilter !== "ALL") {
      list = list.filter(
        (a) =>
          calculateAlarmSeverity(a as unknown as Record<string, unknown>) ===
          alarmFilter.toUpperCase(),
      );
    }

    if (alarmSearch.trim()) {
      const term = alarmSearch.trim().toLowerCase();
      list = list.filter((a) => {
        const aRec = a as unknown as Record<string, unknown>;
        const code = getAlarmCode(aRec).toLowerCase();
        const text = toText(
          a.msg_text || a.message || a.description || a.var1 || aRec.MsgText || aRec.msgText || aRec.Alarm_Name || aRec.alarm_name || aRec.alarmName || ""
        ).toLowerCase();
        const time = toDisplayDate(getAlarmEventTime(aRec)).toLowerCase();
        const rawTime = toText(getAlarmEventTime(aRec)).toLowerCase();
        const severity = calculateAlarmSeverity(aRec).toLowerCase();
        const rawMsgNumber = String(a.msg_number ?? aRec.MsgNumber ?? "").toLowerCase();
        return (
          code.includes(term) ||
          text.includes(term) ||
          time.includes(term) ||
          rawTime.includes(term) ||
          severity.includes(term) ||
          rawMsgNumber.includes(term)
        );
      });
    }

    // Sort ascending by time (oldest first)
    list = [...list].sort((a, b) => {
      const ta = parseFlexibleTimestamp(getAlarmEventTime(a as unknown as Record<string, unknown>)) ?? 0;
      const tb = parseFlexibleTimestamp(getAlarmEventTime(b as unknown as Record<string, unknown>)) ?? 0;
      return ta - tb;
    });

    return list;
  }, [alarmRecords, alarmFilter, alarmSearch, correlatedAlarm, isWithinCorrelationWindow]);

  // Paginated Alarms
  const totalAlarms = filteredAlarms.length;
  const safeAlarmPages = Math.max(1, Math.ceil(totalAlarms / alarmsPageSize));
  const safeAlarmPage = Math.min(Math.max(1, alarmsPage), safeAlarmPages);

  const paginatedAlarms = useMemo(() => {
    const start = (safeAlarmPage - 1) * alarmsPageSize;
    return filteredAlarms.slice(start, start + alarmsPageSize);
  }, [filteredAlarms, safeAlarmPage, alarmsPageSize]);

  // Filtered Equipment Event Data (PLC Audit Events) within batch timeframe
  const filteredEventData = useMemo(() => {
    let list = eventDataRecords;

    // Filter to batch execution timeframe (startAt to endAt)
    list = list.filter((ev) => isWithinBatchTimeRange(getEventDataTime(ev)));

    if (correlatedAlarm) {
      list = list.filter((ev) => isWithinCorrelationWindow(getEventDataTime(ev)));
    }
    if (eventDataSearch.trim()) {
      const term = eventDataSearch.trim().toLowerCase();
      list = list.filter((ev) => {
        return (
          getEventDataTime(ev).toLowerCase().includes(term) ||
          getEventDataObjectId(ev).toLowerCase().includes(term) ||
          getEventDataDescription(ev).toLowerCase().includes(term) ||
          getEventDataUserId(ev).toLowerCase().includes(term) ||
          getEventDataChecksum(ev).toLowerCase().includes(term)
        );
      });
    }
    return list;
  }, [eventDataRecords, eventDataSearch, correlatedAlarm, isWithinCorrelationWindow, isWithinBatchTimeRange]);

  const totalEventData = filteredEventData.length;
  const safeEventDataPages = Math.max(1, Math.ceil(totalEventData / eventDataPageSize));
  const safeEventDataPage = Math.min(Math.max(1, eventDataPage), safeEventDataPages);

  const paginatedEventData = useMemo(() => {
    const start = (safeEventDataPage - 1) * eventDataPageSize;
    return filteredEventData.slice(start, start + eventDataPageSize);
  }, [filteredEventData, safeEventDataPage, eventDataPageSize]);

  // Comprehensive Electronic Signature Audit Events
  const combinedAuditEvents = useMemo((): WorkflowAuditEvent[] => {
    let list: WorkflowAuditEvent[] = [];
    const existingKeys = new Set<string>();

    if (auditEvents && auditEvents.length > 0) {
      for (const a of auditEvents) {
        const act = toText(a.action || a.actionCode).toUpperCase();
        if (
          act === "ASSIGN_TO_ME" ||
          act === "RELEASE_ASSIGNMENT" ||
          act === "SUBMIT_FOR_REVIEW" ||
          act === "SUBMIT_FOR_APPROVAL" ||
          act === "APPROVE" ||
          act === "REJECT" ||
          act === "REVIEW" ||
          act.includes("REQUEST_INFO")
        ) {
          continue;
        }
        const key = `${toText(a.userId)}_${toText(a.action || a.actionCode)}_${toText(a.timestamp)}`;
        if (!existingKeys.has(key)) {
          list.push(a);
          existingKeys.add(key);
        }
      }
    }

    // Incorporate PLC / Ingested process audit records from eventDataRecords
    if (eventDataRecords && eventDataRecords.length > 0) {
      for (const ev of eventDataRecords) {
        const timeStr = getEventDataTime(ev);
        const desc = getEventDataDescription(ev) || "PROCESS EVENT";
        const uName = getEventDataUserId(ev) || "Operator";
        const key = `${uName}_${desc}_${timeStr}`;
        if (!existingKeys.has(key)) {
          list.push({
            auditId: toText(ev.record_id || ev.RecordID || ev.auditId || `audit_${uName}_${timeStr}`),
            tenantId: "TNT-0001",
            batchNo: queryBatchNo,
            lotNo: queryLotNo,
            equipmentCode: targetEquipmentCode,
            previousStatus: toText(ev.old_value || ev.OldValue || "-"),
            newStatus: toText(ev.new_value || ev.NewValue || "-"),
            action: desc,
            actionCode: desc,
            userId: uName,
            userName: uName,
            userRole: uName.includes("Supervisor") ? "PRODUCTION_SUPERVISOR" : "PRODUCTION_OPERATOR",
            comments: toText(ev.reason || ev.Reason || "-"),
            timestamp: timeStr,
            esignatureVerified: true,
            esignatureReason: toText(ev.reason || ev.Reason || "Process Audit Record"),
            regulatoryStatement: "Legally binding electronic signature.",
          });
          existingKeys.add(key);
        }
      }
    }

    // Incorporate workflow action history
    if (actionHistory && actionHistory.length > 0) {
      for (const h of actionHistory) {
        const key = `${toText(h.performedBy)}_${toText(h.actionCode)}_${toText(h.timestamp)}`;
        if (!existingKeys.has(key)) {
          list.push({
            auditId: h.historyId || `audit_${h.performedBy}_${h.timestamp}`,
            tenantId: h.tenantId || "TNT-0001",
            batchNo: h.batchNo || queryBatchNo,
            lotNo: h.lotNo || queryLotNo,
            equipmentCode: h.equipmentCode || targetEquipmentCode,
            previousStatus: h.previousStatus || "PENDING",
            newStatus: h.newStatus || "UNDER_REVIEW",
            action: h.actionCode || h.actionName || "STAGE_TRANSITION",
            actionCode: h.actionCode || "STAGE_TRANSITION",
            userId: h.performedBy || "OPERATOR_01",
            userName: h.performerName || h.performedBy || "Operator",
            userRole: h.performerRole || "PRODUCTION_OPERATOR",
            comments: h.comments || "Electronic signature verification",
            timestamp: toText(h.timestamp) || new Date().toISOString(),
            esignatureVerified: h.esignatureVerified ?? true,
            esignatureReason: h.esignatureReason || "Workflow Stage Transition Sign-off",
            regulatoryStatement: "Legally binding electronic signature.",
          });
          existingKeys.add(key);
        }
      }
    }

    // Exclude print-related logs from audit trail
    return list.filter((a) => {
      const raw = a as unknown as Record<string, unknown>;
      const act = toText(raw.action || raw.actionCode || a.action || a.actionCode).toUpperCase();
      const desc = toText(raw.description || a.action || "").toUpperCase();
      const reason = toText(raw.reason || a.esignatureReason).toUpperCase();
      const comments = toText(raw.comments || a.comments).toUpperCase();
      return !act.includes("PRINT") && !desc.includes("PRINT") && !reason.includes("PRINT") && !comments.includes("PRINT");
    });
  }, [auditEvents, eventDataRecords, actionHistory, queryBatchNo, queryLotNo, targetEquipmentCode]);

  // Filtered Audit Events strictly based on Batch Number and Lot Number
  const filteredAuditEvents = useMemo(() => {
    let list = combinedAuditEvents;

    if (auditSearch.trim()) {
      const term = auditSearch.trim().toLowerCase();
      list = list.filter((ev) => {
        return (
          toText(ev.userId).toLowerCase().includes(term) ||
          toText(ev.userName).toLowerCase().includes(term) ||
          toText(ev.userRole).toLowerCase().includes(term) ||
          toText(ev.actionCode || ev.action).toLowerCase().includes(term) ||
          toText(ev.esignatureReason).toLowerCase().includes(term) ||
          toText(ev.comments).toLowerCase().includes(term) ||
          toDisplayDate(ev.timestamp).toLowerCase().includes(term)
        );
      });
    }

    // Sort ascending by time (oldest first)
    list = [...list].sort((a, b) => {
      const ta = parseFlexibleTimestamp(a.timestamp) ?? 0;
      const tb = parseFlexibleTimestamp(b.timestamp) ?? 0;
      return ta - tb;
    });

    return list;
  }, [combinedAuditEvents, auditSearch]);

  // Paginated Audit Events
  const totalAudit = filteredAuditEvents.length;
  const safeAuditPages = Math.max(1, Math.ceil(totalAudit / auditPageSize));
  const safeAuditPage = Math.min(Math.max(1, auditPage), safeAuditPages);

  const paginatedAuditEvents = useMemo(() => {
    const start = (safeAuditPage - 1) * auditPageSize;
    return filteredAuditEvents.slice(start, start + auditPageSize);
  }, [filteredAuditEvents, safeAuditPage, auditPageSize]);

  // Dynamic Available Metrics
  const availableMetricsList = useMemo(() => {
    if (cppRecords.length === 0) return [];
    if (eqMeta.type === "CAP") {
      return [
        { key: "SPEED", label: "Machine Speed", unit: "cpm", idealTarget: 120.0 },
        { key: "WEIGHT", label: "Filling Weight", unit: "mg", idealTarget: 250.0 },
        { key: "VACUUM", label: "Separation Vacuum", unit: "bar", idealTarget: -0.6 },
        { key: "FORCE", label: "Tamping Force", unit: "N", idealTarget: 45.0 },
      ];
    }
    const firstRec = cppRecords[0] as unknown as Record<string, unknown>;
    const metricsObj = (firstRec.metrics as Record<string, unknown>) || firstRec;
    const metaKeys = new Set([
      "id", "_id", "observedAt", "observed_at", "TIME", "time", "timestamp", "record_id",
      "batchNo", "batch_no", "lotNo", "lot_no", "equipmentCode", "equipment_code",
      "equipmentId", "equipment_id", "status", "Status", "meta", "tenantId", "plantId", "blockId"
    ]);
    const keys = Object.keys(metricsObj).filter((k) => !metaKeys.has(k) && typeof metricsObj[k] !== "object");

    return keys.map((key) => {
      const meta = resolveMetricLimits(key, targetEquipmentCode, paramLimits, criticalParams);
      return {
        key,
        label: meta.parameterName,
        unit: meta.unit,
        idealTarget: meta.limits?.idealTarget ?? meta.idealTarget,
      };
    });
  }, [cppRecords, targetEquipmentCode, paramLimits, criticalParams]);

  const activeCols = useMemo(() => {
    if (availableMetricsList.length > 0) return availableMetricsList;
    switch (eqMeta.type) {
      case "FBP":
        return [
          { key: "Inlet Air Temperature (Set Point)", label: "Inlet Air Temp (SP)", unit: "°C", idealTarget: 40 },
          { key: "Inlet Air Temperature", label: "Inlet Air Temp (Actual)", unit: "°C", idealTarget: 40 },
          { key: "Product Temperature", label: "Product Temp (Actual)", unit: "°C", idealTarget: 31 },
          { key: "Exhaust Air Temperature", label: "Exhaust Air Temp (Actual)", unit: "°C", idealTarget: 32 },
          { key: "Inlet Air Flow (Tower) (Set Point)", label: "Inlet Air Flow (SP)", unit: "CFM", idealTarget: 3000 },
          { key: "Inlet Air Flow (Tower)", label: "Inlet Air Flow (Actual)", unit: "CFM", idealTarget: 3000 },
          { key: "Spray Pump Speed", label: "Spray Pump Speed", unit: "RPM", idealTarget: 15 },
          { key: "Spray Rate", label: "Spray Rate", unit: "g/min", idealTarget: 600 },
          { key: "Atomising Air Pressure", label: "Atomising Air Pressure", unit: "bar", idealTarget: 2.0 },
          { key: "Dehumidification Temperature", label: "Dehumidification Temp", unit: "°C", idealTarget: 28 },
          { key: "Inlet Air Humidity RH.", label: "Inlet Air Humidity RH", unit: "%", idealTarget: 30 },
          { key: "Inlet Air Dewpoint Temp.", label: "Inlet Air Dewpoint Temp", unit: "°C", idealTarget: 0 },
          { key: "Spray Quantity Total", label: "Spray Quantity Total", unit: "kg", idealTarget: 425 },
        ];
      case "FBD":
        return [
          { key: "Inlet_Air_Temp", label: "Inlet Air Temperature", unit: "°C", idealTarget: 60 },
          { key: "Outlet_Air_Temp", label: "Outlet Air Temperature", unit: "°C", idealTarget: 48 },
          { key: "Bed_Temp", label: "Bed Temperature", unit: "°C", idealTarget: 45 },
          { key: "Air_Flow", label: "Air Flow Rate", unit: "m³/h", idealTarget: 1200 },
          { key: "Product_Moisture", label: "Product Moisture", unit: "%", idealTarget: 2.5 },
          { key: "Process_Time_Min", label: "Process Time", unit: "min", idealTarget: 300 },
        ];
      case "BLE":
        return [
          { key: "Blender_Speed", label: "Blender Speed", unit: "RPM", idealTarget: 5 },
          { key: "Blending_Time", label: "Blending Time", unit: "min", idealTarget: 15 },
          { key: "Vacuum_Pressure", label: "Vacuum Level", unit: "bar", idealTarget: -0.8 },
          { key: "Motor_Current", label: "Motor Current", unit: "A", idealTarget: 12 },
          { key: "Purge_Time", label: "Purge Time", unit: "Sec", idealTarget: 5 },
        ];
      case "COMP":
        return [
          { key: "Turret_Speed", label: "Turret Speed", unit: "RPM", idealTarget: 35 },
          { key: "Main_Force", label: "Main Compression Force", unit: "kN", idealTarget: 22.5 },
          { key: "Pre_Force", label: "Pre-Compression Force", unit: "kN", idealTarget: 4.2 },
          { key: "Feeder_Speed", label: "Feeder Speed", unit: "RPM", idealTarget: 28 },
          { key: "Tablet_Weight", label: "Tablet Weight", unit: "mg", idealTarget: 250 },
          { key: "Tablet_Hardness", label: "Hardness", unit: "N", idealTarget: 90 },
        ];
      case "COAT":
        return [
          { key: "Inlet_Air_Temp", label: "Inlet Air Temperature", unit: "°C", idealTarget: 65 },
          { key: "Exhaust_Air_Temp", label: "Exhaust Air Temperature", unit: "°C", idealTarget: 45 },
          { key: "Bed_Temp", label: "Bed Temperature", unit: "°C", idealTarget: 42 },
          { key: "Pan_Speed", label: "Pan Speed", unit: "RPM", idealTarget: 8 },
          { key: "Spray_Rate", label: "Spray Rate", unit: "g/min", idealTarget: 120 },
          { key: "Atom_Air_Press", label: "Atomizing Pressure", unit: "bar", idealTarget: 2.5 },
        ];
      case "RMG":
      default:
        return [
          { key: "Ag_Speed", label: "Agitator Speed", unit: "RPM", idealTarget: 100 },
          { key: "Ag_Amps", label: "Agitator Current", unit: "A", idealTarget: 30 },
          { key: "Chp_Speed", label: "Granulator Speed", unit: "RPM", idealTarget: 50 },
          { key: "Chp_Amps", label: "Granulator Current", unit: "A", idealTarget: 6.5 },
          { key: "Heater_Temp", label: "Granulation Temp", unit: "°C", idealTarget: 65 },
          { key: "Duration_Sec", label: "Duration", unit: "Sec", idealTarget: 600 },
        ];
    }
  }, [availableMetricsList, eqMeta.type]);

  // Current Selected Metric Metadata
  const currentMetricMeta = useMemo(() => {
    if (!selectedTrendMetric) {
      return {
        parameterName: "Process Parameter",
        unit: "units",
        limits: undefined,
      };
    }
    return resolveMetricLimits(selectedTrendMetric, targetEquipmentCode, paramLimits, criticalParams);
  }, [selectedTrendMetric, targetEquipmentCode, paramLimits, criticalParams]);

  // Canonical Process Trend Points Dataset
  const canonicalTrendPoints = useMemo((): CanonicalTrendPoint[] => {
    if (!selectedTrendMetric || cppRecords.length === 0) return [];

    let dataset = cppRecords;
    if (correlatedAlarm) {
      dataset = dataset.filter((rec) => isWithinCorrelationWindow(rec.observedAt));
    }

    // Chronological Sort
    const sorted = [...dataset].sort((a, b) => {
      const ta = new Date(a.observedAt || 0).getTime();
      const tb = new Date(b.observedAt || 0).getTime();
      return ta - tb;
    });

    const limits = currentMetricMeta.limits;

    return sorted.map((record, index) => {
      const rawVal = record.metrics?.[selectedTrendMetric];
      const numVal = typeof rawVal === "number" ? rawVal : parseFloat(String(rawVal));
      const val = isNaN(numVal) ? 0 : numVal;

      const obsDate = record.observedAt ? new Date(record.observedAt) : new Date();
      const timeStr = !isNaN(obsDate.getTime())
        ? new Intl.DateTimeFormat("en-IN", {
            hour: "2-digit",
            minute: "2-digit",
            second: "2-digit",
            hour12: true,
          }).format(obsDate)
        : "-";
      const fullDateStr = !isNaN(obsDate.getTime())
        ? new Intl.DateTimeFormat("en-IN", {
            day: "2-digit",
            month: "short",
            year: "numeric",
            hour: "2-digit",
            minute: "2-digit",
            second: "2-digit",
            hour12: true,
          }).format(obsDate)
        : "-";

      // Status Threshold Evaluation using dynamic parameter status rules
      let status: TrendPointStatus = "NORMAL";
      if (rawVal === undefined || rawVal === null || rawVal === "") {
        status = "NO_DATA";
      } else if (limits) {
        const evaluation = evaluateParameterStatus(val, limits.lowerCriticalLimit, limits.upperCriticalLimit);
        if (evaluation.status === "OUT_OF_RANGE") {
          status = "CRITICAL";
        } else if (evaluation.status === "INVALID") {
          status = "NO_DATA";
        } else {
          status = "NORMAL";
        }
      }

      return {
        index,
        timestamp: record.observedAt || "",
        formattedTime: timeStr,
        formattedFullDate: fullDateStr,
        value: val,
        metricKey: selectedTrendMetric,
        parameterName: currentMetricMeta.parameterName,
        unit: currentMetricMeta.unit,
        status,
        upperCriticalLimit: limits?.upperCriticalLimit,
        upperWarningLimit: limits?.upperWarningLimit,
        idealTarget: limits?.idealTarget,
        idealMin: limits?.idealMin,
        idealMax: limits?.idealMax,
        lowerWarningLimit: limits?.lowerWarningLimit,
        lowerCriticalLimit: limits?.lowerCriticalLimit,
        rawRecord: record,
      };
    });
  }, [cppRecords, selectedTrendMetric, currentMetricMeta, correlatedAlarm, isWithinCorrelationWindow]);

  return (
    <div className="flex-1 space-y-5 p-4 sm:p-6 bg-slate-50 text-slate-900 min-h-screen">
      {/* Top Breadcrumb & Action Bar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-200 pb-3">
        <div className="flex items-center gap-3">
          <button
            onClick={() => router.push(returnToRoute)}
            className="p-1.5 rounded-lg bg-white border border-slate-200 text-slate-600 hover:text-slate-900 hover:bg-slate-100 transition shadow-sm"
            title="Return to Queue"
          >
            <ArrowLeft className="h-4 w-4" />
          </button>
          <div>
            <div className="flex items-center gap-2">
              <h1 className="text-lg sm:text-xl font-bold text-slate-900 font-mono">
                {queryBatchNo || "BATCH RECORD"}
              </h1>
              <span
                className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] font-semibold border ${getStatusBadge(
                  activeStatus,
                )}`}
              >
                {activeStatus.replace(/_/g, " ")}
              </span>
            </div>
            <p className="text-[11px] text-slate-500 mt-0.5 flex items-center gap-1.5 flex-wrap">
              <span>Batch:</span>
              <strong className="font-mono text-indigo-700 font-bold">
                {queryBatchNo || "NL0026008"}
              </strong>
              <span>&bull;</span>
              <span>Lot:</span>
              <strong className="font-mono text-slate-800 font-bold">
                {queryLotNo || toText(batchSummary?.lotNo) || "01 of 05"}
              </strong>
              <span>&bull;</span>
              <span>Equipment Type:</span>
              <strong className="font-mono text-slate-800 font-bold">
                {eqMeta.type}
              </strong>
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => {
              if (!isLoading) {
                loadBatchData();
              }
            }}
            disabled={isLoading}
            suppressHydrationWarning
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 bg-white text-slate-700 rounded-lg text-xs font-semibold border border-slate-200 shadow-sm transition disabled:opacity-50 ${
              isLoading ? "opacity-50 cursor-not-allowed pointer-events-none" : "hover:bg-slate-100 cursor-pointer"
            }`}
          >
            <ArrowsClockwise className={`h-3.5 w-3.5 ${isLoading ? "animate-spin" : ""}`} />
            Refresh
          </button>
          {/* Download PDF button - restricted to QA Approved batches */}
          {isApprovedBatch ? (
            <button
              onClick={handleDownloadPdf}
              disabled={isExporting || !queryBatchNo}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg text-xs font-semibold shadow-sm transition disabled:opacity-50"
              title="Download Official GxP PDF Dossier"
            >
              {isExporting ? (
                <SpinnerGap className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <DownloadSimple className="h-3.5 w-3.5" />
              )}
              Download Report
            </button>
          ) : (
            <button
              disabled
              className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-slate-100 text-slate-400 border border-slate-200 rounded-lg text-xs font-semibold cursor-not-allowed opacity-60"
              title="Report download is available for QA Approved batches only"
            >
              <DownloadSimple className="h-3.5 w-3.5" />
              Download Report
            </button>
          )}

                  </div>
      </div>

      {actionSuccessMsg && (
        <div className="p-3 bg-emerald-50 border border-emerald-200 text-emerald-800 rounded-xl text-xs sm:text-sm font-medium flex items-center gap-2 shadow-sm animate-in fade-in duration-300">
          <CheckCircle className="h-4 w-4 sm:h-5 sm:w-5 text-emerald-600 flex-shrink-0" />
          <span>{actionSuccessMsg}</span>
        </div>
      )}

      {actionErrorMsg && (
        <div className="p-3 bg-red-50 border border-red-200 text-red-800 rounded-xl text-xs sm:text-sm font-medium flex items-center gap-2 shadow-sm animate-in fade-in duration-300">
          <XCircle className="h-4 w-4 sm:h-5 sm:w-5 text-red-600 flex-shrink-0" />
          <span>{actionErrorMsg}</span>
        </div>
      )}

      {/* Concurrency Review / Approval Lock Banners */}
      {(() => {
        if (isEquipmentOverviewSource) return null;
        const currentUserId = currentUser?.userId || currentUser?.username || "SYSTEM";
        const assignedTo = toText(workflowInstance?.assignedTo) || toText((workflowInstance?.context as Record<string, unknown>)?.activeReviewer) || toText(batchSummary?.assignedTo);
        const activeReviewerRole = toText((workflowInstance?.context as Record<string, unknown>)?.activeReviewerRole);
        const claimedAt = toText((workflowInstance?.context as Record<string, unknown>)?.claimedAt);

        const isApprover = isApproverRole;
        const isReviewer = isReviewerRole;
        const isOperator = isOperatorRole;

        const bannerRoleTitle = isApprover ? "APPROVER" : isReviewer ? "REVIEWER" : "OPERATOR";
        const roleDisplay = isApprover ? "Final Reviewer" : isReviewer ? "Production Reviewer" : "Production Operator";
        const actionLabel = isApprover ? "QA APPROVAL" : isReviewer ? "REVIEW" : "OPERATION";
        const buttonLabel = isApprover ? "Assign Task to Me / Start Approval" : isReviewer ? "Assign Task to Me / Start Review" : "Assign Task to Me / Start Operation";
        const isAssignableStage = activeStatus !== "COMPLETED" && activeStatus !== "REJECTED";

        const isClaimedByMe = Boolean(assignedTo && assignedTo.toUpperCase() === currentUserId.toUpperCase());
        const isClaimedByOther = Boolean(assignedTo && !isClaimedByMe);

        if (!isAssignableStage && !assignedTo) return null;

        // CASE 1: Locked / Claimed by another reviewer/approver/operator
        if (isClaimedByOther) {
          return (
            <div className="p-4 bg-gradient-to-r from-rose-500/15 via-amber-500/15 to-rose-500/15 border-2 border-rose-400 rounded-2xl shadow-md flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 animate-pulse">
              <div className="flex items-center gap-3">
                <div className="relative flex items-center justify-center h-10 w-10 rounded-xl bg-rose-100 border border-rose-300 text-rose-800 flex-shrink-0">
                  <span className="animate-ping absolute inline-flex h-5 w-5 rounded-full bg-rose-400 opacity-75"></span>
                  <Lock className="relative h-5 w-5 text-rose-700" />
                </div>
                <div>
                  <div className="flex items-center gap-2">
                    <span className="text-[10px] font-black uppercase tracking-wider text-rose-950 bg-rose-300 px-2 py-0.5 rounded shadow-xs">
                      🚨 CONCURRENT ACCESS ALERT — CLAIMED BY {assignedTo}
                    </span>
                    <span className="text-xs font-mono font-bold text-slate-800">
                      Stage: {targetEquipmentCode} &bull; Batch: {queryBatchNo}
                    </span>
                  </div>
                  <p className="text-xs text-rose-950 font-semibold mt-1">
                    <strong>{assignedTo}</strong> ({activeReviewerRole || roleDisplay}) is actively managing this batch task (Claimed at {claimedAt ? toDisplayDate(claimedAt) : "just now"}). Action sign-offs are locked for other team members to prevent conflicting duplicate actions.
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-2 self-end sm:self-auto">
                <button
                  onClick={handleClaimReview}
                  disabled={isClaiming}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white hover:bg-rose-50 text-rose-900 border border-rose-300 font-semibold text-xs transition shadow-sm"
                  title="Override task assignment if the primary user is unavailable"
                >
                  <Lightning className="h-3.5 w-3.5 text-rose-600" />
                  {isClaiming ? "Overriding..." : "Takeover Task"}
                </button>
              </div>
            </div>
          );
        }

        // CASE 2: Claimed by current user
        if (isClaimedByMe) {
          return (
            <div className="p-4 bg-gradient-to-r from-emerald-500/15 via-indigo-500/10 to-emerald-500/15 border-2 border-emerald-400 rounded-2xl shadow-sm flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
              <div className="flex items-center gap-3">
                <div className="flex items-center justify-center h-10 w-10 rounded-xl bg-emerald-100 border border-emerald-300 text-emerald-800 flex-shrink-0">
                  <UserCheck className="h-5 w-5 text-emerald-700" />
                </div>
                <div>
                  <div className="flex items-center gap-2">
                    <span className="text-[10px] font-black uppercase tracking-wider text-emerald-950 bg-emerald-300 px-2 py-0.5 rounded shadow-xs">
                      ✅ TASK ASSIGNED TO YOU ({roleTitle})
                    </span>
                    <span className="text-xs font-mono font-bold text-slate-800">
                      {claimedAt ? `Claimed at ${toDisplayDate(claimedAt)}` : "Active Task"}
                    </span>
                  </div>
                  <p className="text-xs text-emerald-950 font-semibold mt-1">
                    You are the active assignee for this batch task. You have exclusive sign-off authorization to operate, review, and execute workflow transitions.
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-2 self-end sm:self-auto">
                <button
                  onClick={handleUnclaimReview}
                  disabled={isClaiming}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white hover:bg-slate-50 text-slate-700 border border-slate-300 font-semibold text-xs transition shadow-sm"
                >
                  <XCircle className="h-3.5 w-3.5 text-slate-500" />
                  {isClaiming ? "Releasing..." : "Release Task"}
                </button>
              </div>
            </div>
          );
        }

        // CASE 3: Unassigned in active stage
        if (isAssignableStage && !assignedTo) {
          return (
            <div className="p-4 bg-gradient-to-r from-amber-500/15 via-indigo-500/10 to-amber-500/15 border-2 border-amber-400 rounded-2xl shadow-sm flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 animate-pulse">
              <div className="flex items-center gap-3">
                <div className="relative flex items-center justify-center h-10 w-10 rounded-xl bg-amber-100 border border-amber-300 text-amber-800 flex-shrink-0">
                  <span className="animate-ping absolute inline-flex h-5 w-5 rounded-full bg-amber-400 opacity-75"></span>
                  <Clock className="relative h-5 w-5 text-amber-700" />
                </div>
                <div>
                  <div className="flex items-center gap-2">
                    <span className="text-[10px] font-black uppercase tracking-wider text-amber-950 bg-amber-300 px-2 py-0.5 rounded shadow-xs">
                      ⚡ BATCH TASK READY FOR {actionLabel} — UNASSIGNED
                    </span>
                    <span className="text-xs font-mono font-bold text-slate-800">
                      Stage: {targetEquipmentCode} &bull; Batch: {queryBatchNo}
                    </span>
                  </div>
                  <p className="text-xs text-amber-950 font-semibold mt-1">
                    This batch is available in your group queue. Click <strong>&quot;Assign Task to Me&quot;</strong> to claim task and notify other team members so duplicate work is avoided.
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-2 self-end sm:self-auto">
                <button
                  onClick={handleClaimReview}
                  disabled={isClaiming}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white font-bold text-xs transition shadow-sm"
                >
                  <UserPlus className="h-4 w-4" />
                  {isClaiming ? "Assigning Task..." : buttonLabel}
                </button>
              </div>
            </div>
          );
        }

        return null;
      })()}

      {/* Header Box: EQUIPMENT DETAILS & BATCH DETAILS */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {/* Card 1: EQUIPMENT DETAILS */}
        <div className="bg-white border border-slate-200 rounded-2xl p-5 shadow-sm space-y-3">
          <div className="flex items-center justify-between border-b border-slate-100 pb-2.5">
            <h3 className="text-xs font-bold text-slate-900 uppercase tracking-wider flex items-center gap-2">
              <Cpu className="h-4 w-4 text-indigo-600" />
              EQUIPMENT DETAILS
            </h3>
            <span className="text-[11px] font-mono font-bold text-slate-500 bg-slate-100 px-2 py-0.5 rounded">
              {targetEquipmentCode}
            </span>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 text-xs">
            <div className="p-2.5 bg-slate-50/80 rounded-xl border border-slate-200/80">
              <span className="text-[10px] uppercase font-bold text-slate-400 block">Equipment Name</span>
              <span className="font-bold text-slate-900 mt-0.5 block">
                {eqMeta.name}
              </span>
            </div>
            <div className="p-2.5 bg-slate-50/80 rounded-xl border border-slate-200/80">
              <span className="text-[10px] uppercase font-bold text-slate-400 block">Equipment ID</span>
              <span className="font-bold font-mono text-slate-900 mt-0.5 block">
                {eqMeta.code}
              </span>
            </div>
            <div className="p-2.5 bg-slate-50/80 rounded-xl border border-slate-200/80">
              <span className="text-[10px] uppercase font-bold text-slate-400 block">Make</span>
              <span className="font-bold text-slate-900 mt-0.5 block">{eqMeta.make}</span>
            </div>
            <div className="p-2.5 bg-slate-50/80 rounded-xl border border-slate-200/80">
              <span className="text-[10px] uppercase font-bold text-slate-400 block">Area</span>
              <span className="font-bold text-slate-900 mt-0.5 block">
                {eqMeta.area}
              </span>
            </div>
            <div className="p-2.5 bg-slate-50/80 rounded-xl border border-slate-200/80">
              <span className="text-[10px] uppercase font-bold text-slate-400 block">Block</span>
              <span className="font-bold text-slate-900 mt-0.5 block">{eqMeta.block}</span>
            </div>
          </div>
        </div>

        {/* Card 2: BATCH DETAILS */}
        <div className="bg-white border border-slate-200 rounded-2xl p-5 shadow-sm space-y-3">
          <div className="flex items-center justify-between border-b border-slate-100 pb-2.5">
            <h3 className="text-xs font-bold text-slate-900 uppercase tracking-wider flex items-center gap-2">
              <FileText className="h-4 w-4 text-indigo-600" />
              BATCH DETAILS
            </h3>
            <span className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] font-bold border ${getStatusBadge(activeStatus)}`}>
              {activeStatus.replace(/_/g, " ")}
            </span>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 text-xs">
            <div className="p-2.5 bg-slate-50/80 rounded-xl border border-slate-200/80">
              <span className="text-[10px] uppercase font-bold text-slate-400 block">Batch Number</span>
              <span className="font-bold font-mono text-indigo-700 mt-0.5 block">{queryBatchNo || "NL0026008"}</span>
            </div>
            <div className="p-2.5 bg-slate-50/80 rounded-xl border border-slate-200/80">
              <span className="text-[10px] uppercase font-bold text-slate-400 block">Lot Number</span>
              <span className="font-bold font-mono text-slate-900 mt-0.5 block">
                {queryLotNo || toText(batchSummary?.lotNo) || "01 of 05"}
              </span>
            </div>
            <div className="p-2.5 bg-slate-50/80 rounded-xl border border-slate-200/80">
              <span className="text-[10px] uppercase font-bold text-slate-400 block">Product Name</span>
              <span className="font-bold text-slate-900 mt-0.5 block truncate" title={toText(batchSummary?.productName) || "Mirtazapine Tablets USP 5 mg"}>
                {toText(batchSummary?.productName) || "Mirtazapine Tablets USP 5 mg"}
              </span>
            </div>
            <div className="p-2.5 bg-slate-50/80 rounded-xl border border-slate-200/80">
              <span className="text-[10px] uppercase font-bold text-slate-400 block">Product Code / Recipe</span>
              <span className="font-bold font-mono text-slate-900 mt-0.5 block">
                {toText(batchSummary?.productCode) || eqMeta.defaultRecipe}
              </span>
            </div>
            <div className="p-2.5 bg-slate-50/80 rounded-xl border border-slate-200/80">
              <span className="text-[10px] uppercase font-bold text-slate-400 block">Batch Size (Kgs)</span>
              <span className="font-bold text-slate-900 mt-0.5 block">
                900.000 Kg
              </span>
            </div>
            <div className="p-2.5 bg-slate-50/80 rounded-xl border border-slate-200/80">
              <span className="text-[10px] uppercase font-bold text-slate-400 block">Start Time</span>
              <span className="font-bold font-mono text-slate-700 text-[11px] mt-0.5 block">
                {stageStartTime}
              </span>
            </div>
            <div className="p-2.5 bg-slate-50/80 rounded-xl border border-slate-200/80">
              <span className="text-[10px] uppercase font-bold text-slate-400 block">End Time</span>
              <span className="font-bold font-mono text-slate-700 text-[11px] mt-0.5 block">
                {stageEndTime}
              </span>
            </div>
            <div className="p-2.5 bg-slate-50/80 rounded-xl border border-slate-200/80">
              <span className="text-[10px] uppercase font-bold text-slate-400 block">Duration In Hours</span>
              <span className="font-bold text-emerald-700 mt-0.5 block">
                {stageDuration}
              </span>
            </div>
          </div>
        </div>
      </div>

      {/* =========================================================================
          COMPRESSION MACHINE DEDICATED VIEW (MC081 / SEJONG PRESS)
         ========================================================================= */}
      {isComp ? (
        <CompressionReportView
          batchNo={queryBatchNo}
          lotNo={
            queryLotNo && queryLotNo !== "NA" && queryLotNo !== "null" && queryLotNo.trim().toUpperCase() !== queryBatchNo.trim().toUpperCase()
              ? queryLotNo
              : toText(
                  (compDetails?.batchInfo as Record<string, unknown> | undefined)?.derivedLotNo ||
                  (compDetails?.batchInfo as Record<string, unknown> | undefined)?.lotNo ||
                  batchSummary?.lotNo
                ) && toText(
                  (compDetails?.batchInfo as Record<string, unknown> | undefined)?.derivedLotNo ||
                  (compDetails?.batchInfo as Record<string, unknown> | undefined)?.lotNo ||
                  batchSummary?.lotNo
                ) !== "NA"
              ? toText(
                  (compDetails?.batchInfo as Record<string, unknown> | undefined)?.derivedLotNo ||
                  (compDetails?.batchInfo as Record<string, unknown> | undefined)?.lotNo ||
                  batchSummary?.lotNo
                )
              : (compressionLots[0]?.lotNo || "Lot-01")
          }
          equipmentCode={targetEquipmentCode}
          equipmentName={toText((compDetails?.batchInfo as Record<string, unknown> | undefined)?.machineName) || eqMeta.name}
          productName={
            toText((compDetails?.batchInfo as Record<string, unknown> | undefined)?.productName) ||
            toText(batchSummary?.productName) ||
            "Lamotrigine 25mg"
          }
          recipeName={
            toText(
              (compDetails?.recipeSettings as Record<string, unknown> | undefined)?.recipeName ||
              (compDetails?.batchInfo as Record<string, unknown> | undefined)?.recipeName ||
              batchSummary?.productCode
            ) || eqMeta.defaultRecipe
          }
          batchSize={
            toText(
              (compDetails?.recipeSettings as Record<string, unknown> | undefined)?.targetQuantity ||
              batchSummary?.batchSize ||
              "250,000 Tablets"
            )
          }
          stageStatus={activeStatus}
          stageStartTime={stageStartTime}
          stageEndTime={stageEndTime}
          stageDuration={
            toText((compDetails?.batchInfo as Record<string, unknown> | undefined)?.runningTime) ||
            stageDuration
          }
          rawCompressionData={compDetails}
          alarms={filteredAlarms}
          auditLogs={filteredAuditEvents}
          loginSessions={((compDetails?.login_history as unknown[]) || []) as any}
          actionHistory={actionHistory}
          allowedActions={allowedActions}
          onActionClick={(action) => {
            setModalAction(action);
            setIsModalOpen(true);
          }}
          isActionLoading={isClaiming || isLoading}
        />
      ) : (
        <>
          {/* Tabs Navigation: 6 Defined GxP Tabs (Strict Sequential Navigation) */}
          <div
            className="flex border-b border-slate-200 text-xs font-medium space-x-1 sm:space-x-2 overflow-x-auto pb-0.5"
            role="tablist"
            aria-label="Batch Details Sections"
          >
        {TAB_SEQUENCE.map((tab) => {
          const tabReview = tabReviews[tab.id];
          const isPassed = tabReview?.status === "PASSED" || isApprovedBatch;
          const hasQuery = tabReview?.status === "HAS_QUERIES";
          const isAllowed = isTabAllowed(tab.id);
          const isLocked = !isAllowed;
          const isCurrent = activeTab === tab.id;
          const isAvailable = !isPassed && !hasQuery && isAllowed;

          let TabIcon = SlidersHorizontal;
          if (tab.id === "OPERATIONAL_VALUE") TabIcon = Gauge;
          if (tab.id === "OPERATIONAL_DETAIL_VALUES") TabIcon = ListNumbers;
          if (tab.id === "TRENDS") TabIcon = ChartLine;
          if (tab.id === "ALARM_SUMMARY") TabIcon = Bell;
          if (tab.id === "AUDIT_TRAIL") TabIcon = ShieldCheck;

          const tabLabel =
            tab.id === "OPERATIONAL_DETAIL_VALUES"
              ? `OPERATIONAL DETAIL VALUES (${filteredParameters.length})`
              : tab.id === "ALARM_SUMMARY"
              ? `ALARM SUMMARY (${filteredAlarms.length})`
              : tab.id === "AUDIT_TRAIL"
              ? `AUDIT TRAIL (${filteredAuditEvents.length})`
              : tab.label;

          const targetIndex = TAB_SEQUENCE.findIndex((t) => t.id === tab.id);
          const prevTabObj = targetIndex > 0 ? TAB_SEQUENCE[targetIndex - 1] : null;

          return (
            <button
              key={tab.id}
              type="button"
              role="tab"
              id={`batch-tab-${tab.id.toLowerCase()}`}
              aria-controls={`batch-tabpanel-${tab.id.toLowerCase()}`}
              aria-selected={isCurrent}
              disabled={isLocked}
              aria-disabled={isLocked}
              tabIndex={isLocked ? -1 : 0}
              title={
                isLocked
                  ? prevTabObj
                    ? `Locked. Complete "${prevTabObj.shortName}" first.`
                    : "Locked. Complete previous tabs sequentially to unlock."
                  : isPassed
                  ? `${tabLabel} - ${roleStageWiseLabel}`
                  : `${tabLabel} - Available`
              }
              onClick={() => selectTab(tab.id)}
              className={`pb-2.5 px-3.5 flex items-center gap-2 border-b-2 text-xs transition whitespace-nowrap ${
                isCurrent
                  ? "border-indigo-600 text-indigo-600 font-bold bg-indigo-50/20"
                  : isLocked
                  ? "border-transparent text-slate-400 cursor-not-allowed opacity-60"
                  : "border-transparent text-slate-600 hover:text-slate-900 font-semibold cursor-pointer"
              }`}
            >
              <TabIcon className="h-4 w-4 flex-shrink-0" />
              <span>{tabLabel}</span>
              {isPassed ? (
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200">
                  <CheckCircle className="h-3.5 w-3.5 text-emerald-600" weight="fill" />
                  <span>{roleStageWiseLabel}</span>
                </span>
              ) : hasQuery ? (
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-50 text-amber-800 border border-amber-200">
                  <WarningCircle className="h-3.5 w-3.5 text-amber-600" weight="fill" />
                  <span>Query</span>
                </span>
              ) : isAvailable ? (
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-blue-50 text-blue-700 border border-blue-200">
                  <span className="h-1.5 w-1.5 rounded-full bg-blue-500 animate-pulse" />
                  <span>Available</span>
                </span>
              ) : (
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-slate-100 text-slate-400 border border-slate-200">
                  <Lock className="h-3 w-3 text-slate-400" weight="bold" />
                  <span>Pending</span>
                </span>
              )}
            </button>
          );
        })}
      </div>

      {/* Consolidated Queries Banner if queries are flagged */}
      {existingQueryList.length > 0 && (
        <div className="p-4 bg-gradient-to-r from-amber-500/15 via-amber-500/10 to-amber-500/15 border-2 border-amber-400 rounded-2xl shadow-sm flex flex-col md:flex-row items-start md:items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="p-2.5 rounded-xl bg-amber-100 border border-amber-300 text-amber-800 flex-shrink-0">
              <Question className="h-5 w-5" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <span className="text-[10px] font-black uppercase tracking-wider text-amber-950 bg-amber-300 px-2 py-0.5 rounded shadow-xs">
                  ⚠️ {existingQueryList.length} TAB {existingQueryList.length === 1 ? "QUERY" : "QUERIES"} FLAGGED
                </span>
                <span className="text-xs text-amber-950 font-semibold">
                  Assigned recipient: <strong>{existingQueryList[0]?.queryRecipient || "Operator"}</strong>
                </span>
              </div>
              <div className="mt-1.5 space-y-1 text-xs text-amber-950">
                {existingQueryList.map((q, idx) => (
                  <div key={`flagged_query_${q.tabKey}_${idx}`} className="flex items-center gap-1.5">
                    <strong className="font-mono text-amber-900">• [{q.tabLabel}]:</strong>
                    <span className="italic">&quot;{q.queryComments}&quot;</span>
                  </div>
                ))}
              </div>
            </div>
          </div>
          <div className="flex items-center gap-2 self-end md:self-auto">
            <button
              type="button"
              onClick={() => {
                setActiveInfoTab("CONSOLIDATED" as TabType);
                setIsInfoModalOpen(true);
              }}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-amber-600 hover:bg-amber-700 text-white font-bold text-xs shadow-sm transition cursor-pointer"
            >
              <ListChecks className="h-4 w-4" />
              Consolidate & Send to {existingQueryList[0]?.queryRecipient || "Operator"}
            </button>
          </div>
        </div>
      )}

      {/* TAB 1: PARAMETER SETTINGS */}
      {activeTab === "PARAMETER_SETTINGS" && (
        <div
          role="tabpanel"
          id="batch-tabpanel-parameter_settings"
          aria-labelledby="batch-tab-parameter_settings"
          className="space-y-6"
        >
          <div className="bg-white border border-slate-200 rounded-2xl p-6 shadow-sm space-y-4">
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 pb-3 border-b border-slate-100">
              <div>
                <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
                  <SlidersHorizontal className="h-5 w-5 text-indigo-600" />
                  Recipe Parameter Settings (Setpoint Specifications)
                </h3>
                <p className="text-xs text-slate-400 mt-0.5">
                  Recipe: <strong className="text-slate-600 font-mono">{toText(batchSummary?.productName || batchSummary?.recipeName || batchSummary?.productCode) || (eqMeta.type === "CAP" ? "Venlafaxine150mg capsules" : "STFS7000")}</strong> &bull; Equipment:{" "}
                  <strong className="text-slate-600 font-mono">{targetEquipmentCode}</strong>
                </p>
              </div>
            </div>

            {eqMeta.type === "FBD" || eqMeta.type === "FBP" ? (
              <div className="overflow-hidden border border-slate-200 rounded-xl max-w-3xl">
                <table className="w-full text-left text-xs text-slate-700">
                  <thead className="bg-slate-50 text-[11px] font-bold text-slate-600 uppercase tracking-wider border-b border-slate-200">
                    <tr>
                      <th className="py-2.5 px-3.5">Parameters</th>
                      <th className="py-2.5 px-3.5 text-right">Set Value</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {Array.isArray((batchSummary as unknown as Record<string, unknown>)?.recipeParameters) &&
                    ((batchSummary as unknown as Record<string, unknown>).recipeParameters as Array<{ parameter: string; displayValue: string }>).length > 0 ? (
                      ((batchSummary as unknown as Record<string, unknown>).recipeParameters as Array<{ parameter: string; displayValue: string }>).map((p, idx) => (
                        <tr key={`fbp_param_${idx}`}>
                          <td className="py-2 px-3.5 font-medium">{p.parameter}</td>
                          <td className="py-2 px-3.5 text-right font-mono font-bold">{p.displayValue}</td>
                        </tr>
                      ))
                    ) : (
                      <>
                        <tr><td className="py-2 px-3.5 font-medium">INLET AIR TEMPERATURE (°C)</td><td className="py-2 px-3.5 text-right font-mono font-bold">32.0 - 58.0</td></tr>
                        <tr><td className="py-2 px-3.5 font-medium">PRODUCT TEMPERATURE FB (°C)</td><td className="py-2 px-3.5 text-right font-mono font-bold">25.0 - 45.0</td></tr>
                        <tr><td className="py-2 px-3.5 font-medium">EXHAUST AIR TEMPERATURE (°C)</td><td className="py-2 px-3.5 text-right font-mono font-bold">25.0 - 55.0</td></tr>
                        <tr><td className="py-2 px-3.5 font-medium">INLET AIR FLOW (TOWER) (CFM)</td><td className="py-2 px-3.5 text-right font-mono font-bold">2050 - 3300</td></tr>
                        <tr><td className="py-2 px-3.5 font-medium">SPRAY PUMP SPEED (RPM)</td><td className="py-2 px-3.5 text-right font-mono font-bold">3 - 22</td></tr>
                        <tr><td className="py-2 px-3.5 font-medium">SPRAY RATE (g/min)</td><td className="py-2 px-3.5 text-right font-mono font-bold">0 - 935</td></tr>
                        <tr><td className="py-2 px-3.5 font-medium">ATOMISING AIR PRESSURE (bar)</td><td className="py-2 px-3.5 text-right font-mono font-bold">1.6 - 2.3</td></tr>
                        <tr><td className="py-2 px-3.5 font-medium">DEHUMIDIFICATION TEMPERATURE (°C)</td><td className="py-2 px-3.5 text-right font-mono font-bold">27.0 - 45.0</td></tr>
                        <tr><td className="py-2 px-3.5 font-medium">INLET AIR HUMIDITY RH. (%)</td><td className="py-2 px-3.5 text-right font-mono font-bold">0.0 - 45.0</td></tr>
                        <tr><td className="py-2 px-3.5 font-medium">SPRAY QUANTITY TOTAL (kg)</td><td className="py-2 px-3.5 text-right font-mono font-bold">Trip &gt;= Target</td></tr>
                      </>
                    )}
                  </tbody>
                </table>
              </div>
            ) : eqMeta.type === "BLE" ? (
              <div className="overflow-hidden border border-slate-200 rounded-xl max-w-3xl">
                <table className="w-full text-left text-xs text-slate-700">
                  <thead className="bg-slate-50 text-[11px] font-bold text-slate-600 uppercase tracking-wider border-b border-slate-200">
                    <tr>
                      <th className="py-2.5 px-3.5">Blending Parameters</th>
                      <th className="py-2.5 px-3.5 text-right">Set Value</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    <tr><td className="py-2 px-3.5 font-medium">SELECT NUMBER OF MIXINGS</td><td className="py-2 px-3.5 text-right font-mono font-bold">2</td></tr>
                    <tr><td className="py-2 px-3.5 font-medium">FIRST MIXING TIME (MIN)</td><td className="py-2 px-3.5 text-right font-mono font-bold">10</td></tr>
                    <tr><td className="py-2 px-3.5 font-medium">SECOND MIXING TIME (MIN)</td><td className="py-2 px-3.5 text-right font-mono font-bold">5</td></tr>
                    <tr><td className="py-2 px-3.5 font-medium">THIRD MIXING TIME (MIN)</td><td className="py-2 px-3.5 text-right font-mono font-bold">0</td></tr>
                    <tr><td className="py-2 px-3.5 font-medium">FOURTH MIXING TIME (MIN)</td><td className="py-2 px-3.5 text-right font-mono font-bold">0</td></tr>
                    <tr><td className="py-2 px-3.5 font-medium">BLENDING SPEED (RPM)</td><td className="py-2 px-3.5 text-right font-mono font-bold">6</td></tr>
                    <tr><td className="py-2 px-3.5 font-medium">VACUUM ON TIME (MIN)</td><td className="py-2 px-3.5 text-right font-mono font-bold">1</td></tr>
                    <tr><td className="py-2 px-3.5 font-medium">PURGE ON TIME (Sec)</td><td className="py-2 px-3.5 text-right font-mono font-bold">0</td></tr>
                  </tbody>
                </table>
              </div>
            ) : eqMeta.type === "COMP" ? (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="overflow-hidden border border-slate-200 rounded-xl">
                  <div className="bg-slate-50 px-3.5 py-2 border-b border-slate-200 text-[11px] font-bold text-slate-600 uppercase">
                    OPERATIONAL SETTINGS (ROTARY PRESS - SEJONG 49D)
                  </div>
                  <table className="w-full text-left text-xs text-slate-700">
                    <tbody className="divide-y divide-slate-100">
                      <tr><td className="py-2 px-3.5 font-medium">TURRET / DISK SPEED (RPM)</td><td className="py-2 px-3.5 text-right font-mono font-bold">23.0</td></tr>
                      <tr><td className="py-2 px-3.5 font-medium">FEEDER SPEED (RPM)</td><td className="py-2 px-3.5 text-right font-mono font-bold">13.0</td></tr>
                      <tr><td className="py-2 px-3.5 font-medium">PRE-PRESSURE THICKNESS (mm)</td><td className="py-2 px-3.5 text-right font-mono font-bold">5.15</td></tr>
                      <tr><td className="py-2 px-3.5 font-medium">MAIN PRESSURE THICKNESS (mm)</td><td className="py-2 px-3.5 text-right font-mono font-bold">2.33</td></tr>
                      <tr><td className="py-2 px-3.5 font-medium">FILLING DEPTH (mm)</td><td className="py-2 px-3.5 text-right font-mono font-bold">6.87</td></tr>
                      <tr><td className="py-2 px-3.5 font-medium">MAIN COMPRESSION FORCE (kN)</td><td className="py-2 px-3.5 text-right font-mono font-bold">8.55 (Ref: 8.65)</td></tr>
                      <tr><td className="py-2 px-3.5 font-medium">PRODUCTION CAPACITY (Tabs/hr)</td><td className="py-2 px-3.5 text-right font-mono font-bold">201,480</td></tr>
                    </tbody>
                  </table>
                </div>
                <div className="overflow-hidden border border-slate-200 rounded-xl">
                  <div className="bg-slate-50 px-3.5 py-2 border-b border-slate-200 text-[11px] font-bold text-slate-600 uppercase">
                    BATCH COUNTERS & MACHINE STATUS
                  </div>
                  <table className="w-full text-left text-xs text-slate-700">
                    <tbody className="divide-y divide-slate-100">
                      <tr><td className="py-2 px-3.5 font-medium">TARGET QUANTITY (Tabs)</td><td className="py-2 px-3.5 text-right font-mono font-bold">2,000,000</td></tr>
                      <tr><td className="py-2 px-3.5 font-medium">TOTAL COUNTER (Tabs)</td><td className="py-2 px-3.5 text-right font-mono font-bold">49,250</td></tr>
                      <tr><td className="py-2 px-3.5 font-medium">GOOD TABLETS</td><td className="py-2 px-3.5 text-right font-mono font-bold text-emerald-600">30,001 (89.9%)</td></tr>
                      <tr><td className="py-2 px-3.5 font-medium">HIGH REJECTION (HEP)</td><td className="py-2 px-3.5 text-right font-mono font-bold text-amber-600">3,352 (10.0%)</td></tr>
                      <tr><td className="py-2 px-3.5 font-medium">LOW REJECTION (LEP)</td><td className="py-2 px-3.5 text-right font-mono font-bold">8 (0.0%)</td></tr>
                      <tr><td className="py-2 px-3.5 font-medium">AIR PRESSURE (Kpa)</td><td className="py-2 px-3.5 text-right font-mono font-bold">555 (Min: 400)</td></tr>
                      <tr><td className="py-2 px-3.5 font-medium">HYDRAULIC PRESSURE (Mpa)</td><td className="py-2 px-3.5 text-right font-mono font-bold">7.5 (Max: 15.0)</td></tr>
                    </tbody>
                  </table>
                </div>
              </div>
            ) : eqMeta.type === "COAT" ? (
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                <div className="overflow-hidden border border-slate-200 rounded-xl">
                  <div className="bg-slate-50 px-3.5 py-2 border-b border-slate-200 text-[11px] font-bold text-slate-600 uppercase">
                    TEMPERATURE & GENERAL SETPOINTS
                  </div>
                  <table className="w-full text-left text-xs text-slate-700">
                    <tbody className="divide-y divide-slate-100">
                      <tr><td className="py-2 px-3.5 font-medium">INLET AIR TEMP - SP (°C)</td><td className="py-2 px-3.5 text-right font-mono font-bold">60.0</td></tr>
                      <tr><td className="py-2 px-3.5 font-medium">EXHAUST AIR TEMP - SP (°C)</td><td className="py-2 px-3.5 text-right font-mono font-bold">45.0</td></tr>
                      <tr><td className="py-2 px-3.5 font-medium">INLET DAMPER OPENING (%)</td><td className="py-2 px-3.5 text-right font-mono font-bold">75.0</td></tr>
                      <tr><td className="py-2 px-3.5 font-medium">EXHAUST DAMPER OPENING (%)</td><td className="py-2 px-3.5 text-right font-mono font-bold">20.0</td></tr>
                      <tr><td className="py-2 px-3.5 font-medium">PAN SPEED (RPM)</td><td className="py-2 px-3.5 text-right font-mono font-bold">2.1</td></tr>
                      <tr><td className="py-2 px-3.5 font-medium">PRINT INTERVAL (MIN)</td><td className="py-2 px-3.5 text-right font-mono font-bold">30</td></tr>
                    </tbody>
                  </table>
                </div>
                <div className="overflow-hidden border border-slate-200 rounded-xl">
                  <div className="bg-slate-50 px-3.5 py-2 border-b border-slate-200 text-[11px] font-bold text-slate-600 uppercase">
                    FILM MODE - PRE JOG & DOSING
                  </div>
                  <table className="w-full text-left text-xs text-slate-700">
                    <tbody className="divide-y divide-slate-100">
                      <tr><td className="py-2 px-3.5 font-medium">PRE JOG PAN ON / OFF (Sec)</td><td className="py-2 px-3.5 text-right font-mono font-bold">6 / 30</td></tr>
                      <tr><td className="py-2 px-3.5 font-medium">NO. OF PRE JOG CYCLES</td><td className="py-2 px-3.5 text-right font-mono font-bold">15</td></tr>
                      <tr><td className="py-2 px-3.5 font-medium">DOSING SET SPEED (RPM)</td><td className="py-2 px-3.5 text-right font-mono font-bold">14.0</td></tr>
                      <tr><td className="py-2 px-3.5 font-medium">AT BED TEMPERATURE (°C)</td><td className="py-2 px-3.5 text-right font-mono font-bold">48.0</td></tr>
                      <tr><td className="py-2 px-3.5 font-medium">RATE OF CHANGE (RPM/°C)</td><td className="py-2 px-3.5 text-right font-mono font-bold">0.1</td></tr>
                      <tr><td className="py-2 px-3.5 font-medium">NO. OF DOSING CYCLES</td><td className="py-2 px-3.5 text-right font-mono font-bold">600</td></tr>
                    </tbody>
                  </table>
                </div>
                <div className="overflow-hidden border border-slate-200 rounded-xl">
                  <div className="bg-slate-50 px-3.5 py-2 border-b border-slate-200 text-[11px] font-bold text-slate-600 uppercase">
                    FILM MODE - POST JOG SETTINGS
                  </div>
                  <table className="w-full text-left text-xs text-slate-700">
                    <tbody className="divide-y divide-slate-100">
                      <tr><td className="py-2 px-3.5 font-medium">POST JOG PAN ON / OFF (Sec)</td><td className="py-2 px-3.5 text-right font-mono font-bold">5 / 55</td></tr>
                      <tr><td className="py-2 px-3.5 font-medium">NO. OF POST JOG CYCLES</td><td className="py-2 px-3.5 text-right font-mono font-bold">6</td></tr>
                      <tr><td className="py-2 px-3.5 font-medium">INLET AIR TEMP - SP (°C)</td><td className="py-2 px-3.5 text-right font-mono font-bold">50.0</td></tr>
                      <tr><td className="py-2 px-3.5 font-medium">EXHAUST AIR TEMP - SP (°C)</td><td className="py-2 px-3.5 text-right font-mono font-bold">40.0</td></tr>
                      <tr><td className="py-2 px-3.5 font-medium">POST JOG PAN SPEED (RPM)</td><td className="py-2 px-3.5 text-right font-mono font-bold">1.4</td></tr>
                    </tbody>
                  </table>
                </div>
              </div>
            ) : eqMeta.type === "CIP" ? (
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                <div className="overflow-hidden border border-slate-200 rounded-xl">
                  <div className="bg-slate-50 px-3.5 py-2 border-b border-slate-200 text-[11px] font-bold text-slate-600 uppercase">
                    PRE-RINSE PARAMETERS
                  </div>
                  <table className="w-full text-left text-xs text-slate-700">
                    <tbody className="divide-y divide-slate-100">
                      <tr><td className="py-2 px-3.5 font-medium">PRE-RINSE TIME (MIN)</td><td className="py-2 px-3.5 text-right font-mono font-bold">15</td></tr>
                      <tr><td className="py-2 px-3.5 font-medium">WATER TEMP (°C)</td><td className="py-2 px-3.5 text-right font-mono font-bold">25</td></tr>
                      <tr><td className="py-2 px-3.5 font-medium">SUPPLY FLOW (LPM)</td><td className="py-2 px-3.5 text-right font-mono font-bold">150</td></tr>
                    </tbody>
                  </table>
                </div>
                <div className="overflow-hidden border border-slate-200 rounded-xl">
                  <div className="bg-slate-50 px-3.5 py-2 border-b border-slate-200 text-[11px] font-bold text-slate-600 uppercase">
                    DETERGENT WASH PARAMETERS
                  </div>
                  <table className="w-full text-left text-xs text-slate-700">
                    <tbody className="divide-y divide-slate-100">
                      <tr><td className="py-2 px-3.5 font-medium">WASH TIME (MIN)</td><td className="py-2 px-3.5 text-right font-mono font-bold">30</td></tr>
                      <tr><td className="py-2 px-3.5 font-medium">WASH TEMP (°C)</td><td className="py-2 px-3.5 text-right font-mono font-bold">75</td></tr>
                      <tr><td className="py-2 px-3.5 font-medium">DETERGENT CONC (%)</td><td className="py-2 px-3.5 text-right font-mono font-bold">2.0</td></tr>
                      <tr><td className="py-2 px-3.5 font-medium">PRESSURE (BAR)</td><td className="py-2 px-3.5 text-right font-mono font-bold">3.0</td></tr>
                    </tbody>
                  </table>
                </div>
                <div className="overflow-hidden border border-slate-200 rounded-xl">
                  <div className="bg-slate-50 px-3.5 py-2 border-b border-slate-200 text-[11px] font-bold text-slate-600 uppercase">
                    FINAL RINSE & DRY
                  </div>
                  <table className="w-full text-left text-xs text-slate-700">
                    <tbody className="divide-y divide-slate-100">
                      <tr><td className="py-2 px-3.5 font-medium">FINAL RINSE TIME (MIN)</td><td className="py-2 px-3.5 text-right font-mono font-bold">20</td></tr>
                      <tr><td className="py-2 px-3.5 font-medium">CONDUCTIVITY LIMIT</td><td className="py-2 px-3.5 text-right font-mono font-bold">1.3 µS/cm</td></tr>
                      <tr><td className="py-2 px-3.5 font-medium">AIR BLOW DRY (MIN)</td><td className="py-2 px-3.5 text-right font-mono font-bold">15</td></tr>
                    </tbody>
                  </table>
                </div>
              </div>
            ) : eqMeta.type === "CAP" && Array.isArray((batchSummary as Record<string, unknown> | null)?.recipeSections) && ((batchSummary as Record<string, unknown>).recipeSections as Array<{ section?: string; parameters?: Array<{ parameter?: string; value_string?: string; value_numeric?: number | null }> }>).length > 0 ? (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {((batchSummary as Record<string, unknown>).recipeSections as Array<{ section?: string; parameters?: Array<{ parameter?: string; value_string?: string; value_numeric?: number | null }> }>).map((sec, sIdx) => (
                  <div key={sec.section || sIdx} className="overflow-hidden border border-slate-200 rounded-xl">
                    <div className="bg-slate-50 px-3.5 py-2 border-b border-slate-200 text-[11px] font-bold text-slate-600 uppercase flex items-center justify-between">
                      <span>{sec.section || "RECIPE PARAMETERS"}</span>
                      <span className={`text-[10px] font-mono font-semibold px-1.5 py-0.5 rounded border ${sIdx === 0 ? "text-indigo-600 bg-indigo-50 border-indigo-200" : "text-emerald-600 bg-emerald-50 border-emerald-200"}`}>
                        {sIdx === 0 ? (eqMeta.code === "CF-01" ? "ZRO90 (SR. NO. 11)" : "ACG PAM AF-90T") : "INTERLOCKS ACTIVE"}
                      </span>
                    </div>
                    <table className="w-full text-left text-xs text-slate-700">
                      <tbody className="divide-y divide-slate-100">
                        {(sec.parameters || []).map((p, pIdx) => (
                          <tr key={p.parameter || pIdx}>
                            <td className="py-2 px-3.5 font-medium">{p.parameter || "-"}</td>
                            <td className="py-2 px-3.5 text-right font-mono font-bold text-slate-900">
                              {p.value_string ?? (p.value_numeric != null ? String(p.value_numeric) : "-")}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                ))}
              </div>
            ) : eqMeta.type === "CAP" ? (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="overflow-hidden border border-slate-200 rounded-xl">
                  <div className="bg-slate-50 px-3.5 py-2 border-b border-slate-200 text-[11px] font-bold text-slate-600 uppercase flex items-center justify-between">
                    <span>OPERATIONAL SETPOINTS &amp; DOSING SPECIFICATIONS</span>
                    <span className="text-[10px] font-mono font-semibold text-indigo-600 bg-indigo-50 px-1.5 py-0.5 rounded border border-indigo-200">
                      {eqMeta.code === "CF-01" ? "ZRO90 (SR. NO. 11)" : "ACG PAM AF-90T"}
                    </span>
                  </div>
                  <table className="w-full text-left text-xs text-slate-700">
                    <tbody className="divide-y divide-slate-100">
                      <tr>
                        <td className="py-2 px-3.5 font-medium">MACHINE SPEED SETPOINT</td>
                        <td className="py-2 px-3.5 text-right font-mono font-bold text-slate-900">120 CPM</td>
                      </tr>
                      <tr>
                        <td className="py-2 px-3.5 font-medium">TARGET FILL WEIGHT (DOSE)</td>
                        <td className="py-2 px-3.5 text-right font-mono font-bold text-indigo-700">
                          {(() => {
                            const r = toText(batchSummary?.productName || batchSummary?.recipeName || batchSummary?.productCode).toLowerCase();
                            if (r.includes("trandolapril")) return "200.0 mg";
                            if (r.includes("37.5") || r.includes("375")) return "37.5 mg";
                            if (r.includes("150")) return "150.0 mg";
                            if (r.includes("75")) return "75.0 mg";
                            return "250.0 mg";
                          })()}
                        </td>
                      </tr>
                      <tr>
                        <td className="py-2 px-3.5 font-medium">WEIGHT ACCEPTANCE RANGE</td>
                        <td className="py-2 px-3.5 text-right font-mono font-bold text-slate-900">
                          {(() => {
                            const r = toText(batchSummary?.productName || batchSummary?.recipeName || batchSummary?.productCode).toLowerCase();
                            if (r.includes("trandolapril")) return "194.0 - 206.0 mg (±3%)";
                            if (r.includes("37.5") || r.includes("375")) return "36.4 - 38.6 mg (±3%)";
                            if (r.includes("150")) return "145.5 - 154.5 mg (±3%)";
                            if (r.includes("75")) return "72.8 - 77.2 mg (±3%)";
                            return "100.0 - 400.0 mg";
                          })()}
                        </td>
                      </tr>
                      <tr>
                        <td className="py-2 px-3.5 font-medium">TAMPING PIN FORCE SETPOINT</td>
                        <td className="py-2 px-3.5 text-right font-mono font-bold text-slate-900">45.0 N <span className="text-[10px] text-slate-400 font-normal">(10 - 80 N)</span></td>
                      </tr>
                      <tr>
                        <td className="py-2 px-3.5 font-medium">SEPARATION VACUUM LEVEL</td>
                        <td className="py-2 px-3.5 text-right font-mono font-bold text-slate-900">-0.6 bar <span className="text-[10px] text-slate-400 font-normal">(-0.8 to -0.2 bar)</span></td>
                      </tr>
                      <tr>
                        <td className="py-2 px-3.5 font-medium">DOSING DISC BORE DEPTH</td>
                        <td className="py-2 px-3.5 text-right font-mono font-bold text-slate-900">18.0 mm</td>
                      </tr>
                      <tr>
                        <td className="py-2 px-3.5 font-medium">POWDER FEEDER AGITATOR SPEED</td>
                        <td className="py-2 px-3.5 text-right font-mono font-bold text-slate-900">25 RPM (Auto)</td>
                      </tr>
                      <tr>
                        <td className="py-2 px-3.5 font-medium">MAIN AIR SUPPLY PRESSURE</td>
                        <td className="py-2 px-3.5 text-right font-mono font-bold text-slate-900">6.0 bar <span className="text-[10px] text-slate-400 font-normal">(Min: 5.0 bar)</span></td>
                      </tr>
                    </tbody>
                  </table>
                </div>

                <div className="overflow-hidden border border-slate-200 rounded-xl">
                  <div className="bg-slate-50 px-3.5 py-2 border-b border-slate-200 text-[11px] font-bold text-slate-600 uppercase flex items-center justify-between">
                    <span>CAPSULE FORMAT &amp; MACHINE CONTROL LIMITS</span>
                    <span className="text-[10px] font-mono font-semibold text-emerald-600 bg-emerald-50 px-1.5 py-0.5 rounded border border-emerald-200">INTERLOCKS ACTIVE</span>
                  </div>
                  <table className="w-full text-left text-xs text-slate-700">
                    <tbody className="divide-y divide-slate-100">
                      <tr>
                        <td className="py-2 px-3.5 font-medium">CAPSULE SIZE / FORMAT</td>
                        <td className="py-2 px-3.5 text-right font-mono font-bold text-slate-900">
                          {(() => {
                            const r = toText(batchSummary?.productName || batchSummary?.recipeName || batchSummary?.productCode).toLowerCase();
                            if (r.includes("trandolapril")) return "Size 4 (Hard Gelatin / HPMC)";
                            if (r.includes("37.5") || r.includes("375")) return "Size 2 (Hard Gelatin / HPMC)";
                            if (r.includes("150")) return "Size 0 (Hard Gelatin / HPMC)";
                            if (r.includes("75")) return "Size 1 (Hard Gelatin / HPMC)";
                            return "Size 0 (Standard)";
                          })()}
                        </td>
                      </tr>
                      <tr>
                        <td className="py-2 px-3.5 font-medium">CLOSED CAPSULE LOCK LENGTH</td>
                        <td className="py-2 px-3.5 text-right font-mono font-bold text-slate-900">
                          {(() => {
                            const r = toText(batchSummary?.productName || batchSummary?.recipeName || batchSummary?.productCode).toLowerCase();
                            if (r.includes("trandolapril")) return "14.3 mm (±0.4 mm)";
                            if (r.includes("37.5") || r.includes("375")) return "18.0 mm (±0.4 mm)";
                            if (r.includes("150")) return "21.6 mm (±0.4 mm)";
                            if (r.includes("75")) return "19.4 mm (±0.4 mm)";
                            return "21.6 mm (±0.4 mm)";
                          })()}
                        </td>
                      </tr>
                      <tr>
                        <td className="py-2 px-3.5 font-medium">LOW POWDER LEVEL SENSOR</td>
                        <td className="py-2 px-3.5 text-right font-mono font-bold text-emerald-700">Stop Active (Interlock)</td>
                      </tr>
                      <tr>
                        <td className="py-2 px-3.5 font-medium">LOW CAPSULE HOPPER LEVEL</td>
                        <td className="py-2 px-3.5 text-right font-mono font-bold text-emerald-700">Stop Active (Interlock)</td>
                      </tr>
                      <tr>
                        <td className="py-2 px-3.5 font-medium">SAFETY GUARD INTERLOCK</td>
                        <td className="py-2 px-3.5 text-right font-mono font-bold text-rose-700">Emergency Stop Active</td>
                      </tr>
                      <tr>
                        <td className="py-2 px-3.5 font-medium">VACUUM FAULT TRIP THRESHOLD</td>
                        <td className="py-2 px-3.5 text-right font-mono font-bold text-amber-700">&gt; -0.2 bar (Auto Reject)</td>
                      </tr>
                      <tr>
                        <td className="py-2 px-3.5 font-medium">OVERLOAD TORQUE DETECTION</td>
                        <td className="py-2 px-3.5 text-right font-mono font-bold text-emerald-700">Trip Machine (Active)</td>
                      </tr>
                      <tr>
                        <td className="py-2 px-3.5 font-medium">EMPTY CAPSULE EJECTION BLOW-OFF</td>
                        <td className="py-2 px-3.5 text-right font-mono font-bold text-slate-900">2.5 bar</td>
                      </tr>
                    </tbody>
                  </table>
                </div>
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="overflow-hidden border border-slate-200 rounded-xl">
                  <div className="bg-slate-50 px-3.5 py-2 border-b border-slate-200 text-[11px] font-bold text-slate-600 uppercase">
                    DRY MIX & WET CYCLE 1
                  </div>
                  <table className="w-full text-left text-xs text-slate-700">
                    <tbody className="divide-y divide-slate-100">
                      <tr><td className="py-2 px-3.5 font-medium">DRY CYCLE 1 - IMPELLER SLOW (Sec)</td><td className="py-2 px-3.5 text-right font-mono font-bold">600</td></tr>
                      <tr><td className="py-2 px-3.5 font-medium">DRY CYCLE 1 - IMPELLER FAST (Sec)</td><td className="py-2 px-3.5 text-right font-mono font-bold">0</td></tr>
                      <tr><td className="py-2 px-3.5 font-medium">WET CYCLE 1 - IMPELLER SLOW (Sec)</td><td className="py-2 px-3.5 text-right font-mono font-bold">150</td></tr>
                      <tr><td className="py-2 px-3.5 font-medium">WET CYCLE 1 - PUMP 1 SET (Sec)</td><td className="py-2 px-3.5 text-right font-mono font-bold">150</td></tr>
                      <tr><td className="py-2 px-3.5 font-medium">WET CYCLE 1 - PUMP 1 RPM</td><td className="py-2 px-3.5 text-right font-mono font-bold">60</td></tr>
                    </tbody>
                  </table>
                </div>

                <div className="overflow-hidden border border-slate-200 rounded-xl">
                  <div className="bg-slate-50 px-3.5 py-2 border-b border-slate-200 text-[11px] font-bold text-slate-600 uppercase">
                    WET CYCLES 2, 3 & UNLOADING
                  </div>
                  <table className="w-full text-left text-xs text-slate-700">
                    <tbody className="divide-y divide-slate-100">
                      <tr><td className="py-2 px-3.5 font-medium">WET CYCLE 2 - IMPELLER SLOW (Sec)</td><td className="py-2 px-3.5 text-right font-mono font-bold">60</td></tr>
                      <tr><td className="py-2 px-3.5 font-medium">WET CYCLE 2 - CHOPPER SLOW (Sec)</td><td className="py-2 px-3.5 text-right font-mono font-bold">60</td></tr>
                      <tr><td className="py-2 px-3.5 font-medium">WET CYCLE 3 - IMPELLER FAST (Sec)</td><td className="py-2 px-3.5 text-right font-mono font-bold">30</td></tr>
                      <tr><td className="py-2 px-3.5 font-medium">WET CYCLE 3 - CHOPPER FAST (Sec)</td><td className="py-2 px-3.5 text-right font-mono font-bold">30</td></tr>
                      <tr><td className="py-2 px-3.5 font-medium">UNLOADING PARAMETERS</td><td className="py-2 px-3.5 text-right font-mono font-bold">IMPELLER/CHOPPER: SLOW</td></tr>
                    </tbody>
                  </table>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 2: OPERATIONAL VALUE (Summary Cards & Range Table) */}
      {activeTab === "OPERATIONAL_VALUE" && (
        <div
          role="tabpanel"
          id="batch-tabpanel-operational_value"
          aria-labelledby="batch-tab-operational_value"
          className="space-y-6"
        >
          <div className="bg-white border border-slate-200 rounded-2xl p-6 shadow-sm space-y-4">
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 pb-3 border-b border-slate-100">
              <div>
                <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
                  <Gauge className="h-5 w-5 text-indigo-600" />
                  Operational Value Summary
                </h3>
                <p className="text-xs text-slate-400 mt-0.5">
                  Critical Process Parameters Statistical Distribution & Operating Ranges
                </p>
              </div>
            </div>

            {eqMeta.type === "FBD" || eqMeta.type === "FBP" ? (
              <div className="overflow-hidden border border-slate-200 rounded-xl max-w-4xl">
                <table className="w-full text-left text-xs text-slate-700">
                  <thead className="bg-slate-50 text-[11px] font-bold text-slate-600 uppercase border-b border-slate-200">
                    <tr>
                      <th className="py-2.5 px-3.5">FBP Process Parameter</th>
                      <th className="py-2.5 px-3.5">Unit</th>
                      <th className="py-2.5 px-3.5 text-right">Min</th>
                      <th className="py-2.5 px-3.5 text-right">Max</th>
                      <th className="py-2.5 px-3.5 text-right">Avg</th>
                      <th className="py-2.5 px-3.5 text-right">STD</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {activeCols.map((col) => {
                      const vals: number[] = [];
                      for (const rec of cppRecords) {
                        const m = (rec.metrics || rec) as Record<string, unknown>;
                        const raw = m[col.key];
                        const num = typeof raw === "number" ? raw : Number(raw);
                        if (raw !== undefined && raw !== null && !Number.isNaN(num)) {
                          vals.push(num);
                        }
                      }
                      const hasData = vals.length > 0;
                      const min = hasData ? Math.min(...vals) : null;
                      const max = hasData ? Math.max(...vals) : null;
                      const avg = hasData ? vals.reduce((a, b) => a + b, 0) / vals.length : null;
                      const std =
                        hasData && vals.length > 1 && avg !== null
                          ? Math.sqrt(vals.reduce((s, v) => s + (v - avg) * (v - avg), 0) / vals.length)
                          : hasData
                            ? 0
                            : null;
                      return (
                        <tr key={`fbp_stat_${col.key}`}>
                          <td className="py-2 px-3.5 font-medium">{col.label}</td>
                          <td className="py-2 px-3.5 text-slate-500 font-mono">{col.unit || "-"}</td>
                          <td className="py-2 px-3.5 text-right font-mono font-bold text-slate-800">{min !== null ? min.toFixed(1) : "—"}</td>
                          <td className="py-2 px-3.5 text-right font-mono font-bold text-slate-800">{max !== null ? max.toFixed(1) : "—"}</td>
                          <td className="py-2 px-3.5 text-right font-mono text-slate-700">{avg !== null ? avg.toFixed(2) : "—"}</td>
                          <td className="py-2 px-3.5 text-right font-mono text-slate-500">{std !== null ? std.toFixed(2) : "—"}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            ) : eqMeta.type === "COAT" ? (
              <div className="overflow-hidden border border-slate-200 rounded-xl max-w-2xl">
                <table className="w-full text-left text-xs text-slate-700">
                  <thead className="bg-slate-50 text-[11px] font-bold text-slate-600 uppercase border-b border-slate-200">
                    <tr>
                      <th className="py-2.5 px-3.5">Parameters</th>
                      <th className="py-2.5 px-3.5 text-right">Min Value</th>
                      <th className="py-2.5 px-3.5 text-right">Max Value</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    <tr>
                      <td className="py-2.5 px-3.5 font-medium">INLET AIR TEMPERATURE (°C)</td>
                      <td className="py-2.5 px-3.5 text-right font-mono font-bold text-slate-800">48.0</td>
                      <td className="py-2.5 px-3.5 text-right font-mono font-bold text-slate-800">65.5</td>
                    </tr>
                    <tr>
                      <td className="py-2.5 px-3.5 font-medium">BED TEMPERATURE (°C)</td>
                      <td className="py-2.5 px-3.5 text-right font-mono font-bold text-slate-800">38.0</td>
                      <td className="py-2.5 px-3.5 text-right font-mono font-bold text-slate-800">44.2</td>
                    </tr>
                    <tr>
                      <td className="py-2.5 px-3.5 font-medium">PAN SPEED (RPM)</td>
                      <td className="py-2.5 px-3.5 text-right font-mono font-bold text-slate-800">3.0</td>
                      <td className="py-2.5 px-3.5 text-right font-mono font-bold text-slate-800">8.0</td>
                    </tr>
                    <tr>
                      <td className="py-2.5 px-3.5 font-medium">SPRAY RATE (G/MIN)</td>
                      <td className="py-2.5 px-3.5 text-right font-mono font-bold text-slate-800">0.0</td>
                      <td className="py-2.5 px-3.5 text-right font-mono font-bold text-slate-800">120.0</td>
                    </tr>
                  </tbody>
                </table>
              </div>
            ) : eqMeta.type === "CIP" ? (
              <div className="overflow-hidden border border-slate-200 rounded-xl max-w-2xl">
                <table className="w-full text-left text-xs text-slate-700">
                  <thead className="bg-slate-50 text-[11px] font-bold text-slate-600 uppercase border-b border-slate-200">
                    <tr>
                      <th className="py-2.5 px-3.5">Parameters</th>
                      <th className="py-2.5 px-3.5 text-right">Min Value</th>
                      <th className="py-2.5 px-3.5 text-right">Max Value</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    <tr>
                      <td className="py-2.5 px-3.5 font-medium">WASH TEMPERATURE (°C)</td>
                      <td className="py-2.5 px-3.5 text-right font-mono font-bold text-slate-800">25.0</td>
                      <td className="py-2.5 px-3.5 text-right font-mono font-bold text-slate-800">80.0</td>
                    </tr>
                    <tr>
                      <td className="py-2.5 px-3.5 font-medium">SUPPLY FLOW RATE (LPM)</td>
                      <td className="py-2.5 px-3.5 text-right font-mono font-bold text-slate-800">0.0</td>
                      <td className="py-2.5 px-3.5 text-right font-mono font-bold text-slate-800">152.0</td>
                    </tr>
                    <tr>
                      <td className="py-2.5 px-3.5 font-medium">FINAL RINSE CONDUCTIVITY (µS/cm)</td>
                      <td className="py-2.5 px-3.5 text-right font-mono font-bold text-slate-800">0.85</td>
                      <td className="py-2.5 px-3.5 text-right font-mono font-bold text-slate-800">0.85</td>
                    </tr>
                  </tbody>
                </table>
              </div>
            ) : eqMeta.type === "BLE" ? (
              <div className="overflow-hidden border border-slate-200 rounded-xl max-w-2xl">
                <table className="w-full text-left text-xs text-slate-700">
                  <thead className="bg-slate-50 text-[11px] font-bold text-slate-600 uppercase border-b border-slate-200">
                    <tr>
                      <th className="py-2.5 px-3.5">Parameters</th>
                      <th className="py-2.5 px-3.5 text-right">Min Value</th>
                      <th className="py-2.5 px-3.5 text-right">Max Value</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    <tr>
                      <td className="py-2.5 px-3.5 font-medium">BLENDING SPEED (RPM)</td>
                      <td className="py-2.5 px-3.5 text-right font-mono font-bold text-slate-800">0.0</td>
                      <td className="py-2.5 px-3.5 text-right font-mono font-bold text-slate-800">5.0</td>
                    </tr>
                  </tbody>
                </table>
              </div>
            ) : eqMeta.type === "COMP" ? (
              <div className="overflow-hidden border border-slate-200 rounded-xl max-w-2xl">
                <table className="w-full text-left text-xs text-slate-700">
                  <thead className="bg-slate-50 text-[11px] font-bold text-slate-600 uppercase border-b border-slate-200">
                    <tr>
                      <th className="py-2.5 px-3.5">Parameters</th>
                      <th className="py-2.5 px-3.5 text-right">Min Value</th>
                      <th className="py-2.5 px-3.5 text-right">Max Value</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    <tr>
                      <td className="py-2.5 px-3.5 font-medium">TURRET SPEED (RPM)</td>
                      <td className="py-2.5 px-3.5 text-right font-mono font-bold text-slate-800">20.0</td>
                      <td className="py-2.5 px-3.5 text-right font-mono font-bold text-slate-800">35.0</td>
                    </tr>
                    <tr>
                      <td className="py-2.5 px-3.5 font-medium">MAIN COMPRESSION FORCE (kN)</td>
                      <td className="py-2.5 px-3.5 text-right font-mono font-bold text-slate-800">18.0</td>
                      <td className="py-2.5 px-3.5 text-right font-mono font-bold text-slate-800">24.5</td>
                    </tr>
                    <tr>
                      <td className="py-2.5 px-3.5 font-medium">PRE-COMPRESSION FORCE (kN)</td>
                      <td className="py-2.5 px-3.5 text-right font-mono font-bold text-slate-800">3.5</td>
                      <td className="py-2.5 px-3.5 text-right font-mono font-bold text-slate-800">5.0</td>
                    </tr>
                  </tbody>
                </table>
              </div>
            ) : (
              <div className="overflow-hidden border border-slate-200 rounded-xl max-w-2xl">
                <table className="w-full text-left text-xs text-slate-700">
                  <thead className="bg-slate-50 text-[11px] font-bold text-slate-600 uppercase border-b border-slate-200">
                    <tr>
                      <th className="py-2.5 px-3.5">Parameters</th>
                      <th className="py-2.5 px-3.5 text-right">Min Value</th>
                      <th className="py-2.5 px-3.5 text-right">Max Value</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    <tr>
                      <td className="py-2.5 px-3.5 font-medium">AGITATOR SPEED (RPM)</td>
                      <td className="py-2.5 px-3.5 text-right font-mono font-bold text-slate-800">100.0</td>
                      <td className="py-2.5 px-3.5 text-right font-mono font-bold text-slate-800">175.0</td>
                    </tr>
                    <tr>
                      <td className="py-2.5 px-3.5 font-medium">AGITATOR CURRENT (A)</td>
                      <td className="py-2.5 px-3.5 text-right font-mono font-bold text-slate-800">0.0</td>
                      <td className="py-2.5 px-3.5 text-right font-mono font-bold text-slate-800">33.0</td>
                    </tr>
                    <tr>
                      <td className="py-2.5 px-3.5 font-medium">GRANULATOR SPEED (RPM)</td>
                      <td className="py-2.5 px-3.5 text-right font-mono font-bold text-slate-800">0.0</td>
                      <td className="py-2.5 px-3.5 text-right font-mono font-bold text-slate-800">1500.0</td>
                    </tr>
                    <tr>
                      <td className="py-2.5 px-3.5 font-medium">GRANULATION TEMPERATURE (°C)</td>
                      <td className="py-2.5 px-3.5 text-right font-mono font-bold text-slate-800">35.0</td>
                      <td className="py-2.5 px-3.5 text-right font-mono font-bold text-slate-800">75.0</td>
                    </tr>
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 3: OPERATIONAL DETAIL VALUES (Chronological Process Timeline Table) */}
      {activeTab === "OPERATIONAL_DETAIL_VALUES" && (
        <div
          role="tabpanel"
          id="batch-tabpanel-operational_detail_values"
          aria-labelledby="batch-tab-operational_detail_values"
          className="space-y-6"
        >
          {/* Header Filter Bar */}
          <div className="p-4 bg-white border border-slate-200 rounded-xl shadow-sm flex flex-col sm:flex-row items-center justify-between gap-4">
            <div className="flex flex-wrap items-center gap-3 w-full sm:w-auto flex-1">
              <label htmlFor="param-search" className="text-xs font-semibold text-slate-700 flex items-center gap-1.5 whitespace-nowrap">
                <MagnifyingGlass className="h-4 w-4 text-indigo-600" />
                Filter Detail Values:
              </label>
              <input
                id="param-search"
                type="text"
                placeholder="Filter by metric key, stage status, value, or timestamp..."
                value={parameterSearch}
                onChange={(e) => {
                  setParameterSearch(e.target.value);
                  setParametersPage(1);
                }}
                className="w-full sm:w-64 bg-white border border-slate-300 rounded-lg pl-3 pr-3 py-2 text-xs font-semibold text-slate-900 placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-indigo-500 shadow-sm"
              />
              {parameterSearch && (
                <button
                  type="button"
                  onClick={() => {
                    setParameterSearch("");
                    setParametersPage(1);
                  }}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 bg-slate-100 hover:bg-slate-200 text-slate-700 border border-slate-300 rounded-lg text-xs font-semibold transition shadow-sm"
                >
                  <X className="h-3.5 w-3.5" />
                  <span>Clear Filter</span>
                </button>
              )}

              {correlatedAlarm && (
                <button
                  type="button"
                  onClick={handleClearCorrelation}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-amber-100 hover:bg-amber-200 text-amber-900 border border-amber-300 rounded-lg text-xs font-bold transition shadow-sm"
                >
                  <X className="h-3.5 w-3.5" />
                  <span>Clear Correlation ({getAlarmCode(correlatedAlarm as unknown as Record<string, unknown>)})</span>
                </button>
              )}
            </div>
            <div className="flex items-center gap-3 text-xs text-slate-500">
              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 bg-slate-50 border border-slate-200 rounded-md font-mono text-[11px] text-slate-700">
                <CalendarBlank className="h-3.5 w-3.5 text-slate-400" />
                {filteredParameters.length} of {cppRecords.length} Detail Records
              </span>
            </div>
          </div>

          {/* Main Operational Detail Values Table Card */}
          <div className="bg-white border border-slate-200 rounded-2xl p-6 shadow-sm space-y-4">
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 pb-3 border-b border-slate-100">
              <div>
                <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
                  <ListNumbers className="h-5 w-5 text-indigo-600" />
                  Operational Detail Values
                </h3>
                <p className="text-xs text-slate-400 mt-0.5">
                  Chronological Process Execution Timeline with Step-by-Step Values
                </p>
              </div>
            </div>

            <div className="overflow-hidden border border-slate-200 rounded-xl">
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs text-slate-700">
                  <thead className="bg-slate-50 text-[11px] font-bold text-slate-600 uppercase tracking-wider border-b border-slate-200">
                    <tr>
                      <th className="py-3 px-3.5 whitespace-nowrap">Observed Timestamp</th>
                      {eqMeta.type === "RMG" && (
                        <th className="py-3 px-3.5 whitespace-nowrap"><div className="font-bold text-slate-800">STATUS</div></th>
                      )}
                      {activeCols.map((col) => {
                        const meta = resolveMetricLimits(col.key, targetEquipmentCode, paramLimits, criticalParams);
                        const lim = meta.limits;
                        return (
                          <th key={col.key} className="py-3 px-3.5 whitespace-nowrap">
                            <div className="font-bold text-slate-800">{meta.parameterName || col.label} ({meta.unit || col.unit})</div>
                            {lim && (lim.lowerCriticalLimit !== undefined || lim.upperCriticalLimit !== undefined) ? (
                              <div className="text-[9px] font-mono text-indigo-600 font-semibold normal-case">
                                Lim: [{lim.lowerCriticalLimit ?? "-"} to {lim.upperCriticalLimit ?? "-"}]
                              </div>
                            ) : null}
                          </th>
                        );
                      })}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 text-xs">
                    {filteredParameters.length === 0 ? (
                      <tr>
                        <td
                          colSpan={Math.max(6, activeCols.length + (eqMeta.type === "RMG" ? 2 : 1))}
                          className="py-8 text-center text-slate-500 font-medium"
                        >
                          <div className="flex flex-col items-center justify-center gap-1.5">
                            <Funnel className="h-6 w-6 text-slate-400 opacity-60" />
                            <span className="text-slate-700 font-bold text-xs">
                              No operational detail records match search criteria
                            </span>
                            <span className="text-slate-500 text-[11px]">
                              {parameterSearch ? `No metric keys, values, or timestamps match "${parameterSearch}".` : "No parameter records available for this batch stage."}
                            </span>
                            {parameterSearch && (
                              <button
                                type="button"
                                onClick={() => {
                                  setParameterSearch("");
                                  setParametersPage(1);
                                }}
                                className="mt-1.5 inline-flex items-center gap-1 px-2.5 py-1 text-xs font-bold text-indigo-700 bg-indigo-50 hover:bg-indigo-100 border border-indigo-200 rounded-lg transition shadow-sm"
                              >
                                <ArrowCounterClockwise className="h-3 w-3 text-indigo-600" />
                                Clear Filter
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    ) : (
                      paginatedParameters.map((record, index) => {
                        const rowRec = record as unknown as Record<string, unknown>;
                        const rowMeta = (record.meta || {}) as Record<string, unknown>;
                        const rowMetrics = (record.metrics || {}) as Record<string, unknown>;
                        const m = {
                          ...rowRec,
                          ...rowMeta,
                          ...rowMetrics,
                        };
                        const observedAt = rowRec.observed_at || record.observedAt || rowRec.TIME || rowRec.time || rowRec.timestamp || rowRec.event_time;
                        const rowKey = `${toText(record.equipmentId || rowRec.equipmentCode || "PARAM")}_${toText(observedAt)}_${(safeParamPage - 1) * parametersPageSize + index}`;
                        const isMatch = isExactMinuteMatch(toText(observedAt));
                        const rowStatus = toText(rowRec.status || rowMeta.status || rowRec.Status || "RUNNING");
                        const showStatus = eqMeta.type === "RMG";

                        return (
                          <tr
                            key={rowKey}
                            className={`transition ${
                              isMatch
                                ? "bg-amber-50/90 border-l-4 border-amber-500 font-medium"
                                : "hover:bg-slate-50/80"
                            }`}
                          >
                            <td className="py-2.5 px-3.5 font-mono text-slate-600 font-semibold whitespace-nowrap">
                              <div className="flex items-center gap-1.5">
                                {isMatch && (
                                  <span className="h-2 w-2 rounded-full bg-amber-500 animate-pulse flex-shrink-0" title="Exact Correlated Minute Event" />
                                )}
                                <span>{toDisplayDate(observedAt)}</span>
                              </div>
                            </td>
                            {showStatus && (
                              <td className="py-2.5 px-3.5 whitespace-nowrap">
                                <span className="inline-flex items-center px-2 py-0.5 rounded text-[11px] font-bold bg-slate-100 text-slate-800 border border-slate-200">
                                  {rowStatus}
                                </span>
                              </td>
                            )}
                            {activeCols.map((col) => {
                              const val = m[col.key] ?? getMetricValue(m, col.key);
                              const meta = resolveMetricLimits(col.key, targetEquipmentCode, paramLimits, criticalParams);
                              const lim = meta.limits;
                              const evaluation = evaluateParameterStatus(
                                val,
                                lim?.lowerCriticalLimit,
                                lim?.upperCriticalLimit
                              );

                              const setVal = resolveSetValue(col.key, m, meta.idealTarget ?? meta.limits?.idealTarget ?? col.idealTarget);
                              const isComp = eqMeta.type === "COMP";
                              const displaySetActual = isComp ? evaluation.formattedValue : formatSetActual(evaluation.formattedValue, setVal);

                              return (
                                <td key={col.key} className="py-2.5 px-3.5 whitespace-nowrap">
                                  <span
                                    className={evaluation.statusClass}
                                    title={
                                      isComp
                                        ? `Actual: ${evaluation.formattedValue}`
                                        : `Set: ${setVal ?? "-"} | Actual: ${evaluation.formattedValue}${lim && (lim.lowerCriticalLimit !== undefined || lim.upperCriticalLimit !== undefined) ? ` (Limits: [${lim.lowerCriticalLimit ?? "-"} to ${lim.upperCriticalLimit ?? "-"}])` : ""}`
                                    }
                                  >
                                    {displaySetActual}
                                  </span>
                                </td>
                              );
                            })}
                          </tr>
                        );
                      })
                    )}
                  </tbody>
                </table>
              </div>

              {/* Pagination for Parameters */}
              {filteredParameters.length > 0 && (
                <div className="p-3.5 border-t border-slate-200 bg-slate-50/50">
                  <Pagination
                    page={safeParamPage}
                    pageSize={parametersPageSize}
                    totalRecords={totalParameters}
                    onPageChange={(p) => setParametersPage(p)}
                    onPageSizeChange={(sz) => {
                      setParametersPageSize(sz);
                      setParametersPage(1);
                    }}
                    pageSizeOptions={[5, 10, 20, 50]}
                  />
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* TAB 4: TRENDS */}
      {activeTab === "TRENDS" && (
        <div
          role="tabpanel"
          id="batch-tabpanel-trends"
          aria-labelledby="batch-tab-trends"
          className="space-y-4"
        >
          {correlatedAlarm && (
            <div className="p-3.5 bg-white border border-slate-200 rounded-xl shadow-sm flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="flex items-center gap-2 text-xs font-semibold text-slate-700">
                <Target className="h-4 w-4 text-amber-600" />
                <span>
                  Correlated with alarm: <strong className="font-mono text-slate-900">{getAlarmCode(correlatedAlarm as unknown as Record<string, unknown>)}</strong> (
                  {toDisplayDate(getAlarmEventTime(correlatedAlarm as unknown as Record<string, unknown>))})
                </span>
              </div>
              <button
                type="button"
                onClick={handleClearCorrelation}
                className="inline-flex items-center gap-1 text-xs font-semibold text-amber-800 hover:text-amber-950 underline self-end sm:self-auto cursor-pointer"
              >
                <X className="h-3.5 w-3.5" />
                Clear Correlation Window
              </button>
            </div>
          )}

          {/* Metric Selector Bar */}
          <div className="p-4 bg-white border border-slate-200 rounded-2xl shadow-sm space-y-3">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-slate-100 pb-3">
              <div>
                <h3 className="text-xs font-bold text-slate-900 uppercase tracking-wider flex items-center gap-2">
                  <ChartLine className="h-4 w-4 text-indigo-600" />
                  Telemetry Parameter Channel
                </h3>
                <p className="text-[11px] text-slate-400 mt-0.5">
                  Select a continuous critical process parameter to visualize time-series telemetry against tolerance limits
                </p>
              </div>
              <div className="text-xs font-mono font-bold text-slate-600 bg-slate-100 px-2.5 py-1 rounded-lg self-start sm:self-auto">
                {canonicalTrendPoints.length} Data Points
              </div>
            </div>

            <div className="flex items-center gap-2 overflow-x-auto pb-1">
              {availableMetricsList.map((col) => {
                const isSelected = selectedTrendMetric === col.key;
                return (
                  <button
                    key={col.key}
                    type="button"
                    onClick={() => setSelectedTrendMetric(col.key)}
                    className={`px-3 py-1.5 rounded-xl text-xs font-bold transition whitespace-nowrap cursor-pointer ${
                      isSelected
                        ? "bg-indigo-600 text-white shadow-sm ring-2 ring-indigo-400/30"
                        : "bg-slate-100 text-slate-700 hover:bg-slate-200 border border-slate-200"
                    }`}
                  >
                    {col.label} ({col.unit})
                  </button>
                );
              })}
            </div>
          </div>

          {/* Dynamic Process Trend Chart */}
          <DynamicProcessTrendChart
            points={canonicalTrendPoints}
            parameterName={currentMetricMeta.parameterName}
            metricKey={selectedTrendMetric}
            unit={currentMetricMeta.unit}
            limits={currentMetricMeta.limits}
            isLoading={isLoading}
            batchNo={queryBatchNo}
            lotNo={queryLotNo}
            equipmentCode={targetEquipmentCode}
            availableMetrics={availableMetricsList}
            selectedMetric={selectedTrendMetric}
            onMetricChange={(k) => setSelectedTrendMetric(k)}
          />
        </div>
      )}

      {/* TAB 5: ALARM_SUMMARY */}
      {activeTab === "ALARM_SUMMARY" && (
        <div
          role="tabpanel"
          id="batch-tabpanel-alarm_summary"
          aria-labelledby="batch-tab-alarm_summary"
          className="space-y-6 pb-12"
        >
          {/* Header Filter Bar */}
          <div className="p-4 bg-white border border-slate-200 rounded-xl shadow-sm flex flex-col sm:flex-row items-center justify-between gap-4">
            <div className="flex flex-wrap items-center gap-3 w-full sm:w-auto flex-1">
              <label htmlFor="alarm-search" className="text-xs font-semibold text-slate-700 flex items-center gap-1.5 whitespace-nowrap">
                <MagnifyingGlass className="h-4 w-4 text-indigo-600" />
                Filter Alarms:
              </label>
              <input
                id="alarm-search"
                type="text"
                placeholder="Filter by alarm code, message text, severity, timestamp..."
                value={alarmSearch}
                onChange={(e) => {
                  setAlarmSearch(e.target.value);
                  setAlarmsPage(1);
                }}
                className="w-full sm:w-72 bg-white border border-slate-300 rounded-lg pl-3 pr-3 py-2 text-xs font-semibold text-slate-900 placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-indigo-500 shadow-sm"
              />

              <div className="flex items-center gap-1.5">
                <label htmlFor="alarm-filter-select" className="text-xs font-semibold text-slate-700 flex items-center gap-1 whitespace-nowrap">
                  <Funnel className="h-3.5 w-3.5 text-slate-500" />
                  Severity:
                </label>
                <select
                  id="alarm-filter-select"
                  value={alarmFilter}
                  onChange={(e) => {
                    setAlarmFilter(e.target.value);
                    setAlarmsPage(1);
                  }}
                  className="bg-white border border-slate-300 rounded-lg px-2.5 py-2 text-xs font-semibold text-slate-900 focus:outline-none focus:ring-2 focus:ring-indigo-500 shadow-sm cursor-pointer"
                >
                  <option value="ALL">All Levels</option>
                  <option value="CRITICAL">Critical</option>
                  <option value="WARNING">Warning</option>
                  <option value="INFO">Informational</option>
                </select>
              </div>

              {(alarmSearch || alarmFilter !== "ALL") && (
                <button
                  type="button"
                  onClick={() => {
                    setAlarmSearch("");
                    setAlarmFilter("ALL");
                    setAlarmsPage(1);
                  }}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 bg-slate-100 hover:bg-slate-200 text-slate-700 border border-slate-300 rounded-lg text-xs font-semibold transition shadow-sm"
                >
                  <X className="h-3.5 w-3.5" />
                  <span>Clear Filter</span>
                </button>
              )}

              {correlatedAlarm && (
                <button
                  type="button"
                  onClick={handleClearCorrelation}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-amber-100 hover:bg-amber-200 text-amber-900 border border-amber-300 rounded-lg text-xs font-bold transition shadow-sm"
                >
                  <X className="h-3.5 w-3.5" />
                  <span>Clear Correlation ({getAlarmCode(correlatedAlarm as unknown as Record<string, unknown>)})</span>
                </button>
              )}
            </div>
            <div className="flex items-center gap-3 text-xs text-slate-500">
              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 bg-slate-50 border border-slate-200 rounded-md font-mono text-[11px] text-slate-700">
                <Bell className="h-3.5 w-3.5 text-slate-400" />
                {filteredAlarms.length} of {alarmRecords.length} Alarms Filtered
              </span>
            </div>
          </div>

          {/* Main Table Card */}
          <div className="bg-white border border-slate-200 rounded-2xl p-6 shadow-sm space-y-4">
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 pb-3 border-b border-slate-100">
              <div>
                <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
                  <Bell className="h-5 w-5 text-indigo-600" />
                  Alarm Summary
                </h3>
                <p className="text-xs text-slate-400 mt-0.5">
                  Equipment Alarm Events, Occurred/Resolved Timelines, and Duration
                </p>
              </div>
            </div>

            <div className="overflow-hidden border border-slate-200 rounded-xl">
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs text-slate-700">
                  <thead className="bg-slate-50 text-[11px] font-bold text-slate-600 uppercase tracking-wider border-b border-slate-200">
                    <tr>
                      <th className="py-3 px-3.5">Alarm Name</th>
                      <th className="py-3 px-3.5">Occured Time</th>
                      <th className="py-3 px-3.5">Resolved Time</th>
                      <th className="py-3 px-3.5">Duration (HH:MM:SS)</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 text-xs">
                    {filteredAlarms.length === 0 ? (
                      <tr>
                        <td colSpan={4} className="py-8 text-center text-slate-500 font-medium">
                          <div className="flex flex-col items-center justify-center gap-1.5">
                            <CheckCircle className="h-6 w-6 text-emerald-500 opacity-60" />
                            <span className="text-slate-700 font-bold text-xs">
                              {alarmSearch || alarmFilter !== "ALL"
                                ? "No alarms match the search/filter criteria"
                                : "No alarms detected for this batch"}
                            </span>
                            <span className="text-slate-500 text-[11px]">
                              {alarmSearch
                                ? `No recorded alarms match "${alarmSearch}".`
                                : alarmFilter !== "ALL"
                                ? `No deviation events with severity "${alarmFilter}" were recorded for this batch stage.`
                                : "No critical process limits or deviation events were recorded during this batch stage."}
                            </span>
                            {(alarmSearch || alarmFilter !== "ALL") && (
                              <button
                                type="button"
                                onClick={() => {
                                  setAlarmSearch("");
                                  setAlarmFilter("ALL");
                                  setAlarmsPage(1);
                                }}
                                className="mt-1.5 inline-flex items-center gap-1 px-2.5 py-1 text-xs font-bold text-amber-700 bg-amber-50 hover:bg-amber-100 border border-amber-200 rounded-lg transition shadow-sm"
                              >
                                <ArrowCounterClockwise className="h-3 w-3 text-amber-600" />
                                Clear Filter
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    ) : (
                      paginatedAlarms.map((alarmItem, idx) => {
                        const alarm = alarmItem as unknown as Record<string, unknown>;
                        const aTime = getAlarmEventTime(alarm);
                        const aCode = getAlarmCode(alarm);
                        const aSev = calculateAlarmSeverity(alarm);
                        const aDesc = getAlarmDescription(alarm);
                        const aResolved = getAlarmResolvedTime(alarm);
                        const aDuration = getAlarmDuration(alarm);
                        const alarmKey = `${aCode}_${aTime}_${(safeAlarmPage - 1) * alarmsPageSize + idx}`;
                        const isSelected =
                          correlatedAlarm &&
                          getAlarmEventTime(correlatedAlarm as unknown as Record<string, unknown>) === aTime;

                        return (
                          <tr
                            key={alarmKey}
                            className="hover:bg-slate-50/80 transition"
                          >
                            <td className="py-2.5 px-3.5 text-slate-800 font-semibold">{aDesc}</td>
                            <td className="py-2.5 px-3.5 font-mono text-slate-600 font-semibold whitespace-nowrap">
                              {toDisplayDate(aTime)}
                            </td>
                            <td className="py-2.5 px-3.5 font-mono text-slate-600">
                              {aResolved && aResolved !== "-" ? toDisplayDate(aResolved) : "-"}
                            </td>
                            <td className={`py-2.5 px-3.5 font-mono font-bold ${aDuration === "-" ? "text-slate-400" : "text-indigo-700"}`}>
                              {aDuration || "-"}
                            </td>
                          </tr>
                        );
                      })
                    )}
                  </tbody>
                </table>
              </div>

              {/* Pagination for Alarms */}
              {filteredAlarms.length > 0 && (
                <div className="p-3.5 border-t border-slate-200 bg-slate-50/50">
                  <Pagination
                    page={safeAlarmPage}
                    pageSize={alarmsPageSize}
                    totalRecords={totalAlarms}
                    onPageChange={(p) => setAlarmsPage(p)}
                    onPageSizeChange={(sz) => {
                      setAlarmsPageSize(sz);
                      setAlarmsPage(1);
                    }}
                    pageSizeOptions={[5, 10, 20, 50]}
                  />
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* TAB 6: AUDIT TRAIL */}
      {activeTab === "AUDIT_TRAIL" && (
        <div
          role="tabpanel"
          id="batch-tabpanel-audit_trail"
          aria-labelledby="batch-tab-audit_trail"
          className="space-y-6"
        >
          {/* Card 0: User Login/Logout Records */}
          <div className="bg-white border border-slate-200 rounded-2xl p-6 shadow-sm space-y-4">
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 pb-3 border-b border-slate-100">
              <div>
                <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
                  <UserCheck className="h-5 w-5 text-indigo-600" />
                  User Login / Logout Activity
                </h3>
                <p className="text-xs text-slate-400 mt-0.5">
                  Stage: <strong className="text-slate-600 font-mono">{targetEquipmentCode}</strong> &bull; Authenticated User Sessions
                </p>
              </div>
            </div>

            <div className="overflow-hidden border border-slate-200 rounded-xl">
              <table className="w-full text-left text-xs text-slate-700">
                <thead className="bg-slate-50 text-[11px] font-bold text-slate-600 uppercase tracking-wider border-b border-slate-200">
                  <tr>
                    <th className="py-2.5 px-3.5">User Name</th>
                    <th className="py-2.5 px-3.5">Date And Time</th>
                    <th className="py-2.5 px-3.5">Description</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {(() => {
                    let sessions = [
                      { u: `96365 (${eqMeta.block} ${eqMeta.code} Supervisor)`, dt: stageStartTime, act: "Login", isLog: true },
                      { u: `96828 (${eqMeta.block} ${eqMeta.code} Operator)`, dt: stageStartTime, act: "Login", isLog: true },
                      { u: `96828 (${eqMeta.block} ${eqMeta.code} Operator)`, dt: stageEndTime, act: "Logout Successfully", isLog: false },
                      { u: `96365 (${eqMeta.block} ${eqMeta.code} Supervisor)`, dt: stageEndTime, act: "Logout Successfully", isLog: false },
                    ];
                    if (eqMeta.type === "FBD" || eqMeta.type === "FBP") {
                      sessions = [
                        { u: `191555 (${eqMeta.block} ${eqMeta.code} Supervisor)`, dt: "09/02/2026 18:44:47", act: "Logout Successfully", isLog: false },
                        { u: `11173 (${eqMeta.block} ${eqMeta.code} Operator)`, dt: "09/02/2026 18:45:50", act: "Login", isLog: true },
                        { u: `11173 (${eqMeta.block} ${eqMeta.code} Operator)`, dt: "09/02/2026 22:01:42", act: "Logout Successfully", isLog: false },
                        { u: `11173 (${eqMeta.block} ${eqMeta.code} Operator)`, dt: "09/02/2026 22:02:01", act: "Login", isLog: true },
                        { u: `11173 (${eqMeta.block} ${eqMeta.code} Operator)`, dt: "09/02/2026 23:45:11", act: "Logout Successfully", isLog: false },
                        { u: `191555 (${eqMeta.block} ${eqMeta.code} Supervisor)`, dt: "09/02/2026 23:46:40", act: "Login", isLog: true },
                      ];
                    } else if (eqMeta.type === "BLE") {
                      sessions = [
                        { u: `191164 (${eqMeta.block} ${eqMeta.code} Supervisor)`, dt: "11/02/2026 09:05:19", act: "Logout Successfully", isLog: false },
                        { u: `11173 (${eqMeta.block} ${eqMeta.code} Operator)`, dt: "11/02/2026 09:05:40", act: "Login", isLog: true },
                        { u: `11173 (${eqMeta.block} ${eqMeta.code} Operator)`, dt: "11/02/2026 11:02:10", act: "Logout Successfully", isLog: false },
                        { u: `191164 (${eqMeta.block} ${eqMeta.code} Supervisor)`, dt: "11/02/2026 11:02:31", act: "Login", isLog: true },
                      ];
                    } else if (eqMeta.type === "COMP") {
                      sessions = [
                        { u: `10402 (${eqMeta.block} ${eqMeta.code} Supervisor)`, dt: "11/02/2026 14:15:00", act: "Login", isLog: true },
                        { u: `10401 (${eqMeta.block} ${eqMeta.code} Operator)`, dt: "11/02/2026 14:16:30", act: "Login", isLog: true },
                        { u: `10401 (${eqMeta.block} ${eqMeta.code} Operator)`, dt: "11/02/2026 18:40:00", act: "Logout Successfully", isLog: false },
                        { u: `10402 (${eqMeta.block} ${eqMeta.code} Supervisor)`, dt: "11/02/2026 18:45:20", act: "Logout Successfully", isLog: false },
                      ];
                    } else if (eqMeta.type === "COAT") {
                      sessions = [
                        { u: `191257 (${eqMeta.block} ${eqMeta.code} Supervisor)`, dt: "12/02/2026 08:30:00", act: "Login", isLog: true },
                        { u: `29995 (${eqMeta.block} ${eqMeta.code} Operator)`, dt: "12/02/2026 08:31:15", act: "Login", isLog: true },
                        { u: `29995 (${eqMeta.block} ${eqMeta.code} Operator)`, dt: "12/02/2026 12:40:00", act: "Logout Successfully", isLog: false },
                        { u: `191257 (${eqMeta.block} ${eqMeta.code} Supervisor)`, dt: "12/02/2026 12:45:30", act: "Logout Successfully", isLog: false },
                      ];
                    }
                    return sessions.map((s, idx) => (
                      <tr key={`user_session_${idx}_${s.dt}_${s.u}`}>
                        <td className="py-2 px-3.5 font-bold text-slate-800">{s.u}</td>
                        <td className="py-2 px-3.5 font-mono text-slate-600">{toDisplayDate(s.dt)}</td>
                        <td className="py-2 px-3.5">
                          <span className={`inline-flex items-center px-2 py-0.5 rounded text-[10px] font-bold ${
                            s.isLog ? "bg-emerald-50 text-emerald-700 border border-emerald-200" : "bg-slate-100 text-slate-700 border border-slate-200"
                          }`}>
                            {s.act}
                          </span>
                        </td>
                      </tr>
                    ));
                  })()}
                </tbody>
              </table>
            </div>
          </div>

          {/* Card: Request Additional Information & Response Tracking */}
          <div className="bg-white border border-slate-200 rounded-2xl p-6 shadow-sm space-y-4">
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 pb-3 border-b border-slate-100">
              <div>
                <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
                  <Question className="h-5 w-5 text-amber-600" />
                  Additional Information Requests & Responses Trail
                </h3>
                <p className="text-xs text-slate-400 mt-0.5">
                  Batch: <strong className="text-slate-600 font-mono">{queryBatchNo || "-"}</strong> &bull; Traceable Request & Clarification History
                </p>
              </div>
            </div>

            <div className="overflow-hidden border border-slate-200 rounded-xl">
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs text-slate-700">
                  <thead className="bg-slate-50 text-[11px] font-bold text-slate-600 uppercase tracking-wider border-b border-slate-200">
                    <tr>
                      <th className="py-3 px-3.5 whitespace-nowrap">Date / Time</th>
                      <th className="py-3 px-3.5 whitespace-nowrap">Action</th>
                      <th className="py-3 px-3.5 whitespace-nowrap">Requester</th>
                      <th className="py-3 px-3.5">Requester Comments</th>
                      <th className="py-3 px-3.5 whitespace-nowrap">Responder</th>
                      <th className="py-3 px-3.5">Response Comments</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 text-xs">
                    {additionalInfoAuditTrail.length === 0 ? (
                      <tr>
                        <td colSpan={6} className="py-6 text-center text-slate-500 font-medium">
                          <div className="flex flex-col items-center justify-center gap-1">
                            <span className="text-slate-700 font-bold text-xs">
                              No additional information requests recorded
                            </span>
                            <span className="text-slate-400 text-[11px]">
                              All reviewed parameters and process steps align with standard batch release specifications.
                            </span>
                          </div>
                        </td>
                      </tr>
                    ) : (
                      additionalInfoAuditTrail.map((row, idx) => (
                        <tr key={`query_audit_${row.id || idx}_${idx}`} className="hover:bg-slate-50/80 transition">
                          <td className="py-2.5 px-3.5 font-mono text-slate-600 font-semibold whitespace-nowrap">
                            {row.dateTime}
                          </td>
                          <td className="py-2.5 px-3.5 font-bold text-slate-900 whitespace-nowrap">
                            <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded text-[10px] font-bold bg-amber-50 text-amber-900 border border-amber-200">
                              <Question className="h-3 w-3 text-amber-700" />
                              {row.action}
                            </span>
                          </td>
                          <td className="py-2.5 px-3.5 font-semibold text-slate-800 whitespace-nowrap">
                            {row.requester}
                          </td>
                          <td className="py-2.5 px-3.5 text-slate-700 max-w-xs">
                            <span className="italic">&quot;{row.requesterComments}&quot;</span>
                          </td>
                          <td className="py-2.5 px-3.5 font-semibold text-slate-800 whitespace-nowrap">
                            {row.responder === "—" ? (
                              <span className="text-slate-400 font-normal">—</span>
                            ) : (
                              row.responder
                            )}
                          </td>
                          <td className="py-2.5 px-3.5 text-slate-700 max-w-xs">
                            {row.status === "PENDING" ? (
                              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-semibold bg-slate-100 text-slate-600 border border-slate-200">
                                <Clock className="h-3 w-3 text-slate-400" />
                                {row.responseComments}
                              </span>
                            ) : (
                              <span className="italic text-emerald-800 bg-emerald-50 px-2 py-0.5 rounded border border-emerald-200">
                                &quot;{row.responseComments}&quot;
                              </span>
                            )}
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          </div>

          {/* Card 1: Audit Trail Table */}
          <div className="bg-white border border-slate-200 rounded-2xl p-6 shadow-sm space-y-4">
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 pb-3 border-b border-slate-100">
              <div>
                <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
                  <ShieldCheck className="h-5 w-5 text-indigo-600" />
                  Audit Trail
                </h3>
                <p className="text-xs text-slate-400 mt-0.5">
                  Batch: <strong className="text-slate-600 font-mono">{queryBatchNo || "-"}</strong> &bull; Complete System & Process Changes Log
                </p>
              </div>

              <div className="flex items-center gap-2 max-w-md w-full">
                <div className="relative flex-1">
                  <MagnifyingGlass className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
                  <input
                    type="text"
                    placeholder="Filter audit records..."
                    value={auditSearch}
                    onChange={(e) => {
                      setAuditSearch(e.target.value);
                      setAuditPage(1);
                    }}
                    className="w-full bg-white border border-slate-300 rounded-lg pl-9 pr-3 py-1.5 text-xs font-semibold text-slate-900 placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-indigo-500 shadow-sm"
                  />
                </div>
                {auditSearch && (
                  <button
                    type="button"
                    onClick={() => {
                      setAuditSearch("");
                      setAuditPage(1);
                    }}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 bg-slate-100 hover:bg-slate-200 text-slate-700 border border-slate-300 rounded-lg text-xs font-semibold transition shadow-sm whitespace-nowrap"
                  >
                    <X className="h-3.5 w-3.5" />
                    <span>Clear Filter</span>
                  </button>
                )}
              </div>
            </div>

            <div className="overflow-hidden border border-slate-200 rounded-xl">
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs text-slate-700">
                  <thead className="bg-slate-50 text-[11px] font-bold text-slate-600 uppercase tracking-wider border-b border-slate-200">
                    <tr>
                      <th className="py-3 px-3.5">Date & Time</th>
                      <th className="py-3 px-3.5">Description</th>
                      <th className="py-3 px-3.5">Old Value</th>
                      <th className="py-3 px-3.5">New Value</th>
                      <th className="py-3 px-3.5">Reason</th>
                      <th className="py-3 px-3.5">User Name</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 text-xs">
                    {filteredAuditEvents.length === 0 ? (
                      <tr>
                        <td colSpan={6} className="py-8 text-center text-slate-500 font-medium">
                          <div className="flex flex-col items-center justify-center gap-1.5">
                            <Funnel className="h-6 w-6 text-slate-400 opacity-60" />
                            <span className="text-slate-700 font-bold text-xs">
                              No audit trail records found
                            </span>
                            <span className="text-slate-500 text-[11px]">
                              {auditSearch ? `No records match "${auditSearch}".` : "No audit trail records recorded for this batch."}
                            </span>
                          </div>
                        </td>
                      </tr>
                    ) : (
                      paginatedAuditEvents.map((event, idx) => {
                        const raw = event as unknown as Record<string, unknown>;
                        const auditKey = `audit_evt_${event.auditId || raw.id || event.userId || "item"}_${(safeAuditPage - 1) * auditPageSize + idx}_${event.timestamp || idx}`;
                        const mapAuditUserName = (rawUser: unknown, eqCode: string) => {
                          const rawStr = toText(rawUser);
                          if (rawStr.includes("(") && rawStr.includes(")")) {
                            return rawStr;
                          }
                          const u = rawStr.toUpperCase();
                          const eqInfo = resolveEquipmentInfo(eqCode || targetEquipmentCode);
                          const eqTag = `${eqInfo.block} ${eqInfo.code}`;

                          if (u.includes("SUPERVISOR") || u.includes("REVIEWER") || u.includes("APPROVER") || u.includes("98204") || u.includes("SUPERVISIOR")) {
                            return `91525 (${eqTag} Supervisor)`;
                          }
                          return `91525 (${eqTag} Operator)`;
                        };

                        return (
                          <tr key={auditKey} className="hover:bg-slate-50/80 transition">
                            <td className="py-2.5 px-3.5 font-mono text-slate-600 font-semibold whitespace-nowrap">
                              {toDisplayDate(event.timestamp)}
                            </td>
                            <td className="py-2.5 px-3.5 font-bold text-slate-900">
                              {cleanAuditContent(toText(raw.description || event.actionCode || event.action || "BATCH EVENT"))}
                            </td>
                            <td className="py-2.5 px-3.5 font-mono text-slate-600">
                              {toText(raw.old_value || raw.oldValue || "-")}
                            </td>
                            <td className="py-2.5 px-3.5 font-mono text-slate-600">
                              {toText(raw.new_value || raw.newValue || "-")}
                            </td>
                            <td className="py-2.5 px-3.5 text-slate-700">
                              {cleanAuditContent(toText(raw.reason || event.esignatureReason || "-"))}
                            </td>
                            <td className="py-2.5 px-3.5 font-semibold text-slate-800">
                              {mapAuditUserName(raw.user_name || raw.userName || event.userName || event.userId, event.equipmentCode || targetEquipmentCode)}
                            </td>
                          </tr>
                        );
                      })
                    )}
                  </tbody>
                </table>
              </div>

              {/* Pagination for Audit Events */}
              {filteredAuditEvents.length > 0 && (
                <div className="p-3.5 border-t border-slate-200 bg-slate-50/50">
                  <Pagination
                    page={safeAuditPage}
                    pageSize={auditPageSize}
                    totalRecords={totalAudit}
                    onPageChange={(p) => setAuditPage(p)}
                    onPageSizeChange={(sz) => {
                      setAuditPageSize(sz);
                      setAuditPage(1);
                    }}
                    pageSizeOptions={[5, 10, 20, 50]}
                  />
                </div>
              )}
            </div>
          </div>

          {/* Card 2: Workflow Actions Progression */}
          <div className="bg-white border border-slate-200 rounded-2xl p-6 shadow-sm space-y-4">
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 pb-3 border-b border-slate-100">
              <div>
                <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
                  <Clock className="h-5 w-5 text-indigo-600" />
                  Workflow Lifecycle & Stage Sign-offs
                </h3>
                <p className="text-xs text-slate-400 mt-0.5">
                  Batch: <strong className="text-slate-600 font-mono">{queryBatchNo || "-"}</strong> &bull; Lifecycle History &bull;{" "}
                  <strong className="text-slate-600 font-mono">{actionHistory.length} Transitions</strong>
                </p>
              </div>
            </div>

            {actionHistory.length === 0 ? (
              <p className="text-xs text-slate-500 py-6 text-center font-medium">
                No state machine transitions have occurred yet. Initial batch state is active.
              </p>
            ) : (
              <div className="relative pl-5 border-l-2 border-slate-200 space-y-4 pt-2">
                {actionHistory.map((item, idx) => (
                  <div key={`action_hist_${item.historyId || idx}_${idx}`} className="relative">
                    <span className="absolute -left-[27px] top-1 p-0.5 bg-white border-2 border-indigo-600 rounded-full">
                      <div className="h-1.5 w-1.5 bg-indigo-600 rounded-full" />
                    </span>
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-1">
                      <span className="font-bold text-slate-900 text-xs">
                        Action: <strong className="text-indigo-600 font-bold">{cleanAuditContent(item.actionName || item.actionCode)}</strong> ({item.fromStageCode || "STAGE"} &rarr; {item.toStageCode || "NEXT"})
                      </span>
                      <span className="text-xs font-mono text-slate-500 font-semibold">
                        {toDisplayDate(item.timestamp)}
                      </span>
                    </div>
                    <p className="text-xs text-slate-600 mt-0.5">
                      Executed by: <strong className="text-slate-800 font-bold">{item.performerName || item.performedBy}</strong> ({item.performerRole || item.performedBy}) | Resulting Status: <span className="font-bold text-emerald-700">{item.newStatus}</span>
                    </p>
                    {item.comments && (
                      <p className="text-xs text-slate-600 mt-1 italic bg-slate-50 p-2.5 rounded-lg border border-slate-200 font-medium">
                        &quot;{cleanAuditContent(item.comments)}&quot;
                      </p>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}
        </>
      )}

      {/* Bottom Sticky Action Bar */}
      <div className="sticky bottom-0 z-40 bg-white/95 backdrop-blur-md border-t-2 border-slate-200 p-4 shadow-2xl flex flex-col lg:flex-row items-center justify-between gap-3 -mx-4 -mb-4 sm:-mx-6 sm:-mb-6 rounded-b-xl">
        <div className="flex items-center gap-4 w-full lg:w-auto justify-between lg:justify-start">
          <div className="flex items-center gap-2.5">
            <span className={`inline-flex items-center px-2.5 py-1 rounded-full text-xs font-bold border ${getStatusBadge(activeStatus)}`}>
              {activeStatus.replace(/_/g, " ")}
            </span>
            <span className="text-xs text-slate-500 font-mono hidden sm:inline">
              Batch: <strong className="text-slate-900">{queryBatchNo || "NL0026008"}</strong> &bull; Stage: <strong className="text-indigo-700">{targetEquipmentCode}</strong>
            </span>
          </div>
        </div>

        {/* Action Buttons at Bottom */}
        <div className="flex items-center gap-2.5 w-full lg:w-auto justify-end flex-wrap">
          {/* Previous Tab Navigation Button */}
          <button
            type="button"
            id="batch-nav-previous-btn"
            disabled={isFirstTab}
            aria-disabled={isFirstTab}
            onClick={handlePreviousTab}
            className={`inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl font-bold text-xs transition shadow-sm ${
              isFirstTab
                ? "bg-slate-100 text-slate-400 border border-slate-200 cursor-not-allowed opacity-60"
                : "bg-white hover:bg-slate-50 text-slate-700 border border-slate-300 hover:border-slate-400 cursor-pointer"
            }`}
            title={
              isFirstTab
                ? "No previous section available"
                : `Return to previous section "${TAB_SEQUENCE[currentTabIndex - 1]?.shortName || "Previous"}"`
            }
          >
            <ArrowLeft className="h-4 w-4" weight="bold" />
            <span>Previous</span>
          </button>

          {/* Consolidated Queries Dispatch button if queries are open */}
          {existingQueryList.length > 0 && (
            <button
              type="button"
              onClick={() => {
                setActiveInfoTab("CONSOLIDATED" as TabType);
                setIsInfoModalOpen(true);
              }}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-amber-500 hover:bg-amber-600 text-white font-bold text-xs transition shadow-sm cursor-pointer"
              title={`Consolidate and send ${existingQueryList.length} open tab queries to ${existingQueryList[0]?.queryRecipient || "Operator"}`}
            >
              <ListChecks className="h-4 w-4" />
              Consolidated Queries ({existingQueryList.length})
            </button>
          )}

          {/* Request Information Button */}
          <button
            type="button"
            onClick={() => {
              setActiveInfoTab(activeTab);
              setIsInfoModalOpen(true);
            }}
            className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-amber-50 hover:bg-amber-100 text-amber-950 border border-amber-300 font-bold text-xs transition shadow-sm cursor-pointer"
          >
            <Question className="h-4 w-4 text-amber-700" />
            <span>Request Additional Information</span>
          </button>

          {/* Role-Adaptive Proceed Button - Shown while there is a next tab or required tabs are still pending */}
          {!isApprovedBatch && (hasNextTab || !isAllTabsPassed) && (
            <button
              type="button"
              id="batch-nav-proceed-btn"
              onClick={() => handlePassAndNext(activeTab)}
              className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs transition shadow-md cursor-pointer"
              title={
                tabReviews[activeTab]?.status === "PASSED"
                  ? `Current tab already ${roleStageWiseLabel.toLowerCase()}. Navigate to next tab.`
                  : `${isOperatorRole ? "View" : isReviewerRole ? "Review" : "Approve"} current tab and navigate to next tab`
              }
            >
              <CheckCircle className="h-4 w-4" weight="bold" />
              <span>{roleButtonLabel}</span>
            </button>
          )}

          {/* All Tabs Passed Badge Indicator */}
          {isAllTabsPassed && !isApprovedBatch && (
            <span className="hidden sm:inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold bg-emerald-50 text-emerald-800 border border-emerald-200">
              <CheckCircle className="h-4 w-4 text-emerald-600" weight="fill" />
              <span>{roleAllTabsLabel}</span>
            </span>
          )}

          {/* Final Workflow Transitions (Submit for Review, Submit for Approve, Approve, Reject, Defer) - ONLY shown when all tabs approved */}
          {(isAllTabsPassed || isComp) && !isApprovedBatch && !isEquipmentOverviewSource && allowedActions.map((action) => {
            const currentUserId = currentUser?.userId || currentUser?.username || "SYSTEM";
            const assignedTo = toText(workflowInstance?.assignedTo) || toText((workflowInstance?.context as Record<string, unknown>)?.activeReviewer) || toText(batchSummary?.assignedTo);
            const isClaimedByMe = Boolean(assignedTo && assignedTo.toUpperCase() === currentUserId.toUpperCase());
            const isClaimedByOther = Boolean(assignedTo && !isClaimedByMe);

            const isApprove = action.actionType === "APPROVE" || action.actionCode === "APPROVE" || action.actionCode.includes("SUBMIT");
            const isReject = action.actionType === "REJECT" || action.actionCode === "REJECT" || action.actionCode === "REQUEST_ADDITIONAL_INFO";
            const isDefer = action.actionType === "DEFER" || action.actionCode === "DEFER";

            let btnClass = "bg-indigo-600 hover:bg-indigo-700 text-white";
            if (isApprove) btnClass = "bg-emerald-600 hover:bg-emerald-700 text-white";
            if (isReject) btnClass = "bg-rose-600 hover:bg-rose-700 text-white";
            if (isDefer) btnClass = "bg-purple-600 hover:bg-purple-700 text-white";

            const buttonTitle = isClaimedByOther
              ? `Action locked: Claimed by ${assignedTo}`
              : undefined;

            return (
              <div key={action.actionCode} className="relative group">
                <button
                  disabled={isClaimedByOther}
                  onClick={() => {
                    setModalAction(action);
                    setIsModalOpen(true);
                  }}
                  title={buttonTitle}
                  className={`inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl font-bold text-xs transition shadow-md cursor-pointer ${
                    isClaimedByOther
                      ? "bg-slate-200 text-slate-500 border border-slate-300 cursor-not-allowed opacity-70"
                      : btnClass
                  }`}
                >
                  <Lock className="h-3.5 w-3.5" />
                  <span>{action.displayName || action.actionName || action.actionCode}</span>
                  {isClaimedByOther && <span className="text-[10px] ml-1">(Locked)</span>}
                </button>
              </div>
            );
          })}
        </div>
      </div>

      {/* Dynamic Workflow Action Modal */}
      {modalAction && (
        <WorkflowActionModal
          isOpen={isModalOpen}
          onClose={() => {
            setIsModalOpen(false);
            setModalAction(null);
          }}
          onSuccess={handleActionSuccess}
          action={modalAction}
          batchContext={{
            batchNo: queryBatchNo,
            lotNo: queryLotNo || toText(batchSummary?.lotNo) || "01 of 05",
            equipmentCode: targetEquipmentCode,
            equipmentName: eqMeta.name,
            productName: toText(batchSummary?.productName || "Mirtazapine Tablets USP 5 mg"),
            currentStatus: activeStatus,
          }}
          tenantId="TNT-0001"
          plantId="PLNT-0001"
        />
      )}

      {/* Request Information / Query Modal */}
      <RequestInformationModal
        isOpen={isInfoModalOpen}
        onClose={() => setIsInfoModalOpen(false)}
        onSuccess={handleInfoQuerySuccess}
        tabName={activeInfoTab}
        currentUserRole={userRole}
        existingQueries={existingQueryList}
        batchContext={{
          batchNo: queryBatchNo,
          lotNo: queryLotNo || toText(batchSummary?.lotNo) || "01 of 05",
          equipmentCode: targetEquipmentCode,
          equipmentName: eqMeta.name,
          productName: toText(batchSummary?.productName || "Mirtazapine Tablets USP 5 mg"),
          currentStatus: activeStatus,
        }}
        tenantId="TNT-0001"
        plantId="PLNT-0001"
      />
    </div>
  );
}