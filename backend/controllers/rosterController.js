const rosterService = require('../services/rosterService');

function handleError(res, error) {
  if (!error.status) console.error('Roster request failed:', error);
  res.status(error.status || 500).json({ error: error.status ? error.message : 'Roster server error' });
}

async function getRoster(req, res) {
  try {
    const roster = await rosterService.getRoster(req.user.id, Number(req.params.teamId));
    res.json({ roster });
  } catch (error) { handleError(res, error); }
}
async function previewRoster(req, res) {
  try {
    const players = await rosterService.previewRoster(req.user.id, Number(req.params.teamId), req.body);
    res.json({ players });
  } catch (error) { handleError(res, error); }
}
async function saveRoster(req, res) {
  try {
    const result = await rosterService.saveRoster(req.user.id, Number(req.params.teamId), req.body?.players);
    res.status(201).json(result);
  } catch (error) { handleError(res, error); }
}
module.exports = { getRoster, previewRoster, saveRoster }