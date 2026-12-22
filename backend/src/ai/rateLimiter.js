// Limite di richieste al minuto verso il modello linguistico.
const ONE_MINUTE_MS = 60_000;

export function createRateLimiter({ maxPerMinute, now = () => Date.now() }) {
  let recent = [];

  return {
    tryAcquire() {
      const oneMinuteAgo = now() - ONE_MINUTE_MS;
      recent = recent.filter((time) => time > oneMinuteAgo);
      if (recent.length >= maxPerMinute) return false;
      recent.push(now());
      return true;
    },
  };
}
