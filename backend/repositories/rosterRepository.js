const { db } = require("../database");


// ------------------------------------
// Get a team's roster
// ------------------------------------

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

// ------------------------------------
// Find a specific athlete on a team
// ------------------------------------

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

// ------------------------------------
// Create a roster entry
// ------------------------------------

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


// ------------------------------------
// Identify possible duplicate players
// ------------------------------------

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


// ------------------------------------
// Import multiple players
// ------------------------------------

async function importRoster(teamId, players) {
    const client = await db.connect();

    try {
        await client.query("BEGIN");

        await client.query(
            `
            SELECT id
            FROM teams
            WHERE id = $1
            FOR UPDATE
            `,
            [teamId]
        );

        const { rows } = await client.query(
            `
            SELECT
                first_name,
                last_name,
                jersey_number
            FROM roster_entries
            WHERE team_id = $1
            `,
            [teamId]
        );

        const seen = new Set(
            rows.map(duplicateKey)
        );

        const imported = [];
        const skipped = [];

        for (const player of players) {
            const key = duplicateKey(player);

            if (seen.has(key)) {
                skipped.push(
                    `${player.first_name} ${player.last_name} (#${player.jersey_number ?? "—"})`
                );

                continue;
            }

            const savedPlayer =
                await createRosterEntry(
                    teamId,
                    player,
                    client
                );

            imported.push(savedPlayer);
            seen.add(key);
        }

        await client.query("COMMIT");

        return {
            imported: imported.length,
            skipped: skipped.length,
            skippedNames: skipped
        };

    } catch (error) {
        await client.query("ROLLBACK");
        throw error;

    } finally {
        client.release();
    }
}


// ------------------------------------
// Exports
// ------------------------------------

module.exports = {
    findRosterByTeamId,
    findRosterEntryById,
    createRosterEntry,
    importRoster
};