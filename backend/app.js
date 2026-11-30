const express = require("express");
const cors = require("cors");

const authController = require("./controllers/authController");
const teamController = require("./controllers/teamController");

const { requireAuth, requireRole } = require("./middleware/auth");
const { initializeDatabase } = require("./database");
const profileController =
  require("./controllers/profileController");

const performanceController =
  require("./controllers/performanceController");

  const rosterController =
    require("./controllers/rosterController");

const app = express();

const PORT = process.env.PORT || 3000;


app.use(cors());
app.use(
    "/teams/:teamId/roster",
    express.json({ limit: "512kb" })
);

app.use(express.json());


app.use(express.json());


// --------------------
// Health check
// --------------------

app.get("/health", (req, res) => {
  res.json({ status: "ok" });
});


// --------------------
// Authentication
// --------------------

app.post(
  "/register",
  authController.register
);

app.post(
  "/login",
  authController.login
);


// --------------------
// Logged-in user
// --------------------

app.get(
  "/me",
  requireAuth,
  (req, res) => {
    res.json({
      user: req.user
    });
  }
);
// --------------------
// Player Profile
// --------------------

app.get(
  "/profile",
  requireAuth,
  requireRole("player"),
  profileController.getProfile
);

app.put(
  "/profile",
  requireAuth,
  requireRole("player"),
  profileController.saveProfile
);


// --------------------
// Player Performance
// --------------------

app.get(
  "/performance-results/mine",
  requireAuth,
  requireRole("player"),
  performanceController.getMyResults
);

app.post(
  "/performance-results",
  requireAuth,
  requireRole("player"),
  performanceController.logResult
);


// --------------------
// Player Goals
// --------------------

app.get(
  "/goals/mine",
  requireAuth,
  requireRole("player"),
  performanceController.getMyGoals
);

app.put(
  "/goals",
  requireAuth,
  requireRole("player"),
  performanceController.saveGoal
);


// --------------------
// Team routes
// --------------------

// Coach creates a team
app.post(
  "/teams",
  requireAuth,
  requireRole("coach"),
  teamController.createTeam
);


// Logged-in user gets their teams
app.get(
  "/teams/mine",
  requireAuth,
  teamController.getMyTeams
);


// Coach invites someone to a team
app.post(
  "/teams/:teamId/invitations",
  requireAuth,
  requireRole("coach"),
  teamController.inviteToTeam
);


// Logged-in user sees invitations
app.get(
  "/invitations/mine",
  requireAuth,
  teamController.getMyInvitations
);


// User accepts an invitation
app.post(
  "/invitations/:inviteId/accept",
  requireAuth,
  teamController.acceptInvitation
);


// Coach sees members of a team
app.get(
  "/teams/:teamId/members",
  requireAuth,
  requireRole("coach"),
  teamController.getTeamMembers
);

// --------------------
// Coach Roster Routes
// --------------------


// --------------------
// Coach Roster
// --------------------

app.get(
    "/teams/:teamId/roster",
    requireAuth,
    requireRole("coach"),
    rosterController.getRoster
);

app.post(
    "/teams/:teamId/roster/preview",
    requireAuth,
    requireRole("coach"),
    rosterController.previewRoster
);

app.post(
    "/teams/:teamId/roster/import",
    requireAuth,
    requireRole("coach"),
    rosterController.saveRoster
);
// --------------------
// Start server
// --------------------

initializeDatabase()
  .then(() => {
    app.listen(
      PORT,
      "0.0.0.0",
      () => {
        console.log(
          `NextRep server running on port ${PORT}`
        );
      }
    );
  })
  .catch((err) => {
    console.error(
      "Failed to initialize database:",
      err
    );

    process.exit(1);
  });