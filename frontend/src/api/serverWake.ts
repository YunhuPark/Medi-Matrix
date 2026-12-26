// 무료 서버(Render)는 15분쯤 쓰지 않으면 잠든다. 잠든 동안에는 브라우저가 본 요청 전에
// 보내는 CORS 사전 요청(OPTIONS)이 바로 거절되어 timeout과 상관없이 "Network Error"가 난다.
// 인증 헤더가 없는 단순 GET은 사전 요청이 없어 서버를 깨울 수 있으므로, 먼저 이것으로 깨우고 기다린다.
const API_BASE_URL = import.meta.env.VITE_API_BASE_URL || 'http://localhost:8000/api/v1';

const ATTEMPT_TIMEOUT_MS = 10_000;
const RETRY_DELAY_MS = 2_000;
export const SERVER_WAKE_TIMEOUT_MS = 150_000;

const healthUrl = () => {
  const pageOrigin = typeof window !== 'undefined' ? window.location.origin : 'http://localhost';
  return new URL('/health/live', new URL(API_BASE_URL, pageOrigin).origin).toString();
};

/** 서버에 한 번 요청해 깨운다. 이미 깨어 있으면 true. */
export const pingServer = async (): Promise<boolean> => {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), ATTEMPT_TIMEOUT_MS);
  try {
    const response = await fetch(healthUrl(), { cache: 'no-store', credentials: 'omit', signal: controller.signal });
    if (!response.ok) return false;
    const body = await response.json();
    return body?.status === 'alive';
  } catch {
    return false;
  } finally {
    clearTimeout(timer);
  }
};

/** 서버가 응답할 때까지 기다린다. 처음 실패하면 onWaiting을 한 번 부른다. */
export const waitForServer = async (onWaiting?: () => void): Promise<void> => {
  const deadline = Date.now() + SERVER_WAKE_TIMEOUT_MS;
  let notified = false;
  while (!(await pingServer())) {
    if (Date.now() >= deadline) {
      throw new Error('서버가 아직 준비되지 않았습니다. 1~2분 뒤 다시 눌러 주세요.');
    }
    if (!notified) {
      notified = true;
      onWaiting?.();
    }
    await new Promise((resolve) => setTimeout(resolve, RETRY_DELAY_MS));
  }
};
