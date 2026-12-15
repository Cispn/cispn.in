export type SocialKind = 'github' | 'instagram' | 'spotify' | 'youtube' | 'roblox';

export interface Social {
  name: string;
  url: string;
  icon: SocialKind;
  glow: string;
}

export const PROFILE = {
  name: 'CisPn',
  displayName: 'CISPN',
  tagline: 'hello sir i am from microsoft support',
  discordId: '1304871527249874957',
  avatarFallback: 'https://github.com/cispn.png',
  background: '/bg.mp4',
};

export const SOCIALS: Social[] = [
  { name: 'GitHub', url: 'https://github.com/cispn', icon: 'github', glow: '#ffffff' },
  { name: 'Instagram', url: 'https://instagram.com/cispn', icon: 'instagram', glow: '#e4405f' },
  { name: 'Spotify', url: 'https://open.spotify.com/user/cispn', icon: 'spotify', glow: '#1db954' },
  { name: 'YouTube', url: 'https://youtube.com/@cispn', icon: 'youtube', glow: '#ff0000' },
  {
    name: 'Roblox',
    url: 'https://www.roblox.com/users/profile?username=NekoNoYumee',
    icon: 'roblox',
    glow: '#ffffff',
  },
];
