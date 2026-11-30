const API_URL =
    process.env.EXPO_PUBLIC_API_URL ||
    'http://localhost:3000';


// ------------------------------------
// Player information type
// ------------------------------------

export type RosterPlayer = {
    first_name: string;
    last_name: string;
    jersey_number: string | null;
    position: string | null;
    height: number | string | null;
    weight: number | string | null;
    class_year: string | null;
    hometown: string | null;
    high_school: string | null;
    source_url: string | null;
};


// ------------------------------------
// Saved roster entry type
// ------------------------------------

export type RosterEntry = RosterPlayer & {
    id: number;
    team_id: number;
    user_id: number | null;
};


// ------------------------------------
// Import source type
// ------------------------------------

export type ImportSource =
    | {
        source: 'csv';
        csv: string;
    }
    | {
        source: 'url';
        url: string;
    };


// ------------------------------------
// Send an authenticated API request
// ------------------------------------

async function request<T>(
    token: string,
    path: string,
    body?: unknown
): Promise<T> {

    const response = await fetch(
        `${API_URL}${path}`,
        {
            method:
                body === undefined
                    ? 'GET'
                    : 'POST',

            headers: {
                Authorization: `Bearer ${token}`,
                'Content-Type': 'application/json'
            },

            ...(body === undefined
                ? {}
                : {
                    body: JSON.stringify(body)
                }
            )
        }
    );

    const text = await response.text();

    let data: any;

    try {
        data = JSON.parse(text);

    } catch {
        throw new Error(
            `API returned a non-JSON response (${response.status}). Check the deployed backend.`
        );
    }

    if (!response.ok) {
        throw new Error(
            data.error ||
            `Request failed (${response.status})`
        );
    }

    return data as T;
}


// ------------------------------------
// Retrieve the team's roster
// ------------------------------------

export async function getRoster(
    token: string,
    teamId: number
) {
    const data = await request<{
        roster: RosterEntry[];
    }>(
        token,
        `/teams/${teamId}/roster`
    );

    return data.roster;
}


// ------------------------------------
// Preview a roster
// ------------------------------------

export async function previewRoster(
    token: string,
    teamId: number,
    source: ImportSource
) {
    const data = await request<{
        players: RosterPlayer[];
    }>(
        token,
        `/teams/${teamId}/roster/preview`,
        source
    );

    return data.players;
}


// ------------------------------------
// Save the roster
// ------------------------------------

export async function saveRoster(
    token: string,
    teamId: number,
    players: RosterPlayer[]
) {
    return request<{
        imported: number;
        skipped: number;
        skippedNames: string[];
    }>(
        token,
        `/teams/${teamId}/roster/import`,
        {
            players
        }
    );
}