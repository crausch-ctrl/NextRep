const { db } = require("../database");
const crypto = require("node:crypto");

function httpError(status, message) {
  const error = new Error(message);
  error.status = status;

  return error;
}

// ------------------------------------
// Verify a private invitation code
// ------------------------------------

function verifyClaimToken(
  token,
  storedHash
) {
  if (
    typeof token !== "string" ||
    typeof storedHash !== "string"
  ) {
    return false;
  }

  const cleanToken =
    token.trim();

  if (
    !/^[a-f0-9]{64}$/.test(cleanToken) ||
    !/^[a-f0-9]{64}$/.test(storedHash)
  ) {
    return false;
  }

  const submittedHash =
    crypto
      .createHash("sha256")
      .update(cleanToken)
      .digest();

  const expectedHash =
    Buffer.from(
      storedHash,
      "hex"
    );

  return crypto.timingSafeEqual(
    submittedHash,
    expectedHash
  );
}

// ------------------------------------
// Create a team
// ------------------------------------

async function createTeam(name, sport) {
  const result = await db.query(
    `
    INSERT INTO teams
    (
      name,
      sport
    )
    VALUES ($1, $2)
    RETURNING id
    `,
    [name, sport]
  );

  return {
    id: result.rows[0].id
  };
}


// ------------------------------------
// Find a team by ID
// ------------------------------------

async function findTeamById(teamId) {
  const result = await db.query(
    `
    SELECT *
    FROM teams
    WHERE id = $1
    `,
    [teamId]
  );

  return result.rows[0];
}


// ------------------------------------
// Add user to a team
// ------------------------------------

async function addMembership(
  userId,
  teamId
) {
  const result = await db.query(
    `
    INSERT INTO team_memberships
    (
      user_id,
      team_id
    )
    VALUES ($1, $2)

    ON CONFLICT (user_id, team_id)
    DO NOTHING

    RETURNING id
    `,
    [
      userId,
      teamId
    ]
  );

  return {
    id:
      result.rows.length > 0
        ? result.rows[0].id
        : null
  };
}


// ------------------------------------
// Find membership
// ------------------------------------

async function findMembership(
  userId,
  teamId
) {
  const result = await db.query(
    `
    SELECT *
    FROM team_memberships
    WHERE user_id = $1
    AND team_id = $2
    `,
    [
      userId,
      teamId
    ]
  );

  return result.rows[0];
}


// ------------------------------------
// Find all teams for one user
// ------------------------------------

async function findTeamsForUser(userId) {
  const result = await db.query(
    `
    SELECT
      teams.id,
      teams.name,
      teams.sport,
      teams.created_at

    FROM teams

    JOIN team_memberships
      ON teams.id =
         team_memberships.team_id

    WHERE team_memberships.user_id = $1

    ORDER BY teams.name
    `,
    [userId]
  );

  return result.rows;
}


// ------------------------------------
// Find active invitation
// ------------------------------------

async function findActiveInvitation(
  teamId,
  email
) {
  const result = await db.query(
    `
    SELECT *
    FROM invitations

    WHERE team_id = $1

    AND LOWER(email) =
        LOWER($2)

    AND status = 'pending'

    AND expires_at >
        CURRENT_TIMESTAMP
    `,
    [
      teamId,
      email
    ]
  );

  return result.rows[0];
}


// ------------------------------------
// Create invitation
// ------------------------------------

\// ------------------------------------
// Create invitation
// ------------------------------------

async function createInvitation(
  teamId,
  email,
  invitedBy,
  expiresAt,
  rosterEntryId = null,
  claimTokenHash = null
) {

  // Roster invitations must include a code hash.
  // Ordinary invitations can leave both null.

  if (
    (rosterEntryId === null) !==
    (claimTokenHash === null)
  ) {
    throw new Error(
      "Roster entry and claim token hash must be provided together"
    );
  }

  const result = await db.query(
    `
    INSERT INTO invitations
    (
      team_id,
      email,
      invited_by,
      status,
      expires_at,
      roster_entry_id,
      claim_token_hash
    )

    VALUES (
      $1,
      $2,
      $3,
      'pending',
      $4,
      $5,
      $6
    )

    RETURNING id
    `,
    [
      teamId,
      email,
      invitedBy,
      expiresAt,
      rosterEntryId,
      claimTokenHash
    ]
  );

  return {
    id: result.rows[0].id
  };
}

// ------------------------------------
// Find invitations for an email
// ------------------------------------

// ------------------------------------
// Find invitations for an email
// ------------------------------------

async function findInvitationsForEmail(
  email
) {
  const result = await db.query(
    `
    SELECT
      invitations.id,
      invitations.team_id,
      invitations.email,
      invitations.status,
      invitations.created_at,
      invitations.expires_at,
      invitations.roster_entry_id,

      (
        invitations.claim_token_hash
        IS NOT NULL
      ) AS requires_claim_code,

      teams.name AS team_name,
      teams.sport AS team_sport,

      users.first_name AS coach_first_name,
      users.last_name AS coach_last_name,

      roster_entries.first_name
        AS roster_first_name,

      roster_entries.last_name
        AS roster_last_name,

      roster_entries.jersey_number
        AS roster_jersey_number

    FROM invitations

    JOIN teams
      ON invitations.team_id =
         teams.id

    JOIN users
      ON invitations.invited_by =
         users.id

    LEFT JOIN roster_entries
      ON invitations.roster_entry_id =
         roster_entries.id

      AND invitations.team_id =
          roster_entries.team_id

    WHERE LOWER(invitations.email) =
          LOWER($1)

    AND invitations.status =
        'pending'

    AND invitations.expires_at >
        CURRENT_TIMESTAMP

    ORDER BY
      invitations.created_at DESC
    `,
    [email]
  );

  return result.rows;
}


