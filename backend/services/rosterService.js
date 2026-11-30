const cheerio = require("cheerio");
const { parse } = require("csv-parse/sync");

const teamRepo =
    require("../repositories/teamRepository");

const rosterRepo =
    require("../repositories/rosterRepository");


const MAX_PLAYERS = 300;
const MAX_HTML = 5 * 1024 * 1024;


// ------------------------------------
// Error handling
// ------------------------------------

function httpError(status, message) {
    const error = new Error(message);
    error.status = status;

    return error;
}


// ------------------------------------
// Verify coach belongs to the team
// ------------------------------------

async function checkTeam(coachId, teamId) {
    if (
        !Number.isSafeInteger(teamId) ||
        teamId <= 0
    ) {
        throw httpError(
            400,
            "Invalid team ID"
        );
    }

    const team =
        await teamRepo.findTeamById(teamId);

    if (!team) {
        throw httpError(
            404,
            "Team not found"
        );
    }

    const membership =
        await teamRepo.findMembership(
            coachId,
            teamId
        );

    if (!membership) {
        throw httpError(
            403,
            "You are not a member of this team"
        );
    }
}


// ------------------------------------
// Clean imported information
// ------------------------------------

function clean(value) {
    if (value == null) {
        return null;
    }

    if (
        typeof value !== "string" &&
        typeof value !== "number"
    ) {
        throw httpError(
            400,
            "Roster fields must be text or numbers"
        );
    }

    const text = String(value)
        .replace(/\s+/g, " ")
        .trim();

    if (
        !text ||
        /^(?:n\/a|na|—|–|-)$/i.test(text)
    ) {
        return null;
    }

    if (text.length > 240) {
        throw httpError(
            400,
            "Roster field exceeds 240 characters"
        );
    }

    return text;
}


// ------------------------------------
// Convert height into inches
// ------------------------------------

