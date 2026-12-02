import React, { useEffect, useState } from 'react';
import {
    Platform, ScrollView, StyleSheet, Text, TextInput,
    TouchableOpacity, View
} from 'react-native';
import { inviteToTeam } from '../services/api';
import { CoachAthleteProfile } from './CoachAnalytics';
import { getRoster, previewRoster, saveRoster } from '../services/rosterApi';
import type { RosterEntry, RosterPlayer, ImportSource } from '../services/rosterApi';

type Props = {
    token: string;
    teams: { id: number; name: string }[];
    selectedTeamId: number | null;
    onSelectTeam: (id: number) => void;
    onCreateTeam: () => void;
    onRosterChange?: () => void;
};

const MAROON = '#961b3b';

// Reusable button and height formatting
function Button({ title, onPress, disabled = false }: {
    title: string;
    onPress: () => void;
    disabled?: boolean;
}) {
    return (
        <TouchableOpacity disabled={disabled} onPress={onPress}
            style={[s.button, disabled && { opacity: 0.5 }]}>
            <Text style={s.buttonText}>{title}</Text>
        </TouchableOpacity>
    );
}

function heightLabel(value: RosterPlayer['height']) {
    if (value == null) return '—';
    const number = Number(value);
    if (!Number.isFinite(number)) return '—';
    const feet = Math.floor(number / 12);
    const inches = Number((number % 12).toFixed(1));
    return `${feet}'${inches}"`;
}

// Preview and saved roster share the same table.
function PlayerTable({ players, onInvite, onViewPlayer, inviteDisabled = false }: {
    players: (RosterPlayer | RosterEntry)[];
    onInvite?: (player: RosterEntry) => void;
    onViewPlayer?: (player: RosterEntry) => void;
    inviteDisabled?: boolean;
}) {
    const headers = ['#', 'Name', 'Position', 'Height', 'Weight',
        'Year', 'Hometown', 'High School'];
    const widths = [45, 165, 90, 80, 80, 100, 165, 185];

    if (onInvite) {
        headers.push('Account Status', 'Actions');
        widths.push(140, 130);
    }

    return (
        <ScrollView horizontal>
            <View style={{ minWidth: onInvite ? 1180 : 910 }}>
                <View style={[s.row, { backgroundColor: '#f5f6f8' }]}>
                    {headers.map((header, i) => (
                        <Text key={header} style={[s.cell, {
                            width: widths[i], fontWeight: '700'
                        }]}>{header}</Text>
                    ))}
                </View>
                {players.map((player, index) => (
                    <View key={'id' in player ? player.id : index} style={s.row}>
                        {[
                            player.jersey_number,
                            `${player.first_name} ${player.last_name}`,
                            player.position,
                            heightLabel(player.height),
                            player.weight == null ? null : `${player.weight} lbs`,
                            player.class_year,
                            player.hometown,
                            player.high_school
                        ].map((value, i) => (
                            <Text key={i} style={[s.cell, { width: widths[i] }]}>
                                {value ?? '—'}
                            </Text>
                        ))}
                        {onInvite && 'id' in player && (
                            <>
                                <Text style={[s.cell, {
                                    width: 140, fontWeight: '700',
                                    color: player.user_id !== null ? '#166534' : '#6b7280'
                                }]}>
                                    {player.user_id !== null ? 'Linked' : 'Not linked'}
                                </Text>
                                <View style={{ width: 130, paddingHorizontal: 5 }}>
                                    {player.user_id === null ? (
                                        <Button title="Invite Player" disabled={inviteDisabled}
                                            onPress={() => onInvite(player)} />
                                    ) : (
                                        <Button title="View Player" disabled={inviteDisabled || !onViewPlayer}
                                            onPress={() => onViewPlayer?.(player)} />
                                    )}
                                </View>
                            </>
                        )}
                    </View>
                ))}
            </View>
        </ScrollView>
    );
}

