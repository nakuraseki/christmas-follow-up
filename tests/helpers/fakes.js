/**
 * Faux services pour les tests : stockage navigateur en mémoire et faux serveur GitHub.
 */

/** Imite window.localStorage. */
export function memoryStorage(initial = {}) {
  const map = new Map(Object.entries(initial));
  return {
    getItem: (k) => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => void map.set(k, String(v)),
    removeItem: (k) => void map.delete(k),
    dump: () => Object.fromEntries(map),
  };
}

/**
 * Imite l'API « Contents » de GitHub pour un seul fichier.
 * Gère le sha, les conflits (409), le jeton (401) et le dépôt introuvable (404).
 * @param {{content?: string|null, token?: string}} [options]
 */
export function fakeGitHub({ content = null, token = 'good-token' } = {}) {
  const state = { content, sha: content ? 'sha-1' : null, version: 1, puts: 0, gets: 0, rejectNextPut: 0 };

  const json = (status, body) => ({
    status,
    ok: status >= 200 && status < 300,
    json: async () => body,
    text: async () => JSON.stringify(body),
  });

  const fetchFn = async (url, init = {}) => {
    const auth = init.headers?.Authorization;
    if (auth !== `Bearer ${token}`) return json(401, {});
    if ((init.method ?? 'GET') === 'GET') {
      state.gets += 1;
      if (!state.content) return json(404, {});
      return json(200, { sha: state.sha, content: btoa(state.content) });
    }
    state.puts += 1;
    const body = JSON.parse(init.body);
    if (state.rejectNextPut > 0) {
      state.rejectNextPut -= 1;
      return json(409, {});
    }
    if (state.sha && body.sha !== state.sha) return json(409, {});
    state.version += 1;
    state.sha = `sha-${state.version}`;
    state.content = atob(body.content);
    return json(200, { content: { sha: state.sha } });
  };

  return {
    state,
    fetchFn,
    /** Simule une modification faite depuis un autre appareil. */
    externalWrite(text) {
      state.version += 1;
      state.sha = `sha-${state.version}`;
      state.content = text;
    },
  };
}
