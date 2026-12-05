/* eslint no-unused-vars: off */
declare const CSRF_TOKEN: string;
type UrlMap = Record<string, string>;
declare const urls: {
  state: string;
  "upgrade-available": string;
  "submit-hashtag": string;
  "set-user-color": string;
  musiq: UrlMap;
  settings: UrlMap;
};
declare const INTERACTIVITY: string;
declare const INTERACTIVITIES: {
  fullControl: string;
  fullVoting: string;
  upvotesOnly: string;
  noControl: string;
};
declare const COLOR_INDICATION: boolean;
// needs to be writable for tests
declare let ADMIN: boolean;
declare const CONTROLS_ENABLED: boolean;

declare const ADDITIONAL_KEYWORDS: string;
declare const FORBIDDEN_KEYWORDS: string;
declare const CLIENT_STREAMING: boolean;
declare const YOUTUBE_SUGGESTIONS: number;
declare const SPOTIFY_SUGGESTIONS: number;
declare const JAMENDO_SUGGESTIONS: number;

declare const SPOTIFY_SCOPE: string;
declare const SPOTIFY_OAUTH_AUTHORIZE_URL: string;

interface BaseState {
  partymode: boolean;
  users: number;
  fraudDetected: boolean;
  visitors: number;
  defaultPlatform: string;
}

interface Song {
  id: number;
  queueKey: number;
  votes: number;
  artist: string;
  title: string;
  duration: number;
  internalUrl: string | null;
  externalUrl: string;
  streamUrl: string | null;
  requestedBy?: string | null;
  requesterVote?: number;
  upvotes?: string[];
  downvotes?: string[];
  durationFormatted: string;
}

interface QueuedSong extends Song {
  index: number;
}

interface MusiqState {
  fraudPrevention: string;
  paused: boolean;
  shuffle: boolean;
  repeat: boolean;
  autoplay: boolean;
  volume: number;
  currentSong: Song | null;
  progress: number;
  totalTimeFormatted: string;
  songQueue: QueuedSong[];
}

interface AppState extends BaseState {
  musiq?: MusiqState;
  settings?: Record<string, string | number | boolean>;
  playbackError: boolean;
}
