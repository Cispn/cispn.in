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
}

export const BACKGROUNDS: BackgroundItem[] = [
  { name: 'Specimen', url: 'https://webgpu.toys/specimen/?clean' },
  { name: 'Liminal', url: 'https://webgpu.toys/liminal/?clean' },
  { name: 'Surge', url: 'https://webgpu.toys/surge/?clean' },
  { name: 'Bloom', url: 'https://webgpu.toys/bloom/?clean' },
  { name: 'Worlds', url: 'https://webgpu.toys/worlds/?clean' },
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
    title: 'white tee',
    artists: 'Lil Peep, Lil Tracy',
    explicit: true,
    src: '/song.mp3',
    cover: '/cover.jpg',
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
