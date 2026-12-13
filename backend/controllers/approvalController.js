
const approvalService =
  require("../services/approvalService");

function sendError(res, error) {
  if (!error.status) {
    console.error(
      "Approval error:",
      error
    );
  }

  return res.status(
    error.status || 500
  ).json({
    error: error.status
      ? error.message
      : "Server error"
  });
}

// GET /teams/:teamId/approvals
async function getPendingResults(req, res) {
  try {
    const results =
      await approvalService.getPendingResults(
        req.user.id,
        req.params.teamId
      );

    res.set("Cache-Control", "no-store");

    return res.json({
      count: results.length,
      results
    });

  } catch (error) {
    return sendError(res, error);
  }
}

// PATCH /teams/:teamId/approvals/:resultId
async function reviewResult(req, res) {
  try {
    const result =
      await approvalService.reviewResult(
        req.user.id,
        req.params.teamId,
        req.params.resultId,
        req.body?.status
      );

    res.set("Cache-Control", "no-store");

    return res.json({
      message: `Result ${result.status}`,
      result
    });

  } catch (error) {
    return sendError(res, error);
  }
}

module.exports = {
  getPendingResults,
  reviewResult
};
