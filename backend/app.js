const express = require('express');
const cors = require('cors');
const authController = require('./controllers/authController');
const teamController = require('./controllers/teamController');
const profileController = require('./controllers/profileController');
const performanceController = require('./controllers/performanceController');
const rosterController = require('./controllers/rosterController');
const coachAnalyticsController = require('./controllers/coachAnalyticsController');
const { requireAuth, requireRole } = require('./middleware/auth');
const { initializeDatabase } = require('./database');
const approvalController =
  require('./controllers/approvalController');
const app = express();
const PORT = process.env.PORT || 3000;
app.use(cors());
app.use('/teams/:teamId/roster', express.json({ limit: '512kb' }));
app.use(express.json());

app.get('/health', (req, res) => res.json({ status: 'ok' }));
app.post('/register', authController.register);
app.post('/login', authController.login);
app.get('/me', requireAuth, (req, res) => res.json({ user: req.user }));

app.get('/profile', requireAuth, requireRole('player'), profileController.getProfile);
app.put('/profile', requireAuth, requireRole('player'), profileController.saveProfile);
app.get('/performance-results/mine', requireAuth, requireRole('player'), performanceController.getMyResults);
app.post('/performance-results', requireAuth, requireRole('player'), performanceController.logResult);
app.get('/goals/mine', requireAuth, requireRole('player'), performanceController.getMyGoals);
app.put('/goals', requireAuth, requireRole('player'), performanceController.saveGoal);

app.post('/teams', requireAuth, requireRole('coach'), teamController.createTeam);
app.get('/teams/mine', requireAuth, teamController.getMyTeams);
app.post('/teams/:teamId/invitations', requireAuth, requireRole('coach'), teamController.inviteToTeam);
app.get('/invitations/mine', requireAuth, teamController.getMyInvitations);
app.post('/invitations/:inviteId/accept', requireAuth, teamController.acceptInvitation);
app.get('/teams/:teamId/members', requireAuth, requireRole('coach'), teamController.getTeamMembers);
app.get('/teams/:teamId/roster', requireAuth, requireRole('coach'), rosterController.getRoster);
app.post('/teams/:teamId/roster/preview', requireAuth, requireRole('coach'), rosterController.previewRoster);
app.post('/teams/:teamId/roster/import', requireAuth, requireRole('coach'), rosterController.saveRoster);

// Read-only coach analytics: existing auth plus database membership checks.
app.get('/teams/:teamId/dashboard', requireAuth, requireRole('coach'), coachAnalyticsController.getDashboard);
app.get('/teams/:teamId/roster/:rosterEntryId/profile', requireAuth, requireRole('coach'), coachAnalyticsController.getAthlete);


// Get pending performance results for a team.
app.get(
  '/teams/:teamId/approvals',
  requireAuth,
  requireRole('coach'),
  approvalController.getPendingResults
);

// Approve or reject a performance result.
app.patch(
  '/teams/:teamId/approvals/:resultId',
  requireAuth,
  requireRole('coach'),
  approvalController.reviewResult
);

initializeDatabase()
  .then(() => app.listen(PORT, '0.0.0.0', () => console.log(`NextRep server running on port ${PORT}`)))
  .catch(err => { console.error('Failed to initialize database:', err); process.exit(1); });