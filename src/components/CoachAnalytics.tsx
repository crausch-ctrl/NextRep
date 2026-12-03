import React, { useEffect, useState } from 'react';
import { ActivityIndicator, ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { getCoachAthlete, getCoachDashboard } from '../services/coachAnalyticsApi';
import type { AthleteHistory, AthleteProfile, Dashboard } from '../services/coachAnalyticsApi';

const MAROON = '#961b3b';
function number(value: number | null, unit = '') {
  return value == null || !Number.isFinite(value) ? '—' :
    `${Number(value.toFixed(2)).toLocaleString()}${unit ? ` ${unit}` : ''}`;
}
function date(value: string | null) {
  if (!value) return 'Date unavailable';
  const d = new Date(value);
  return Number.isNaN(d.getTime()) ? 'Date unavailable' : d.toLocaleDateString();
}
function height(value: number | null) {
  if (value == null || !Number.isFinite(value)) return '—';
  return `${Math.floor(value / 12)}′ ${Number((value % 12).toFixed(1))}″`;
}
function Button({ title, onPress, disabled = false }: { title: string; onPress: () => void; disabled?: boolean }) {
  return <TouchableOpacity accessibilityRole="button" onPress={onPress} disabled={disabled}
    style={[s.button, disabled && { opacity: 0.5 }]}><Text style={s.buttonText}>{title}</Text></TouchableOpacity>;
}
function Card({ title, children }: { title?: string; children: React.ReactNode }) {
  return <View style={s.card}>{title && <Text style={s.title}>{title}</Text>}{children}</View>;
}
function Stat({ label, value, detail }: { label: string; value: string; detail?: string }) {
  return <View style={s.stat}><Text style={s.muted}>{label}</Text><Text style={s.statValue}>{value}</Text>
    {detail && <Text style={s.muted}>{detail}</Text>}</View>;
}
function ErrorMessage({ message }: { message: string }) {
  return <Text style={s.error}>{message}</Text>;
}
function useDashboard(token: string, teamId: number, revision: number) {
  const [data, setData] = useState<Dashboard | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(true);
  const [refresh, setRefresh] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    let active = true;
    setBusy(true); setError(''); setData(null);
    getCoachDashboard(token, teamId, controller.signal)
      .then(value => { if (active) setData(value); })
      .catch(e => { if (active) setError(e instanceof Error ? e.message : 'Could not load team statistics'); })
      .finally(() => { if (active) setBusy(false); });
    return () => { active = false; controller.abort(); };
  }, [token, teamId, revision, refresh]);
  return { data, error, busy, reload: () => setRefresh(n => n + 1) };
}