// Individual team's roster
function TeamRoster({ token, teamId, onRosterChange }: { token: string; teamId: number; onRosterChange?: () => void }) {
    const [viewingAthleteId, setViewingAthleteId] = useState<number | null>(null);
    const [roster, setRoster] = useState<RosterEntry[]>([]);
    const [preview, setPreview] = useState<RosterPlayer[]>([]);
    const [url, setUrl] = useState('');
    const [csv, setCsv] = useState('');
    const [search, setSearch] = useState('');
    const [busy, setBusy] = useState(false);
    const [message, setMessage] = useState('');
    const [error, setError] = useState('');

    // Invitation form state
    const [selectedAthlete, setSelectedAthlete] = useState<RosterEntry | null>(null);
    const [inviteEmail, setInviteEmail] = useState('');
    const [invitationCode, setInvitationCode] = useState('');
    const [inviteError, setInviteError] = useState('');
    const [inviteBusy, setInviteBusy] = useState(false);
    const working = busy || inviteBusy;

    // Load the saved roster on mount or team change.
    useEffect(() => {
        let active = true;
        setBusy(true);
        setError('');
        getRoster(token, teamId)
            .then(rows => { if (active) setRoster(rows); })
            .catch(error => {
                if (active) setError(error instanceof Error ? error.message : String(error));
            })
            .finally(() => { if (active) setBusy(false); });
        return () => { active = false; };
    }, [token, teamId]);

    async function runPreview(source: ImportSource) {
        if (working) return;
        setBusy(true);
        setError('');
        setMessage('');
        setPreview([]);
        try {
            setPreview(await previewRoster(token, teamId, source));
        } catch (error) {
            setError(error instanceof Error ? error.message : 'Preview failed');
        } finally {
            setBusy(false);
        }
    }

    async function confirmImport() {
        if (!preview.length || working) return;
        setBusy(true);
        setError('');
        setMessage('');
        try {
            const result = await saveRoster(token, teamId, preview);
            setPreview([]);
            setMessage(`Imported ${result.imported} players. ` +
                `Skipped ${result.skipped} matching name/jersey candidates.` +
                (result.skippedNames.length ? ' Skipped: ' + result.skippedNames.join(', ') : ''));
            setRoster(await getRoster(token, teamId));
            onRosterChange?.();
        } catch (error) {
            setError(error instanceof Error ? error.message : 'Import failed');
        } finally {
            setBusy(false);
        }
    }

    // Web CSV file picker; native users can paste CSV text.
    function chooseFile() {
        if (working || Platform.OS !== 'web' || typeof document === 'undefined') return;
        const input = document.createElement('input');
        input.type = 'file';
        input.accept = '.csv,text/csv';
        input.onchange = async () => {
            const file = input.files?.[0];
            if (!file) return;
            if (file.size > 100000) {
                setError('Choose a CSV file under 100 KB');
                return;
            }
            try {
                setCsv(await file.text());
                setPreview([]);
                setError('');
                setMessage(`Loaded ${file.name}. Select Preview CSV.`);
            } catch {
                setError('Could not read CSV file');
            }
        };
        input.click();
    }

    function openInvitation(player: RosterEntry) {
        if (player.user_id !== null || working || invitationCode) return;
        setSelectedAthlete(player);
        setInviteEmail('');
        setInvitationCode('');
        setInviteError('');
    }

    function closeInvitation() {
        if (inviteBusy) return;
        setSelectedAthlete(null);
        setInviteEmail('');
        setInvitationCode('');
        setInviteError('');
    }

    async function createRosterInvitation() {
        if (!selectedAthlete || working || invitationCode) return;
        const cleanEmail = inviteEmail.trim().toLowerCase();
        if (cleanEmail.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
            setInviteError('Enter a valid player email address.');
            return;
        }
        setInviteBusy(true);
        setInviteError('');
        try {
            const invitation = await inviteToTeam(token, teamId, cleanEmail, selectedAthlete.id);
            if (typeof invitation?.claimToken !== 'string' ||
                !/^[a-f0-9]{64}$/.test(invitation.claimToken) ||
                invitation.rosterEntryId !== selectedAthlete.id) {
                throw new Error('The backend did not return a valid roster invitation code. Check the backend version.');
            }
            setInviteEmail(cleanEmail);
            setInvitationCode(invitation.claimToken);
        } catch (error) {
            setInviteError(error instanceof Error ? error.message : 'Could not create invitation');
        } finally {
            setInviteBusy(false);
        }
    }

    async function refreshRoster() {
        if (working) return;
        setBusy(true);
        setError('');
        try {
            setRoster(await getRoster(token, teamId));
            onRosterChange?.();
        } catch (error) {
            setError(error instanceof Error ? error.message : 'Could not refresh roster');
        } finally {
            setBusy(false);
        }
    }

    const filtered = roster.filter(player =>
        `${player.first_name} ${player.last_name} ${player.position ?? ''} ${player.jersey_number ?? ''}`
            .toLowerCase().includes(search.trim().toLowerCase())
    );
    const linkedCount = roster.filter(player => player.user_id !== null).length;

    if (viewingAthleteId !== null) {
        return <CoachAthleteProfile key={viewingAthleteId} token={token} teamId={teamId}
            rosterEntryId={viewingAthleteId} onClose={() => setViewingAthleteId(null)} />;
    }

    return (
        <View style={{ gap: 14 }}>
            {/* Roster import form */}
            <View style={s.card}>
                <Text style={s.title}>Import Team Roster</Text>
                <Text style={s.muted}>
                    Paste a public athletics roster URL or upload a CSV.
                    Review the preview before saving. Missing fields stay blank.
                </Text>
                <TextInput style={s.input} autoCapitalize="none" autoCorrect={false}
                    placeholder="https://muhlenbergsports.com/sports/football/roster"
                    value={url} editable={!working}
                    onChangeText={value => { setUrl(value); setPreview([]); }} />
                <Button title="Preview Website" disabled={working || !url.trim()}
                    onPress={() => runPreview({ source: 'url', url: url.trim() })} />
                {Platform.OS === 'web' && (
                    <Button title="Choose CSV File" onPress={chooseFile} disabled={working} />
                )}
                <Text style={s.muted}>Or paste CSV text (header row required).</Text>
                <TextInput style={[s.input, { minHeight: 110 }]} multiline
                    value={csv} editable={!working}
                    placeholder="first_name,last_name,jersey_number,position,height,weight,class_year,hometown,high_school"
                    onChangeText={value => { setCsv(value); setPreview([]); }} />
                <Button title="Preview CSV" disabled={working || !csv.trim()}
                    onPress={() => runPreview({ source: 'csv', csv })} />
                {busy && <Text style={s.muted}>Working...</Text>}
                {!!error && <Text style={s.error}>{error}</Text>}
                {!!message && <Text style={s.success}>{message}</Text>}
            </View>

            {/* Preview only: no account actions until saved */}
            {preview.length > 0 && (
                <View style={s.card}>
                    <Text style={s.title}>Preview: {preview.length} players</Text>
                    <Text style={s.muted}>
                        Verify the player names and information. Existing matches are skipped,
                        not overwritten. This does not create player login accounts.
                    </Text>
                    <PlayerTable players={preview} />
                    <Button title={`Save ${preview.length} players to roster`}
                        disabled={working} onPress={confirmImport} />
                    <Button title="Cancel Preview" disabled={working}
                        onPress={() => setPreview([])} />
                </View>
            )}

            {/* Saved roster and account linking */}
            <View style={s.card}>
                <Text style={s.title}>Saved Roster ({roster.length})</Text>
                <Text style={s.success}>{linkedCount} of {roster.length} athletes connected</Text>
                <Button title="Refresh Roster" onPress={refreshRoster} disabled={working} />
                {!!error && <Text style={s.error}>{error}</Text>}

                {selectedAthlete && (
                    <View style={s.invitationCard}>
                        <Text style={s.title}>Invite Player</Text>
                        <Text style={{ fontSize: 17, fontWeight: '700' }}>
                            {selectedAthlete.first_name} {selectedAthlete.last_name}
                        </Text>
                        <Text style={s.muted}>
                            #{selectedAthlete.jersey_number ?? '—'} • {selectedAthlete.position ?? 'Position not set'}
                        </Text>
                        {!invitationCode ? (
                            <>
                                <Text style={s.muted}>
                                    Enter the athlete's independently known email address.
                                </Text>
                                <TextInput style={s.input} placeholder="player@example.com"
                                    keyboardType="email-address" autoCapitalize="none"
                                    autoCorrect={false} value={inviteEmail} maxLength={254}
                                    editable={!working} onChangeText={setInviteEmail} />
                                <Button title={inviteBusy ? 'Generating invitation...' : 'Generate Invitation'}
                                    disabled={working || !inviteEmail.trim()}
                                    onPress={createRosterInvitation} />
                            </>
                        ) : (
                            <View style={s.codeBox}>
                                <Text style={s.success}>Invitation created successfully</Text>
                                <Text style={s.muted}>Privately send this code to:</Text>
                                <Text style={{ fontWeight: '700' }}>{inviteEmail}</Text>
                                <Text selectable style={s.claimCode}>{invitationCode}</Text>
                                <Text style={s.muted}>
                                    Select and copy the code. Send it privately to the intended athlete.
                                </Text>
                                <Text style={s.warning}>
                                    Copy the code before closing, changing teams or leaving this page.
                                    It cannot be retrieved later. It expires in seven days.
                                </Text>
                            </View>
                        )}
                        {!!inviteError && <Text style={s.error}>{inviteError}</Text>}
                        <Button title={invitationCode ? 'Done — I Have Saved the Code' : 'Cancel'}
                            disabled={inviteBusy} onPress={closeInvitation} />
                    </View>
                )}

                <TextInput style={s.input} placeholder="Search name, position or jersey"
                    value={search} onChangeText={setSearch} />
                {filtered.length > 0 ? (
                    <PlayerTable players={filtered} onInvite={openInvitation}
                        onViewPlayer={player => setViewingAthleteId(player.id)}
                        inviteDisabled={working || !!invitationCode} />
                ) : (
                    <Text style={s.muted}>
                        {roster.length ? 'No matching players.' : 'No imported players yet.'}
                    </Text>
                )}
                <Text style={s.muted}>
                    Invite an unlinked athlete to connect their imported roster entry to their
                    registered NextRep account. Refresh after the player accepts.
                </Text>
            </View>
        </View>
    );
}

