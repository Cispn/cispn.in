/*
From Uiverse.io by KSAplay - https://uiverse.io/KSAplay/quick-cobra-25
MIT License, Copyright (c) KSAplay (Kenny)
*/

import './LeverSwitch.css';

interface LeverSwitchProps {
  checked: boolean;
  label: string;
  onToggle: () => void;
}

function Pixels({ count }: { count: number }) {
  return (
    <>
      {Array.from({ length: count }, (_, i) => (
        <div key={i} />
      ))}
    </>
  );
}

export function LeverSwitch({ checked, label, onToggle }: LeverSwitchProps) {
  return (
    <label
      className="mc-lever"
      title={label}
      onPointerDown={(e) => e.stopPropagation()}
      onClick={(e) => e.stopPropagation()}
    >
      <input
        type="checkbox"
        className="mc-lever-input"
        checked={checked}
        aria-label={label}
        onChange={onToggle}
      />
      <span className="mc-lever-stage" aria-hidden="true">
        <span className="mc-lever-slider">
          <div className="mc-lever-stick">
            <div className="mc-lever-face-top">
              <Pixels count={4} />
            </div>
            <div className="mc-lever-face-front">
              <Pixels count={18} />
            </div>
            <div className="mc-lever-face-side">
              <Pixels count={20} />
            </div>
          </div>
          <div className="mc-lever-base mc-lever-inner">
            <Pixels count={20} />
          </div>
          <div className="mc-lever-base mc-lever-inside">
            <div className="mc-lever-face-front">
              <Pixels count={12} />
            </div>
            <div className="mc-lever-face-side">
              <Pixels count={4} />
            </div>
          </div>
          <div className="mc-lever-base mc-lever-outer">
            <div className="mc-lever-face-top">
              <Pixels count={16} />
            </div>
            <div className="mc-lever-face-front">
              <Pixels count={16} />
            </div>
            <div className="mc-lever-face-side">
              <Pixels count={12} />
            </div>
          </div>
          <div className="mc-lever-pixel-aux" />
        </span>
      </span>
    </label>
  );
}
