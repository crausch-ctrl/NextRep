
const approvalRepo =
  require("../repositories/approvalRepository");

function httpError(status, message) {
  const error = new Error(message);
  error.status = status;
  return error;
}

// Validate PostgreSQL integer IDs.
function validateId(value, label) {
  const number = Number(value);

  if (
    !Number.isSafeInteger(number) ||
    number <= 0 ||
    number > 2147483647
  ) {
    throw httpError(
      400,
      `Invalid ${label}`
    );
  }

  return number;
}

// Verify the coach can access the team.
async function checkAccess(coachId, teamId) {
  const allowed =
    await approvalRepo.coachHasAccess(
      coachId,
      teamId
    );

  if (!allowed) {
    throw httpError(
      403,
      "You cannot access this team"
    );
  }
}

// Retrieve all pending results for a team.
async function getPendingResults(
  coachId,
  teamId
) {
  coachId = validateId(coachId, "coach ID");
  teamId = validateId(teamId, "team ID");

  await checkAccess(coachId, teamId);

  const rows =
    await approvalRepo.findPendingResults(
      coachId,
      teamId
    );

  return rows.map(row => ({
    id: row.id,
    playerId: row.player_id,
    firstName: row.first_name,
    lastName: row.last_name,
    position: row.position,
    jerseyNumber: row.jersey_number,
    metric: row.metric,
    unit: row.unit,
    value: Number(row.value),
    status: row.status,
    recordedAt: row.recorded_at
  }));
}

// Approve or reject one performance result.
async function reviewResult(
  coachId,
  teamId,
  resultId,
  status
) {
  coachId = validateId(coachId, "coach ID");
  teamId = validateId(teamId, "team ID");
  resultId = validateId(resultId, "result ID");

  if (
    status !== "approved" &&
    status !== "rejected"
  ) {
    throw httpError(
      400,
      "Status must be approved or rejected"
    );
  }

  await checkAccess(coachId, teamId);

  const row =
    await approvalRepo.reviewResult(
      coachId,
      teamId,
      resultId,
      status
    );

  if (!row) {
    throw httpError(
      409,
      "Result is unavailable or has already been reviewed"
    );
  }

  return {
    id: row.id,
    playerId: row.player_id,
    metricId: row.metric_id,
    value: Number(row.value),
    status: row.status,
    recordedAt: row.recorded_at
  };
}

module.exports = {
  getPendingResults,
  reviewResult
};
