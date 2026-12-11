// @vitest-environment jsdom
import { act, cleanup, renderHook, waitFor } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { useRememberedView } from '@/app/admin/views/useRememberedView';
const defaults = { query: '', status: 'all', sort: 'newest' };
const allowed = { status: ['all', 'published'], sort: ['newest', 'oldest'] };
afterEach(() => { cleanup(); localStorage.clear(); vi.restoreAllMocks(); });
it('restores search and filters after remount without overwriting them on mount', async () => {
  const first = renderHook(() => useRememberedView('test', defaults, allowed));
  await waitFor(() => expect(first.result.current.ready).toBe(true));
  act(() => first.result.current.setView({ query: 'Alex', status: 'published', sort: 'oldest' }));
  first.unmount();
  const second = renderHook(() => useRememberedView('test', defaults, allowed));
  await waitFor(() => expect(second.result.current.view).toEqual({ query: 'Alex', status: 'published', sort: 'oldest' }));
});
it('saves a named view and reapplies it after reload', async () => {
  const first = renderHook(() => useRememberedView('saved', defaults, allowed));
  await waitFor(() => expect(first.result.current.ready).toBe(true));
  act(() => first.result.current.setView({ ...defaults, status: 'published' }));
  act(() => first.result.current.saveView('Published work'));
  first.unmount();
  const second = renderHook(() => useRememberedView('saved', defaults, allowed));
  await waitFor(() => expect(second.result.current.savedViews).toHaveLength(1));
  act(() => second.result.current.setView(defaults));
  act(() => second.result.current.applyView(second.result.current.savedViews[0].value));
  expect(second.result.current.view.status).toBe('published');
  act(() => second.result.current.deleteView(second.result.current.savedViews[0].id));
  expect(second.result.current.savedViews).toHaveLength(0);
});
it('rejects invalid stored filters and survives corrupted storage', async () => {
  localStorage.setItem('draft_admin_view_bad', JSON.stringify({ view: { query: 'kept', status: 'invalid', sort: 123 }, savedViews: [] }));
  const { result } = renderHook(() => useRememberedView('bad', defaults, allowed));
  await waitFor(() => expect(result.current.ready).toBe(true));
  expect(result.current.view).toEqual({ ...defaults, query: 'kept' });
});
