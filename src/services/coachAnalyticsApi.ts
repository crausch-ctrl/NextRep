const API_URL = process.env.EXPO_PUBLIC_API_URL || 'http://localhost:3000';
export type Direction = 'higher' | 'lower';
export type Status = 'pending' | 'approved' | 'rejected';
export type Team = { id: number; name: string; sport: string | null };
export type Dashboard = {
  team: Team;
  stats: {
    totalAthletes: number; connectedAthletes: number; pendingApprovals: number;
    metricCount: number; completedSlots: number; totalSlots: number;
    fullyTestedAthletes: number; completionPercent: number | null
  };
  averages: {
    id: number; metric: string; unit: string; betterDirection: Direction;
    approvedAverage: number | null; approvedCount: number;
    loggedAverage: number | null; loggedCount: number
  }[];
  recentPRs: {
    id: number; rosterEntryId: number; name: string; metric: string; unit: string;
    value: number | null; previousBest: number | null; recordedAt: string | null
  }[];
  positions: { position: string; metric: string; unit: string; average: number | null; count: number }[];
};
export type AthleteMetric = {
  id: number; metric: string; unit: string; betterDirection: Direction;
  latestValue: number | null; latestStatus: Status | null; latestRecordedAt: string | null;
  latestApprovedValue: number | null; personalRecord: number | null; goal: number | null
};
export type AthleteHistory = {
  id: number; metricId: number; metric: string; unit: string;
  value: number | null; status: Status; recordedAt: string | null
};
export type AthleteProfile = {
  team: Team;
  athlete: {
    roster_entry_id: number; first_name: string; last_name: string; jersey_number: string | null;
    position: string | null; height: number | null; weight: number | null; class_year: string | null;
    hometown: string | null; high_school: string | null
  };
  metrics: AthleteMetric[];
  history: AthleteHistory[];
};
async function get<T>(token: string, path: string, signal?: AbortSignal): Promise<T> {
  const response = await fetch(`${API_URL}${path}`, {
    headers: { Authorization: `Bearer ${token}`, Accept: 'application/json' }, signal
  });
  const data = await response.json().catch(() => null);
  if (!response.ok) throw new Error(data?.error || `Request failed (${response.status})`);
  if (!data) throw new Error('The backend returned an empty response');
  return data as T;
}
export function getCoachDashboard(token: string, teamId: number, signal?: AbortSignal) {
  return get<Dashboard>(token, `/teams/${teamId}/dashboard`, signal);
}
export function getCoachAthlete(token: string, teamId: number, rosterEntryId: number, signal?: AbortSignal) {
  return get<AthleteProfile>(token, `/teams/${teamId}/roster/${rosterEntryId}/profile`, signal);
}