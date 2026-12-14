import React, { useEffect, useMemo, useRef, useState } from 'react';
import { View, Text, TextInput, TouchableOpacity, ScrollView, StyleSheet, useWindowDimensions, Alert, Platform } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import {
  login,
  register,
  getProfile,
  saveMyProfile,
  createTeam,
  getMyTeams,
  inviteToTeam,
  getMyInvitations,
  acceptTeamInvitation,
  getTeamMembers,
  getMyPerformanceResults,
  logPerformanceResult,
  getMyGoals,
  saveMyGoal
} from '../services/api';

import type { TeamInvitation, PlayerProfile, ProfileInput } from '../services/api';
import CoachRoster from '../components/CoachRoster';
import { CoachDashboard } from '../components/CoachAnalytics';
import CoachApprovals from '../components/CoachApprovals';

function showAlert(title: string, message?: string) {
  if (Platform.OS === 'web') {
    window.alert(message ? `${title}\n\n${message}` : title);
  } else {
    Alert.alert(title, message);
  }
}
function getApprovalLabel(status: string) {
  switch (status) {
    case 'approved':
      return '✓ Coach approved';
    case 'pending':
      return '◷ Pending approval';
    case 'rejected':
      return '✕ Rejected by coach';
    default:
      return 'Status unavailable';
  }
}

function getApprovalColor(status: string) {
  switch (status) {
    case 'approved':
      return '#267344';
    case 'pending':
      return '#B45309';
    case 'rejected':
      return '#B91C1C';
    default:
      return '#68707C';
  }
}

type Role = 'Player' | 'Coach';
type Metric =
  | 'Squat'
  | 'Bench'
  | 'Hang Clean'
  | 'Vertical'
  | '40 Yard Dash'
  | '3 Cone Drill'
  | 'L Drill';
type Result = {
  id: number;
  metric: Metric;
  value: number;
  status: string;
  recordedAt: string;
};

// Form state uses strings so players can type and clear optional values.
type ProfileDraft = Record<keyof ProfileInput, string>;

function profileToDraft(profile: PlayerProfile | null): ProfileDraft {
  return {
    jerseyNumber: profile?.jerseyNumber == null ? '' : String(profile.jerseyNumber),
    position: profile?.position ?? '',
    weight: profile?.weight == null ? '' : String(profile.weight),
    height: profile?.height == null ? '' : String(profile.height),
    classYear: profile?.classYear ?? ''
  };
}

function parseProfileDraft(draft: ProfileDraft): ProfileInput {
  const jersey = draft.jerseyNumber.trim();
  if (jersey && !/^\d{1,2}$/.test(jersey)) {
    throw new Error('Enter a whole jersey number from 0 to 99.');
  }
  const decimal = (text: string, label: string, min: number, max: number): number | null => {
    const clean = text.trim();
    if (!clean) return null;
    if (!/^\d+(?:\.\d+)?$/.test(clean)) throw new Error(`${label} must be a number.`);
    const number = Number(clean);
    if (!Number.isFinite(number) || number < min || number > max || number <= 0) {
      throw new Error(`${label} must be ${min === 0 ? 'greater than 0 and at most' : `between ${min} and`} ${max}.`);
    }
    return number;
  };
  return {
    jerseyNumber: jersey ? Number(jersey) : null,
    position: draft.position.trim() || null,
    weight: decimal(draft.weight, 'Weight (lbs)', 0, 1000),
    height: decimal(draft.height, 'Height (inches)', 36, 100),
    classYear: draft.classYear.trim() || null
  };
}

type LoggedInUser = {
  id: number;
  firstName: string;
  lastName: string;
  email: string;
  role: 'player' | 'coach';
};

type Team = {
  id: number;
  name: string;
  sport: string | null;
  created_at?: string;
};

type TeamMember = {
  id: number;
  first_name: string;
  last_name: string;
  email: string;
  role: 'player' | 'coach';
  jersey_number: number | null;
  position: string | null;
  class_year: string | null;
};

const MAROON = '#961b3b';
const metrics: Metric[] = [
  'Squat',
  'Bench',
  'Hang Clean',
  'Vertical',
  '40 Yard Dash',
  '3 Cone Drill',
  'L Drill'
];
function formatHeight(height: number | string | null | undefined): string {
  if (height == null || height === '') {
    return '—';
  }

  const numericHeight = Number(height);

  if (!Number.isFinite(numericHeight) || numericHeight <= 0) {
    return '—';
  }

  const totalInches = Math.round(numericHeight);
  const feet = Math.floor(totalInches / 12);
  const inches = totalInches % 12;

  return `${feet}'${inches}"`;
}

const units: Record<Metric, string> = {
  Squat: 'lbs',
  Bench: 'lbs',
  'Hang Clean': 'lbs',
  Vertical: 'in',
  '40 Yard Dash': 'sec',
  '3 Cone Drill': 'sec',
  'L Drill': 'sec'
};




const navPlayer = [
  'Home',
  'Team',
  'Log Numbers',
  'Progress',
  'Goals',
  'Profile'
];

const navCoach = [
  'Dashboard',
  'Team',
  'Roster',
  'Approvals',
  'Team Analytics'
];
function Btn({ title, onPress, outline = false }: { title: string; onPress: () => void; outline?: boolean }) {
  return <TouchableOpacity onPress={onPress} style={[s.button, outline && s.outline]}>
    <Text style={[s.buttonText, outline && { color: MAROON }]}>{title}</Text>
  </TouchableOpacity>
}

function Card({ title, children, style }: { title?: string; children: React.ReactNode; style?: any }) {
  return <View style={[s.card, style]}>
    {title ? <Text style={s.cardTitle}>{title}</Text> : null}
    {children}
  </View>
}

function Field({ label, value, onChange, secure = false, keyboardType }: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  secure?: boolean;
  keyboardType?: 'numeric' | 'email-address';
}) {
  return <View style={{ marginBottom: 13 }}>
    <Text style={s.fieldLabel}>{label}</Text>
    <TextInput
      placeholder={label}
      placeholderTextColor="#9298a2"
      value={value}
      onChangeText={onChange}
      secureTextEntry={secure}
      keyboardType={keyboardType}
      autoCapitalize="none"
      style={s.input}
    />
  </View>
}

