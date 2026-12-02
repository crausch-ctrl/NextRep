const service = require('../services/coachAnalyticsService');
function sendError(res, error) {
  if (!error.status) console.error('Coach analytics:', error);
  res.status(error.status || 500).json({ error: error.status ? error.message : 'Server error' });
}
async function getDashboard(req, res) {
  try {
    const dashboard = await service.getDashboard(req.user.id, req.params.teamId);
    res.set('Cache-Control', 'no-store');
    res.json(dashboard);
  } catch (error) { sendError(res, error); }
}
async function getAthlete(req, res) {
  try {
    const profile = await service.getAthlete(req.user.id, req.params.teamId, req.params.rosterEntryId);
    res.set('Cache-Control', 'no-store');
    res.json(profile);
  } catch (error) { sendError(res, error); }
}
module.exports = { getDashboard, getAthlete };