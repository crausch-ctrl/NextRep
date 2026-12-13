
const API_URL =
  process.env.EXPO_PUBLIC_API_URL ||
  'http://localhost:3000';

export type ReviewStatus =
  'approved' | 'rejected';

export type PendingResult = {
  id: number;
  playerId: number;
  firstName: string;
  lastName: string;
  position: string | null;
  jerseyNumber: string | null;
  metric: string;
  unit: string;
  value: number;
  status: 'pending';
  recordedAt: string | null;
};

export type ReviewedResult = {
  id: number;
  playerId: number;
  metricId: number;
  value: number;
  status: ReviewStatus;
  recordedAt: string | null;
};

async function readJson(response: Response) {
  const data = await response.json().catch(
    () => null
  );

  if (!response.ok) {
    throw new Error(
      data?.error ||
      `Request failed (${response.status})`
    );
  }

  if (!data) {
    throw new Error(
      'The server returned an empty response'
    );
  }

  return data;
}

// Retrieve pending results for the selected team.
export async function getPendingApprovals(
  token: string,
  teamId: number,
  signal?: AbortSignal
): Promise<PendingResult[]> {

  const response = await fetch(
    `${API_URL}/teams/${teamId}/approvals`,
    {
      method: 'GET',
      headers: {
        Authorization: `Bearer ${token}`,
        Accept: 'application/json'
      },
      signal
    }
  );

  const data = await readJson(response);

  return data.results;
}

// Approve or reject an individual result.
export async function reviewPerformanceResult(
  token: string,
  teamId: number,
  resultId: number,
  status: ReviewStatus
): Promise<ReviewedResult> {

  const response = await fetch(
    `${API_URL}/teams/${teamId}/approvals/${resultId}`,
    {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`
      },
      body: JSON.stringify({
        status
      })
    }
  );

  const data = await readJson(response);

  return data.result;
}
