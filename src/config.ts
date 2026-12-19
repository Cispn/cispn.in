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
  { name: 'Liminal', url: 'https://webgpu.toys/liminal/?clean' },
  { name: 'Surge', url: 'https://webgpu.toys/surge/?clean' },
  { name: 'Bloom', url: 'https://webgpu.toys/bloom/?clean' },
  { name: 'Worlds', url: 'https://webgpu.toys/worlds/?clean' },
  { name: 'Meadow', url: 'https://webgpu.toys/meadow/?clean' },
  { name: 'Squish', url: 'https://webgpu.toys/squish/?clean' },
  { name: 'Pulp', url: 'https://webgpu.toys/pulp/?clean' },
  { name: 'Myriad', url: 'https://webgpu.toys/myriad/?clean' },
  { name: 'Shatter', url: 'https://webgpu.toys/shatter/?clean' },
  { name: 'Cascade', url: 'https://webgpu.toys/cascade/?clean' },
  { name: 'Serum', url: 'https://webgpu.toys/serum/?clean' },
  { name: 'Dominoes', url: 'https://webgpu.toys/dominoes/?clean' },
  { name: 'Watercolor', url: 'https://webgpu.toys/watercolor/?clean' },
  { name: 'Dice', url: 'https://webgpu.toys/dice/?clean' },
  { name: 'Wrap', url: 'https://webgpu.toys/wrap/?clean' },
  { name: 'Mahjong', url: 'https://webgpu.toys/mahjong/?clean' },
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
