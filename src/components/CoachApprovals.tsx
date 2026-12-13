
import React, {
  useEffect,
  useRef,
  useState
} from 'react';

import {
  View,
  Text,
  TouchableOpacity,
  StyleSheet,
  ActivityIndicator,
  Alert,
  Platform
} from 'react-native';

import {
  getPendingApprovals,
  reviewPerformanceResult
} from '../services/approvalApi';

import type {
  PendingResult,
  ReviewStatus
} from '../services/approvalApi';

const MAROON = '#862632';

type Props = {
  token: string;
  teamId: number;
  teamName: string;
  onReviewed?: () => void;
};

function formatDate(date: string | null) {
  if (!date) {
    return 'Date unavailable';
  }

  const parsed = new Date(date);

  if (Number.isNaN(parsed.getTime())) {
    return 'Date unavailable';
  }

  return parsed.toLocaleDateString();
}

export default function CoachApprovals({
  token,
  teamId,
  teamName,
  onReviewed
}: Props) {

  const [results, setResults] =
    useState<PendingResult[]>([]);

  const [loading, setLoading] =
    useState(true);

  const [workingId, setWorkingId] =
    useState<number | null>(null);

  const [error, setError] =
    useState('');

  const [message, setMessage] =
    useState('');

  const [refresh, setRefresh] =
    useState(0);

  const requestBusy = useRef(false);
  const mounted = useRef(false);

  useEffect(() => {
    mounted.current = true;

    return () => {
      mounted.current = false;
    };
  }, []);

  // Load real pending results from PostgreSQL
  // through the backend API.
  useEffect(() => {
    const controller = new AbortController();
    let active = true;

    async function loadResults() {
      setLoading(true);
      setError('');

      try {
        const pending =
          await getPendingApprovals(
            token,
            teamId,
            controller.signal
          );

        if (active) {
          setResults(pending);
        }

      } catch (err) {
        if (active) {
          setResults([]);

          setError(
            err instanceof Error
              ? err.message
              : 'Could not load pending results'
          );
        }

      } finally {
        if (active) {
          setLoading(false);
        }
      }
    }

    loadResults();

    return () => {
      active = false;
      controller.abort();
    };

  }, [token, teamId, refresh]);

  // Save the coach's decision to the backend.
  async function handleReview(
    result: PendingResult,
    status: ReviewStatus
  ) {
    if (
      requestBusy.current ||
      !mounted.current
    ) {
      return;
    }

    requestBusy.current = true;
    setWorkingId(result.id);
    setError('');
    setMessage('');

    try {
      await reviewPerformanceResult(
        token,
        teamId,
        result.id,
        status
      );

      if (!mounted.current) {
        return;
      }

      // Only remove the result after the
      // backend confirms the database update.
      setResults(current =>
        current.filter(
          item => item.id !== result.id
        )
      );

      setMessage(
        `${result.firstName} ${result.lastName}'s ` +
        `${result.metric} result was ${status}.`
      );

      // Notify the main application so that
      // coach analytics can refresh.
      onReviewed?.();

    } catch (err) {
      if (mounted.current) {
        setError(
          err instanceof Error
            ? err.message
            : 'Could not review result'
        );
      }

    } finally {
      requestBusy.current = false;

      if (mounted.current) {
        setWorkingId(null);
      }
    }
  }

  // Confirm decisions before saving them.
  // Supports both web and mobile.
  function confirmReview(
    result: PendingResult,
    status: ReviewStatus
  ) {
    if (
      requestBusy.current ||
      loading
    ) {
      return;
    }

    const action =
      status === 'approved'
        ? 'Approve'
        : 'Reject';

    const description =
      `${action} ${result.firstName} ` +
      `${result.lastName}'s ${result.metric} ` +
      `result of ${result.value} ${result.unit}?`;

    if (Platform.OS === 'web') {
      if (window.confirm(description)) {
        void handleReview(result, status);
      }

      return;
    }

    Alert.alert(
      `${action} Result`,
      description,
      [
        {
          text: 'Cancel',
          style: 'cancel'
        },
        {
          text: action,
          style:
            status === 'rejected'
              ? 'destructive'
              : 'default',
          onPress: () => {
            void handleReview(result, status);
          }
        }
      ]
    );
  }

  const busy = workingId !== null;

  return (
    <View style={styles.container}>

      {/* Page heading */}
      <View style={styles.card}>

        <Text style={styles.title}>
          Pending Approvals
        </Text>

        <Text style={styles.muted}>
          {teamName}
        </Text>

        {!loading && !error && (
          <>
            <Text style={styles.count}>
              {results.length}
            </Text>

            <Text style={styles.muted}>
              {results.length === 1
                ? 'Result awaiting review'
                : 'Results awaiting review'}
            </Text>
          </>
        )}

        <TouchableOpacity
          accessibilityRole="button"
          disabled={loading || busy}
          style={[
            styles.refreshButton,
            (loading || busy) &&
              styles.disabled
          ]}
          onPress={() => {
            setMessage('');
            setRefresh(current => current + 1);
          }}
        >
          <Text style={styles.refreshText}>
            Refresh Results
          </Text>
        </TouchableOpacity>

      </View>

      {/* Loading indicator */}
      {loading && (
        <View style={styles.card}>
          <ActivityIndicator color={MAROON} />

          <Text style={styles.muted}>
            Loading pending results...
          </Text>
        </View>
      )}

      {/* Error message */}
      {!!error && (
        <View style={styles.errorBox}>
          <Text style={styles.errorText}>
            {error}
          </Text>
        </View>
      )}

      {/* Successful review message */}
      {!!message && (
        <View style={styles.successBox}>
          <Text style={styles.successText}>
            {message}
          </Text>
        </View>
      )}

      {/* Empty state */}
      {!loading &&
        !error &&
        results.length === 0 && (

        <View style={styles.card}>

          <Text style={styles.emptyTitle}>
            You're all caught up!
          </Text>

          <Text style={styles.muted}>
            No performance results are
            currently waiting for approval.
          </Text>

        </View>
      )}

      {/* Individual pending results */}
      {!loading && results.map(result => (

        <View
          key={result.id}
          style={styles.card}
        >

          <View style={styles.headerRow}>

            <View style={styles.playerInfo}>

              <Text style={styles.playerName}>
                {result.firstName}{' '}
                {result.lastName}
              </Text>

              <Text style={styles.muted}>
                {[
                  result.position,
                  result.jerseyNumber
                    ? `#${result.jerseyNumber}`
                    : null
                ].filter(Boolean).join(' • ')}
              </Text>

            </View>

            <View style={styles.pendingBadge}>
              <Text style={styles.pendingText}>
                Pending
              </Text>
            </View>

          </View>

          <View style={styles.divider} />

          <Text style={styles.metric}>
            {result.metric}
          </Text>

          <Text style={styles.resultValue}>
            {result.value}{' '}
            {result.unit}
          </Text>

          <Text style={styles.muted}>
            Logged {formatDate(result.recordedAt)}
          </Text>

          <View style={styles.buttonRow}>

            <TouchableOpacity
              accessibilityRole="button"
              disabled={busy}
              style={[
                styles.approveButton,
                busy && styles.disabled
              ]}
              onPress={() =>
                confirmReview(
                  result,
                  'approved'
                )
              }
            >
              <Text style={styles.buttonText}>
                {workingId === result.id
                  ? 'Saving...'
                  : 'Approve'}
              </Text>
            </TouchableOpacity>

            <TouchableOpacity
              accessibilityRole="button"
              disabled={busy}
              style={[
                styles.rejectButton,
                busy && styles.disabled
              ]}
              onPress={() =>
                confirmReview(
                  result,
                  'rejected'
                )
              }
            >
              <Text style={styles.buttonText}>
                {workingId === result.id
                  ? 'Saving...'
                  : 'Reject'}
              </Text>
            </TouchableOpacity>

          </View>

        </View>
      ))}

    </View>
  );
}

