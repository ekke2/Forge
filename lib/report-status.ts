import type { Database } from "@/lib/database.types";

export type ReportStatus = Database["public"]["Enums"]["team_report_status"];

export const REPORT_STATUS_LABEL: Record<ReportStatus, string> = {
  on_track: "On track",
  at_risk: "At risk",
  off_track: "Off track",
};

export const REPORT_STATUSES: ReportStatus[] = ["on_track", "at_risk", "off_track"];