export default function NextRep() {
  const { width } = useWindowDimensions();
  const wide = width >= 850;

  const [showWelcome, setShowWelcome] = useState(true);
  const [role, setRole] = useState<Role>('Player');
  const [logged, setLogged] = useState(false);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [token, setToken] = useState('');
  const [profile, setProfile] = useState<PlayerProfile | null>(null);
  const [profileDraft, setProfileDraft] = useState<ProfileDraft>(() => profileToDraft(null));
  const [editingProfile, setEditingProfile] = useState(false);
  const [profileBusy, setProfileBusy] = useState(false);
  const [profileError, setProfileError] = useState('');
  const [profileLoaded, setProfileLoaded] = useState(false);
  const [profileSuccess, setProfileSuccess] = useState('');
  const profileRequestBusy = useRef(false);
  const [currentUser, setCurrentUser] = useState<LoggedInUser | null>(null);
  const [loginLoading, setLoginLoading] = useState(false);

  const [authMode, setAuthMode] = useState<'login' | 'register'>('login');

  const [firstName, setFirstName] = useState('');
  const [lastName, setLastName] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');

  const [registerLoading, setRegisterLoading] = useState(false);

  const [page, setPage] = useState('Home');
  const [results, setResults] = useState<Result[]>([]);
  const [syncError, setSyncError] = useState('');
  const savingResult = useRef(false);
  const resultsRevision = useRef(0);
  const [metric, setMetric] = useState<Metric>('Squat');
  const [value, setValue] = useState('');
  const [goalMetric, setGoalMetric] = useState<Metric>('Squat');
  const [goalValue, setGoalValue] = useState('');
  const [goals, setGoals] = useState<
    Partial<Record<Metric, number>>
  >({});

  const [inviteEmail, setInviteEmail] = useState('');
  const [teamName, setTeamName] = useState('');
  const [teamSport, setTeamSport] = useState('Football');
  const [teams, setTeams] = useState<Team[]>([]);
  const [teamInvitations, setTeamInvitations] = useState<TeamInvitation[]>([]);

  // Private invitation codes are held only in temporary component state.
  const [claimCodes, setClaimCodes] = useState<Record<number, string>>({});
  const [invitationError, setInvitationError] = useState('');
  const [invitationSuccess, setInvitationSuccess] = useState('');

  // Prevent overlapping requests and stale updates after logout.
  const invitationSession = useRef(0);
  const invitationRequestBusy = useRef(false);
  const [teamMembers, setTeamMembers] = useState<TeamMember[]>([]);
  const [selectedTeamId, setSelectedTeamId] = useState<number | null>(null);
  const [teamLoading, setTeamLoading] = useState(false);
  const [analyticsRevision, setAnalyticsRevision] = useState(0);
  const [announcements, setAnnouncements] = useState<string[]>([
    'Welcome to NextRep! Testing day is coming up.'
  ]);
  const [announcement, setAnnouncement] = useState('');

  // Automatically refresh player approval statuses.
  useEffect(() => {
    if (!logged || !token || role !== 'Player') {
      setSyncError('');
      return;
    }

    let active = true;
    let requestRunning = false;
    const session = invitationSession.current;

    async function syncPerformanceResults() {
      if (
        !active ||
        requestRunning ||
        savingResult.current ||
        session !== invitationSession.current
      ) {
        return;
      }

      requestRunning = true;
      const revision = resultsRevision.current;

      try {
        const savedResults =
          await getMyPerformanceResults(token);

        if (
          !active ||
          savingResult.current ||
          revision !== resultsRevision.current ||
          session !== invitationSession.current
        ) {
          return;
        }

        const updatedResults: Result[] =
          savedResults.map((r: any) => ({
            id: r.id,
            metric: r.metric as Metric,
            value: Number(r.value),
            status: r.status,
            recordedAt: r.recordedAt
          }));

        setResults(updatedResults);
        setSyncError('');

      } catch (error) {
        if (
          active &&
          session === invitationSession.current
        ) {
          setSyncError(
            'Could not refresh results. Retrying automatically.'
          );
        }
      } finally {
        requestRunning = false;
      }
    }

    void syncPerformanceResults();

    const interval = setInterval(() => {
      void syncPerformanceResults();
    }, 5000);

    return () => {
      active = false;
      clearInterval(interval);
    };

  }, [logged, token, role]);

  // Rejected results do not count toward progress.
  const validResults = useMemo(() =>
    results.filter(r =>
      r.status === 'approved' ||
      r.status === 'pending'
    ),
    [results]
  );

  const latest = useMemo(() =>
    Object.fromEntries(
      metrics.map(m => [
        m,
        validResults
          .filter(r => r.metric === m)
          .slice(-1)[0]?.value
      ])
    ) as Partial<Record<Metric, number>>,
    [validResults]
  );

  const history = validResults.filter(
    r => r.metric === metric
  );

  const min = history.length
    ? Math.min(...history.map(r => r.value))
    : 0;

  const max = history.length
    ? Math.max(...history.map(r => r.value))
    : 0;

  async function loadTeamData(
    authToken: string,
    userRole: 'player' | 'coach'
  ) {
    try {
      setTeamLoading(true);

      const userTeams = await getMyTeams(authToken);
      setTeams(userTeams);

      const firstTeamId = userTeams.length > 0
        ? userTeams[0].id
        : null;

      setSelectedTeamId(firstTeamId);

      if (userRole === 'player') {
        const invitations = await getMyInvitations(authToken);
        setTeamInvitations(invitations);
        setTeamMembers([]);
      } else {
        setTeamInvitations([]);

        if (firstTeamId) {
          const members = await getTeamMembers(
            authToken,
            firstTeamId
          );
          setTeamMembers(members);
        } else {
          setTeamMembers([]);
        }
      }

    } catch (error) {
      console.log('Could not load team data:', error);
      setTeams([]);
      setTeamInvitations([]);
      setTeamMembers([]);
      setSelectedTeamId(null);
    } finally {
      setTeamLoading(false);
    }
  }
  async function loadPlayerPerformanceData(
    authToken: string
  ) {
    try {
      const [
        savedResults,
        savedGoals
      ] = await Promise.all([
        getMyPerformanceResults(authToken),
        getMyGoals(authToken)
      ]);

      const cleanResults: Result[] =
        savedResults.map((r: any) => ({
          id: r.id,
          metric: r.metric as Metric,
          value: Number(r.value),
          status: r.status,
          recordedAt: r.recordedAt
        }));

      setResults(cleanResults);

      const goalMap:
        Partial<Record<Metric, number>> = {};

      savedGoals.forEach((g: any) => {
        const goalMetric =
          g.metric as Metric;

        if (metrics.includes(goalMetric)) {
          goalMap[goalMetric] =
            Number(g.targetValue);
        }
      });

      setGoals(goalMap);

    } catch (error) {
      console.log(
        'Could not load player performance:',
        error
      );

      setResults([]);
      setGoals({});
    }
  }
  async function handleCreateTeam() {
    if (!teamName.trim()) {
      showAlert(
        'Missing Team Name',
        'Enter a name for your team.'
      );
      return;
    }

    try {
      setTeamLoading(true);

      const createdTeam = await createTeam(
        token,
        teamName.trim(),
        teamSport.trim()
      );

      const userTeams = await getMyTeams(token);
      setTeams(userTeams);
      setSelectedTeamId(createdTeam.id);

      const members = await getTeamMembers(
        token,
        createdTeam.id
      );
      setTeamMembers(members);

      setTeamName('');

      showAlert(
        'Team Created',
        `${createdTeam.name} was created successfully.`
      );

    } catch (error) {
      const message =
        error instanceof Error
          ? error.message
          : 'Could not create team';

      showAlert('Team Error', message);

    } finally {
      setTeamLoading(false);
    }
  }

  async function handleSelectTeam(teamId: number) {
    try {
      setSelectedTeamId(teamId);
      setTeamLoading(true);

      const members = await getTeamMembers(
        token,
        teamId
      );

      setTeamMembers(members);

    } catch (error) {
      const message =
        error instanceof Error
          ? error.message
          : 'Could not load team members';

      showAlert('Team Error', message);

    } finally {
      setTeamLoading(false);
    }
  }

  async function handleInvitePlayer() {
    if (!selectedTeamId) {
      showAlert(
        'No Team Selected',
        'Create or select a team before inviting a player.'
      );
      return;
    }

    if (!inviteEmail.trim()) {
      showAlert(
        'Missing Email',
        'Enter the player email you want to invite.'
      );
      return;
    }

    try {
      setTeamLoading(true);

      const invitation = await inviteToTeam(
        token,
        selectedTeamId,
        inviteEmail.trim()
      );

      setInviteEmail('');

      showAlert(
        'Invitation Created',
        `Invitation created for ${invitation.email}.`
      );

    } catch (error) {
      const message =
        error instanceof Error
          ? error.message
          : 'Could not send invitation';

      showAlert('Invitation Error', message);

    } finally {
      setTeamLoading(false);
    }
  }

  // Retrieve player teams and pending invitations together.
  async function refreshPlayerTeamData(authToken: string, session: number) {
    const [userTeams, invitations] = await Promise.all([
      getMyTeams(authToken),
      getMyInvitations(authToken)
    ]);

    if (session !== invitationSession.current) return;

    setTeams(userTeams);
    setTeamInvitations(invitations);
    setSelectedTeamId(previous =>
      userTeams.some(team => team.id === previous)
        ? previous
        : userTeams[0]?.id ?? null
    );

    // Keep only codes for invitations that are still pending.
    setClaimCodes(previous => {
      const updated: Record<number, string> = {};
      for (const invitation of invitations) {
        if (previous[invitation.id]) {
          updated[invitation.id] = previous[invitation.id];
        }
      }
      return updated;
    });
  }

  async function handleRefreshInvitations() {
    if (!token || teamLoading || invitationRequestBusy.current) return;

    const session = invitationSession.current;
    invitationRequestBusy.current = true;
    setTeamLoading(true);
    setInvitationError('');

    try {
      await refreshPlayerTeamData(token, session);
    } catch (error) {
      if (session === invitationSession.current) {
        setInvitationError(error instanceof Error
          ? error.message : 'Could not refresh invitations');
      }
    } finally {
      if (session === invitationSession.current) {
        invitationRequestBusy.current = false;
        setTeamLoading(false);
      }
    }
  }

  // Accept ordinary team invitations or roster-linked invitations.
  async function handleAcceptInvitation(inviteId: number) {
    if (!token || teamLoading || invitationRequestBusy.current) return;
    if (profileRequestBusy.current) {
      setInvitationError('Finish saving or refreshing your profile before accepting an invitation.');
      return;
    }

    setInvitationError('');
    setInvitationSuccess('');

    const invitation = teamInvitations.find(item => item.id === inviteId);
    if (!invitation) {
      setInvitationError('Invitation could not be found.');
      return;
    }

    const requiresCode = invitation.requires_claim_code || invitation.roster_entry_id != null;
    const claimToken = requiresCode ? (claimCodes[inviteId] ?? '').trim() : null;

    if (requiresCode && (!claimToken || !/^[a-f0-9]{64}$/.test(claimToken))) {
      setInvitationError('Enter the complete invitation code provided by your coach.');
      return;
    }

    const session = invitationSession.current;
    invitationRequestBusy.current = true;
    setTeamLoading(true);

    try {
      const result = await acceptTeamInvitation(token, inviteId, claimToken);
      if (session !== invitationSession.current) return;

      // Acceptance has already succeeded in the backend transaction.
      setTeamInvitations(previous => previous.filter(item => item.id !== inviteId));
      setClaimCodes(previous => {
        const updated = { ...previous };
        delete updated[inviteId];
        return updated;
      });
      setInvitationSuccess(result.accountLinked
        ? 'Invitation accepted! Your account is now connected to the team roster.'
        : 'Invitation accepted! You are now a member of the team.');

      // Refresh both independently after the transaction has committed.
      // Failure to refresh must never be presented as a failed acceptance.
      const refreshMessages: string[] = [];
      if (result.accountLinked) {
        // Until the new profile is loaded, do not allow a stale full-form
        // save to overwrite the just-imported values.
        setProfileLoaded(false);
        setEditingProfile(false);
        try {
          const updatedProfile = await getProfile(token);
          if (session !== invitationSession.current) return;
          if (!updatedProfile) throw new Error('No profile returned after roster link');
          setProfile(updatedProfile);
          setProfileLoaded(true);
          setProfileDraft(profileToDraft(updatedProfile));
          setEditingProfile(false);
          setProfileError('');
          setProfileSuccess('Roster information loaded. You can edit your profile at any time.');
          setInvitationSuccess('Invitation accepted! Your team roster is linked and your player profile is ready.');
        } catch {
          if (session === invitationSession.current) {
            setProfileError('Roster linked, but your profile could not refresh. Select Refresh Profile before editing.');
            setProfileSuccess('');
          }
          refreshMessages.push('Profile could not refresh. Open Profile and select Refresh Profile.');
        }
      }
      try {
        await refreshPlayerTeamData(token, session);
      } catch {
        refreshMessages.push('Team information could not refresh. Use Refresh Invitations.');
      }
      if (session === invitationSession.current && refreshMessages.length) {
        setInvitationError('Invitation accepted. ' + refreshMessages.join(' '));
      }
    } catch (error) {
      if (session === invitationSession.current) {
        setInvitationError(error instanceof Error
          ? error.message : 'Could not accept invitation');
      }
    } finally {
      if (session === invitationSession.current) {
        invitationRequestBusy.current = false;
        setTeamLoading(false);
      }
    }
  }

  async function handleLogin() {
    if (!email.trim() || !password.trim()) {
      showAlert('Missing information', 'Enter your email and password.');
      return;
    }

    try {
      setLoginLoading(true);

      const result = await login(email.trim(), password);

      setToken(result.token);
      setCurrentUser(result.user);

      if (result.user.role === 'coach') {
        setRole('Coach');
        await loadTeamData(result.token, 'coach');
        setPage('Dashboard');
        setLogged(true);
        return;
      }

      setRole('Player');

      await loadPlayerPerformanceData(
        result.token
      );

      try {
        const playerProfile = await getProfile(result.token);
        setProfile(playerProfile);
        setProfileLoaded(true);
        setProfileDraft(profileToDraft(playerProfile));
        setProfileError('');
      } catch (error) {
        setProfile(null);
        setProfileLoaded(false);
        setProfileDraft(profileToDraft(null));
        setProfileError(error instanceof Error ? error.message : 'Could not load your profile.');
      }

      await loadTeamData(result.token, 'player');

      setPage('Home');
      setLogged(true);

    } catch (error) {
      const message = error instanceof Error ? error.message : 'Login failed';
      showAlert('Login failed', message);
    } finally {
      setLoginLoading(false);
    }
  }


  async function handleRegister() {
    if (
      !firstName.trim() ||
      !lastName.trim() ||
      !email.trim() ||
      !password.trim() ||
      !confirmPassword.trim()
    ) {
      showAlert(
        'Missing information',
        'Please complete all registration fields.'
      );
      return;
    }

    if (password.length < 8) {
      showAlert(
        'Password too short',
        'Password must be at least 8 characters.'
      );
      return;
    }

    if (password !== confirmPassword) {
      showAlert(
        'Passwords do not match',
        'Make sure both passwords are the same.'
      );
      return;
    }

    try {
      setRegisterLoading(true);

      await register(
        firstName.trim(),
        lastName.trim(),
        email.trim(),
        password,
        role.toLowerCase() as 'player' | 'coach'
      );

      showAlert(
        'Account created',
        'Your NextRep account was created. You can now log in.'
      );

      setFirstName('');
      setLastName('');
      setPassword('');
      setConfirmPassword('');
      setAuthMode('login');

    } catch (error) {
      const message =
        error instanceof Error
          ? error.message
          : 'Registration failed';

      showAlert('Registration failed', message);

    } finally {
      setRegisterLoading(false);
    }
  }
  function handleLogout() {
    savingResult.current = false;
    resultsRevision.current += 1;
    setSyncError('');
    invitationSession.current += 1;
    invitationRequestBusy.current = false;
    setTeamLoading(false);
    setClaimCodes({});
    setInvitationError('');
    setInvitationSuccess('');
    setLogged(false);
    setPassword('');
    setToken('');
    setProfile(null);
    profileRequestBusy.current = false;
    setProfileBusy(false);
    setProfileLoaded(false);
    setEditingProfile(false);
    setProfileDraft(profileToDraft(null));
    setProfileError('');
    setProfileSuccess('');
    setCurrentUser(null);
    setTeams([]);
    setTeamInvitations([]);
    setTeamMembers([]);
    setSelectedTeamId(null);
    setInviteEmail('');
    setTeamName('');
    setResults([]);
    setGoals({});
    setValue('');
    setGoalValue('');
    setPage('Home');
  }

  // Only one profile/invitation request at a time, with logout guards.
  async function handleRefreshProfile() {
    if (!token || profileRequestBusy.current || invitationRequestBusy.current) return;
    const session = invitationSession.current;
    profileRequestBusy.current = true;
    setProfileBusy(true);
    setProfileError('');
    setProfileSuccess('');
    try {
      const updated = await getProfile(token);
      if (session !== invitationSession.current) return;
      setProfile(updated);
      setProfileLoaded(true);
      setProfileDraft(profileToDraft(updated));
      setEditingProfile(false);
      setProfileSuccess(updated ? 'Profile refreshed.' : 'No profile yet. Edit your profile or accept a roster invitation.');
    } catch (error) {
      if (session === invitationSession.current) {
        setProfileError(error instanceof Error ? error.message : 'Could not refresh profile.');
      }
    } finally {
      if (session === invitationSession.current) {
        profileRequestBusy.current = false;
        setProfileBusy(false);
      }
    }
  }

  async function handleSaveProfile() {
    if (!token || profileRequestBusy.current || invitationRequestBusy.current) return;
    setProfileError('');
    setProfileSuccess('');
    let payload: ProfileInput;
    try {
      payload = parseProfileDraft(profileDraft);
    } catch (error) {
      setProfileError(error instanceof Error ? error.message : 'Check your profile fields.');
      return;
    }
    const session = invitationSession.current;
    profileRequestBusy.current = true;
    setProfileBusy(true);
    try {
      const saved = await saveMyProfile(token, payload);
      if (session !== invitationSession.current) return;
      setProfile(saved);
      setProfileLoaded(true);
      setProfileDraft(profileToDraft(saved));
      setEditingProfile(false);
      setProfileSuccess('Profile saved successfully. Your dashboard is updated.');
    } catch (error) {
      if (session === invitationSession.current) {
        setProfileError(error instanceof Error ? error.message : 'Could not save profile.');
      }
    } finally {
      if (session === invitationSession.current) {
        profileRequestBusy.current = false;
        setProfileBusy(false);
      }
    }
  }

  function beginProfileEdit() {
    setProfileDraft(profileToDraft(profile));
    setEditingProfile(true);
    setProfileError('');
    setProfileSuccess('');
  }

  function cancelProfileEdit() {
    setProfileDraft(profileToDraft(profile));
    setEditingProfile(false);
    setProfileError('');
    setProfileSuccess('');
  }

  async function saveResult() {

    const n = Number(value);

    if (
      !value.trim() ||
      !Number.isFinite(n) ||
      n <= 0
    ) {
      showAlert(
        'Invalid result',
        'Enter a positive number.'
      );
      return;
    }

    if (role !== 'Player' || !token) {
      showAlert(
        'Player Logging Only',
        'Only players can submit performance results.'
      );
      return;
    }

    if (savingResult.current) return;

    savingResult.current = true;
    resultsRevision.current += 1;

    const session = invitationSession.current;

    try {

      const saved = await logPerformanceResult(
        token,
        metric,
        n
      );

      if (session !== invitationSession.current) {
        return;
      }

      const newResult: Result = {
        id: saved.id,
        metric: saved.metric as Metric,
        value: Number(saved.value),
        status: saved.status,
        recordedAt: saved.recordedAt
      };

      setResults(current => [
        ...current.filter(r => r.id !== newResult.id),
        newResult
      ]);

      setValue('');
      setPage('Home');

      showAlert(
        'Result Submitted',
        `${metric}: ${n} ${units[metric]}\n\n` +
        getApprovalLabel(saved.status)
      );

    } catch (error) {

      if (session === invitationSession.current) {
        showAlert(
          'Save Error',
          error instanceof Error
            ? error.message
            : 'Could not save result.'
        );
      }

    } finally {

      if (session === invitationSession.current) {
        resultsRevision.current += 1;
        savingResult.current = false;
      }

    }
  }

  async function saveGoal() {
    const n = Number(goalValue);

    if (
      !goalValue.trim() ||
      !Number.isFinite(n) ||
      n <= 0
    ) {
      showAlert(
        'Invalid goal',
        'Enter a positive number.'
      );

      return;
    }

    try {
      const saved =
        await saveMyGoal(
          token,
          goalMetric,
          n
        );

      setGoals(current => ({
        ...current,
        [saved.metric]:
          Number(saved.targetValue)
      }));

      setGoalValue('');

      showAlert(
        'Goal Saved',
        `${saved.metric} goal saved.`
      );

    } catch (error) {
      const message =
        error instanceof Error
          ? error.message
          : 'Could not save goal';

      showAlert(
        'Goal Error',
        message
      );
    }
  }

  const nav = role === 'Player' ? navPlayer : navCoach;

  const selectedTeam =
    teams.find(t => t.id === selectedTeamId)
    ?? teams[0]
    ?? null;

  const statCards =
    <View style={s.statGrid}>
      {metrics.map(m => {

        const latestSubmission = results
          .filter(r => r.metric === m)
          .slice(-1)[0];

        const latestValid = validResults
          .filter(r => r.metric === m)
          .slice(-1)[0];

        const current = latestValid?.value;

        return (
          <View key={m} style={s.stat}>

            <Text style={s.muted}>{m}</Text>

            <Text style={s.statNumber}>
              {current === undefined ? '—' : current}

              {current !== undefined && (
                <Text style={s.statUnit}>
                  {' '}{units[m]}
                </Text>
              )}
            </Text>

            {latestValid ? (
              <Text style={{
                color: getApprovalColor(latestValid.status),
                fontSize: 12,
                fontWeight: '700'
              }}>
                {getApprovalLabel(latestValid.status)}
              </Text>
            ) : (
              <Text style={s.muted}>
                No valid result yet
              </Text>
            )}

            {latestSubmission?.status === 'rejected' && (
              <View style={{
                backgroundColor: '#FEE2E2',
                padding: 10,
                borderRadius: 8,
                marginTop: 8,
                gap: 5
              }}>

                <Text style={{
                  color: '#B91C1C',
                  fontSize: 12,
                  fontWeight: '700'
                }}>
                  Latest submission rejected
                </Text>

                <Text style={{
                  color: '#B91C1C',
                  fontSize: 12
                }}>
                  {latestSubmission.value} {units[m]}
                </Text>

                <Text style={{
                  color: '#B91C1C',
                  fontSize: 11
                }}>
                  This result does not count toward progress.
                </Text>

                <TouchableOpacity
                  onPress={() => {
                    setMetric(m);
                    setValue('');
                    setPage('Log Numbers');
                  }}
                >
                  <Text style={{
                    color: '#862632',
                    fontWeight: '700',
                    fontSize: 12,
                    marginTop: 5
                  }}>
                    Resubmit Result
                  </Text>
                </TouchableOpacity>

              </View>
            )}

          </View>
        );
      })}
    </View>;

  const progress =
    <Card title="Progress Over Time">
      <View style={s.pills}>
        {metrics.map(m =>
          <TouchableOpacity
            key={m}
            style={[
              s.pill,
              metric === m && s.pillActive
            ]}
            onPress={() => setMetric(m)}
          >
            <Text
              style={[
                s.pillText,
                metric === m && { color: 'white' }
              ]}
            >
              {m}
            </Text>
          </TouchableOpacity>
        )}
      </View>

      {history.length === 0
        ? <View style={s.emptyState}>
            <Text style={s.bodyBold}>
              No {metric} results yet
            </Text>

            <Text style={s.muted}>
              Log your first {metric} result to start building your progress history.
            </Text>
          </View>
        : <>
            <View style={s.graph}>
              {history.map(r =>
              <View key={r.id} style={s.graphCol}>
                  <View
                  style={[
                    s.graphBar,
                    {
                      backgroundColor: getApprovalColor(r.status),
                      height: Math.max(
                        8,
                        24 +
                        ((r.value - min) / (max - min || 1)) * 120
                      )
                    }
                  ]}
                />

                  <Text style={s.graphLabel}>
                    {r.value}
                  </Text>
                </View>
            )}
            </View>

            <Text style={s.muted}>
              {metric} history • {units[metric]}
            </Text>

            <View style={{
              flexDirection: 'row',
              flexWrap: 'wrap',
              gap: 12,
              marginTop: 8
            }}>
              <Text style={{
                color: '#267344',
                fontSize: 12
              }}>
                ● Approved
              </Text>

              <Text style={{
                color: '#B45309',
                fontSize: 12
              }}>
                ● Pending
              </Text>
            </View>

            <Text style={s.muted}>
              Rejected results are excluded from this graph.
            </Text>
          </>
      }
    </Card>;

  const goalCards =
    <Card title="Current Goals">
      {metrics.every(m => goals[m] === undefined)
        ? <Text style={s.muted}>
            No goals set yet. Choose a metric and set your first goal.
          </Text>
        : metrics.map(m => {
          const goal = goals[m];

          if (goal === undefined) {
            return null;
          }

          const current = latest[m];

          const lowerIsBetter =
            m === '40 Yard Dash' ||
            m === '3 Cone Drill' ||
            m === 'L Drill';

          const ratio =
            current === undefined
              ? 0
              : lowerIsBetter
                ? Math.min(1, goal / current)
                : Math.min(1, current / goal);

          return <View key={m} style={s.goalRow}>
              <View style={s.space}>
                <Text style={s.bodyBold}>{m}</Text>

                <Text style={s.muted}>
                  {current === undefined ? '—' : current}
                  {' / '}
                  {goal} {units[m]}
                </Text>
              </View>

              <View style={s.track}>
                <View
                style={[
                  s.fill,
                  {
                    width:
                      `${Math.max(
                        0,
                        Math.min(
                          100,
                          ratio * 100
                        )
                      )}%`
                  }
                ]}
              />
              </View>
            </View>;
        })
      }

      <Btn
        title="Edit Goals"
        outline
        onPress={() => setPage('Goals')}
      />
    </Card>;

  const activity =
    <Card title="Recent Activity">

      {results.length === 0 ? (
        <Text style={s.muted}>
          No results logged yet.
        </Text>
      ) : (
        results.slice(-5).reverse().map(r => (

          <View key={r.id} style={s.activity}>

            <Text style={{
              color: getApprovalColor(r.status),
              fontWeight: '700',
              fontSize: 18
            }}>
              {r.status === 'approved'
                ? '✓'
                : r.status === 'rejected'
                  ? '✕'
                  : '◷'}
            </Text>

            <View style={{ flex: 1, gap: 5 }}>

              <Text style={s.bodyBold}>
                {r.metric}: {r.value} {units[r.metric]}
              </Text>

              <Text style={s.muted}>
                {new Date(r.recordedAt).toLocaleDateString()}
              </Text>

              <Text style={{
                color: getApprovalColor(r.status),
                fontSize: 12,
                fontWeight: '700'
              }}>
                {getApprovalLabel(r.status)}
              </Text>

              {r.status === 'rejected' && (

                <View style={{
                  backgroundColor: '#FEE2E2',
                  borderRadius: 8,
                  padding: 10,
                  gap: 8
                }}>

                  <Text style={{
                    color: '#B91C1C',
                    fontSize: 12
                  }}>
                    Your coach rejected this result.
                    It does not count toward your progress.
                  </Text>

                  <Btn
                    title="Resubmit Result"
                    outline
                    onPress={() => {
                      setMetric(r.metric);
                      setValue('');
                      setPage('Log Numbers');
                    }}
                  />

                </View>

              )}

            </View>

          </View>

        ))
      )}

    </Card>;

  const logForm =
    <Card title="Log New Result">
      <Text style={s.muted}>Select a test</Text>

      <View style={s.pills}>
        {metrics.map(m =>
          <TouchableOpacity
            key={m}
            style={[s.pill, metric === m && s.pillActive]}
            onPress={() => setMetric(m)}
          >
            <Text style={[s.pillText, metric === m && { color: 'white' }]}>{m}</Text>
          </TouchableOpacity>
        )}
      </View>

      <Field
        label={`Result (${units[metric]})`}
        value={value}
        onChange={setValue}
        keyboardType="numeric"
      />

      <Btn title="Save Result" onPress={saveResult} />

      <Text style={s.footnote}>
        Results are submitted to your coach for approval.
      </Text>
    </Card>;

  const roster = (
    <CoachRoster
      token={token}
      teams={teams}
      selectedTeamId={selectedTeamId}
      onSelectTeam={handleSelectTeam}
      onCreateTeam={() => setPage('Team')}
      onRosterChange={() => setAnalyticsRevision(n => n + 1)}
    />
  );

  if (showWelcome)
    return <SafeAreaView style={s.welcomeScreen}>
    <TouchableOpacity
        style={s.welcomePress}
        activeOpacity={1}
        onPress={() => setShowWelcome(false)}
      >
      <View style={s.welcomeCenter}>
        <Text style={s.welcomeLogo}>
          Next<Text style={s.welcomeRep}>Rep</Text>
        </Text>

        <Text style={s.welcomeTagline}>
          TRACK   |   IMPROVE   |   COMPETE
        </Text>
      </View>

      <Text style={s.welcomeTap}>
        TAP ANYWHERE TO ENTER
      </Text>
    </TouchableOpacity>
  </SafeAreaView>;



  if (!logged)
    return <SafeAreaView style={s.loginRoot}>
      <ScrollView
        contentContainerStyle={[
          s.loginWrap,
          { flexDirection: wide ? 'row' : 'column' }
        ]}
      >
        <View style={[s.loginBrand, { width: wide ? '48%' : '100%' }]}>
          <Text style={s.logoBig}>
            Next<Text style={{ color: '#e24d70' }}>Rep</Text>
          </Text>

          <Text style={s.tagline}>
  TRACK
  <Text style={{ color: '#e24d70' }}>   |   </Text>
  IMPROVE
  <Text style={{ color: '#e24d70' }}>   |   </Text>
  COMPETE
</Text>
          <Text style={s.motto}>A STRONGER TOMORROW STARTS TODAY.</Text>
          <Text style={s.brandFoot}> - BECOME BETTER EVERY REP</Text>
        </View>

        <View style={[s.loginPanel, { width: wide ? '52%' : '100%' }]}>
          <Text style={s.loginTitle}>
            {authMode === 'login' ? 'Welcome to NextRep' : 'Create Your Account'}
          </Text>

          <Text style={[s.muted, { fontSize: 17, marginBottom: 28 }]}>
            {authMode === 'login'
              ? 'Log in to track your progress and build a Stronger Future!'
              : 'Create your NextRep account to start tracking your progress. '}
          </Text>

          {authMode === 'register' && <>
            <View style={s.roleRow}>
              {(['Player', 'Coach'] as Role[]).map(r =>
                <TouchableOpacity
                  key={r}
                  onPress={() => setRole(r)}
                  style={[s.roleButton, role === r && s.roleSelected]}
                >
                  <Text style={[s.bodyBold, role === r && { color: 'white' }]}>
                    {r}
                  </Text>
                </TouchableOpacity>
              )}
            </View>

            <Field
              label="First Name"
              value={firstName}
              onChange={setFirstName}
            />

            <Field
              label="Last Name"
              value={lastName}
              onChange={setLastName}
            />
          </>}

          <Field
            label="Email Address"
            value={email}
            onChange={setEmail}
            keyboardType="email-address"
          />

          <Field
            label="Password"
            value={password}
            onChange={setPassword}
            secure
          />

          {authMode === 'register' &&
            <Field
              label="Confirm Password"
              value={confirmPassword}
              onChange={setConfirmPassword}
              secure
            />
          }

          {authMode === 'login'
            ? <Btn
              title={loginLoading ? 'Logging In...' : 'Log In'}
              onPress={handleLogin}
            />
            : <Btn
              title={registerLoading ? 'Creating Account...' : 'Create Account'}
              onPress={handleRegister}
            />
          }

          <TouchableOpacity
            onPress={() => {
              setPassword('');
              setConfirmPassword('');
              setAuthMode(authMode === 'login' ? 'register' : 'login');
            }}
          >
            <Text style={s.authSwitch}>
              {authMode === 'login'
                ? "Don't have an account? Create one"
                : 'Already have an account? Log in'}
            </Text>
          </TouchableOpacity>

          <Text style={s.footnote}>
            {authMode === 'login'
              ? 'Log in using your NextRep account.'
              : 'Passwords must be at least 8 characters.'}
          </Text>
        </View>
      </ScrollView>
    </SafeAreaView>;

  const fullName = currentUser
    ? `${currentUser.firstName} ${currentUser.lastName}`
    : 'Player';

  const initials = currentUser
    ? `${currentUser.firstName?.[0] || ''}${currentUser.lastName?.[0] || ''}`.toUpperCase()
    : role === 'Player' ? 'P' : 'C';

  return <SafeAreaView style={s.app}>
    <View style={[s.shell, { flexDirection: wide ? 'row' : 'column' }]}>

      <View style={[s.sidebar, { width: wide ? 225 : '100%' }]}>
        <Text style={s.logo}>
          Next<Text style={{ color: '#e24d70' }}>Rep</Text>
        </Text>

        <Text style={{
          color: '#a4a9b3',
          fontSize: 10,
          fontWeight: '700',
          letterSpacing: 2,
          marginBottom: 12
        }}>
          {role === 'Player' ? 'ATHLETE PORTAL' : 'COACH PORTAL'}
        </Text>

        <ScrollView
          horizontal={!wide}
          contentContainerStyle={{ gap: 5 }}
        >
          {nav.map(n =>
            <TouchableOpacity
              key={n}
              onPress={() => {
                if (profileRequestBusy.current) return;
                if (page === 'Profile' && n !== 'Profile' && editingProfile) cancelProfileEdit();
                setPage(n);
              }}
              style={[s.navItem, page === n && s.navActive]}
            >
              <Text style={[s.navText, page === n && { color: 'white' }]}>
                {n}
              </Text>
            </TouchableOpacity>
          )}
        </ScrollView>

        <TouchableOpacity onPress={handleLogout} style={s.logout}>
          <Text style={s.navText}>Log Out</Text>
        </TouchableOpacity>
      </View>

      <ScrollView style={s.content} contentContainerStyle={s.contentInner}>

        <View style={s.topbar}>
          <View>
            <Text style={s.heading}>
              {page === 'Home'
                ? 'Performance Overview'
                : page === 'Dashboard'
                  ? 'Team Dashboard'
                  : page === 'Log Numbers'
                    ? 'Log Performance'
                    : page === 'Approvals'
                      ? 'Performance Approvals'
                      : page}
            </Text>

            <Text style={s.muted}>
              {role === 'Player'
                ? 'Individual progress and performance'
                : `${selectedTeam?.name ?? 'No team selected'} • Team overview`}
            </Text>
          </View>

          <Text style={s.avatar}>{initials}</Text>
        </View>

        {role === 'Player' ? <>
          {page === 'Home' && <>
            <Card>
              <Text style={s.hello}>
                Welcome back, {currentUser?.firstName || 'Player'}!
              </Text>

              <Text style={s.playerName}>{fullName}</Text>

              <Text style={s.muted}>
                #{profile?.jerseyNumber ?? '—'} | {profile?.position ?? 'Position not set'} | {profile?.classYear ?? 'Class year not set'}
              </Text>

              <Text style={s.muted}>
                Height: {formatHeight(profile?.height)}   Weight: {profile?.weight ?? '—'} lbs
              </Text>

              <Text style={[s.positive, { marginTop: 12 }]}>
                ● Logged In
              </Text>
              <Btn title="View / Edit Profile" outline onPress={() => setPage('Profile')} />
            </Card>

            {statCards}

            <View style={{
              backgroundColor: syncError
                ? '#FEF3C7'
                : '#E5F4E9',
              padding: 12,
              borderRadius: 8,
              marginVertical: 6
            }}>
              <Text style={{
                color: syncError
                  ? '#B45309'
                  : '#267344',
                fontSize: 12,
                fontWeight: '700'
              }}>
                {syncError ||
                  'Automatic approval updates enabled'}
              </Text>

              {!syncError && (
                <Text style={{
                  color: '#267344',
                  fontSize: 12,
                  marginTop: 4
                }}>
                  Results refresh automatically every 5 seconds.
                </Text>
              )}
            </View>

            <View style={[s.columns, { flexDirection: wide ? 'row' : 'column' }]}>
              <View style={{ flex: 1 }}>{progress}</View>
              <View style={{ flex: 1 }}>{goalCards}</View>
            </View>

            {activity}

            <Btn
              title="＋ Log New Result"
              onPress={() => setPage('Log Numbers')}
            />
          </>}
          {page === 'Team' && <>
            <Card title="My Team">
              <TouchableOpacity
                style={[s.smallButton, teamLoading && { opacity: 0.5 }]}
                disabled={teamLoading}
                onPress={handleRefreshInvitations}
              >
                <Text style={s.smallButtonText}>
                  {teamLoading ? 'Loading...' : 'Refresh Invitations'}
                </Text>
              </TouchableOpacity>

              {teamLoading && <Text style={s.muted}>
                Loading team information...
              </Text>}

              {!!invitationSuccess && <View style={s.invitationSuccessBox}>
                <Text style={{ color: '#166534', fontWeight: '600' }}>
                  {invitationSuccess}
                </Text>
              </View>}

              {!!invitationError && <View style={s.invitationErrorBox}>
                <Text style={{ color: '#b91c1c', fontWeight: '600' }}>
                  {invitationError}
                </Text>
              </View>}

              {teamInvitations.length > 0 && <>
                <Text style={s.playerName}>
                  Pending Invitations ({teamInvitations.length})
                </Text>

                {teamInvitations.map(invitation => {
                  const requiresCode = invitation.requires_claim_code || invitation.roster_entry_id != null;
                  const code = claimCodes[invitation.id] ?? '';
                  const disabled = teamLoading || (requiresCode && !code.trim());
                  return (
                    <View key={invitation.id} style={s.rosterInvitationCard}>
                      <Text style={s.bodyBold}>{invitation.team_name}</Text>
                      <Text style={s.muted}>
                        Invited by {invitation.coach_first_name} {invitation.coach_last_name}
                      </Text>
                      <Text style={s.muted}>
                        Expires: {new Date(invitation.expires_at).toLocaleString()}
                      </Text>

                      {requiresCode && <View style={s.rosterClaimBox}>
                        <Text style={s.bodyBold}>Connect Your Player Account</Text>
                        <Text style={{ fontSize: 16, fontWeight: '700', color: MAROON }}>
                          {invitation.roster_first_name} {invitation.roster_last_name}
                          {invitation.roster_jersey_number != null
                            ? ` — #${invitation.roster_jersey_number}` : ''}
                        </Text>
                        <Text style={s.muted}>
                          This invitation connects your NextRep account to the athlete listed above.
                        </Text>
                        <Text style={s.bodyBold}>Private Invitation Code</Text>
                        <TextInput
                          style={s.input}
                          placeholder="Paste code from your coach"
                          autoCapitalize="none"
                          autoCorrect={false}
                          secureTextEntry
                          maxLength={128}
                          editable={!teamLoading}
                          value={code}
                          onChangeText={value => {
                            setClaimCodes(previous => ({ ...previous, [invitation.id]: value }));
                            setInvitationError('');
                          }}
                        />
                        <Text style={s.muted}>
                          Your coach must provide this private code. Do not share it with other players.
                        </Text>
                      </View>}

                      <TouchableOpacity
                        style={[s.smallButton, disabled && { opacity: 0.5 }]}
                        disabled={disabled}
                        onPress={() => handleAcceptInvitation(invitation.id)}
                      >
                        <Text style={s.smallButtonText}>
                          {requiresCode ? 'Accept & Link Account' : 'Accept Invitation'}
                        </Text>
                      </TouchableOpacity>
                    </View>
                  );
                })}
              </>}

              {teams.length > 0 && <>
                <Text style={s.playerName}>My Teams</Text>
                {teams.map(team => (
                  <View key={team.id} style={s.activity}>
                    <View style={{ flex: 1 }}>
                      <Text style={s.bodyBold}>{team.name}</Text>
                      <Text style={s.muted}>{team.sport || 'Sport not set'}</Text>
                    </View>
                    <Text style={s.positive}>✓ Team Member</Text>
                  </View>
                ))}
              </>}

              {!teamLoading && !invitationError && teams.length === 0 && teamInvitations.length === 0 &&
                <Text style={s.muted}>
                  You do not have any team memberships or pending invitations yet. Ask your coach to invite you.
                </Text>
              }
            </Card>
          </>}

          {page === 'Log Numbers' && logForm}

          {page === 'Progress' && <>
            {statCards}
            {progress}
            {activity}
          </>}

          {page === 'Goals' && <>
            {goalCards}

            <Card title="Set a Goal">
              <View style={s.pills}>
                {metrics.map(m =>
                  <TouchableOpacity
                    key={m}
                    style={[s.pill, goalMetric === m && s.pillActive]}
                    onPress={() => setGoalMetric(m)}
                  >
                    <Text style={[s.pillText, goalMetric === m && { color: 'white' }]}>
                      {m}
                    </Text>
                  </TouchableOpacity>
                )}
              </View>

              <Field
                label={`New goal (${units[goalMetric]})`}
                value={goalValue}
                onChange={setGoalValue}
                keyboardType="numeric"
              />

              <Btn title="Save Goal" onPress={saveGoal} />
            </Card>
          </>}

          {page === 'Photos' &&
            <Card title="Progress Photos">
              <Text style={s.muted}>
                Photo upload and storage will be available after backend integration.
              </Text>
            </Card>
          }

          {page === 'Profile' &&
            <Card title="Player Profile">
              <Text style={s.playerName}>{fullName}</Text>
              {!!profileError && <View style={s.invitationErrorBox}>
                <Text style={{ color: '#b91c1c' }}>{profileError}</Text>
              </View>}
              {!!profileSuccess && <View style={s.invitationSuccessBox}>
                <Text style={{ color: '#166534' }}>{profileSuccess}</Text>
              </View>}
              {editingProfile ? <>
                <Text style={s.muted}>
                  Update your personal profile. Fields left blank are optional.
                  Height is in inches and weight is in pounds. Team roster records are not changed.
                </Text>
                {([
                  ['jerseyNumber', 'Jersey number (0–99)', 'numeric', 2],
                  ['position', 'Position', 'default', 240],
                  ['height', 'Height (inches)', 'decimal-pad', 8],
                  ['weight', 'Weight (lbs)', 'decimal-pad', 8],
                  ['classYear', 'Class year', 'default', 240]
                ] as const).map(([key, label, keyboard, maxLength]) => (
                  <View key={key} style={{ gap: 5 }}>
                    <Text style={s.fieldLabel}>{label}</Text>
                    <TextInput style={s.input} placeholder={label}
                      value={profileDraft[key]} keyboardType={keyboard}
                      editable={!profileBusy && !teamLoading} maxLength={maxLength}
                      onChangeText={value => setProfileDraft(previous => ({ ...previous, [key]: value }))} />
                  </View>
                ))}
                <TouchableOpacity style={[s.button, (profileBusy || teamLoading) && { opacity: 0.5 }]}
                  disabled={profileBusy || teamLoading} onPress={handleSaveProfile}>
                  <Text style={s.buttonText}>{profileBusy ? 'Saving...' : 'Save Profile'}</Text>
                </TouchableOpacity>
                <TouchableOpacity style={[s.button, s.outline]} disabled={profileBusy || teamLoading}
                  onPress={cancelProfileEdit}>
                  <Text style={[s.buttonText, { color: MAROON }]}>Cancel</Text>
                </TouchableOpacity>
              </> : <>
                <Text style={s.muted}>
                  #{profile?.jerseyNumber ?? '—'} • {profile?.position ?? 'Position not set'} • {profile?.classYear ?? 'Class year not set'}
                </Text>
                <Text style={s.muted}>
                  Height: {formatHeight(profile?.height)} • Weight: {profile?.weight ?? '—'} lbs
                </Text>
                <Text style={s.footnote}>
                  When you link a roster invitation, available roster information fills your missing profile fields once.
                  You can edit your personal information later without changing the coach's roster.
                </Text>
                {!profileLoaded && <Text style={s.muted}>Refresh your profile before editing.</Text>}
                <TouchableOpacity style={[s.button, (!profileLoaded || profileBusy || teamLoading) && { opacity: 0.5 }]}
                  disabled={!profileLoaded || profileBusy || teamLoading} onPress={beginProfileEdit}>
                  <Text style={s.buttonText}>Edit Profile</Text>
                </TouchableOpacity>
                <TouchableOpacity style={[s.button, s.outline, (profileBusy || teamLoading) && { opacity: 0.5 }]}
                  disabled={profileBusy || teamLoading} onPress={handleRefreshProfile}>
                  <Text style={[s.buttonText, { color: MAROON }]}>{profileBusy ? 'Refreshing...' : 'Refresh Profile'}</Text>
                </TouchableOpacity>
              </>}
            </Card>
          }
        </> : <>

          {page === 'Dashboard' && <>
            {selectedTeam ? <CoachDashboard key={selectedTeam.id} token={token}
              teamId={selectedTeam.id} revision={analyticsRevision} />
              : <Card title="Team Dashboard"><Text style={s.muted}>Create a team to see live statistics.</Text></Card>}
            <Card title="Quick Actions">
              <View style={{
                flexDirection: wide ? 'row' : 'column',
                flexWrap: 'wrap',
                gap: 12
              }}>

                <View style={{ flex: 1, minWidth: 150 }}>
                  <Btn
                    title="Review Approvals"
                    onPress={() => setPage('Approvals')}
                  />
                </View>

                <View style={{ flex: 1, minWidth: 150 }}>
                  <Btn
                    title="Manage Roster"
                    outline
                    onPress={() => setPage('Roster')}
                  />
                </View>

                <View style={{ flex: 1, minWidth: 150 }}>
                  <Btn
                    title="Team Analytics"
                    outline
                    onPress={() => setPage('Team Analytics')}
                  />
                </View>

              </View>
            </Card>
          </>}

          {page === 'Team' && <>
            {teamLoading &&
              <Card title="Team">
                <Text style={s.muted}>
                  Loading team information...
                </Text>
              </Card>
            }

            {!teamLoading && teams.length === 0 &&
              <Card title="Create Your Team">
                <Text style={s.muted}>
                  Create a team before inviting players.
                </Text>

                <Field
                  label="Team Name"
                  value={teamName}
                  onChange={setTeamName}
                />

                <Field
                  label="Sport"
                  value={teamSport}
                  onChange={setTeamSport}
                />

                <Btn
                  title="Create Team"
                  onPress={handleCreateTeam}
                />
              </Card>
            }

            {!teamLoading && teams.length > 0 && <>
              <Card title={selectedTeam?.name || 'Team Management'}>
                {teams.length > 1 && <>
                  <Text style={s.muted}>
                    Select a team
                  </Text>

                  <View style={s.pills}>
                    {teams.map(team =>
                      <TouchableOpacity
                        key={team.id}
                        style={[
                          s.pill,
                          selectedTeamId === team.id && s.pillActive
                        ]}
                        onPress={() =>
                          handleSelectTeam(team.id)
                        }
                      >
                        <Text
                          style={[
                            s.pillText,
                            selectedTeamId === team.id && { color: 'white' }
                          ]}
                        >
                          {team.name}
                        </Text>
                      </TouchableOpacity>
                    )}
                  </View>
                </>}

                <Text style={s.playerName}>
                  Invite Player
                </Text>

                <Text style={s.muted}>
                  The invitation is saved in the NextRep database for this email address.
                </Text>

                <Field
                  label="Player Email Address"
                  value={inviteEmail}
                  onChange={setInviteEmail}
                  keyboardType="email-address"
                />

                <Btn
                  title="Create Invitation"
                  onPress={handleInvitePlayer}
                />
              </Card>

              <Card title="Team Members">
                {teamMembers.length === 0
                  ? <Text style={s.muted}>
                      No members found yet.
                    </Text>
                  : teamMembers.map(member =>
                    <View key={member.id} style={s.activity}>
                      <View>
                        <Text style={s.bodyBold}>
                          {member.first_name} {member.last_name}
                        </Text>

                        <Text style={s.muted}>
                          {member.role === 'coach'
                            ? 'Coach'
                            : [
                              'Player',
                              member.position,
                              member.jersey_number
                                ? `#${member.jersey_number}`
                                : null
                            ].filter(Boolean).join(' • ')
                          }
                        </Text>

                        <Text style={s.muted}>
                          {member.email}
                        </Text>
                      </View>

                      <Text style={s.positive}>
                        Active
                      </Text>
                    </View>
                  )
                }
              </Card>
            </>}
          </>}

          {page === 'Roster' && roster}

          {page === 'Testing' && <>
            <Text style={s.muted}>
              Testing Day Mode • Enter a demo result
            </Text>
            {logForm}
          </>}

          
{page === 'Approvals' && <>

  {teams.length > 1 && (
    <Card title="Select Team">

      <View style={s.pills}>

        {teams.map(team => (

          <TouchableOpacity
            key={team.id}
            onPress={() =>
              handleSelectTeam(team.id)
            }
            style={[
              s.pill,
              team.id === selectedTeam?.id &&
                s.pillActive
            ]}
          >

            <Text
              style={[
                s.pillText,
                team.id === selectedTeam?.id &&
                  { color: 'white' }
              ]}
            >
              {team.name}
            </Text>

          </TouchableOpacity>

        ))}

      </View>

    </Card>
  )}

  {teamLoading ? (

    <Card title="Pending Approvals">
      <Text style={s.muted}>
        Loading team information...
      </Text>
    </Card>

  ) : selectedTeam ? (

    <CoachApprovals
      key={selectedTeam.id}
      token={token}
      teamId={selectedTeam.id}
      teamName={selectedTeam.name}
      onReviewed={() =>
        setAnalyticsRevision(
          current => current + 1
        )
      }
    />

  ) : (

    <Card title="Pending Approvals">

      <Text style={s.muted}>
        Create or select a team first.
      </Text>

      <Btn
        title="Go to Team Management"
        onPress={() => setPage('Team')}
      />

    </Card>

  )}

</>}


          {page === 'Team Analytics' && <>
            {selectedTeam ? <CoachDashboard key={selectedTeam.id} token={token}
              teamId={selectedTeam.id} revision={analyticsRevision} showPositions />
              : <Card title="Team Analytics"><Text style={s.muted}>Create or select a team first.</Text></Card>}
            {teams.length > 1 && <Card title="Select Team">
              <View style={s.pills}>{teams.map(team => <TouchableOpacity key={team.id}
                onPress={() => handleSelectTeam(team.id)} style={[s.pill, team.id === selectedTeam?.id && s.pillActive]}>
                <Text style={[s.pillText, team.id === selectedTeam?.id && { color: 'white' }]}>{team.name}</Text>
              </TouchableOpacity>)}</View>
            </Card>}
          </>}

          {page === 'Reports' &&
            <Card title="Reports">
              <Text style={s.muted}>
                Report export requires backend integration. Live statistics are available on Dashboard and Team Analytics.
              </Text>
            </Card>
          }

          {page === 'Announcements' &&
            <Card title="Team Announcements">
              {announcements.map((a, i) =>
                <Text key={i} style={s.activity}>{a}</Text>
              )}

              <Field
                label="Write an announcement"
                value={announcement}
                onChange={setAnnouncement}
              />

              <Btn
                title="Post Demo Announcement"
                onPress={() => {
                  if (announcement.trim()) {
                    setAnnouncements(a => [
                      announcement.trim(),
                      ...a
                    ]);
                    setAnnouncement('');
                  }
                }}
              />
            </Card>
          }

          {page === 'Settings' &&
            <Card title="Settings">
              <Text style={s.muted}>
                Demo settings. Account management will require a connected backend.
              </Text>
            </Card>
          }

        </>}

        <Text style={s.footer}>
          NextRep • Track. Improve. Compete.
        </Text>

      </ScrollView>
    </View>
  </SafeAreaView>;
}

