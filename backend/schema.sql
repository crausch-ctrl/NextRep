* NextRep PostgreSQL Database Schema */

-- Account identity and role. Passwords are stored as hashes.
CREATE TABLE IF NOT EXISTS users (
    id SERIAL PRIMARY KEY,
    first_name TEXT NOT NULL,
    last_name TEXT NOT NULL,
    email TEXT NOT NULL UNIQUE,
    password_hash TEXT NOT NULL,
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    role TEXT NOT NULL CHECK (role IN ('player', 'coach')),
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- One personal profile per registered player. Store height in inches.
CREATE TABLE IF NOT EXISTS player_profiles (
    id SERIAL PRIMARY KEY,
    user_id INTEGER UNIQUE NOT NULL,
    jersey_number INTEGER,
    position TEXT,
    weight NUMERIC,
    height NUMERIC,
    class_year TEXT,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
);

-- A coach can create a team, then membership links users to it.
CREATE TABLE IF NOT EXISTS teams (
    id SERIAL PRIMARY KEY,
    name TEXT NOT NULL UNIQUE,
    sport TEXT,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- Many-to-many link between users and teams; prevent duplicate memberships.
CREATE TABLE IF NOT EXISTS team_memberships (
    id SERIAL PRIMARY KEY,
    user_id INTEGER NOT NULL,
    team_id INTEGER NOT NULL,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
    FOREIGN KEY (team_id) REFERENCES teams(id) ON DELETE CASCADE,
    UNIQUE(user_id, team_id)
);

-- Define units and whether higher or lower values are better.
CREATE TABLE IF NOT EXISTS metrics (
    id SERIAL PRIMARY KEY,
    name TEXT NOT NULL UNIQUE,
    unit TEXT NOT NULL,
    better_direction TEXT NOT NULL CHECK (better_direction IN ('higher', 'lower')),
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- Standard performance tests tracked by NextRep.
INSERT INTO metrics (name, unit, better_direction)
VALUES
    ('Squat', 'lbs', 'higher'),
    ('Bench', 'lbs', 'higher'),
    ('Hang Clean', 'lbs', 'higher'),
    ('Vertical', 'in', 'higher'),
    ('40 Yard Dash', 'sec', 'lower'),
    ('3 Cone Drill', 'sec', 'lower'),
    ('L Drill', 'sec', 'lower')
ON CONFLICT (name) DO UPDATE SET
    unit = EXCLUDED.unit,
    better_direction = EXCLUDED.better_direction;

-- Keep each result, including its date and review status.
CREATE TABLE IF NOT EXISTS performance_results (
    id SERIAL PRIMARY KEY,
    player_id INTEGER NOT NULL,
    metric_id INTEGER NOT NULL,
    value NUMERIC NOT NULL,
    status TEXT NOT NULL CHECK (status IN ('pending', 'approved', 'rejected')),
    recorded_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (player_id) REFERENCES users(id) ON DELETE CASCADE,
    FOREIGN KEY (metric_id) REFERENCES metrics(id) ON DELETE CASCADE
);

-- Store target values by player and metric.
CREATE TABLE IF NOT EXISTS goals (
    id SERIAL PRIMARY KEY,
    player_id INTEGER NOT NULL,
    metric_id INTEGER NOT NULL,
    target_value NUMERIC NOT NULL,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (player_id) REFERENCES users(id) ON DELETE CASCADE,
    FOREIGN KEY (metric_id) REFERENCES metrics(id) ON DELETE CASCADE
);

-- Store invitation status, intended email, and expiry date.
CREATE TABLE IF NOT EXISTS invitations (
    id SERIAL PRIMARY KEY,
    team_id INTEGER NOT NULL,
    email TEXT NOT NULL,
    invited_by INTEGER NOT NULL,
    status TEXT NOT NULL CHECK (status IN ('pending', 'accepted', 'declined', 'expired')),
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    expires_at TIMESTAMP NOT NULL,
    FOREIGN KEY (team_id) REFERENCES teams(id) ON DELETE CASCADE,
    FOREIGN KEY (invited_by) REFERENCES users(id) ON DELETE CASCADE
);

-- Imported athletes may exist before they register. user_id can be NULL.
CREATE TABLE IF NOT EXISTS roster_entries (
    id SERIAL PRIMARY KEY,
    team_id INTEGER NOT NULL,
    user_id INTEGER,
    first_name TEXT NOT NULL,
    last_name TEXT NOT NULL,
    jersey_number TEXT,
    position TEXT,
    height NUMERIC,
    weight NUMERIC,
    class_year TEXT,
    hometown TEXT,
    high_school TEXT,
    source_url TEXT,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (team_id) REFERENCES teams(id) ON DELETE CASCADE,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE SET NULL,
    UNIQUE(team_id, user_id)
);

CREATE INDEX IF NOT EXISTS roster_entries_team_idx ON roster_entries(team_id);

-- Roster account linking migration: also updates existing databases.
ALTER TABLE invitations ADD COLUMN IF NOT EXISTS roster_entry_id INTEGER;
ALTER TABLE invitations ADD COLUMN IF NOT EXISTS claim_token_hash TEXT;

CREATE UNIQUE INDEX IF NOT EXISTS roster_entries_team_id_id_idx
    ON roster_entries(team_id, id);

-- A roster-linked invitation must reference an athlete on the same team.
DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint
        WHERE conname = 'invitations_roster_entry_fk'
          AND conrelid = 'invitations'::regclass
    ) THEN
        ALTER TABLE invitations
        ADD CONSTRAINT invitations_roster_entry_fk
        FOREIGN KEY (team_id, roster_entry_id)
        REFERENCES roster_entries(team_id, id)
        ON DELETE CASCADE;
    END IF;
END $$;

CREATE INDEX IF NOT EXISTS invitations_roster_entry_idx ON invitations(roster_entry_id);


-- One-time roster profile initialization. The marker prevents future restarts
-- or additional team links from restoring fields a player intentionally clears.
ALTER TABLE player_profiles
    ADD COLUMN IF NOT EXISTS roster_seeded_at TIMESTAMP;

-- Use the specific verified roster entry on acceptance. For older linked
-- players, use their earliest eligible roster entry (lowest ID) consistently.
-- Only active player accounts with current team membership are eligible.
CREATE OR REPLACE FUNCTION nextrep_seed_player_profile(
    p_user_id INTEGER,
    p_roster_entry_id INTEGER DEFAULT NULL
) RETURNS void
LANGUAGE SQL
AS $seed$
    INSERT INTO player_profiles (
        user_id, jersey_number, position, weight, height, class_year,
        roster_seeded_at
    )
    SELECT
        r.user_id,
        CASE
            WHEN BTRIM(r.jersey_number) ~ '^[0-9]{1,2}$'
            THEN BTRIM(r.jersey_number)::INTEGER
            ELSE NULL
        END,
        NULLIF(BTRIM(r.position), ''),
        CASE WHEN r.weight > 0 AND r.weight <= 1000 THEN r.weight END,
        CASE WHEN r.height >= 36 AND r.height <= 100 THEN r.height END,
        NULLIF(BTRIM(r.class_year), ''),
        CURRENT_TIMESTAMP
    FROM roster_entries r
    JOIN users u ON u.id = r.user_id
        AND u.role = 'player' AND u.is_active
    JOIN team_memberships tm ON tm.user_id = r.user_id
        AND tm.team_id = r.team_id
    WHERE r.user_id = p_user_id
        AND (p_roster_entry_id IS NULL OR r.id = p_roster_entry_id)
    ORDER BY r.id
    LIMIT 1
    ON CONFLICT (user_id) DO UPDATE SET
        jersey_number = COALESCE(player_profiles.jersey_number, EXCLUDED.jersey_number),
        position = COALESCE(NULLIF(BTRIM(player_profiles.position), ''), EXCLUDED.position),
        weight = COALESCE(player_profiles.weight, EXCLUDED.weight),
        height = COALESCE(player_profiles.height, EXCLUDED.height),
        class_year = COALESCE(NULLIF(BTRIM(player_profiles.class_year), ''), EXCLUDED.class_year),
        roster_seeded_at = EXCLUDED.roster_seeded_at
    WHERE player_profiles.roster_seeded_at IS NULL;
$seed$;

-- Backfill existing linked player accounts on startup. Already initialized
-- profiles are skipped. No roster entries, results, or goals are deleted.
SELECT nextrep_seed_player_profile(u.id, NULL::INTEGER)
FROM users u
LEFT JOIN player_profiles pp ON pp.user_id = u.id
WHERE u.role = 'player' AND u.is_active
    AND pp.roster_seeded_at IS NULL
    AND EXISTS (
        SELECT 1 FROM roster_entries r
        JOIN team_memberships tm ON tm.team_id = r.team_id
            AND tm.user_id = r.user_id
        WHERE r.user_id = u.id
    );