import React, {
    useEffect,
    useState
} from 'react';

import {
    Platform,
    ScrollView,
    StyleSheet,
    Text,
    TextInput,
    TouchableOpacity,
    View
} from 'react-native';

import {
    getRoster,
    previewRoster,
    saveRoster,
    RosterEntry,
    RosterPlayer,
    ImportSource
} from '../services/rosterApi';


// ------------------------------------
// Component properties
// ------------------------------------

type Props = {
    token: string;

    teams: {
        id: number;
        name: string;
    }[];

    selectedTeamId: number | null;

    onSelectTeam: (id: number) => void;

    onCreateTeam: () => void;
};

const MAROON = '#961b3b';


// ------------------------------------
// Reusable button
// ------------------------------------

function Button({
    title,
    onPress,
    disabled = false
}: {
    title: string;
    onPress: () => void;
    disabled?: boolean;
}) {
    return (
        <TouchableOpacity
            disabled={disabled}
            onPress={onPress}
            style={[
                s.button,
                disabled && {
                    opacity: 0.5
                }
            ]}
        >
            <Text style={s.buttonText}>
                {title}
            </Text>
        </TouchableOpacity>
    );
}


// ------------------------------------
// Display height as feet and inches
// ------------------------------------

function heightLabel(
    value: RosterPlayer['height']
) {
    if (value == null) {
        return '—';
    }

    const number = Number(value);

    if (!Number.isFinite(number)) {
        return '—';
    }

    const feet =
        Math.floor(number / 12);

    const inches =
        Number((number % 12).toFixed(1));

    return `${feet}'${inches}"`;
}


// ------------------------------------
// Roster table component
// ------------------------------------

function PlayerTable({
    players
}: {
    players: RosterPlayer[];
}) {

    const headers = [
        '#',
        'Name',
        'Position',
        'Height',
        'Weight',
        'Year',
        'Hometown',
        'High School'
    ];

    const widths = [
        45,
        165,
        90,
        80,
        80,
        100,
        165,
        185
    ];

    return (
        <ScrollView horizontal>

            <View style={{ minWidth: 910 }}>

                <View
                    style={[
                        s.row,
                        {
                            backgroundColor: '#f5f6f8'
                        }
                    ]}
                >

                    {headers.map((header, index) => (

                        <Text
                            key={header}
                            style={[
                                s.cell,
                                {
                                    width: widths[index],
                                    fontWeight: '700'
                                }
                            ]}
                        >
                            {header}
                        </Text>

                    ))}

                </View>

                {players.map((player, index) => (

                    <View
                        key={index}
                        style={s.row}
                    >

                        {[
                            player.jersey_number,

                            `${player.first_name} ${player.last_name}`,

                            player.position,

                            heightLabel(
                                player.height
                            ),

                            player.weight == null
                                ? null
                                : `${player.weight} lbs`,

                            player.class_year,

                            player.hometown,

                            player.high_school

                        ].map((value, column) => (

                            <Text
                                key={column}
                                style={[
                                    s.cell,
                                    {
                                        width: widths[column]
                                    }
                                ]}
                            >
                                {value ?? '—'}
                            </Text>

                        ))}

                    </View>

                ))}

            </View>

        </ScrollView>
    );
}


// ------------------------------------
// Individual team's roster
// ------------------------------------

