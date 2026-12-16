import type {
  AppSettings,
  ClearDataOptions,
  DohProviderId,
  SearchProviderId
} from '@octa/shared-types';

export const OCTA_VERSION = '0.1.0';
export const OCTA_TAGLINE = 'Explore the internet. Stay in control.';

export const INTERNAL_URLS = {
  HOME: 'octa://home',
  SEARCH: 'octa://search',
  RESEARCH: 'octa://research',
  SETTINGS: 'octa://settings',
  ABOUT: 'octa://about',
  PRIVACY: 'octa://privacy',
  BOOKMARKS: 'octa://bookmarks',
  DOWNLOADS: 'octa://downloads'
} as const;

export const SEARCH_PROVIDERS: Record<
  SearchProviderId,
  { id: SearchProviderId; name: string; host: string; searchUrlTemplate: string; privacyNote: string }
> = {
  duckduckgo: {
    id: 'duckduckgo',
    name: 'DuckDuckGo',
    host: 'duckduckgo.com',
    searchUrlTemplate: 'https://duckduckgo.com/?q={query}',
    privacyNote: 'Queries sent to DuckDuckGo; no built-in cross-site ad profiling.'
  },
  brave: {
    id: 'brave',
    name: 'Brave Search',
    host: 'search.brave.com',
    searchUrlTemplate: 'https://search.brave.com/search?q={query}',
    privacyNote: 'Independent search index; queries are sent directly to Brave Search.'
  },
  startpage: {
    id: 'startpage',
    name: 'Startpage',
    host: 'www.startpage.com',
    searchUrlTemplate: 'https://www.startpage.com/do/search?query={query}',
    privacyNote: 'Proxies search queries without forwarding personal tracking cookies.'
  },
  google: {
    id: 'google',
    name: 'Google Search',
    host: 'www.google.com',
    searchUrlTemplate: 'https://www.google.com/search?q={query}',
    privacyNote: 'Queries and request metadata are sent to Google servers.'
  }
};

export const DOH_PROVIDERS: Record<
  DohProviderId,
  { id: DohProviderId; name: string; template: string; note: string }
> = {
  system: {
    id: 'system',
    name: 'System DNS (Default)',
    template: '',
    note: 'Uses OS resolver; compatible with corporate/offline networks.'
  },
  quad9: {
    id: 'quad9',
    name: 'Quad9 Encrypted DoH',
    template: 'https://dns.quad9.net/dns-query',
    note: 'Encrypted DNS-over-HTTPS with malicious-domain blocking.'
  },
  cloudflare: {
    id: 'cloudflare',
    name: 'Cloudflare (1.1.1.1) DoH',
    template: 'https://cloudflare-dns.com/dns-query',
    note: 'Fast encrypted DNS-over-HTTPS resolver.'
  },
  mullvad: {
    id: 'mullvad',
    name: 'Mullvad Ad/Tracker DoH',
    template: 'https://adblock.dns.mullvad.net/dns-query',
    note: 'Encrypted DNS with built-in ad & tracker domain filtering.'
  }
};

export const DEFAULT_SETTINGS: AppSettings = {
  theme: 'obsidian',
  homepageUrl: INTERNAL_URLS.HOME,
  searchProvider: 'duckduckgo',
  aiMode: 'local',
  ollamaEndpoint: 'http://127.0.0.1:11434',
  preferredLocalModel: 'qwen2.5:1.5b',
  maxContextChars: 6000,
  cloudEndpoint: 'https://api.openai.com/v1',
  cloudModel: 'gpt-4o-mini',
  hasCloudApiKey: false,
  trackerGuardEnabled: true,
  cookiePolicy: 'block_third_party',
  sendDoNotTrack: true,
  httpsOnlyMode: true,
  dohProvider: 'system',
  webrtcIpLock: true,
  saveBrowsingHistory: true,
  saveSearchHistory: true,
  preferAISearchFromHome: true,
  autoHibernateMinutes: 10,
  permissions: {
    geolocation: 'ask',
    notifications: 'ask',
    media: 'ask',
    midi: 'deny',
    clipboardRead: 'ask'
  }
};

export const DEFAULT_CLEAR_DATA_OPTIONS: ClearDataOptions = {
  cache: true,
  cookiesAndStorage: true,
  history: true,
  searchHistory: true,
  sitePermissions: false,
  telemetry: true
};

export const QUICK_LINKS = [
  { title: 'DuckDuckGo', url: 'https://duckduckgo.com', category: 'Search' },
  { title: 'Wikipedia', url: 'https://www.wikipedia.org', category: 'Reference' },
  { title: 'MDN Web Docs', url: 'https://developer.mozilla.org', category: 'Docs' },
  { title: 'GitHub', url: 'https://github.com', category: 'Code' },
  { title: 'Hacker News', url: 'https://news.ycombinator.com', category: 'Tech' },
  { title: 'Archive.org', url: 'https://archive.org', category: 'Library' }
] as const;
