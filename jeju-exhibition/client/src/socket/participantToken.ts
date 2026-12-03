export const SESSION_KEY = 'gesture-jeju-participant';

function createToken(): string
{
  return crypto.randomUUID?.() ?? `${Date.now()}-${crypto.getRandomValues(new Uint32Array(4)).join('-')}`;
}

export function loadToken(sessionKey?: string): string
{
  try
  {
    const storage = sessionKey ? sessionStorage : localStorage;
    const key = sessionKey ?? SESSION_KEY;
    const stored = storage.getItem(key);
    if (stored && /^[A-Za-z0-9_-]{16,128}$/.test(stored))
    {
      return stored;
    }
    const created = createToken();
    storage.setItem(key, created);
    return created;
  }
  catch
  {
    return createToken();
  }
}

export function forgetToken(sessionKey?: string): void
{
  try
  {
    (sessionKey ? sessionStorage : localStorage).removeItem(sessionKey ?? SESSION_KEY);
  }
  catch
  {
    // 사생활 보호 모드처럼 storage가 막혀도 현재 참여 종료는 계속한다.
  }
}
