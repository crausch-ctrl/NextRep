const teamRepo = require("../repositories/teamRepository");
const userRepo = require("../repositories/userRepository");
const rosterRepo = require("../repositories/rosterRepository");
const crypto = require("node:crypto");

function httpError(status, message) {
  const err = new Error(message);
  err.status = status;
  return err;
}

// Generate a private code; only its hash is stored.
// Give the coach the random code, but store only its hash.
function generateClaimToken() {
  const token = crypto.randomBytes(32).toString("hex");
  const tokenHash = crypto.createHash("sha256").update(token).digest("hex");
  return { token, tokenHash };
}

// Create a team and add the coach as a member.
async function createTeam(coachId, name, sport) {
  if (!name || !name.trim()) {
    throw httpError(400, "Team name is required");
  }
  const cleanName = name.trim();
  const cleanSport = sport && sport.trim() ? sport.trim() : null;
  let result;
  try {
    result = await teamRepo.createTeam(cleanName, cleanSport);
  } catch (err) {
    if (err.code === "23505") {
      throw httpError(409, "A team with that name already exists");
    }
    throw err;
  }
  await teamRepo.addMembership(coachId, result.id);
  return { id: result.id, name: cleanName, sport: cleanSport };
}

async function getMyTeams(userId) {
  return teamRepo.findTeamsForUser(userId);
}

// Create an ordinary or roster-linked invitation.
async function inviteToTeam(coachId, teamId, email, rosterEntryId = null) {
  if (typeof email !== "string" || !email.trim() || email.length > 254) {
    throw httpError(400, "A valid email is required");
  }
  const cleanEmail = email.trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
    throw httpError(400, "Invalid email address");
  }
  if (!Number.isSafeInteger(teamId) || teamId <= 0) {
    throw httpError(400, "Invalid team ID");
  }
  const team = await teamRepo.findTeamById(teamId);
  if (!team) throw httpError(404, "Team not found");

  const coachMembership = await teamRepo.findMembership(coachId, teamId);
  if (!coachMembership) {
    throw httpError(403, "You are not a member of this team");
  }

  let athlete = null;
  if (rosterEntryId !== null) {
    if (!Number.isSafeInteger(rosterEntryId) || rosterEntryId <= 0) {
      throw httpError(400, "Invalid roster entry ID");
    }
    athlete = await rosterRepo.findRosterEntryById(teamId, rosterEntryId);
    if (!athlete) throw httpError(404, "Roster entry not found");
    if (athlete.user_id !== null) {
      throw httpError(409, "This athlete already has a linked account");
    }
  }

  const existingInvite = await teamRepo.findActiveInvitation(teamId, cleanEmail);
  if (existingInvite) {
    throw httpError(409, "That person already has a pending invitation");
  }

  const existingUser = await userRepo.findByEmail(cleanEmail);
  if (existingUser) {
    if (athlete && existingUser.role !== "player") {
      throw httpError(400, "Roster entries must link to player accounts");
    }
    if (!existingUser.is_active) {
      throw httpError(403, "That account is inactive");
    }
    const membership = await teamRepo.findMembership(existingUser.id, teamId);
    // Existing team members may still claim a roster entry.
    if (membership && !athlete) {
      throw httpError(409, "That user is already on this team");
    }
  }

  // New invitations expire after seven days.
  const expiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);
  let claimToken = null;
  let claimTokenHash = null;
  if (athlete) {
    const generated = generateClaimToken();
    claimToken = generated.token;
    claimTokenHash = generated.tokenHash;
  }

  const result = await teamRepo.createInvitation(
    teamId, cleanEmail, coachId, expiresAt, rosterEntryId, claimTokenHash
  );

  // Return the original code only to the creating coach.
  return {
    id: result.id,
    teamId,
    teamName: team.name,
    email: cleanEmail,
    status: "pending",
    expiresAt,
    rosterEntryId,
    requiresClaimCode: athlete !== null,
    claimToken
  };
}

async function getMyInvitations(userId) {
  const user = await userRepo.findById(userId);
  if (!user) throw httpError(404, "User not found");
  return teamRepo.findInvitationsForEmail(user.email);
}

// Validate inputs; the repository verifies and consumes the invitation atomically.
async function acceptInvitation(userId, inviteId, claimToken = null) {
  if (!Number.isSafeInteger(userId) || userId <= 0) {
    throw httpError(400, "Invalid user ID");
  }
  if (!Number.isSafeInteger(inviteId) || inviteId <= 0) {
    throw httpError(400, "Invalid invitation ID");
  }
  if (claimToken !== null && (typeof claimToken !== "string" || claimToken.length > 128)) {
    throw httpError(400, "Invalid invitation code");
  }
  return teamRepo.acceptInvitation(inviteId, userId, claimToken);
}

async function getTeamMembers(coachId, teamId) {
  const team = await teamRepo.findTeamById(teamId);
  if (!team) throw httpError(404, "Team not found");
  const membership = await teamRepo.findMembership(coachId, teamId);
  if (!membership) throw httpError(403, "You are not a member of this team");
  return teamRepo.findTeamMembers(teamId);
}

module.exports = {
  createTeam,
  getMyTeams,
  inviteToTeam,
  getMyInvitations,
  acceptInvitation,
  getTeamMembers
};