// Team-specific real statistics, with approved and unreviewed numbers separated.
export function CoachDashboard({ token, teamId, revision = 0, showPositions = false }:
  { token: string; teamId: number; revision?: number; showPositions?: boolean }) {
  const { data, error, busy, reload } = useDashboard(token, teamId, revision);
  const [positionMetric, setPositionMetric] = useState('Squat');
  if (busy) return <Card title="Team Statistics"><ActivityIndicator color={MAROON} /><Text style={s.muted}>Loading live statistics…</Text></Card>;
  if (!data) return <Card title="Team Statistics"><ErrorMessage message={error || 'Statistics unavailable'} /><Button title="Retry" onPress={reload} /></Card>;
  const d = data.stats;
  return <View style={s.stack}>
    <Card title={data.team.name}>
      <Text style={s.muted}>Live database statistics · {data.team.sport || 'Team'}</Text>
      <View style={s.grid}>
        <Stat label="Total athletes" value={String(d.totalAthletes)} detail="Imported roster entries" />
        <Stat label="Connected athletes" value={String(d.connectedAthletes)} detail="Active linked team members" />
        <Stat label="Pending approvals" value={String(d.pendingApprovals)} detail="Unreviewed results" />
        <Stat label="Testing coverage" value={d.completionPercent == null ? '—' : `${d.completionPercent}%`}
          detail={`${d.completedSlots} / ${d.totalSlots} athlete-metric combinations logged`} />
      </View>
      <View style={s.track}><View style={[s.fill, { width: `${Math.max(0, Math.min(100, d.completionPercent ?? 0))}%` }]} /></View>
      <Text style={s.muted}>{d.fullyTestedAthletes} athletes have a result in every metric. Coverage is all-time, not a scheduled testing session.</Text>
      <Button title="Refresh Statistics" onPress={reload} />
    </Card>
    <Card title="Team Averages">
      <Text style={s.muted}>Each athlete contributes their latest result once per metric. Official averages use approved results only; logged averages may include pending results.</Text>
      {data.averages.map(m => <View style={s.metricRow} key={m.id}>
        <View style={s.spread}><Text style={s.bold}>{m.metric}</Text><Text style={s.value}>{number(m.approvedAverage, m.unit)}</Text></View>
        <Text style={s.muted}>Approved average · {m.approvedCount} athletes</Text>
        <Text style={s.muted}>Latest logged average: {number(m.loggedAverage, m.unit)} · {m.loggedCount} athletes</Text>
      </View>)}
      {!data.averages.length && <Text style={s.muted}>No metrics configured.</Text>}
    </Card>
    <Card title="Recent Personal Records">
      <Text style={s.muted}>Most recent approved results that beat a previous approved best. Initial results establish a baseline.</Text>
      {data.recentPRs.length ? data.recentPRs.map(pr => <View key={pr.id} style={s.metricRow}>
        <View style={s.spread}><Text style={s.bold}>{pr.name}</Text><Text style={s.green}>{number(pr.value, pr.unit)}</Text></View>
        <Text style={s.muted}>{pr.metric} · Previous: {number(pr.previousBest, pr.unit)} · {date(pr.recordedAt)}</Text>
      </View>) : <Text style={s.muted}>No verified new personal records yet.</Text>}
    </Card>
    {showPositions && <Card title="Position Group Averages">
      <Text style={s.muted}>Latest approved results by imported roster position.</Text>
      <View style={s.pills}>{data.averages.map(m => <TouchableOpacity accessibilityRole="button" key={m.id} onPress={() => setPositionMetric(m.metric)}
        style={[s.pill, positionMetric === m.metric && s.pillActive]}><Text style={[s.pillText, positionMetric === m.metric && s.white]}>{m.metric}</Text></TouchableOpacity>)}</View>
      {data.positions.filter(p => p.metric === positionMetric).length ? data.positions.filter(p => p.metric === positionMetric).map(p =>
        <View key={p.position} style={s.metricRow}><View style={s.spread}><Text style={s.bold}>{p.position}</Text><Text style={s.value}>{number(p.average, p.unit)}</Text></View>
          <Text style={s.muted}>{p.count} athletes</Text></View>) : <Text style={s.muted}>No approved results for this metric yet.</Text>}
    </Card>}
    <Text style={s.muted}>Current data model: results are account-wide, not team- or season-specific. Linked team coaches can view those account results.</Text>
  </View>;
}

// Dependency-free React Native line chart. Pending points are amber, approved are maroon.
function HistoryChart({ results, unit }: { results: AthleteHistory[]; unit: string }) {
  const items = results.filter(r => r.status !== 'rejected' && r.value != null && Number.isFinite(r.value));
  if (!items.length) return <Text style={s.muted}>No logged results to graph yet.</Text>;
  const values = items.map(r => r.value as number);
  const min = Math.min(...values), max = Math.max(...values);
  const pad = Math.max((max - min) * 0.12, Math.abs(max) * 0.03, 0.01);
  const low = Math.max(0, min - pad), high = max + pad;
  const plotHeight = 136, left = 52, top = 12, step = 60;
  const width = left + Math.max(1, items.length - 1) * step + 36;
  const points = items.map((r, i) => ({ x: left + i * step, y: top + (high - (r.value as number)) / (high - low) * plotHeight }));
  return <View style={s.stack}>
    <Text style={s.muted}>● Maroon: approved  ·  ● Amber: pending</Text>
    <ScrollView horizontal showsHorizontalScrollIndicator>
      <View style={{ width, height: 190, position: 'relative' }}>
        {[0, 0.5, 1].map(f => <React.Fragment key={f}>
          <Text style={[s.axisLabel, { top: top + f * plotHeight - 7 }]}>{number(high - f * (high - low))}</Text>
          <View style={{ position: 'absolute', left, top: top + f * plotHeight, width: width - left - 12, height: 1, backgroundColor: '#e6e8ed' }} />
        </React.Fragment>)}
        {points.slice(1).map((p, i) => {
          const q = points[i], dx = p.x - q.x, dy = p.y - q.y, length = Math.hypot(dx, dy);
          return <View key={`line-${items[i + 1].id}`} style={{
            position: 'absolute', width: length, height: 2,
            backgroundColor: '#961b3b', left: (p.x + q.x - length) / 2, top: (p.y + q.y) / 2 - 1,
            transform: [{ rotate: `${Math.atan2(dy, dx)}rad` }]
          }} />;
        })}
        {points.map((p, i) => <React.Fragment key={items[i].id}>
          <View style={{
            position: 'absolute', left: p.x - 4, top: p.y - 4, width: 8, height: 8, borderRadius: 4,
            backgroundColor: items[i].status === 'approved' ? MAROON : '#b45309'
          }} />
          <Text style={{ position: 'absolute', left: p.x - 28, width: 56, top: 158, textAlign: 'center', fontSize: 10, color: '#6b7280' }}>{date(items[i].recordedAt)}</Text>
        </React.Fragment>)}
      </View>
    </ScrollView>
    <Text style={s.muted}>Values in {unit} · Chronological results; horizontal spacing represents entry order.</Text>
  </View>;
}

