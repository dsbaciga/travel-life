/**
 * useAutoSavedSetting Tests
 *
 * - ASS-001: a change shows at once and is saved
 * - ASS-002: quick changes go one request at a time, and the newest value is the last one sent
 * - ASS-003: a failed save puts back the last value the server accepted
 * - ASS-004: a failure with a newer change waiting does not undo the newer change
 * - ASS-005: a rename waits for the save before it, and a change made meanwhile keeps both edits
 * - ASS-006: a failed rename rejects and changes nothing
 * - ASS-007: loading does not save
 */
import { act, renderHook, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import toast from 'react-hot-toast';
import { useAutoSavedSetting } from '../useAutoSavedSetting';

vi.mock('react-hot-toast', () => ({ default: { success: vi.fn(), error: vi.fn() } }));

/** A request the test settles by hand. */
function deferred() {
  let resolve!: () => void;
  let reject!: (error: Error) => void;
  const promise = new Promise<void>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

function setup(save: (value: string[]) => Promise<unknown>) {
  const hook = renderHook(() =>
    useAutoSavedSetting<string[]>([], { save, savedMessage: 'Saved', errorMessage: "Couldn't save. Try again." })
  );
  act(() => hook.result.current.load(['a']));
  return hook;
}

describe('useAutoSavedSetting', () => {
  beforeEach(() => vi.clearAllMocks());

  it('ASS-001: a change shows at once and is saved', async () => {
    const save = vi.fn().mockResolvedValue(undefined);
    const { result } = setup(save);
    act(() => result.current.change((v) => [...v, 'b']));
    expect(result.current.value).toEqual(['a', 'b']);
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith('Saved', expect.anything()));
    expect(save).toHaveBeenCalledWith(['a', 'b']);
  });

  it('ASS-002: sends one request at a time and the newest value last', async () => {
    const first = deferred();
    const save = vi.fn().mockReturnValueOnce(first.promise).mockResolvedValue(undefined);
    const { result } = setup(save);
    act(() => result.current.change((v) => [...v, 'b']));
    await waitFor(() => expect(save).toHaveBeenCalledTimes(1));
    act(() => result.current.change((v) => [...v, 'c']));
    act(() => result.current.change((v) => [...v, 'd']));
    expect(save).toHaveBeenCalledTimes(1);
    await act(async () => first.resolve());
    await waitFor(() => expect(save).toHaveBeenCalledTimes(2));
    expect(save).toHaveBeenLastCalledWith(['a', 'b', 'c', 'd']);
  });

  it('ASS-003: a failed save puts back the last saved value', async () => {
    const { result } = setup(vi.fn().mockRejectedValue(new Error('offline')));
    act(() => result.current.change((v) => [...v, 'b']));
    await waitFor(() => expect(result.current.value).toEqual(['a']));
    expect(toast.error).toHaveBeenCalledWith("Couldn't save. Try again.", expect.anything());
  });

  it('ASS-004: a failure does not undo a newer change that is waiting', async () => {
    const first = deferred();
    const save = vi.fn().mockReturnValueOnce(first.promise).mockResolvedValue(undefined);
    const { result } = setup(save);
    act(() => result.current.change((v) => [...v, 'b']));
    await waitFor(() => expect(save).toHaveBeenCalledTimes(1));
    act(() => result.current.change((v) => [...v, 'c']));
    await act(async () => first.reject(new Error('offline')));
    await waitFor(() => expect(save).toHaveBeenCalledTimes(2));
    expect(save).toHaveBeenLastCalledWith(['a', 'b', 'c']);
    expect(result.current.value).toEqual(['a', 'b', 'c']);
    expect(toast.error).not.toHaveBeenCalled();
  });

  it('ASS-005: a rename waits its turn, and a change made meanwhile keeps both edits', async () => {
    const first = deferred();
    const renaming = deferred();
    const save = vi.fn().mockReturnValueOnce(first.promise).mockResolvedValue(undefined);
    const rename = vi.fn().mockReturnValue(renaming.promise);
    const { result } = setup(save);
    act(() => result.current.change((v) => [...v, 'b']));
    let done!: Promise<void>;
    act(() => {
      done = result.current.run(rename, (v) => v.map((x) => (x === 'b' ? 'B' : x)));
    });
    await waitFor(() => expect(save).toHaveBeenCalledTimes(1));
    expect(rename).not.toHaveBeenCalled();
    await act(async () => first.resolve());
    await waitFor(() => expect(rename).toHaveBeenCalled());
    act(() => result.current.change((v) => [...v, 'c']));
    await act(async () => {
      renaming.resolve();
      await done;
    });
    await waitFor(() => expect(save).toHaveBeenCalledTimes(2));
    expect(save).toHaveBeenLastCalledWith(['a', 'B', 'c']);
    expect(result.current.value).toEqual(['a', 'B', 'c']);
  });

  it('ASS-006: a failed rename rejects and changes nothing', async () => {
    const save = vi.fn();
    const { result } = setup(save);
    await act(async () => {
      await expect(result.current.run(() => Promise.reject(new Error('no')), () => ['x'])).rejects.toThrow('no');
    });
    expect(result.current.value).toEqual(['a']);
    expect(save).not.toHaveBeenCalled();
  });

  it('ASS-007: loading does not save', async () => {
    const save = vi.fn();
    const { result } = setup(save);
    await act(async () => undefined);
    expect(result.current.value).toEqual(['a']);
    expect(save).not.toHaveBeenCalled();
  });
});
