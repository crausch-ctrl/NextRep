const { db } = require('../database');

function httpError(status, message) {
  return Object.assign(new Error(message), { status });
}

// Verify the coach's current role, active status and membership in the
// same read-only snapshot used for the athlete and dashboard queries.
async function withCoachTeam(coachId, teamId, read) {
  const client = await db.connect();
  try {
    await client.query('BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY');
    const access = await client.query(`
      SELECT t.id, t.name, t.sport
      FROM teams t
      JOIN team_memberships tm ON tm.team_id = t.id
      JOIN users u ON u.id = tm.user_id
      WHERE t.id = $1 AND u.id = $2
        AND u.role = 'coach' AND u.is_active = TRUE
    `, [teamId, coachId]);
    if (!access.rows[0]) throw httpError(403, 'You cannot access this team');
    const data = await read(client, access.rows[0]);
    await client.query('COMMIT');
    return data;
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
}

// All analytics use only linked, active players who are members of this team.
const TEAM_PLAYERS = `
  SELECT r.id AS roster_entry_id, r.user_id, r.first_name, r.last_name,
         COALESCE(NULLIF(BTRIM(r.position), ''), 'Unspecified') AS position
  FROM roster_entries r
  JOIN users u ON u.id = r.user_id AND u.role = 'player' AND u.is_active
  JOIN team_memberships tm ON tm.team_id = r.team_id AND tm.user_id = r.user_id
  WHERE r.team_id = $1
`;

const VALID_VALUE = `p.value > 0 AND p.value < 'Infinity'::numeric`;

async function getDashboard(coachId, teamId) {
  return withCoachTeam(coachId, teamId, async (client, team) => {
    // Count roster entries, connected players, and completed metric slots.
    const stats = await client.query(`
      WITH players AS (${TEAM_PLAYERS}),
      coverage AS (
        SELECT p.player_id, COUNT(DISTINCT p.metric_id)::int AS logged_metrics
        FROM performance_results p JOIN players a ON a.user_id = p.player_id
        WHERE p.status IN ('pending', 'approved') AND ${VALID_VALUE}
        GROUP BY p.player_id
      )
      SELECT
        (SELECT COUNT(*) FROM roster_entries WHERE team_id = $1)::int AS total_athletes,
        (SELECT COUNT(*) FROM players)::int AS connected_athletes,
        (SELECT COUNT(*) FROM performance_results p JOIN players a ON a.user_id = p.player_id
           WHERE p.status = 'pending')::int AS pending_approvals,
        (SELECT COUNT(*) FROM metrics)::int AS metric_count,
        COALESCE((SELECT SUM(logged_metrics) FROM coverage), 0)::int AS completed_slots,
        (SELECT COUNT(*) FROM coverage WHERE logged_metrics = (SELECT COUNT(*) FROM metrics))::int AS fully_tested_athletes
    `, [teamId]);
    // One latest result per player and metric: no weighting by number of logs.
    const averages = await client.query(`
      WITH players AS (${TEAM_PLAYERS}),
      latest_logged AS (
        SELECT DISTINCT ON (p.player_id, p.metric_id)
          p.player_id, p.metric_id, p.value
        FROM performance_results p JOIN players a ON a.user_id = p.player_id
        WHERE p.status IN ('approved', 'pending') AND ${VALID_VALUE}
        ORDER BY p.player_id, p.metric_id, p.recorded_at DESC NULLS LAST, p.id DESC
      ), latest_approved AS (
        SELECT DISTINCT ON (p.player_id, p.metric_id)
          p.player_id, p.metric_id, p.value
        FROM performance_results p JOIN players a ON a.user_id = p.player_id
        WHERE p.status = 'approved' AND ${VALID_VALUE}
        ORDER BY p.player_id, p.metric_id, p.recorded_at DESC NULLS LAST, p.id DESC
      ), logged AS (
        SELECT metric_id, AVG(value) AS average, COUNT(*)::int AS sample_size
        FROM latest_logged GROUP BY metric_id
      ), approved AS (
        SELECT metric_id, AVG(value) AS average, COUNT(*)::int AS sample_size
        FROM latest_approved GROUP BY metric_id
      )
      SELECT m.id, m.name AS metric, m.unit, m.better_direction,
             approved.average AS approved_average, COALESCE(approved.sample_size, 0) AS approved_count,
             logged.average AS logged_average, COALESCE(logged.sample_size, 0) AS logged_count
      FROM metrics m LEFT JOIN approved ON approved.metric_id = m.id
      LEFT JOIN logged ON logged.metric_id = m.id ORDER BY m.id
    `, [teamId]);
    // An actual PR must beat a prior approved result (first result is a baseline).
    const prs = await client.query(`
      WITH players AS (${TEAM_PLAYERS}), history AS (
        SELECT p.id, p.player_id, p.metric_id, p.value, p.recorded_at,
               a.roster_entry_id, a.first_name, a.last_name,
               m.name AS metric, m.unit, m.better_direction,
               MAX(p.value) OVER prior AS previous_max,
               MIN(p.value) OVER prior AS previous_min
        FROM performance_results p JOIN players a ON a.user_id = p.player_id
        JOIN metrics m ON m.id = p.metric_id
        WHERE p.status = 'approved' AND ${VALID_VALUE}
        WINDOW prior AS (PARTITION BY p.player_id, p.metric_id
          ORDER BY p.recorded_at ASC NULLS FIRST, p.id ASC
          ROWS BETWEEN UNBOUNDED PRECEDING AND 1 PRECEDING)
      )
      SELECT id, roster_entry_id, first_name, last_name, metric, unit, value, recorded_at,
             CASE WHEN better_direction = 'lower' THEN previous_min ELSE previous_max END AS previous_best
      FROM history
      WHERE (better_direction = 'higher' AND value > previous_max)
         OR (better_direction = 'lower' AND value < previous_min)
      ORDER BY recorded_at DESC NULLS LAST, id DESC LIMIT 5
    `, [teamId]);
    // Group each player's latest approved results by roster position.
    const positions = await client.query(`
      WITH players AS (${TEAM_PLAYERS}), latest AS (
        SELECT DISTINCT ON (p.player_id, p.metric_id) p.player_id, p.metric_id, p.value, a.position
        FROM performance_results p JOIN players a ON a.user_id = p.player_id
        WHERE p.status = 'approved' AND ${VALID_VALUE}
        ORDER BY p.player_id, p.metric_id, p.recorded_at DESC NULLS LAST, p.id DESC
      )
      SELECT l.position, m.name AS metric, m.unit, AVG(l.value) AS average, COUNT(*)::int AS sample_size
      FROM latest l JOIN metrics m ON m.id = l.metric_id
      GROUP BY l.position, m.id, m.name, m.unit ORDER BY l.position, m.id
    `, [teamId]);
    return { team, stats: stats.rows[0], averages: averages.rows, recentPRs: prs.rows, positions: positions.rows };
  });
}

async function getAthlete(coachId, teamId, rosterEntryId) {
  return withCoachTeam(coachId, teamId, async (client, team) => {
    // Use the roster ID, never a client-supplied user ID, to resolve the account.
    const result = await client.query(`
      SELECT r.id AS roster_entry_id, r.user_id,
             r.first_name, r.last_name,
             COALESCE(r.jersey_number, pp.jersey_number::text) AS jersey_number,
             COALESCE(r.position, pp.position) AS position,
             COALESCE(pp.height, r.height) AS height,
             COALESCE(pp.weight, r.weight) AS weight,
             COALESCE(pp.class_year, r.class_year) AS class_year,
             r.hometown, r.high_school,
             EXISTS (SELECT 1 FROM team_memberships tm JOIN users u ON u.id = tm.user_id
               WHERE tm.team_id = r.team_id AND tm.user_id = r.user_id
                 AND u.role = 'player' AND u.is_active) AS available
      FROM roster_entries r LEFT JOIN player_profiles pp ON pp.user_id = r.user_id
      WHERE r.team_id = $1 AND r.id = $2
    `, [teamId, rosterEntryId]);
    const athlete = result.rows[0];
    if (!athlete) throw httpError(404, 'Athlete not found on this team');
    if (!athlete.available) throw httpError(409, 'Athlete needs an active linked player account and team membership');
    const playerId = athlete.user_id;
    // For each metric, retrieve the latest results, approved best, and goal.
    const metrics = await client.query(`
      SELECT m.id, m.name AS metric, m.unit, m.better_direction,
             logged.value AS latest_value, logged.status AS latest_status,
             logged.recorded_at AS latest_recorded_at,
             approved.value AS latest_approved_value,
             best.value AS personal_record,
             goal.target_value AS goal
      FROM metrics m
      LEFT JOIN LATERAL (
        SELECT p.value, p.status, p.recorded_at FROM performance_results p
        WHERE p.player_id = $1 AND p.metric_id = m.id
          AND p.status IN ('pending', 'approved') AND ${VALID_VALUE}
        ORDER BY p.recorded_at DESC NULLS LAST, p.id DESC LIMIT 1
      ) logged ON TRUE
      LEFT JOIN LATERAL (
        SELECT p.value FROM performance_results p
        WHERE p.player_id = $1 AND p.metric_id = m.id AND p.status = 'approved' AND ${VALID_VALUE}
        ORDER BY p.recorded_at DESC NULLS LAST, p.id DESC LIMIT 1
      ) approved ON TRUE
      LEFT JOIN LATERAL (
        SELECT CASE WHEN m.better_direction = 'lower' THEN MIN(p.value) ELSE MAX(p.value) END AS value
        FROM performance_results p WHERE p.player_id = $1 AND p.metric_id = m.id
          AND p.status = 'approved' AND ${VALID_VALUE}
      ) best ON TRUE
      LEFT JOIN LATERAL (
        SELECT g.target_value FROM goals g WHERE g.player_id = $1 AND g.metric_id = m.id
        ORDER BY g.created_at DESC NULLS LAST, g.id DESC LIMIT 1
      ) goal ON TRUE
      ORDER BY m.id
    `, [playerId]);
    // Bounded history: latest 100 results per metric, including rejected results.
    const history = await client.query(`
      WITH ranked AS (
        SELECT p.id, p.metric_id, m.name AS metric, m.unit, p.value, p.status, p.recorded_at,
               ROW_NUMBER() OVER (PARTITION BY p.metric_id ORDER BY p.recorded_at DESC NULLS LAST, p.id DESC) AS rn
        FROM performance_results p JOIN metrics m ON m.id = p.metric_id
        WHERE p.player_id = $1 AND ${VALID_VALUE}
      )
      SELECT id, metric_id, metric, unit, value, status, recorded_at FROM ranked
      WHERE rn <= 100 ORDER BY recorded_at ASC NULLS FIRST, id ASC
    `, [playerId]);
    // Do not expose emails, password hashes, invitation tokens or internal user IDs.
    const { user_id, available, ...profile } = athlete;
    return { team, athlete: profile, metrics: metrics.rows, history: history.rows };
  });
}

module.exports = { getDashboard, getAthlete };