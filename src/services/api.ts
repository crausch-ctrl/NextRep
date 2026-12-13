const API_URL = process.env.EXPO_PUBLIC_API_URL || 'http://localhost:3000';

// Read the response and pass API errors back to the screen.
async function readJson(response: Response) {
  const data = await response.json();
  if (!response.ok) {
    throw new Error(data.error || `Request failed with status ${response.status}`);
  }
  return data;
}

export type PlayerProfile = {
  userId: number;
  jerseyNumber: number | null;
  position: string | null;
  weight: number | null;
  height: number | null;
  classYear: string | null;
};
export type ProfileInput = Omit<PlayerProfile, 'userId'>;

export type CreatedInvitation = {
  id: number;
  teamId: number;
  teamName: string;
  email: string;
  status: 'pending';
  expiresAt: string;
  rosterEntryId: number | null;
  requiresClaimCode: boolean;
  claimToken: string | null;
};

export type TeamInvitation = {
  id: number;
  team_id: number;
  email: string;
  status: string;
  created_at: string;
  expires_at: string;
  team_name: string;
  team_sport: string | null;
  coach_first_name: string;
  coach_last_name: string;
  roster_entry_id: number | null;
  requires_claim_code: boolean;
  roster_first_name: string | null;
  roster_last_name: string | null;
  roster_jersey_number: string | null;
};

export type InvitationAcceptance = {
  teamId: number;
  rosterEntryId: number | null;
  status: 'accepted';
  accountLinked: boolean;
};

// Account requests
export async function login(email: string, password: string) {
  const response = await fetch(`${API_URL}/login`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password })
  });
  return readJson(response);
}

export async function register(firstName: string, lastName: string,
  email: string, password: string, role: 'player' | 'coach') {
  const response = await fetch(`${API_URL}/register`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ firstName, lastName, email, password, role })
  });
  return readJson(response);
}

// The expected no-profile-yet response is not a network or server error.
export async function getProfile(token: string): Promise<PlayerProfile | null> {
  const response = await fetch(`${API_URL}/profile`, {
    method: 'GET', headers: { Authorization: `Bearer ${token}` }
  });
  if (response.status === 404) {
    const data = await response.json();
    if (data.error === 'No profile yet') return null;
    throw new Error(data.error || 'Profile endpoint not found');
  }
  const data = await readJson(response);
  return data.profile;
}

// Send all five editable fields. The server uses the authenticated user ID.
export async function saveMyProfile(token: string, profile: ProfileInput): Promise<PlayerProfile> {
  const response = await fetch(`${API_URL}/profile`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
    body: JSON.stringify(profile)
  });
  const data = await readJson(response);
  return data.profile;
}

// Team and invitation requests
export async function createTeam(token: string, name: string, sport: string) {
  const response = await fetch(`${API_URL}/teams`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
    body: JSON.stringify({ name, sport })
  });
  const data = await readJson(response);
  return data.team;
}

export async function getMyTeams(token: string) {
  const response = await fetch(`${API_URL}/teams/mine`, {
    method: 'GET', headers: { Authorization: `Bearer ${token}` }
  });
  const data = await readJson(response);
  return data.teams;
}

export async function inviteToTeam(token: string, teamId: number,
  email: string, rosterEntryId: number | null = null): Promise<CreatedInvitation> {
  const response = await fetch(`${API_URL}/teams/${teamId}/invitations`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
    body: JSON.stringify({ email, rosterEntryId })
  });
  const data = await readJson(response);
  return data.invitation;
}

export async function getMyInvitations(token: string): Promise<TeamInvitation[]> {
  const response = await fetch(`${API_URL}/invitations/mine`, {
    method: 'GET', headers: { Authorization: `Bearer ${token}` }
  });
  const data = await readJson(response);
  return data.invitations;
}

export async function acceptTeamInvitation(token: string, inviteId: number,
  claimToken: string | null = null): Promise<InvitationAcceptance> {
  const response = await fetch(`${API_URL}/invitations/${inviteId}/accept`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
    body: JSON.stringify({ claimToken })
  });
  const data = await readJson(response);
  return data.result;
}

export async function getTeamMembers(token: string, teamId: number) {
  const response = await fetch(`${API_URL}/teams/${teamId}/members`, {
    method: 'GET', headers: { Authorization: `Bearer ${token}` }
  });
  const data = await readJson(response);
  return data.members;
}

// Performance and goal requests
export async function getMyPerformanceResults(token: string) {
  const response = await fetch(`${API_URL}/performance-results/mine?_=${Date.now()}`, {
    method: 'GET', headers: { Authorization: `Bearer ${token}` }
  });
  const data = await readJson(response);
  return data.results;
}

export async function logPerformanceResult(token: string, metric: string, value: number) {
  const response = await fetch(`${API_URL}/performance-results`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
    body: JSON.stringify({ metric, value })
  });
  const data = await readJson(response);
  return data.result;
}

export async function getMyGoals(token: string) {
  const response = await fetch(`${API_URL}/goals/mine`, {
    method: 'GET', headers: { Authorization: `Bearer ${token}` }
  });
  const data = await readJson(response);
  return data.goals;
}

export async function saveMyGoal(token: string, metric: string, targetValue: number) {
  const response = await fetch(`${API_URL}/goals`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
    body: JSON.stringify({ metric, targetValue })
  });
  const data = await readJson(response);
  return data.goal;
}