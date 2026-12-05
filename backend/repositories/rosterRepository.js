const { db } = require("../database");


// Get a team's roster

async function findRosterByTeamId(teamId) {
  const result = await db.query(
    `
        SELECT *
        FROM roster_entries
        WHERE team_id = $1
        ORDER BY last_name, first_name, id
        `,
    [teamId]
  );

  return result.rows;
}

// Find a specific athlete on a team

async function findRosterEntryById(
  teamId,
  rosterEntryId
) {
  const result = await db.query(
    `
        SELECT *
        FROM roster_entries
        WHERE team_id = $1
        AND id = $2
        `,
    [
      teamId,
      rosterEntryId
    ]
  );

  return result.rows[0];
}

// Create a roster entry

async function createRosterEntry(
  teamId,
  player,
  client = db
) {
  const result = await client.query(
    `
        INSERT INTO roster_entries (
            team_id,
            first_name,
            last_name,
            jersey_number,
            position,
            height,
            weight,
            class_year,
            hometown,
            high_school,
            source_url
        )
        VALUES (
            $1, $2, $3, $4, $5, $6,
            $7, $8, $9, $10, $11
        )
        RETURNING *
        `,
    [
      teamId,
      player.first_name,
      player.last_name,
      player.jersey_number ?? null,
      player.position ?? null,
      player.height ?? null,
      player.weight ?? null,
      player.class_year ?? null,
      player.hometown ?? null,
      player.high_school ?? null,
      player.source_url ?? null
    ]
  );

  return result.rows[0];
}


// Identify possible duplicate players

function duplicateKey(player) {
  return JSON.stringify(
    [
      player.first_name,
      player.last_name,
      player.jersey_number ?? ""
    ].map(value =>
      String(value).trim().toLowerCase()
    )
  );
}


// locks the team so 2 imports cant happen at once
async function lockTeam(client, teamId) {
  await client.query("SELECT id FROM teams WHERE id = $1 FOR UPDATE", [teamId]);
}

// gets players that are already on the roster
async function getExistingPlayers(client, teamId) {
  const res = await client.query(
    "SELECT first_name, last_name, jersey_number FROM roster_entries WHERE team_id = $1",
    [teamId]
  );
  return res.rows;
}

// puts all the keys in a set so checking for duplicates is easier
function makeSeenSet(players) {
  const seen = new Set();
  for (let i = 0; i < players.length; i++) {
    let key = duplicateKey(players[i]);
    seen.add(key);
  }
  return seen;
}

// makes the name text for players we skipped
function getSkippedName(player) {
  let num = player.jersey_number;
  if (num === null || num === undefined) {
    num = "—"; // no number given
  }
  return player.first_name + " " + player.last_name + " (#" + num + ")";
}

// goes through the list, saves new players, skips the ones we already have
async function savePlayers(client, teamId, players, seen) {
  const imported = [];
  const skippedNames = [];

  for (let i = 0; i < players.length; i++) {
    const player = players[i];
    const key = duplicateKey(player);

    // console.log("checking", key);

    if (seen.has(key)) {
      // already there so skip
      skippedNames.push(getSkippedName(player));
      continue;
    }

    const saved = await createRosterEntry(teamId, player, client);
    imported.push(saved);
    seen.add(key); // so duplicates inside the import list get caught too
  }

  return { imported: imported, skippedNames: skippedNames };
}

// main function that does the whole import
async function importRoster(teamId, players) {
  const client = await db.connect();

  try {
    await client.query("BEGIN");

    await lockTeam(client, teamId);

    const existing = await getExistingPlayers(client, teamId);
    const seen = makeSeenSet(existing);

    const result = await savePlayers(client, teamId, players, seen);

    await client.query("COMMIT");

    return {
      imported: result.imported.length,
      skipped: result.skippedNames.length,
      skippedNames: result.skippedNames,
    };
  } catch (error) {
    // something broke so undo everything
    await client.query("ROLLBACK");
    throw error;
  } finally {
    // give the connection back no matter what
    client.release();
  }
}


// Exports

module.exports = {
  findRosterByTeamId,
  findRosterEntryById,
  createRosterEntry,
  importRoster
};