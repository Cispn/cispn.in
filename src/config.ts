const DISCORD_ID = '1304871527249874957';

export type SocialKind =
  | 'discord'
  | 'github'
  | 'instagram'
  | 'spotify'
  | 'youtube'
  | 'tiktok'
  | 'roblox';

export interface Social {
  name: string;
  url: string;
  icon: SocialKind;
  bg: string;
}

export interface BackgroundItem {
  name: string;
  url: string;
  cropUi?: boolean;
}

export const BACKGROUNDS: BackgroundItem[] = [
  { name: 'Surge', url: 'https://webgpu.toys/surge/?clean' },
  { name: 'Bloom', url: 'https://webgpu.toys/bloom/?clean', cropUi: true },
  { name: 'Meadow', url: 'https://webgpu.toys/meadow/?clean', cropUi: true },
  { name: 'Liminal', url: 'https://webgpu.toys/liminal/?clean' },
  { name: 'Shatter', url: 'https://webgpu.toys/shatter/?clean' },
  { name: 'Cascade', url: 'https://webgpu.toys/cascade/?clean' },
  { name: 'Serum', url: 'https://webgpu.toys/serum/?clean' },
  { name: 'Dominoes', url: 'https://webgpu.toys/dominoes/?clean' },
  { name: 'Wrap', url: 'https://webgpu.toys/wrap/?clean' },
  { name: 'Sand', url: 'https://webgpu.toys/sand/?clean' },
  { name: 'Feathers', url: 'https://webgpu.toys/feathers/?clean' },
  { name: 'Neon', url: 'https://webgpu.toys/neon/?clean' },
  { name: 'Drive', url: 'https://webgpu.toys/drive/?clean' },
  { name: 'Beyblade', url: 'https://webgpu.toys/beyblade/?clean' },
];

export interface Track {
  title: string;
  artists: string;
  explicit: boolean;
  artistBadge?: string;
  src: string;
  cover: string;
}

export const TRACKS: Track[] = [
  {
    title: 'Snowman',
    artists: 'Sia',
    explicit: false,
    artistBadge: 'S',
    src: '/snowman.mp3',
    cover: '/snowman.jpg',
  },
  {
    title: 'Love Nwantiti',
    artists: 'CKay, ElGrandeToto',
    explicit: false,
    artistBadge: 'R',
    src: '/love-nwantiti.mp3',
    cover: '/love-nwantiti.jpg',
  },
  {
    title: 'Базовый минимум',
    artists: 'Sabi, MIA BOYKA',
    explicit: false,
    artistBadge: 'B',
    src: '/bazovy-minimum.mp3',
    cover: '/bazovy-minimum.jpg',
  },
  {
    title: 'Collide',
    artists: 'Justine Skye, Tyga',
    explicit: false,
    artistBadge: 'C',
    src: '/collide.mp3',
    cover: '/collide.jpg',
  },
  {
    title: 'The End of the World',
    artists: 'Sienna Spiro',
    explicit: false,
    artistBadge: 'D',
    src: '/end-of-the-world.mp3',
    cover: '/end-of-the-world.jpg',
  },
  {
    title: 'The Winner Takes It All',
    artists: 'ABBA',
    explicit: false,
    artistBadge: 'W',
    src: '/winner-takes-it-all.mp3',
    cover: '/winner-takes-it-all.jpg',
  },
];

export interface ProfileConfig {
  name: string;
  displayName: string;
  discordId: string;
  avatarFallback: string;
  defaultBg: string;
  defaultTrack: string;
  socials: Social[];
}

const PROFILES: Record<string, ProfileConfig> = {
  '/': {
    name: 'Cispn',
    displayName: 'Cispn',
    discordId: DISCORD_ID,
    avatarFallback: 'https://github.com/cispn.png',
    defaultBg: 'Surge',
    defaultTrack: 'Snowman',
    socials: [
      {
        name: 'Discord',
        url: `https://discord.com/users/${DISCORD_ID}`,
        icon: 'discord',
        bg: '#5865f2',
      },
      {
        name: 'GitHub',
        url: 'https://github.com/cispn',
        icon: 'github',
        bg: '#52525b',
      },
      {
        name: 'Instagram',
        url: 'https://instagram.com/cispn',
        icon: 'instagram',
        bg: 'linear-gradient(72.44deg, #ff7a00 11.92%, #ff0169 51.56%, #d300c5 85.69%)',
      },
      {
        name: 'Spotify',
        url: 'https://open.spotify.com/user/cispn',
        icon: 'spotify',
        bg: '#1db954',
      },
      {
        name: 'YouTube',
        url: 'https://youtube.com/@cispn',
        icon: 'youtube',
        bg: '#ff0000',
      },
    ],
  },
  '/kazu': {
    name: 'kazu',
    displayName: 'kazu',
    discordId: '1048593946143637686',
    avatarFallback:
      'https://cdn.discordapp.com/avatars/1048593946143637686/20b06d428b6686a045973aeffc35e0b2.png?size=256',
    defaultBg: 'Meadow',
    defaultTrack: 'Базовый минимум',
    socials: [
      {
        name: 'Discord',
        url: 'https://discord.com/users/1048593946143637686',
        icon: 'discord',
        bg: '#5865f2',
      },
      {
        name: 'YouTube',
        url: 'https://www.youtube.com/@grim1234lolw2',
        icon: 'youtube',
        bg: '#ff0000',
      },
      {
        name: 'TikTok',
        url: 'https://www.tiktok.com/@sykomnz',
        icon: 'tiktok',
        bg: 'linear-gradient(135deg, #25f4ee 0%, #fe2c55 100%)',
      },
      {
        name: 'Instagram',
        url: 'https://instagram.com/_joshkent1',
        icon: 'instagram',
        bg: 'linear-gradient(72.44deg, #ff7a00 11.92%, #ff0169 51.56%, #d300c5 85.69%)',
      },
      {
        name: 'Roblox',
        url: 'https://www.roblox.com/users/2656023961/profile',
        icon: 'roblox',
        bg: '#52525b',
      },
    ],
  },
};

function getActiveProfile(): ProfileConfig {
  if (typeof window === 'undefined') return PROFILES['/'];
  const path = window.location.pathname.replace(/\/+$/, '').toLowerCase() || '/';
  return PROFILES[path] ?? PROFILES['/'];
}

export const PROFILE = getActiveProfile();
export const SOCIALS: Social[] = PROFILE.socials;
export const DEFAULT_BG_INDEX = Math.max(
  0,
  BACKGROUNDS.findIndex((bg) => bg.name.toLowerCase() === PROFILE.defaultBg.toLowerCase())
);