// Main coach roster component
export default function CoachRoster({ token, teams, selectedTeamId,
    onSelectTeam, onCreateTeam, onRosterChange }: Props) {
    const team = teams.find(item => item.id === selectedTeamId) ?? teams[0];
    if (!team) {
        return (
            <View style={s.card}>
                <Text style={s.title}>Create a team first</Text>
                <Button title="Go to Team" onPress={onCreateTeam} />
            </View>
        );
    }
    return (
        <View style={{ gap: 14 }}>
            <View style={s.card}>
                <Text style={s.title}>Team: {team.name}</Text>
                {teams.length > 1 && (
                    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
                        {teams.map(item => (
                            <Button key={item.id} title={item.name}
                                disabled={item.id === team.id}
                                onPress={() => onSelectTeam(item.id)} />
                        ))}
                    </View>
                )}
            </View>
            <TeamRoster key={team.id} token={token} teamId={team.id} onRosterChange={onRosterChange} />
        </View>
    );
}

const s = StyleSheet.create({
    card: {
        backgroundColor: 'white', borderRadius: 12, borderWidth: 1,
        borderColor: '#e6e8ed', padding: 20, gap: 10
    },
    title: { fontSize: 18, fontWeight: '800', color: '#20242b' },
    muted: { fontSize: 13, color: '#6b7280' },
    input: {
        borderWidth: 1, borderColor: '#d5d9e1', borderRadius: 9,
        padding: 12, color: '#1c2027', backgroundColor: 'white'
    },
    button: {
        backgroundColor: MAROON, borderRadius: 9, padding: 12, alignItems: 'center'
    },
    buttonText: { fontWeight: '700', color: 'white' },
    row: {
        flexDirection: 'row', alignItems: 'center', borderBottomWidth: 1,
        borderColor: '#eceef2', paddingVertical: 10
    },
    cell: { fontSize: 12, paddingHorizontal: 5, color: '#252a31' },
    invitationCard: {
        backgroundColor: '#f8fafc', borderWidth: 1, borderColor: '#d5d9e1',
        borderRadius: 12, padding: 16, gap: 12
    },
    codeBox: {
        backgroundColor: '#f0fdf4', borderWidth: 1, borderColor: '#bbf7d0',
        borderRadius: 9, padding: 12, gap: 10
    },
    claimCode: {
        color: '#20242b', backgroundColor: '#ffffff', padding: 12,
        borderRadius: 6, fontSize: 15, fontWeight: '700', fontFamily: 'monospace'
    },
    success: { color: '#166534', fontWeight: '700' },
    error: { color: '#b91c1c' },
    warning: { color: '#b45309', fontWeight: '600' }
});
