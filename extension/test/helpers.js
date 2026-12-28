export const TOKEN = `tlx_${'a1'.repeat(32)}`;
export const ORIGIN = 'https://travel.example';

export const TRIPS = [
  { id: 7, title: 'Japan', startDate: '2027-04-03', endDate: '2027-04-17', status: 'PLANNED' },
  { id: 9, title: 'Japan', startDate: null, endDate: null, status: 'DREAM' },
];

/** An in-memory stand-in for chrome.storage.local. */
export function memoryStore(initial = {}) {
  let data = structuredClone(initial);
  return {
    async read() {
      return structuredClone(data);
    },
    async write(patch) {
      data = { ...data, ...structuredClone(patch) };
    },
    async clear() {
      data = {};
    },
  };
}

export function connected(extra = {}) {
  return {
    connection: { origin: ORIGIN, userId: 1, username: 'dana', token: TOKEN },
    trips: TRIPS,
    ...extra,
  };
}

export function reply(status, body) {
  return new Response(typeof body === 'string' ? body : JSON.stringify(body), { status });
}

export const success = (data, status = 200) => reply(status, { status: 'success', data });

/**
 * A fake server. `routes` maps `METHOD path` to a handler; every request is recorded.
 */
export function fakeFetch(routes) {
  const calls = [];
  const fetchImpl = async (url, init) => {
    const path = new URL(url).pathname.replace('/api/browser-extension/', '');
    calls.push({ url, path, ...init, body: init.body && JSON.parse(init.body) });
    const route = routes[`${init.method} ${path}`];
    if (!route) throw new TypeError('Failed to fetch');
    return route(calls.at(-1));
  };
  return { fetchImpl, calls };
}
