const rosterService =
    require("../services/rosterService");


// ------------------------------------
// Error handling
// ------------------------------------

function handleError(res, error) {
    if (!error.status) {
        console.error(
            "Roster request failed:",
            error
        );
    }

    res.status(
        error.status || 500
    ).json({
        error:
            error.status
                ? error.message
                : "Roster server error"
    });
}


// ------------------------------------
// Get a team's roster
// ------------------------------------

async function getRoster(req, res) {
    try {
        const teamId =
            Number(req.params.teamId);

        const roster =
            await rosterService.getRoster(
                req.user.id,
                teamId
            );

        res.json({
            roster
        });

    } catch (error) {
        handleError(res, error);
    }
}


// ------------------------------------
// Preview roster information
// ------------------------------------

async function previewRoster(req, res) {
    try {
        const teamId =
            Number(req.params.teamId);

        const players =
            await rosterService.previewRoster(
                req.user.id,
                teamId,
                req.body
            );

        res.json({
            players
        });

    } catch (error) {
        handleError(res, error);
    }
}


// ------------------------------------
// Save the roster
// ------------------------------------

async function saveRoster(req, res) {
    try {
        const teamId =
            Number(req.params.teamId);

        const result =
            await rosterService.saveRoster(
                req.user.id,
                teamId,
                req.body?.players
            );

        res.status(201).json(result);

    } catch (error) {
        handleError(res, error);
    }
}


// ------------------------------------
// Exports
// ------------------------------------

module.exports = {
    getRoster,
    previewRoster,
    saveRoster
};