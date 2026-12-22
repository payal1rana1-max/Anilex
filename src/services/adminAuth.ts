export interface AdminAuthStatus {
  configured: boolean;
  source: 'env' | 'setup' | 'none';
  authenticated: boolean;
}

export interface AdminAuthSession {
  token: string;
  expiresAt: number;
  source: 'env' | 'setup';
}

function authHeaders(token?: string | null): HeadersInit {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
  };
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }
  return headers;
}

async function parseError(res: Response, fallback: string): Promise<string> {
  try {
    const body = await res.json();
    if (body && typeof body.error === 'string') return body.error;
  } catch {
    // Ignore non-JSON bodies
  }
  return fallback;
}

export async function getAdminAuthStatus(token?: string | null): Promise<AdminAuthStatus> {
  const res = await fetch('/api/admin/status', {
    method: 'GET',
    headers: token ? { Authorization: `Bearer ${token}` } : undefined,
    cache: 'no-store',
  });
  if (!res.ok) {
    throw new Error(await parseError(res, 'Could not verify Admin Studio lock status.'));
  }
  return (await res.json()) as AdminAuthStatus;
}

export async function setupAdminPassword(password: string): Promise<AdminAuthSession> {
  const res = await fetch('/api/admin/setup', {
    method: 'POST',
    headers: authHeaders(),
    body: JSON.stringify({ password }),
  });
  if (!res.ok) {
    throw new Error(await parseError(res, 'Failed to set admin password.'));
  }
  return (await res.json()) as AdminAuthSession;
}

export async function loginAdmin(password: string): Promise<AdminAuthSession> {
  const res = await fetch('/api/admin/login', {
    method: 'POST',
    headers: authHeaders(),
    body: JSON.stringify({ password }),
  });
  if (!res.ok) {
    throw new Error(await parseError(res, 'Incorrect admin password.'));
  }
  return (await res.json()) as AdminAuthSession;
}

export async function logoutAdmin(token: string | null): Promise<void> {
  if (!token) return;
  try {
    await fetch('/api/admin/logout', {
      method: 'POST',
      headers: authHeaders(token),
    });
  } catch {
    // Local session clear still completes
  }
}

export async function changeAdminPassword(
  token: string,
  currentPassword: string,
  newPassword: string
): Promise<void> {
  const res = await fetch('/api/admin/change-password', {
    method: 'POST',
    headers: authHeaders(token),
    body: JSON.stringify({ currentPassword, newPassword }),
  });
  if (!res.ok) {
    throw new Error(await parseError(res, 'Failed to update admin password.'));
  }
}
