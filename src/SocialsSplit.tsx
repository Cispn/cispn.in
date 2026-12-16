/* From Uiverse.io by dovatgabriel */

import type { CSSProperties, ReactNode } from 'react';
import type { Social, SocialKind } from './config';
import './socials-split.css';

interface SocialsSplitProps {
  socials: Social[];
  renderIcon: (kind: SocialKind) => ReactNode;
}

/** Split-door social links card adapted from Uiverse.io by dovatgabriel. */
export default function SocialsSplit({ socials, renderIcon }: SocialsSplitProps) {
  return (
    <nav className="socials-split" aria-label="Socials">
      <span className="socials-split__label">Socials</span>
      {socials.map((social) => (
        <a
          key={social.name}
          className="social-link"
          href={social.url}
          target="_blank"
          rel="noreferrer"
          aria-label={social.name}
          style={
            {
              '--glow': social.glow.toLowerCase() === '#ffffff' ? '#18181b' : social.glow,
            } as CSSProperties
          }
        >
          {renderIcon(social.icon)}
        </a>
      ))}
    </nav>
  );
}