export function CoachAthleteProfile({ token, teamId, rosterEntryId, onClose }:
  { token: string; teamId: number; rosterEntryId: number; onClose: () => void }) {
  const [profile, setProfile] = useState<AthleteProfile | null>(null);
  const [busy, setBusy] = useState(true);
  const [error, setError] = useState('');
  const [refresh, setRefresh] = useState(0);
  const [selectedMetric, setSelectedMetric] = useState('Squat');
  useEffect(() => {
    const controller = new AbortController();
    let active = true;
    setBusy(true); setError(''); setProfile(null);
    getCoachAthlete(token, teamId, rosterEntryId, controller.signal)
      .then(p => { if (active) setProfile(p); })
      .catch(e => { if (active) setError(e instanceof Error ? e.message : 'Could not load athlete'); })
      .finally(() => { if (active) setBusy(false); });
    return () => { active = false; controller.abort(); };
  }, [token, teamId, rosterEntryId, refresh]);
  const chosen = profile?.metrics.find(m => m.metric === selectedMetric) ?? profile?.metrics[0];
  const history = profile?.history.filter(r => r.metricId === chosen?.id) ?? [];
  const goal = chosen?.goal, latest = chosen?.latestValue;
  const ratio = goal != null && goal > 0 && latest != null && latest > 0 ?
    Math.min(1, chosen?.betterDirection === 'lower' ? goal / latest : latest / goal) : null;
  return <View style={s.stack}>
    <Card title="Athlete Profile">
      <View style={s.pills}><Button title="Back to Roster" onPress={onClose} />
        <Button title="Refresh Profile" disabled={busy} onPress={() => setRefresh(n => n + 1)} /></View>
      {busy && <ActivityIndicator color={MAROON} />}
      {!!error && <ErrorMessage message={error} />}
      {profile && <>
        <View style={s.header}><View style={s.jersey}><Text style={s.jerseyText}>{profile.athlete.jersey_number ?? '—'}</Text></View>
          <View style={{ flex: 1 }}><Text style={s.name}>{profile.athlete.first_name} {profile.athlete.last_name}</Text>
            <Text style={s.muted}>{profile.athlete.position ?? 'Position not set'} · {profile.athlete.class_year ?? 'Class year not set'}</Text>
            <Text style={s.green}>Account linked · {profile.team.name}</Text></View></View>
        <Text style={s.muted}>Height: {height(profile.athlete.height)} · Weight: {number(profile.athlete.weight, 'lbs')}</Text>
        {!!profile.athlete.hometown && <Text style={s.muted}>Hometown: {profile.athlete.hometown}</Text>}
        {!!profile.athlete.high_school && <Text style={s.muted}>High school: {profile.athlete.high_school}</Text>}
        <Text style={s.muted}>Results reflect the linked player's account history. Pending results are not verified records.</Text>
        <View style={s.grid}>{profile.metrics.map(m => <TouchableOpacity accessibilityRole="button" key={m.id} style={[s.stat, chosen?.id === m.id && { borderColor: MAROON }]} onPress={() => setSelectedMetric(m.metric)}>
          <Text style={s.muted}>{m.metric}</Text><Text style={s.statValue}>{number(m.latestValue, m.unit)}</Text>
          <Text style={m.latestStatus === 'pending' ? s.amber : s.muted}>{m.latestStatus === 'pending' ? 'Pending review' : m.latestStatus === 'approved' ? 'Approved latest result' : 'No results'}</Text>
          <Text style={s.muted}>Approved PR: {number(m.personalRecord, m.unit)}</Text>
        </TouchableOpacity>)}</View>
      </>}
    </Card>
    {chosen && <>
      <Card title={`${chosen.metric} Progress`}>
        <Text style={s.muted}>Latest 100 records for this metric; rejected results are excluded from the graph.</Text>
        <HistoryChart results={history} unit={chosen.unit} />
        <Text style={s.bold}>Approved personal record: {number(chosen.personalRecord, chosen.unit)}</Text>
        <Text style={s.muted}>Latest approved: {number(chosen.latestApprovedValue, chosen.unit)}</Text>
      </Card>
      <Card title={`${chosen.metric} Goal`}>
        <Text style={s.value}>{number(goal ?? null, chosen.unit)}</Text>
        {ratio != null ? <>
          <View style={s.track}><View style={[s.fill, { width: `${ratio * 100}%` }]} /></View>
          <Text style={s.muted}>{Math.round(ratio * 1000) / 10}% of goal · based on latest logged result{chosen.latestStatus === 'pending' ? ' (pending review)' : ''}</Text>
        </> : <Text style={s.muted}>{goal == null ? 'No goal set.' : 'Log a result to calculate progress.'}</Text>}
      </Card>
      <Card title={`${chosen.metric} History`}>
        {history.length ? [...history].reverse().map(r => <View key={r.id} style={s.metricRow}>
          <View style={s.spread}><Text style={s.bold}>{number(r.value, r.unit)}</Text><Text style={r.status === 'approved' ? s.green : r.status === 'pending' ? s.amber : s.error}>{r.status}</Text></View>
          <Text style={s.muted}>{date(r.recordedAt)}</Text>
        </View>) : <Text style={s.muted}>No results logged yet.</Text>}
      </Card>
    </>}
  </View>;
}

