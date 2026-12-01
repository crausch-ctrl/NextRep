const teamService =
  require("../services/teamService");

async function createTeam(req, res) {
  try {
    const { name, sport } = req.body;

    const team =
      await teamService.createTeam(
        req.user.id,
        name,
        sport
      );

    res.status(201).json({
      message: "Team created",
      team
    });

  } catch (err) {
    if (!err.status) {
      console.error(err);
    }

    res.status(
      err.status || 500
    ).json({
      error:
        err.status
          ? err.message
          : "Server error"
    });
  }
}

async function getMyTeams(req, res) {
  try {
    const teams =
      await teamService.getMyTeams(
        req.user.id
      );

    res.json({
      teams
    });

  } catch (err) {
    if (!err.status) {
      console.error(err);
    }

    res.status(
      err.status || 500
    ).json({
      error:
        err.status
          ? err.message
          : "Server error"
    });
  }
}

// ------------------------------------
// Invite a player to a team
// ------------------------------------

async function inviteToTeam(req, res) {

  try {

    // Get the team ID from the URL

    const teamId =
      Number(req.params.teamId);


    // Validate team ID

    if (
      !Number.isSafeInteger(teamId) ||
      teamId <= 0
    ) {
      return res.status(400).json({
        error: "Invalid team ID"
      });
    }


    // Get information from the request body

    const {
      email,
      rosterEntryId = null
    } = req.body ?? {};


    // Validate optional roster entry ID

    if (
      rosterEntryId !== null &&
      (
        !Number.isSafeInteger(rosterEntryId) ||
        rosterEntryId <= 0
      )
    ) {
      return res.status(400).json({
        error: "Invalid roster entry ID"
      });
    }


    // Send information to service layer

    const invitation =
      await teamService.inviteToTeam(
        req.user.id,
        teamId,
        email,
        rosterEntryId
      );


    // Prevent caching of invitation codes

    res.set("Cache-Control", "no-store");


    // Return the created invitation

    res.status(201).json({

      message: "Invitation created",

      invitation

    });

  } catch (err) {

    if (!err.status) {
      console.error(err);
    }

    res.status(
      err.status || 500
    ).json({

      error:
        err.status
          ? err.message
          : "Server error"

    });

  }
}
async function getMyInvitations(req, res) {
  try {
    const invitations =
      await teamService.getMyInvitations(
        req.user.id
      );

    res.json({
      invitations
    });

  } catch (err) {
    if (!err.status) {
      console.error(err);
    }

    res.status(
      err.status || 500
    ).json({
      error:
        err.status
          ? err.message
          : "Server error"
    });
  }
}

// ------------------------------------
// Accept a team or roster invitation
// ------------------------------------

async function acceptInvitation(req, res) {

  try {

    // Get invitation ID from the URL

    const inviteId =
      Number(req.params.inviteId);


    // Validate invitation ID

    if (
      !Number.isSafeInteger(inviteId) ||
      inviteId <= 0
    ) {
      return res.status(400).json({
        error: "Invalid invitation ID"
      });
    }


    // Get optional invitation code

    const {
      claimToken = null
    } = req.body ?? {};


    // Validate invitation code

    if (
      claimToken !== null &&
      (
        typeof claimToken !== "string" ||
        claimToken.length > 128
      )
    ) {
      return res.status(400).json({
        error: "Invalid invitation code"
      });
    }


    // Execute secure account linking

    const result =
      await teamService.acceptInvitation(
        req.user.id,
        inviteId,
        claimToken
      );


    // Return successful response

    res.json({

      message: result.accountLinked

        ? "Invitation accepted and account linked"

        : "Invitation accepted",

      result

    });

  } catch (err) {

    if (!err.status) {
      console.error(err);
    }

    res.status(
      err.status || 500
    ).json({

      error:
        err.status
          ? err.message
          : "Server error"

    });

  }
}

async function getTeamMembers(req, res) {
  try {
    const teamId =
      Number(req.params.teamId);

    if (!Number.isInteger(teamId)) {
      return res.status(400).json({
        error: "Invalid team id"
      });
    }

    const members =
      await teamService.getTeamMembers(
        req.user.id,
        teamId
      );

    res.json({
      members
    });

  } catch (err) {
    if (!err.status) {
      console.error(err);
    }

    res.status(
      err.status || 500
    ).json({
      error:
        err.status
          ? err.message
          : "Server error"
    });
  }
}

module.exports = {
  createTeam,
  getMyTeams,
  inviteToTeam,
  getMyInvitations,
  acceptInvitation,
  getTeamMembers
};