function TeamRoster({
    token,
    teamId
}: {
    token: string;
    teamId: number;
}) {

    const [roster, setRoster] =
        useState<RosterEntry[]>([]);

    const [preview, setPreview] =
        useState<RosterPlayer[]>([]);

    const [url, setUrl] =
        useState('');

    const [csv, setCsv] =
        useState('');

    const [search, setSearch] =
        useState('');

    const [busy, setBusy] =
        useState(false);

    const [message, setMessage] =
        useState('');

    const [error, setError] =
        useState('');


// ------------------------------------
// Load saved roster from PostgreSQL
// ------------------------------------

    useEffect(() => {
        let active = true;

        setBusy(true);

        getRoster(token, teamId)

            .then(rows => {
                if (active) {
                    setRoster(rows);
                }
            })

            .catch(error => {
                if (active) {
                    setError(
                        String(error.message || error)
                    );
                }
            })

            .finally(() => {
                if (active) {
                    setBusy(false);
                }
            });

        return () => {
            active = false;
        };

    }, [token, teamId]);


// ------------------------------------
// Preview imported players
// ------------------------------------

    async function runPreview(
        source: ImportSource
    ) {
        setBusy(true);
        setError('');
        setMessage('');
        setPreview([]);

        try {
            const players =
                await previewRoster(
                    token,
                    teamId,
                    source
                );

            setPreview(players);

        } catch (error) {
            setError(
                error instanceof Error
                    ? error.message
                    : 'Preview failed'
            );

        } finally {
            setBusy(false);
        }
    }


// ------------------------------------
// Confirm and save the import
// ------------------------------------

    async function confirmImport() {
        if (
            !preview.length ||
            busy
        ) {
            return;
        }

        setBusy(true);
        setError('');
        setMessage('');

        try {
            const result =
                await saveRoster(
                    token,
                    teamId,
                    preview
                );

            setPreview([]);

            setMessage(
                `Imported ${result.imported} players. ` +
                `Skipped ${result.skipped} matching name/jersey candidates.` +
                (
                    result.skippedNames.length
                        ? ' Skipped: ' +
                          result.skippedNames.join(', ')
                        : ''
                )
            );

            const updatedRoster =
                await getRoster(
                    token,
                    teamId
                );

            setRoster(updatedRoster);

        } catch (error) {
            setError(
                error instanceof Error
                    ? error.message
                    : 'Import failed'
            );

        } finally {
            setBusy(false);
        }
    }


// ------------------------------------
// CSV file picker for the web app
// ------------------------------------

    function chooseFile() {
        if (
            Platform.OS !== 'web' ||
            typeof document === 'undefined'
        ) {
            return;
        }

        const input =
            document.createElement('input');

        input.type = 'file';

        input.accept =
            '.csv,text/csv';

        input.onchange = async () => {
            const file =
                input.files?.[0];

            if (!file) {
                return;
            }

            if (file.size > 100000) {
                setError(
                    'Choose a CSV file under 100 KB'
                );

                return;
            }

            try {
                const text =
                    await file.text();

                setCsv(text);
                setPreview([]);
                setError('');

                setMessage(
                    `Loaded ${file.name}. Select Preview CSV.`
                );

            } catch {
                setError(
                    'Could not read CSV file'
                );
            }
        };

        input.click();
    }


// ------------------------------------
// Search and filter saved players
// ------------------------------------

    const filtered = roster.filter(player =>
        `
        ${player.first_name}
        ${player.last_name}
        ${player.position ?? ''}
        ${player.jersey_number ?? ''}
        `
        .toLowerCase()
        .includes(search.toLowerCase())
    );


// ------------------------------------
// Roster interface
// ------------------------------------

    return (

        <View style={{ gap: 14 }}>

            <View style={s.card}>

                <Text style={s.title}>
                    Import Team Roster
                </Text>

                <Text style={s.muted}>
                    Paste a public athletics roster URL
                    or upload a CSV. Review the preview
                    before saving. Missing fields stay blank.
                </Text>


                {/* Website URL */}

                <TextInput
                    style={s.input}
                    autoCapitalize="none"
                    autoCorrect={false}
                    placeholder="https://muhlenbergsports.com/sports/football/roster"
                    value={url}
                    editable={!busy}

                    onChangeText={value => {
                        setUrl(value);
                        setPreview([]);
                    }}
                />

                <Button
                    title="Preview Website"
                    disabled={
                        busy || !url.trim()
                    }

                    onPress={() =>
                        runPreview({
                            source: 'url',
                            url: url.trim()
                        })
                    }
                />


                {/* Upload CSV */}

                {Platform.OS === 'web' && (

                    <Button
                        title="Choose CSV File"
                        onPress={chooseFile}
                        disabled={busy}
                    />

                )}

                <Text style={s.muted}>
                    Or paste CSV text
                    (header row required).
                </Text>

                <TextInput
                    style={[
                        s.input,
                        {
                            minHeight: 110
                        }
                    ]}

                    multiline
                    value={csv}
                    editable={!busy}

                    placeholder="first_name,last_name,jersey_number,position,height,weight,class_year,hometown,high_school"

                    onChangeText={value => {
                        setCsv(value);
                        setPreview([]);
                    }}
                />

                <Button
                    title="Preview CSV"

                    disabled={
                        busy || !csv.trim()
                    }

                    onPress={() =>
                        runPreview({
                            source: 'csv',
                            csv
                        })
                    }
                />


                {/* Status messages */}

                {busy && (

                    <Text style={s.muted}>
                        Working...
                    </Text>

                )}

                {!!error && (

                    <Text style={{
                        color: '#b91c1c'
                    }}>
                        {error}
                    </Text>

                )}

                {!!message && (

                    <Text style={{
                        color: '#166534'
                    }}>
                        {message}
                    </Text>

                )}

            </View>


            {/* Roster preview */}

            {preview.length > 0 && (

                <View style={s.card}>

                    <Text style={s.title}>
                        Preview: {preview.length} players
                    </Text>

                    <Text style={s.muted}>
                        Verify the player names and information.
                        Existing matches are skipped, not
                        overwritten. This does not create
                        player login accounts.
                    </Text>

                    <PlayerTable
                        players={preview}
                    />

                    <Button
                        title={
                            `Save ${preview.length} players to roster`
                        }

                        disabled={busy}
                        onPress={confirmImport}
                    />

                    <Button
                        title="Cancel Preview"
                        disabled={busy}

                        onPress={() =>
                            setPreview([])
                        }
                    />

                </View>

            )}


            {/* Saved roster */}

            <View style={s.card}>

                <Text style={s.title}>
                    Saved Roster ({roster.length})
                </Text>

                <TextInput
                    style={s.input}
                    placeholder="Search name, position or jersey"
                    value={search}
                    onChangeText={setSearch}
                />

                {filtered.length > 0 ? (

                    <PlayerTable
                        players={filtered}
                    />

                ) : (

                    <Text style={s.muted}>
                        {
                            roster.length
                                ? 'No matching players.'
                                : 'No imported players yet.'
                        }
                    </Text>

                )}

                <Text style={s.muted}>
                    Imported roster entries are separate
                    from registered team members.
                    Player account linking is a later feature.
                </Text>

            </View>

        </View>
    );
}


