const { db } = require("../database");

// Read only the requested authenticated player's profile.
async function findByUserId(userId) {
  const result = await db.query(
    `SELECT * FROM player_profiles WHERE user_id = $1`,
    [userId]
  );
  return result.rows[0];
}

// Full profile form save. The roster initialization marker is deliberately
// not modified: a player can clear a field after initialization.
async function saveProfile(userId, profile) {
  // Insert a profile if missing, otherwise update its editable fields.
  const result = await db.query(
    `INSERT INTO player_profiles
       (user_id, jersey_number, position, weight, height, class_year)
     VALUES ($1, $2, $3, $4, $5, $6)
     ON CONFLICT (user_id) DO UPDATE SET
       jersey_number = EXCLUDED.jersey_number,
       position = EXCLUDED.position,
       weight = EXCLUDED.weight,
       height = EXCLUDED.height,
       class_year = EXCLUDED.class_year
     RETURNING *`,
    [userId, profile.jerseyNumber, profile.position,
      profile.weight, profile.height, profile.classYear]
  );
  return result.rows[0];
}

module.exports = { findByUserId, saveProfile };