/**
 * Test double for @system.geolocation (Lite Wearable JS API).
 * Behaviour is controlled per test through globalThis.__WP_MOCK__.geo.
 */
function geo() {
  if (!globalThis.__WP_MOCK__ || !globalThis.__WP_MOCK__.geo) {
    throw new Error('geo mock not installed');
  }
  return globalThis.__WP_MOCK__.geo;
}

export default {
  getSupportedCoordTypes() {
    return geo().getSupportedCoordTypes();
  },
  getLocation(options) {
    return geo().getLocation(options);
  }
};
