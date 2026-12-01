export type Shift = "morning" | "afternoon";
export type Action = "checkIn" | "checkOut";
export type TurnKey = "morningIn" | "afternoonOut";
export type TurnStatus = "onTime" | "late" | "early" | "expired" | "pending";
export interface Staff { uid: string; name: string; role: string; branchId: string; initials: string; color: string; avatar?: string; }
export interface ClockIn {
  id: string; at: string; branchId: string; gpsAccuracyMeters: number; lat: number; lng: number;
  score: number | null; photoKey: string; sessionId?: string;
  scheduledTime?: string; actualTime?: string; status?: "onTime" | "late" | "early";
  isOnTime?: boolean; lateMinutes?: number; earlyMinutes?: number;
}
export interface Attendance {
  uid: string; date: string;
  morning: ClockIn | null; morningOut: ClockIn | null;
  afternoon: ClockIn | null; afternoonOut: ClockIn | null;
}
export interface Branch { id: string; name: string; address: string; radiusMeters: number; enabled: boolean; lat: number; lng: number; }
export interface MonthlySummary {
  uid: string; morningShifts: number; afternoonShifts: number; fullDays: number; halfDays: number;
  daysWithAttendance: number; totalShifts: number; workDays: number; totalTurns: number;
  completeShifts: number; totalMinutes: number;
  onTimeTurns: number; lateTurns: number; earlyTurns: number; expiredTurns: number;
  lateMinutes: number; earlyMinutes: number;
  completeDays: number; onTimeDays: number; issueDays: number; expiredDays: number;
  completeSessions: number; onTimeSessions: number; issueSessions: number; expiredSessions: number;
}
export interface AttendanceDataset { staff: Staff[]; attendances: Attendance[]; branches: Branch[]; summaries: MonthlySummary[]; }
