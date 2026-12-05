import '@testing-library/jest-dom';

Object.defineProperty(document, 'readyState', {
  configurable: true,
  get: () => 'loading',
});

Object.assign(globalThis, {
  CSRF_TOKEN: '',
  urls: {},
  INTERACTIVITY: 'Full Public Control',
  INTERACTIVITIES: {
    fullControl: "Full Public Control",
    fullVoting: "Up- and Downvoting",
    upvotesOnly: "Upvotes Only",
    noControl: "No Control",
  },
  COLOR_INDICATION: false,
  ADMIN: false,
  CONTROLS_ENABLED: false,
  ADDITIONAL_KEYWORDS: '',
  FORBIDDEN_KEYWORDS: '',
  YOUTUBE_SUGGESTIONS: 0,
  SPOTIFY_SUGGESTIONS: 0,
  JAMENDO_SUGGESTIONS: 0,
  fetch: jest.fn(),
});

if (!globalThis.structuredClone) {
  globalThis.structuredClone = (value) => JSON.parse(JSON.stringify(value));
}
