const repo = require('../repositories/coachAnalyticsRepository');
function id(value, label) {
  const n = Number(value);
  if (!Number.isSafeInteger(n) || n <= 0 || n > 2147483647) {
    throw Object.assign(new Error(`Invalid ${label}`), { status: 400 });
  }
  return n;
}
function number(value) {
  if (value == null) return null;
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
}
async function getDashboard(coachId, teamId) {
  const data = await repo.getDashboard(id(coachId, 'coach ID'), id(teamId, 'team ID'));
  const s = data.stats;
  const slots = s.total_athletes * s.metric_count;
  return {
    team: data.team,
    stats: { totalAthletes: s.total_athletes, connectedAthletes: s.connected_athletes,
      pendingApprovals: s.pending_approvals, metricCount: s.metric_count,
      completedSlots: s.completed_slots, totalSlots: slots,
      fullyTestedAthletes: s.fully_tested_athletes,
      completionPercent: slots ? Math.round(s.completed_slots / slots * 1000) / 10 : null },
    averages: data.averages.map(r => ({ id: r.id, metric: r.metric, unit: r.unit,
      betterDirection: r.better_direction, approvedAverage: number(r.approved_average),
      approvedCount: r.approved_count, loggedAverage: number(r.logged_average), loggedCount: r.logged_count })),
    recentPRs: data.recentPRs.map(r => ({ id: r.id, rosterEntryId: r.roster_entry_id,
      name: `${r.first_name} ${r.last_name}`, metric: r.metric, unit: r.unit,
      value: number(r.value), previousBest: number(r.previous_best), recordedAt: r.recorded_at })),
    positions: data.positions.map(r => ({ position: r.position, metric: r.metric,
      unit: r.unit, average: number(r.average), count: r.sample_size }))
  };
}
async function getAthlete(coachId, teamId, rosterEntryId) {
  const data = await repo.getAthlete(id(coachId, 'coach ID'), id(teamId, 'team ID'), id(rosterEntryId, 'roster entry ID'));
  return {
    team: data.team,
    athlete: { ...data.athlete, height: number(data.athlete.height), weight: number(data.athlete.weight) },
    metrics: data.metrics.map(r => ({ id: r.id, metric: r.metric, unit: r.unit,
      betterDirection: r.better_direction, latestValue: number(r.latest_value), latestStatus: r.latest_status,
      latestRecordedAt: r.latest_recorded_at, latestApprovedValue: number(r.latest_approved_value),
      personalRecord: number(r.personal_record), goal: number(r.goal) })),
    history: data.history.map(r => ({ id: r.id, metricId: r.metric_id, metric: r.metric,
      unit: r.unit, value: number(r.value), status: r.status, recordedAt: r.recorded_at }))
  };
}
module.exports = { getDashboard, getAthlete };