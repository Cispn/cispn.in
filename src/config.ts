const DISCORD_ID = '1304871527249874957';

export type SocialKind =
  | 'discord'
  | 'github'
  | 'instagram'
  | 'spotify'
  | 'youtube'
  | 'roblox';

export interface Social {
  name: string;
  url: string;
  icon: SocialKind;
  glow: string;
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

export const PROFILE = {
  name: 'Cispn',
  displayName: 'Cispn',
  handle: 'cispn',
  bio: 'hello sir i am from microsoft support',
  discordId: DISCORD_ID,
  avatarFallback: 'https://github.com/cispn.png',
  background: '/bg.mp4',
  views: { namespace: 'cispn', key: 'cispn.in' },
};

export const SOCIALS: Social[] = [
  {
    name: 'Discord',
    url: `https://discord.com/users/${DISCORD_ID}`,
    icon: 'discord',
    glow: '#5865f2',
  },
  { name: 'GitHub', url: 'https://github.com/cispn', icon: 'github', glow: '#ffffff' },
  { name: 'Instagram', url: 'https://instagram.com/cispn', icon: 'instagram', glow: '#e4405f' },
  { name: 'Spotify', url: 'https://open.spotify.com/user/cispn', icon: 'spotify', glow: '#1db954' },
  { name: 'YouTube', url: 'https://youtube.com/@cispn', icon: 'youtube', glow: '#ff0000' },
];