const s = StyleSheet.create({
  rosterInvitationCard: { backgroundColor: 'white', borderWidth: 1, borderColor: '#e6e8ed', borderRadius: 12, padding: 16, gap: 10, marginBottom: 10 },
  rosterClaimBox: { backgroundColor: '#f8fafc', borderWidth: 1, borderColor: '#d5d9e1', borderRadius: 9, padding: 12, gap: 10 },
  invitationSuccessBox: { backgroundColor: '#f0fdf4', borderWidth: 1, borderColor: '#bbf7d0', borderRadius: 9, padding: 12 },
  invitationErrorBox: { backgroundColor: '#fef2f2', borderWidth: 1, borderColor: '#fecaca', borderRadius: 9, padding: 12 },
  app: { flex: 1, backgroundColor: '#f3f4f6' },
  shell: { flex: 1 },
  sidebar: { backgroundColor: '#181b21', padding: 16, gap: 8 },
  logo: { color: 'white', fontWeight: '900', fontSize: 32, fontStyle: 'italic', marginTop: 12, marginBottom: 2 },
  navItem: { paddingVertical: 13, paddingHorizontal: 15, borderRadius: 9 },
  navActive: { backgroundColor: MAROON },
  navText: { color: '#d1d5db', fontWeight: '600', fontSize: 14 },
  logout: { padding: 12 },
  content: { flex: 1 },
  contentInner: { padding: 22, gap: 18, maxWidth: 1350, width: '100%', alignSelf: 'center' },
  topbar: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10, gap: 12 },
  heading: { fontSize: 30, fontWeight: '900', color: '#181b21', letterSpacing: -0.6 },
  avatar: { backgroundColor: MAROON, color: 'white', borderRadius: 50, overflow: 'hidden', padding: 13, fontWeight: '800' },
  muted: { color: '#667085', fontSize: 13, lineHeight: 19 },
  card: { backgroundColor: 'white', borderRadius: 14, padding: 20, borderWidth: 1, borderColor: '#e2e5ea', gap: 12 },
  cardTitle: { fontSize: 19, fontWeight: '800', color: '#181b21', marginBottom: 4 },
  hello: { fontSize: 15, color: '#323740' },
  playerName: { fontSize: 26, fontWeight: '900', color: '#181b21', letterSpacing: -0.4 },
  positive: { color: '#2b9d4b', fontSize: 12, fontWeight: '700' },
  statGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 12 },
  stat: { flexGrow: 1, flexBasis: 155, backgroundColor: 'white', borderRadius: 13, padding: 18, borderColor: '#e2e5ea', borderWidth: 1, gap: 9 },
  statNumber: { fontSize: 30, fontWeight: '900', color: MAROON, letterSpacing: -0.5 },
  statUnit: { fontSize: 14, color: '#667085', fontWeight: '600' },
  columns: { gap: 12 },
  pills: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginVertical: 8 },
  pill: { paddingHorizontal: 13, paddingVertical: 10, borderRadius: 8, backgroundColor: '#f1f3f5' },
  pillActive: { backgroundColor: MAROON },
  pillText: { fontSize: 12, color: '#363a42', fontWeight: '600' },
  graph: { minHeight: 190, flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'space-around', paddingTop: 20, paddingBottom: 12, borderBottomWidth: 1, borderColor: '#e2e5ea', flexWrap: 'wrap', gap: 8 },
  graphCol: { alignItems: 'center', justifyContent: 'flex-end', gap: 5 },
  graphBar: { width: 25, backgroundColor: MAROON, borderTopLeftRadius: 5, borderTopRightRadius: 5 },
  graphLabel: { fontSize: 11, color: '#646b75' },
  emptyState: { minHeight: 130, justifyContent: 'center', alignItems: 'center', padding: 20 },
  goalRow: { marginBottom: 13, gap: 6 },
  space: { flexDirection: 'row', justifyContent: 'space-between' },
  bodyBold: { fontWeight: '700', color: '#252a31', fontSize: 13 },
  track: { height: 9, backgroundColor: '#f1e5e9', borderRadius: 9, overflow: 'hidden' },
  fill: { height: '100%', backgroundColor: MAROON, borderRadius: 9 },
  activity: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', borderBottomWidth: 1, borderBottomColor: '#edf0f3', paddingVertical: 14, gap: 12 },
  accent: { color: MAROON, fontSize: 22, fontWeight: '900' },
  button: { backgroundColor: MAROON, borderRadius: 9, padding: 14, alignItems: 'center', marginTop: 5, minHeight: 46, justifyContent: 'center' },
  buttonText: { color: 'white', fontSize: 14, fontWeight: '700' },
  smallButton: { backgroundColor: MAROON, borderRadius: 8, paddingVertical: 10, paddingHorizontal: 14 },
  smallButtonText: { color: 'white', fontSize: 12, fontWeight: '800' },
  outline: { backgroundColor: 'white', borderColor: MAROON, borderWidth: 1 },
  fieldLabel: { fontSize: 13, color: '#4c525c', marginBottom: 5, fontWeight: '600' },
  input: { borderWidth: 1, borderColor: '#d9dde4', backgroundColor: '#fafbfc', borderRadius: 9, padding: 13, fontSize: 15, color: '#181b21' },
  footnote: { fontSize: 12, color: '#818895', marginTop: 10 },
  footer: { textAlign: 'center', color: '#8c929c', fontSize: 11, marginTop: 20, marginBottom: 15 },
  coachStats: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  coachStat: { flexGrow: 1, flexBasis: 145, backgroundColor: 'white', padding: 20, borderWidth: 1, borderColor: '#e7e9ee', borderRadius: 10, alignItems: 'center', gap: 8 },
  tableRow: { flexDirection: 'row', borderBottomWidth: 1, borderColor: '#eceef2', paddingVertical: 12 },
  tableHeader: { backgroundColor: '#f5f6f8' },
  tableCell: { width: 85, fontSize: 12, color: '#252a31' },
  loginRoot: { flex: 1, backgroundColor: '#f3f4f6' },
  loginWrap: { flexGrow: 1 },
  loginBrand: { backgroundColor: '#181b21', padding: 35, justifyContent: 'center', minHeight: 300 },
  logoBig: { color: 'white', fontSize: 57, fontWeight: '900', fontStyle: 'italic' },
  tagline: { color: '#d3d5d9', letterSpacing: 3, fontWeight: '700', marginTop: 14 },
  motto: { color: 'white', fontSize: 29, fontWeight: '900', fontStyle: 'italic', marginTop: 45, maxWidth: 340 },
  brandFoot: { color: '#d5d5d7', letterSpacing: 2, marginTop: 35 },
  loginPanel: { padding: 35, justifyContent: 'center', maxWidth: 650, alignSelf: 'center' },
  loginTitle: { fontSize: 33, fontWeight: '900', color: '#15171c', marginBottom: 10 },
  roleRow: { flexDirection: 'row', borderWidth: 1, borderColor: '#e2e4e9', borderRadius: 12, overflow: 'hidden', marginBottom: 25 },
  roleButton: { flex: 1, alignItems: 'center', padding: 15 },
  roleSelected: { backgroundColor: MAROON },
  authSwitch: { color: MAROON, fontSize: 14, fontWeight: '700', textAlign: 'center', marginTop: 18 },

  welcomeScreen: {
    flex: 1,
    backgroundColor: '#202126'
  },

  welcomePress: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center'
  },

  welcomeCenter: {
    alignItems: 'center'
  },

  welcomeLogo: {
    color: 'white',
    fontSize: 70,
    fontWeight: '900',
    fontStyle: 'italic'
  },

  welcomeRep: {
    color: '#e24d70'
  },

  welcomeTagline: {
    color: '#d3d5d9',
    letterSpacing: 4,
    fontWeight: '700',
    marginTop: 18,
    fontSize: 13
  },

  welcomeTap: {
    position: 'absolute',
    bottom: 45,
    color: '#8f949c',
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 2
  },
});
