/* From Uiverse.io by AatreyuShau */

import './SketchButton.css';

interface SketchButtonProps {
  label: string;
  ariaLabel: string;
  onClick: () => void;
}

export function SketchButton({ label, ariaLabel, onClick }: SketchButtonProps) {
  return (
    <>
      <svg className="sketch-btn-defs" width="0" height="0" aria-hidden="true">
        <defs>
          <filter id="handDrawnNoise">
            <feTurbulence
              type="fractalNoise"
              baseFrequency="0.1"
              numOctaves="3"
              seed="1"
              result="noise"
            />
            <feDisplacementMap in="SourceGraphic" in2="noise" scale="2.2" />
          </filter>
          <filter id="handDrawnNoise2">
            <feTurbulence
              type="fractalNoise"
              baseFrequency="0.1"
              numOctaves="3"
              seed="2"
              result="noise"
            />
            <feDisplacementMap in="SourceGraphic" in2="noise" scale="2.2" />
          </filter>
          <filter id="handDrawnNoiset">
            <feTurbulence
              type="fractalNoise"
              baseFrequency="0.14"
              numOctaves="3"
              seed="3"
              result="noise"
            />
            <feDisplacementMap in="SourceGraphic" in2="noise" scale="3" />
          </filter>
          <filter id="handDrawnNoiset2">
            <feTurbulence
              type="fractalNoise"
              baseFrequency="0.14"
              numOctaves="3"
              seed="4"
              result="noise"
            />
            <feDisplacementMap in="SourceGraphic" in2="noise" scale="3" />
          </filter>
        </defs>
      </svg>

      <button
        type="button"
        className="sketch-btn"
        aria-label={ariaLabel}
        onPointerDown={(e) => e.stopPropagation()}
        onClick={(e) => {
          e.stopPropagation();
          onClick();
        }}
      >
        <svg
          className="sketch-btn-highlight"
          viewBox="0 0 180 60"
          preserveAspectRatio="none"
          aria-hidden="true"
        >
          <path d="M12 36 Q52 14 94 31 T168 26" fill="none" />
        </svg>
        <span className="sketch-btn-label">{label}</span>
      </button>
    </>
  );
}
