const { db } = require("../database");
const crypto = require("node:crypto");

function httpError(status, message) {
  const error = new Error(message);
  error.status = status;
  return error;
}

function verifyClaimToken(token, storedHash) {
  if (typeof token !== "string" || typeof storedHash !== "string") return false;
  const cleanToken = token.trim();
  if (!/^[a-f0-9]{64}$/.test(cleanToken) || !/^[a-f0-9]{64}$/.test(storedHash)) return false;
  const submittedHash = crypto.createHash("sha256").update(cleanToken).digest();
  const expectedHash = Buffer.from(storedHash, "hex");
  return crypto.timingSafeEqual(submittedHash, expectedHash);
}

async function createTeam(name, sport) {
  const result = await db.query(
    `INSERT INTO teams (name, sport) VALUES ($1, $2) RETURNING id`,
    [name, sport]
  );
  return { id: result.rows[0].id };
}

async function findTeamById(teamId) {
  const result = await db.query(`SELECT * FROM teams WHERE id = $1`, [teamId]);
  return result.rows[0];
}

async function addMembership(userId, teamId) {
  const result = await db.query(
    `INSERT INTO team_memberships (user_id, team_id)
     VALUES ($1, $2)
     ON CONFLICT (user_id, team_id) DO NOTHING
     RETURNING id`,
    [userId, teamId]
  );
  return { id: result.rows.length > 0 ? result.rows[0].id : null };
}

async function findMembership(userId, teamId) {
  const result = await db.query(
    `SELECT * FROM team_memberships WHERE user_id = $1 AND team_id = $2`,
    [userId, teamId]
  );
  return result.rows[0];
}

async function findTeamsForUser(userId) {
  const result = await db.query(
    `SELECT teams.id, teams.name, teams.sport, teams.created_at
     FROM teams
     JOIN team_memberships ON teams.id = team_memberships.team_id
     WHERE team_memberships.user_id = $1
     ORDER BY teams.name`,
    [userId]
  );
  return result.rows;
}

async function findActiveInvitation(teamId, email) {
  const result = await db.query(
    `SELECT * FROM invitations
     WHERE team_id = $1 AND LOWER(email) = LOWER($2)
     AND status = 'pending' AND expires_at > CURRENT_TIMESTAMP`,
    [teamId, email]
  );
  return result.rows[0];
}

// Ordinary invitations have no roster ID or code hash.
async function createInvitation(teamId, email, invitedBy, expiresAt, rosterEntryId = null, claimTokenHash = null) {
  if ((rosterEntryId === null) !== (claimTokenHash === null)) {
    throw new Error("Roster entry and claim token hash must be provided together");
  }
  const result = await db.query(
    `INSERT INTO invitations
       (team_id, email, invited_by, status, expires_at, roster_entry_id, claim_token_hash)
     VALUES ($1, $2, $3, 'pending', $4, $5, $6)
     RETURNING id`,
    [teamId, email, invitedBy, expiresAt, rosterEntryId, claimTokenHash]
  );
  return { id: result.rows[0].id };
}

// Never return the private token or stored hash to the invitation list.
async function findInvitationsForEmail(email) {
  const result = await db.query(
    `SELECT invitations.id,
            invitations.team_id,
            invitations.email,
            invitations.status,
            invitations.created_at,
            invitations.expires_at,
            invitations.roster_entry_id,
            (invitations.claim_token_hash IS NOT NULL) AS requires_claim_code,
            teams.name AS team_name,
            teams.sport AS team_sport,
            users.first_name AS coach_first_name,
            users.last_name AS coach_last_name,
            roster_entries.first_name AS roster_first_name,
            roster_entries.last_name AS roster_last_name,
            roster_entries.jersey_number AS roster_jersey_number
     FROM invitations
     JOIN teams ON invitations.team_id = teams.id
     JOIN users ON invitations.invited_by = users.id
     LEFT JOIN roster_entries ON invitations.roster_entry_id = roster_entries.id
       AND invitations.team_id = roster_entries.team_id
     WHERE LOWER(invitations.email) = LOWER($1)
       AND invitations.status = 'pending'
       AND invitations.expires_at > CURRENT_TIMESTAMP
     ORDER BY invitations.created_at DESC`,
    [email]
  );
  return result.rows;
}

