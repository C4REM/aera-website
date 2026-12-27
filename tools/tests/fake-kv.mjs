/* Workers KV in memory, for the tests in this folder. */
export const fakeKV = (seed = {}) => {
  const m = new Map(Object.entries(seed).map(([k, v]) => [k, JSON.stringify(v)]));
  return { m, get: async k => m.get(k) ?? null, put: async (k, v) => { m.set(k, String(v)); }, delete: async k => { m.delete(k); }, json: k => JSON.parse(m.get(k) || 'null') };
};