function heightInches(value) {
    const text = clean(value);

    if (!text) {
        return null;
    }

    const feet = text.match(
        /^(\d{1,2})\s*[-'’′]\s*(\d{1,2})\s*["”″]?$/
    );

    const inches =
        feet && Number(feet[2]) < 12
            ? Number(feet[1]) * 12 +
              Number(feet[2])
            : /^\d+(?:\.\d+)?\s*(?:in(?:ches)?\.?)?$/i.test(text)
                ? Number.parseFloat(text)
                : NaN;

    return (
        Number.isFinite(inches) &&
        inches >= 36 &&
        inches <= 100
    ) ? inches : null;
}


// ------------------------------------
// Convert weight into pounds
// ------------------------------------

function weightPounds(value) {
    const text = clean(value);

    if (!text) {
        return null;
    }

    const number =
        /^\d+(?:\.\d+)?\s*(?:lbs?\.?|pounds?)?$/i.test(text)
            ? Number.parseFloat(text)
            : NaN;

    return (
        Number.isFinite(number) &&
        number > 0 &&
        number <= 1000
    ) ? number : null;
}


// ------------------------------------
// Normalize player information
// ------------------------------------

function normalizePlayer(raw) {
    if (
        !raw ||
        typeof raw !== "object" ||
        Array.isArray(raw)
    ) {
        throw httpError(
            400,
            "Invalid roster player"
        );
    }

    const first = clean(raw.first_name);
    const last = clean(raw.last_name);

    if (!first || !last) {
        throw httpError(
            400,
            "Every player needs a first and last name"
        );
    }

    return {
        first_name: first,
        last_name: last,
        jersey_number: clean(raw.jersey_number),
        position: clean(raw.position),
        height: heightInches(raw.height),
        weight: weightPounds(raw.weight),
        class_year: clean(raw.class_year),
        hometown: clean(raw.hometown),
        high_school: clean(raw.high_school),
        source_url: clean(raw.source_url)
    };
}


// ------------------------------------
// Separate first and last names
// ------------------------------------

function splitName(name) {
    const text = clean(name);

    if (!text) {
        return {};
    }

    if (text.includes(",")) {
        const comma = text.indexOf(",");

        return {
            first_name:
                text.slice(comma + 1).trim(),

            last_name:
                text.slice(0, comma).trim()
        };
    }

    const parts = text.split(" ");

    return {
        first_name: parts.shift(),
        last_name: parts.join(" ")
    };
}


// ------------------------------------
// Recognize different roster headings
// ------------------------------------

function headerKey(value) {
    const key = String(value ?? "")
        .trim()
        .toLowerCase()
        .replace(/[^a-z0-9#]/g, "");

    const aliases = {
        firstname: "first_name",
        first: "first_name",

        lastname: "last_name",
        last: "last_name",

        name: "name",
        fullname: "name",
        player: "name",
        playername: "name",

        "#": "jersey_number",
        no: "jersey_number",
        num: "jersey_number",
        number: "jersey_number",
        jersey: "jersey_number",
        jerseynumber: "jersey_number",

        pos: "position",
        position: "position",

        ht: "height",
        height: "height",
        heightin: "height",

        wt: "weight",
        weight: "weight",
        weightlbs: "weight",

        yr: "class_year",
        year: "class_year",
        class: "class_year",
        classyear: "class_year",
        academicyear: "class_year",

        hometown: "hometown",

        highschool: "high_school",
        previousschool: "high_school",
        lastschool: "high_school",

        hometownhighschool: "combined_school"
    };

    return aliases[key];
}


// ------------------------------------
// Convert an imported row
// ------------------------------------

function fromMappedRow(raw, sourceUrl = null) {
    const name =
        raw.first_name && raw.last_name
            ? {}
            : splitName(raw.name);

    const combined =
        clean(raw.combined_school);

    const split =
        combined?.split(/\s+\/\s+/);

    return normalizePlayer({
        ...raw,
        ...name,

        hometown:
            raw.hometown ||
            (split?.length === 2
                ? split[0]
                : null),

        high_school:
            raw.high_school ||
            (split?.length === 2
                ? split[1]
                : null),

        source_url: sourceUrl
    });
}


// ------------------------------------
// Read a CSV roster
// ------------------------------------

function previewCsv(csv) {
    if (
        typeof csv !== "string" ||
        !csv.trim() ||
        Buffer.byteLength(csv) > 100000
    ) {
        throw httpError(
            400,
            "Choose a CSV file under 100 KB"
        );
    }

    let rows;

    try {
        rows = parse(csv, {
            bom: true,
            skip_empty_lines: true,
            trim: true
        });

    } catch {
        throw httpError(
            400,
            "Invalid CSV: check commas, quotes, and column counts"
        );
    }

    const headers =
        (rows.shift() || []).map(headerKey);

    if (
        !(
            headers.includes("name") ||
            (
                headers.includes("first_name") &&
                headers.includes("last_name")
            )
        )
    ) {
        throw httpError(
            400,
            "CSV needs a Name column or First Name and Last Name columns"
        );
    }

    if (
        !rows.length ||
        rows.length > MAX_PLAYERS
    ) {
        throw httpError(
            400,
            `Import between 1 and ${MAX_PLAYERS} players`
        );
    }

    return rows.map((row, i) => {
        const raw = {};

        headers.forEach((key, j) => {
            if (key) {
                raw[key] = row[j];
            }
        });

        try {
            return fromMappedRow(raw);

        } catch (error) {
            throw httpError(
                400,
                `CSV row ${i + 2}: ${error.message}`
            );
        }
    });
}


// ------------------------------------
// Extract roster information from HTML
// ------------------------------------

function parseRosterHtml(html, sourceUrl) {
    const $ = cheerio.load(html);

    const cards = [];

    // SIDEARM Sports roster cards

    $(".sidearm-roster-player").each(
        (_, element) => {
            const card = $(element);

            const get = selector =>
                card.find(selector)
                    .first()
                    .text()
                    .trim();

            const name = get(
                ".sidearm-roster-player-name h3 a, " +
                ".sidearm-roster-player-name a, " +
                ".sidearm-roster-player-name h3, " +
                ".sidearm-roster-player-name"
            );

            const first = get(
                ".sidearm-roster-player-first-name"
            );

            const last = get(
                ".sidearm-roster-player-last-name"
            );

            const names =
                first && last
                    ? {
                        first_name: first,
                        last_name: last
                    }
                    : splitName(name);

            if (
                !names.first_name ||
                !names.last_name
            ) {
                return;
            }

            cards.push(
                normalizePlayer({
                    ...names,

                    jersey_number: get(
                        ".sidearm-roster-player-jersey-number, " +
                        ".sidearm-roster-player-number"
                    ),

                    position: get(
                        ".sidearm-roster-player-position-short, " +
                        ".sidearm-roster-player-position-long, " +
                        ".sidearm-roster-player-position"
                    ),

                    height: get(
                        ".sidearm-roster-player-height"
                    ),

                    weight: get(
                        ".sidearm-roster-player-weight"
                    ),

                    class_year: get(
                        ".sidearm-roster-player-academic-year, " +
                        ".sidearm-roster-player-class"
                    ),

                    hometown: get(
                        ".sidearm-roster-player-hometown"
                    ),

                    high_school: get(
                        ".sidearm-roster-player-highschool, " +
                        ".sidearm-roster-player-high-school"
                    ),

                    source_url: sourceUrl
                })
            );
        }
    );


    // Standard HTML roster tables

    const candidates = [];

    $("table").each((_, element) => {
        const rows = $(element).find("tr");

        const headers = rows
            .first()
            .find("th,td")
            .map((_, cell) =>
                headerKey($(cell).text()) || ""
            )
            .get();

        if (
            !(
                headers.includes("name") ||
                (
                    headers.includes("first_name") &&
                    headers.includes("last_name")
                )
            )
        ) {
            return;
        }

        if (
            !headers.some(key =>
                [
                    "position",
                    "height",
                    "weight",
                    "jersey_number",
                    "class_year"
                ].includes(key)
            )
        ) {
            return;
        }

        const players = [];

        rows.slice(1).each((_, row) => {
            const cells =
                $(row).children("th,td");

            if (
                cells.length !== headers.length
            ) {
                return;
            }

            const raw = {};

            headers.forEach((key, i) => {
                if (key) {
                    raw[key] = cells
                        .eq(i)
                        .text()
                        .trim();
                }
            });

            if (
                !raw.name &&
                !(raw.first_name && raw.last_name)
            ) {
                return;
            }

            try {
                players.push(
                    fromMappedRow(raw, sourceUrl)
                );

            } catch {
                // Ignore non-player rows
            }
        });

        if (players.length) {
            candidates.push(players);
        }
    });


    // Choose the largest matching roster

    const richest =
        [cards, ...candidates]
            .sort((a, b) =>
                b.length - a.length
            )[0] || [];


    // Remove repeated website entries

    const unique = new Map();

    for (const player of richest) {
        const key = JSON.stringify(
            [
                player.first_name,
                player.last_name,
                player.jersey_number
            ].map(value =>
                String(value ?? "").toLowerCase()
            )
        );

        if (!unique.has(key)) {
            unique.set(key, player);
        }
    }

    const players = [...unique.values()];

    if (!players.length) {
        throw httpError(
            422,
            "No supported roster layout found. Use the CSV option instead."
        );
    }

    if (players.length > MAX_PLAYERS) {
        throw httpError(
            400,
            `Roster exceeds ${MAX_PLAYERS} players`
        );
    }

    return players;
}


// ------------------------------------
// Validate the athletics website URL
// ------------------------------------

function allowedRosterUrl(raw) {
    let url;

    try {
        url = new URL(raw);

    } catch {
        throw httpError(
            400,
            "Enter a valid roster URL"
        );
    }

    const allowed = new Set([
        "muhlenbergsports.com",
        "www.muhlenbergsports.com",

        ...(process.env.ROSTER_ALLOWED_HOSTS || "")
            .split(",")
            .map(value =>
                value.trim().toLowerCase()
            )
            .filter(Boolean)
    ]);

    if (
        url.protocol !== "https:" ||
        url.username ||
        url.password ||
        url.port ||
        !allowed.has(url.hostname) ||
        !/^\/sports\/[a-z0-9-]+\/roster(?:\/\d{4})?\/?$/i.test(url.pathname) ||
        url.search ||
        url.hash
    ) {
        throw httpError(
            400,
            "Use an approved HTTPS athletics roster URL (no query or redirect). Use CSV for other sites."
        );
    }

    return url;
}


// ------------------------------------
// Download and preview website roster
// ------------------------------------

async function previewWebsite(rawUrl) {
    const url = allowedRosterUrl(rawUrl);

    let response;

    try {
        response = await fetch(url, {
            redirect: "error",

            signal:
                AbortSignal.timeout(15000),

            headers: {
                Accept: "text/html",
                "User-Agent":
                    "NextRep-RosterImporter/1.0"
            }
        });

    } catch {
        throw httpError(
            502,
            "Roster website could not be reached. Use CSV if it blocks imports."
        );
    }

    if (
        !response.ok ||
        !response.headers
            .get("content-type")
            ?.includes("text/html") ||
        !response.body
    ) {
        await response.body?.cancel();

        throw httpError(
            502,
            "Roster site did not return a readable HTML page"
        );
    }

    let size = 0;
    const chunks = [];

    try {
        for await (const chunk of response.body) {
            size += chunk.byteLength;

            if (size > MAX_HTML) {
                throw httpError(
                    413,
                    "Roster website is too large"
                );
            }

            chunks.push(
                Buffer.from(chunk)
            );
        }

    } catch (error) {
        if (error.status) {
            throw error;
        }

        throw httpError(
            502,
            "Roster download failed"
        );
    }

    const html = Buffer
        .concat(chunks)
        .toString("utf8");

    return parseRosterHtml(
        html,
        url.href
    );
}


// ------------------------------------
// Retrieve the saved roster
// ------------------------------------

async function getRoster(coachId, teamId) {
    await checkTeam(coachId, teamId);

    return rosterRepo.findRosterByTeamId(
        teamId
    );
}


// ------------------------------------
// Preview a roster before importing
// ------------------------------------

async function previewRoster(
    coachId,
    teamId,
    body
) {
    await checkTeam(coachId, teamId);

    if (body?.source === "csv") {
        return previewCsv(body.csv);
    }

    if (body?.source === "url") {
        return previewWebsite(body.url);
    }

    throw httpError(
        400,
        "Choose a website or CSV import"
    );
}


// ------------------------------------
// Save the confirmed roster
// ------------------------------------

async function saveRoster(
    coachId,
    teamId,
    players
) {
    await checkTeam(coachId, teamId);

    if (
        !Array.isArray(players) ||
        !players.length ||
        players.length > MAX_PLAYERS
    ) {
        throw httpError(
            400,
            `Import between 1 and ${MAX_PLAYERS} players`
        );
    }

    const normalizedPlayers =
        players.map(normalizePlayer);

    return rosterRepo.importRoster(
        teamId,
        normalizedPlayers
    );
}


// ------------------------------------
// Exports
// ------------------------------------

module.exports = {
    getRoster,
    previewRoster,
    saveRoster,
    previewCsv,
    parseRosterHtml,
    allowedRosterUrl,
    heightInches,
    weightPounds
};