// ------------------------------------
// Find pending invitation
// ------------------------------------

async function findPendingInvitation(
  inviteId,
  email
) {
  const result = await db.query(
    `
    SELECT *
    FROM invitations

    WHERE id = $1

    AND LOWER(email) =
        LOWER($2)

    AND status = 'pending'

    AND expires_at >
        CURRENT_TIMESTAMP
    `,
    [
      inviteId,
      email
    ]
  );

  return result.rows[0];
}


// ------------------------------------
// Accept invitation
// ------------------------------------

// ------------------------------------
// Securely accept an invitation
// and link a roster account
// ------------------------------------

async function acceptInvitation(
  inviteId,
  userId,
  claimToken = null
) {

  const client = await db.connect();

  try {

    await client.query("BEGIN");


    // --------------------------------
    // Find the authenticated user
    // --------------------------------

    const userResult =
      await client.query(
        `
        SELECT
          id,
          email,
          role,
          is_active

        FROM users

        WHERE id = $1

        FOR UPDATE
        `,
        [userId]
      );

    const user =
      userResult.rows[0];

    if (!user) {
      throw httpError(
        404,
        "User not found"
      );
    }

    if (!user.is_active) {
      throw httpError(
        403,
        "Account is inactive"
      );
    }


    // --------------------------------
    // Find and lock the invitation
    // --------------------------------

    const invitationResult =
      await client.query(
        `
        SELECT *

        FROM invitations

        WHERE id = $1

        AND LOWER(email) =
            LOWER($2)

        AND status = 'pending'

        AND expires_at >
            CURRENT_TIMESTAMP

        FOR UPDATE
        `,
        [
          inviteId,
          user.email
        ]
      );

    const invitation =
      invitationResult.rows[0];

    if (!invitation) {
      throw httpError(
        404,
        "Invitation not found or expired"
      );
    }


    const teamId =
      invitation.team_id;

    const rosterEntryId =
      invitation.roster_entry_id;


    // --------------------------------
    // Verify roster invitation
    // --------------------------------

    if (rosterEntryId !== null) {

      if (user.role !== "player") {
        throw httpError(
          403,
          "Only players can link roster accounts"
        );
      }

      if (
        !verifyClaimToken(
          claimToken,
          invitation.claim_token_hash
        )
      ) {
        throw httpError(
          403,
          "Invalid invitation code"
        );
      }


      // ------------------------------
      // Connect account to roster
      // ------------------------------

      let linkedRoster;

      try {

        linkedRoster =
          await client.query(
            `
            UPDATE roster_entries

            SET user_id = $1

            WHERE id = $2

            AND team_id = $3

            AND user_id IS NULL

            RETURNING id
            `,
            [
              userId,
              rosterEntryId,
              teamId
            ]
          );

      } catch (error) {

        if (error.code === "23505") {
          throw httpError(
            409,
            "Your account is already linked to another roster entry on this team"
          );
        }

        throw error;
      }


      if (linkedRoster.rowCount === 0) {
        throw httpError(
          409,
          "This roster entry is unavailable or already linked"
        );
      }

    } else if (
      invitation.claim_token_hash !== null
    ) {

      throw httpError(
        409,
        "Invalid invitation configuration"
      );
    }


    // --------------------------------
    // Add team membership
    // --------------------------------

    const membershipResult =
      await client.query(
        `
        INSERT INTO team_memberships
        (
          user_id,
          team_id
        )

        VALUES ($1, $2)

        ON CONFLICT (
          user_id,
          team_id
        )

        DO NOTHING

        RETURNING id
        `,
        [
          userId,
          teamId
        ]
      );


    // Preserve ordinary invitation behavior.
    // Roster invitations may link players
    // who are already team members.

    if (
      rosterEntryId === null &&
      membershipResult.rowCount === 0
    ) {
      throw httpError(
        409,
        "You are already on this team"
      );
    }


    // --------------------------------
    // Mark invitation as accepted
    // --------------------------------

    await client.query(
      `
      UPDATE invitations

      SET status = 'accepted',
          claim_token_hash = NULL

      WHERE id = $1
      `,
      [inviteId]
    );


    // --------------------------------
    // Save all database changes
    // --------------------------------

    await client.query("COMMIT");


    return {
      teamId,

      rosterEntryId,

      status: "accepted",

      accountLinked:
        rosterEntryId !== null
    };

  } catch (error) {

    await client.query("ROLLBACK");

    throw error;

  } finally {

    client.release();
  }
}


// ------------------------------------
// Get team members
// ------------------------------------

async function findTeamMembers(teamId) {
  const result = await db.query(
    `
    SELECT
      users.id,
      users.first_name,
      users.last_name,
      users.email,
      users.role,

      player_profiles.jersey_number,
      player_profiles.position,
      player_profiles.class_year

    FROM team_memberships

    JOIN users
      ON team_memberships.user_id =
         users.id

    LEFT JOIN player_profiles
      ON users.id =
         player_profiles.user_id

    WHERE team_memberships.team_id = $1

    ORDER BY
      users.last_name,
      users.first_name
    `,
    [teamId]
  );

  return result.rows;
}


// ------------------------------------
// Exports
// ------------------------------------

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