async function findPendingInvitation(inviteId, email) {
  const result = await db.query(
    `SELECT * FROM invitations
     WHERE id = $1 AND LOWER(email) = LOWER($2)
       AND status = 'pending' AND expires_at > CURRENT_TIMESTAMP`,
    [inviteId, email]
  );
  return result.rows[0];
}

// Verify the code, link the roster, add membership and consume the invitation
// in one PostgreSQL transaction.
async function acceptInvitation(inviteId, userId, claimToken = null) {
  const client = await db.connect();
  try {
    await client.query("BEGIN");

    // Lock the account until this invitation has been processed.
    const userResult = await client.query(
      `SELECT id, email, role, is_active FROM users WHERE id = $1 FOR UPDATE`,
      [userId]
    );
    const user = userResult.rows[0];
    if (!user) throw httpError(404, "User not found");
    if (!user.is_active) throw httpError(403, "Account is inactive");

    // Lock the pending invitation so it cannot be accepted twice.
    const invitationResult = await client.query(
      `SELECT * FROM invitations
       WHERE id = $1 AND LOWER(email) = LOWER($2)
         AND status = 'pending' AND expires_at > CURRENT_TIMESTAMP
       FOR UPDATE`,
      [inviteId, user.email]
    );
    const invitation = invitationResult.rows[0];
    if (!invitation) throw httpError(404, "Invitation not found or expired");

    const teamId = invitation.team_id;
    const rosterEntryId = invitation.roster_entry_id;

    if (rosterEntryId !== null) {
      if (user.role !== "player") throw httpError(403, "Only players can link roster accounts");
      if (!verifyClaimToken(claimToken, invitation.claim_token_hash)) {
        throw httpError(403, "Invalid invitation code");
      }
      // Link only the specified unclaimed athlete on this team.
      let linkedRoster;
      try {
        linkedRoster = await client.query(
          `UPDATE roster_entries SET user_id = $1
           WHERE id = $2 AND team_id = $3 AND user_id IS NULL
           RETURNING id`,
          [userId, rosterEntryId, teamId]
        );
      } catch (error) {
        if (error.code === "23505") {
          throw httpError(409, "Your account is already linked to another roster entry on this team");
        }
        throw error;
      }
      if (linkedRoster.rowCount === 0) {
        throw httpError(409, "This roster entry is unavailable or already linked");
      }
    } else if (invitation.claim_token_hash !== null) {
      throw httpError(409, "Invalid invitation configuration");
    }

    // Add membership if it does not already exist.
    const membershipResult = await client.query(
      `INSERT INTO team_memberships (user_id, team_id) VALUES ($1, $2)
       ON CONFLICT (user_id, team_id) DO NOTHING RETURNING id`,
      [userId, teamId]
    );
    if (rosterEntryId === null && membershipResult.rowCount === 0) {
      throw httpError(409, "You are already on this team");
    }

    // Seed only after membership exists, inside the same transaction as
    // verification, roster linking and invitation consumption.
    if (rosterEntryId !== null) {
      await client.query(
        `SELECT nextrep_seed_player_profile($1, $2)`,
        [userId, rosterEntryId]
      );
    }

    // Consume the invitation and remove the stored claim hash.
    await client.query(
      `UPDATE invitations SET status = 'accepted', claim_token_hash = NULL WHERE id = $1`,
      [inviteId]
    );
    await client.query("COMMIT");
    return { teamId, rosterEntryId, status: "accepted", accountLinked: rosterEntryId !== null };
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}

async function findTeamMembers(teamId) {
  const result = await db.query(
    `SELECT users.id, users.first_name, users.last_name, users.email, users.role,
            player_profiles.jersey_number, player_profiles.position, player_profiles.class_year
     FROM team_memberships
     JOIN users ON team_memberships.user_id = users.id
     LEFT JOIN player_profiles ON users.id = player_profiles.user_id
     WHERE team_memberships.team_id = $1
     ORDER BY users.last_name, users.first_name`,
    [teamId]
  );
  return result.rows;
}

module.exports = {
  createTeam,
  findTeamById,
  addMembership,
  findMembership,
  findTeamsForUser,
  findActiveInvitation,
  createInvitation,
  findInvitationsForEmail,
  findPendingInvitation,
  acceptInvitation,
  findTeamMembers
};