/* From Uiverse.io by hoshikawamaki */

import type { ReactNode } from 'react';
import type { Social, SocialKind } from './config';
import './socials-drawer.css';

interface SocialsDrawerProps {
  socials: Social[];
  renderIcon: (kind: SocialKind) => ReactNode;
}

/** Right-edge slide-out drawer displaying social links. */
export default function SocialsDrawer({ socials, renderIcon }: SocialsDrawerProps) {
  return (
    <label htmlFor="socials_drawer_toggle" className="socials-drawer" aria-label="Toggle socials">
      <input
        type="checkbox"
        id="socials_drawer_toggle"
        className="socials-drawer__input"
      />
      <div className="socials-drawer__panel">
        <svg
          xmlns="http://www.w3.org/2000/svg"
          width="28"
          height="28"
          viewBox="0 0 24 24"
          fill="#fff"
          stroke="#fff"
          strokeWidth={2}
          strokeLinecap="round"
          strokeLinejoin="round"
          className="socials-drawer__dots"
          aria-hidden="true"
        >
          <circle cx="12" cy="12" r="1" />
          <circle cx="12" cy="5" r="1" />
          <circle cx="12" cy="19" r="1" />
        </svg>
        <nav
          className="socials-drawer__inner"
          aria-label="Socials"
          onClick={(e) => e.stopPropagation()}
        >
          {socials.map((social) => (
            <a
              key={social.name}
              className="socials-drawer__item"
              href={social.url}
              target="_blank"
              rel="noreferrer"
              aria-label={social.name}
            >
              {renderIcon(social.icon)}
              <span className="socials-drawer__label">{social.name}</span>
            </a>
          ))}
        </nav>
      </div>
    </label>
  );
}