const styles = StyleSheet.create({

  container: {
    gap: 14
  },

  card: {
    backgroundColor: '#ffffff',
    borderWidth: 1,
    borderColor: '#e1e3e8',
    borderRadius: 12,
    padding: 18,
    gap: 8
  },

  title: {
    fontSize: 21,
    fontWeight: '700',
    color: '#202124'
  },

  count: {
    fontSize: 40,
    fontWeight: '800',
    color: MAROON
  },

  muted: {
    fontSize: 13,
    color: '#68707c'
  },

  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8
  },

  playerInfo: {
    flex: 1
  },

  playerName: {
    fontSize: 18,
    fontWeight: '700',
    color: '#202124'
  },

  metric: {
    fontSize: 15,
    fontWeight: '600',
    color: '#454b54'
  },

  resultValue: {
    fontSize: 32,
    fontWeight: '800',
    color: MAROON
  },

  divider: {
    height: 1,
    backgroundColor: '#e5e7eb',
    marginVertical: 5
  },

  pendingBadge: {
    backgroundColor: '#fff3d6',
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 20
  },

  pendingText: {
    fontSize: 12,
    fontWeight: '700',
    color: '#946200'
  },

  buttonRow: {
    flexDirection: 'row',
    gap: 10,
    marginTop: 10
  },

  approveButton: {
    flex: 1,
    backgroundColor: '#267344',
    borderRadius: 8,
    padding: 13,
    alignItems: 'center'
  },

  rejectButton: {
    flex: 1,
    backgroundColor: '#ad303a',
    borderRadius: 8,
    padding: 13,
    alignItems: 'center'
  },

  buttonText: {
    color: '#ffffff',
    fontSize: 14,
    fontWeight: '700'
  },

  refreshButton: {
    borderWidth: 1,
    borderColor: MAROON,
    borderRadius: 8,
    padding: 11,
    alignItems: 'center',
    marginTop: 8
  },

  refreshText: {
    color: MAROON,
    fontWeight: '700'
  },

  disabled: {
    opacity: 0.5
  },

  emptyTitle: {
    fontSize: 17,
    fontWeight: '700',
    color: '#267344'
  },

  errorBox: {
    backgroundColor: '#fce8e8',
    borderRadius: 8,
    padding: 14
  },

  errorText: {
    color: '#ad303a',
    fontWeight: '600'
  },

  successBox: {
    backgroundColor: '#e5f4e9',
    borderRadius: 8,
    padding: 14
  },

  successText: {
    color: '#267344',
    fontWeight: '600'
  }
});