const s = StyleSheet.create({
  stack: { gap: 12 }, card: { backgroundColor: 'white', borderRadius: 12, borderWidth: 1, borderColor: '#e6e8ed', padding: 16, gap: 10 },
  title: { fontSize: 18, fontWeight: '800', color: '#20242b' }, name: { fontSize: 21, fontWeight: '800', color: '#20242b' },
  muted: { fontSize: 13, color: '#6b7280' }, bold: { fontSize: 14, fontWeight: '700', color: '#252a31' },
  value: { fontSize: 17, fontWeight: '800', color: '#252a31' }, statValue: { fontSize: 23, fontWeight: '800', color: '#20242b' },
  green: { color: '#166534', fontWeight: '700', fontSize: 13 }, amber: { color: '#b45309', fontWeight: '600', fontSize: 13 },
  error: { color: '#b91c1c', fontWeight: '600', fontSize: 13 }, grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  stat: { flexGrow: 1, flexBasis: 155, minWidth: 140, borderWidth: 1, borderColor: '#e6e8ed', borderRadius: 10, padding: 12, gap: 5 },
  metricRow: { borderBottomWidth: 1, borderColor: '#edf0f3', paddingVertical: 9, gap: 4 },
  spread: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8, flexWrap: 'wrap' },
  header: { flexDirection: 'row', alignItems: 'center', gap: 12 }, jersey: { backgroundColor: MAROON, width: 56, height: 56, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  jerseyText: { color: 'white', fontSize: 24, fontWeight: '800' }, button: { backgroundColor: MAROON, padding: 12, borderRadius: 9, alignItems: 'center' },
  buttonText: { color: 'white', fontWeight: '700', fontSize: 13 }, pills: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  pill: { backgroundColor: '#f0f1f4', padding: 9, borderRadius: 7 }, pillActive: { backgroundColor: MAROON },
  pillText: { color: '#252a31', fontWeight: '600', fontSize: 12 }, white: { color: 'white' },
  track: { height: 10, borderRadius: 8, overflow: 'hidden', backgroundColor: '#edf0f3' }, fill: { height: '100%', backgroundColor: MAROON, borderRadius: 8 },
  axisLabel: { position: 'absolute', left: 0, width: 49, textAlign: 'right', fontSize: 10, color: '#6b7280' }
});