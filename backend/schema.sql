/* NextRep PostgreSQL Database Schema */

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

CREATE TABLE IF NOT EXISTS teams (
    id SERIAL PRIMARY KEY,
    name TEXT NOT NULL UNIQUE,
    sport TEXT,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS team_memberships (
    id SERIAL PRIMARY KEY,
    user_id INTEGER NOT NULL,
    team_id INTEGER NOT NULL,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
    FOREIGN KEY (team_id) REFERENCES teams(id) ON DELETE CASCADE,
    UNIQUE(user_id, team_id)
);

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

CREATE TABLE IF NOT EXISTS goals (
    id SERIAL PRIMARY KEY,
    player_id INTEGER NOT NULL,
    metric_id INTEGER NOT NULL,
    target_value NUMERIC NOT NULL,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (player_id) REFERENCES users(id) ON DELETE CASCADE,
    FOREIGN KEY (metric_id) REFERENCES metrics(id) ON DELETE CASCADE
);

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
