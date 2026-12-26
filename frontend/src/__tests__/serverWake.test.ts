import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { pingServer, SERVER_WAKE_TIMEOUT_MS, waitForServer } from '../api/serverWake';

const alive = () => new Response(JSON.stringify({ status: 'alive' }), { status: 200 });

describe('serverWake', () => {
  const fetchMock = vi.fn();

  beforeEach(() => {
    vi.useFakeTimers();
    fetchMock.mockReset();
    vi.stubGlobal('fetch', fetchMock);
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it('사전 요청이 생기지 않도록 헤더 없는 GET으로 상태를 확인함', async () => {
    fetchMock.mockResolvedValue(alive());

    await expect(pingServer()).resolves.toBe(true);

    const [url, init] = fetchMock.mock.calls[0];
    expect(new URL(url).pathname).toBe('/health/live');
    expect(init.method).toBeUndefined();
    expect(init.headers).toBeUndefined();
  });

  it('깨어나는 중에 받은 안내 페이지를 준비된 것으로 보지 않음', async () => {
    fetchMock.mockResolvedValue(new Response('<html>Application loading</html>', { status: 200 }));

    await expect(pingServer()).resolves.toBe(false);
  });

  it('이미 깨어 있으면 기다린다는 안내 없이 바로 끝남', async () => {
    fetchMock.mockResolvedValue(alive());
    const onWaiting = vi.fn();

    await waitForServer(onWaiting);

    expect(onWaiting).not.toHaveBeenCalled();
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('깨어날 때까지 다시 확인하고 안내는 한 번만 함', async () => {
    fetchMock
      .mockRejectedValueOnce(new TypeError('Failed to fetch'))
      .mockRejectedValueOnce(new TypeError('Failed to fetch'))
      .mockResolvedValueOnce(alive());
    const onWaiting = vi.fn();

    const waiting = waitForServer(onWaiting);
    await vi.advanceTimersByTimeAsync(5_000);
    await waiting;

    expect(fetchMock).toHaveBeenCalledTimes(3);
    expect(onWaiting).toHaveBeenCalledTimes(1);
  });

  it('끝까지 깨어나지 않으면 다시 눌러 달라고 안내함', async () => {
    fetchMock.mockRejectedValue(new TypeError('Failed to fetch'));

    const waiting = expect(waitForServer()).rejects.toThrow('1~2분 뒤 다시 눌러 주세요');
    await vi.advanceTimersByTimeAsync(SERVER_WAKE_TIMEOUT_MS + 5_000);
    await waiting;
  });
});
