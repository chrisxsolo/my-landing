import { NextRequest } from 'next/server';
import { afterEach, expect, it, vi } from 'vitest';
const mocks = vi.hoisted(() => ({ load: vi.fn(), client: vi.fn(() => ({})) }));
vi.mock('@/lib/attention/load', () => ({ loadAttention: mocks.load }));
vi.mock('@/lib/supabaseServer', () => ({ createSupabaseServerClient: mocks.client }));
import { GET } from '@/app/api/admin/attention/route';
afterEach(() => { vi.unstubAllEnvs(); vi.clearAllMocks(); });
it('rejects unauthenticated attention reads before any database access', async () => {
  vi.stubEnv('ADMIN_SESSION_SECRET', 'test-admin');
  const response = await GET(new NextRequest('http://localhost/api/admin/attention'));
  expect(response.status).toBe(401);
  expect(mocks.load).not.toHaveBeenCalled();
  expect(mocks.client).not.toHaveBeenCalled();
});
it('returns partial source warnings without caching private data', async () => {
  vi.stubEnv('ADMIN_SESSION_SECRET', 'test-admin');
  mocks.load.mockResolvedValue({ items: [], warnings: ['Contracts could not be checked.'], checkedAt: '2026-12-10T20:00:00Z' });
  const response = await GET(new NextRequest('http://localhost/api/admin/attention', { headers: { cookie:'admin_session=test-admin' } }));
  expect(response.status).toBe(200);
  expect(response.headers.get('cache-control')).toBe('private, no-store');
  expect((await response.json()).warnings).toHaveLength(1);
});
