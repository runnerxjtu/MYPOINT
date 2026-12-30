/**
 * Test double for @system.storage (Lite Wearable JS API).
 * Behaviour is controlled per test through globalThis.__WP_MOCK__.storage.
 */
function storage() {
  if (!globalThis.__WP_MOCK__ || !globalThis.__WP_MOCK__.storage) {
    throw new Error('storage mock not installed');
  }
  return globalThis.__WP_MOCK__.storage;
}

export default {
  get(options) {
    return storage().get(options);
  },
  set(options) {
    return storage().set(options);
  },
  delete(options) {
    return storage().delete(options);
  },
  clear(options) {
    return storage().clear(options);
  }
};