// ------------------------------------
// Main coach roster component
// ------------------------------------

export default function CoachRoster({
    token,
    teams,
    selectedTeamId,
    onSelectTeam,
    onCreateTeam
}: Props) {

    const team =
        teams.find(
            team => team.id === selectedTeamId
        ) ?? teams[0];

    if (!team) {
        return (

            <View style={s.card}>

                <Text style={s.title}>
                    Create a team first
                </Text>

                <Button
                    title="Go to Team"
                    onPress={onCreateTeam}
                />

            </View>
        );
    }

    return (

        <View style={{ gap: 14 }}>

            <View style={s.card}>

                <Text style={s.title}>
                    Team: {team.name}
                </Text>

                {teams.length > 1 && (

                    <View style={{
                        flexDirection: 'row',
                        flexWrap: 'wrap',
                        gap: 6
                    }}>

                        {teams.map(item => (

                            <Button
                                key={item.id}
                                title={item.name}

                                disabled={
                                    item.id === team.id
                                }

                                onPress={() =>
                                    onSelectTeam(item.id)
                                }
                            />

                        ))}

                    </View>

                )}

            </View>

            <TeamRoster
                key={team.id}
                token={token}
                teamId={team.id}
            />

        </View>
    );
}


// ------------------------------------
// Styling
// ------------------------------------

const s = StyleSheet.create({

    card: {
        backgroundColor: 'white',
        borderRadius: 12,
        borderWidth: 1,
        borderColor: '#e6e8ed',
        padding: 20,
        gap: 10
    },

    title: {
        fontSize: 18,
        fontWeight: '800',
        color: '#20242b'
    },

    muted: {
        fontSize: 13,
        color: '#6b7280'
    },

    input: {
        borderWidth: 1,
        borderColor: '#d5d9e1',
        borderRadius: 9,
        padding: 12,
        color: '#1c2027',
        backgroundColor: 'white'
    },

    button: {
        backgroundColor: MAROON,
        borderRadius: 9,
        padding: 12,
        alignItems: 'center'
    },

    buttonText: {
        fontWeight: '700',
        color: 'white'
    },

    row: {
        flexDirection: 'row',
        borderBottomWidth: 1,
        borderColor: '#eceef2',
        paddingVertical: 10
    },

    cell: {
        fontSize: 12,
        paddingHorizontal: 5,
        color: '#252a31'
    }

});