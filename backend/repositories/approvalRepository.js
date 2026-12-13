
const { db } = require("../database");

// Check that the coach belongs to the selected team.
async function coachHasAccess(coachId, teamId) {
  const result = await db.query(
    `
    SELECT 1
    FROM team_memberships tm
    JOIN users u ON u.id = tm.user_id
    WHERE tm.team_id = $1
      AND tm.user_id = $2
      AND u.role = 'coach'
      AND u.is_active = TRUE
    `,
    [teamId, coachId]
  );

  return result.rowCount > 0;
}

// Get real pending results for linked athletes
// belonging to the selected coach's team.
async function findPendingResults(coachId, teamId) {
  const result = await db.query(
    `
    SELECT
      p.id,
      p.player_id,
      r.first_name,
      r.last_name,
      r.position,
      r.jersey_number,
      m.name AS metric,
      m.unit,
      p.value,
      p.status,
      p.recorded_at

    FROM performance_results p

    JOIN metrics m
      ON m.id = p.metric_id

    JOIN roster_entries r
      ON r.user_id = p.player_id
      AND r.team_id = $1

    JOIN users u
      ON u.id = p.player_id
      AND u.role = 'player'
      AND u.is_active = TRUE

    JOIN team_memberships tm
      ON tm.user_id = p.player_id
      AND tm.team_id = $1

    WHERE p.status = 'pending'

      AND EXISTS (
        SELECT 1
        FROM team_memberships cm
        JOIN users c ON c.id = cm.user_id
        WHERE cm.team_id = $1
          AND cm.user_id = $2
          AND c.role = 'coach'
          AND c.is_active = TRUE
      )

    ORDER BY
      p.recorded_at DESC NULLS LAST,
      p.id DESC
    `,
    [teamId, coachId]
  );

  return result.rows;
}

// Approve or reject a pending result.
//
// The result must belong to an active, linked player
// on a team that the coach is allowed to access.
async function reviewResult(
  coachId,
  teamId,
  resultId,
  status
) {
  const result = await db.query(
    `
    UPDATE performance_results p
    SET status = $4

    WHERE p.id = $3
      AND p.status = 'pending'

      AND EXISTS (
        SELECT 1
        FROM team_memberships cm
        JOIN users c ON c.id = cm.user_id
        WHERE cm.team_id = $1
          AND cm.user_id = $2
          AND c.role = 'coach'
          AND c.is_active = TRUE
      )

      AND EXISTS (
        SELECT 1
        FROM roster_entries r
        JOIN users u
          ON u.id = r.user_id
          AND u.role = 'player'
          AND u.is_active = TRUE

        JOIN team_memberships tm
          ON tm.user_id = r.user_id
          AND tm.team_id = r.team_id

        WHERE r.team_id = $1
          AND r.user_id = p.player_id
      )

    RETURNING
      p.id,
      p.player_id,
      p.metric_id,
      p.value,
      p.status,
      p.recorded_at
    `,
    [teamId, coachId, resultId, status]
  );

  return result.rows[0] || null;
}

module.exports = {
  coachHasAccess,
  findPendingResults,
  reviewResult
};
