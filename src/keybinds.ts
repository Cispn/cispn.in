export type KeybindCategory = 'Playback' | 'Timeline' | 'Clips' | 'View';

export type ActionId =
  | 'playPause'
  | 'shuttleBack'
  | 'shuttlePause'
  | 'shuttleForward'
  | 'stepBack'
  | 'stepForward'
  | 'stepBack5'
  | 'stepForward5'
  | 'goStart'
  | 'goEnd'
  | 'prevCut'
  | 'nextCut'
  | 'split'
  | 'bladeMode'
  | 'selectMode'
  | 'trimLeft'
  | 'trimRight'
  | 'delete'
  | 'moveLeft'
  | 'moveRight'
  | 'mark'
  | 'cut'
  | 'copy'
  | 'paste'
  | 'duplicate'
  | 'selectAll'
  | 'undo'
  | 'redo'
  | 'zoomIn'
  | 'zoomOut'
  | 'zoomFit'
  | 'import'
  | 'export'
  | 'shortcuts';

export type KeybindDef = {
  id: ActionId;
  label: string;
  category: KeybindCategory;
  defaults: string[];
  repeatable?: boolean;
};

export type KeybindMap = Record<ActionId, string[]>;

export const KEYBIND_CATEGORIES: KeybindCategory[] = ['Playback', 'Timeline', 'Clips', 'View'];

export const KEYBIND_DEFS: KeybindDef[] = [
  { id: 'playPause', label: 'Play', category: 'Playback', defaults: [' '] },
  { id: 'shuttleBack', label: 'Reverse', category: 'Playback', defaults: ['j'] },
  { id: 'shuttlePause', label: 'Pause', category: 'Playback', defaults: ['k'] },
  { id: 'shuttleForward', label: 'Forward', category: 'Playback', defaults: ['l'] },
  { id: 'stepBack', label: 'Prev frame', category: 'Playback', defaults: ['arrowleft'], repeatable: true },
  { id: 'stepForward', label: 'Next frame', category: 'Playback', defaults: ['arrowright'], repeatable: true },
  { id: 'stepBack5', label: 'Back 5', category: 'Playback', defaults: ['shift+arrowleft'], repeatable: true },
  { id: 'stepForward5', label: 'Forward 5', category: 'Playback', defaults: ['shift+arrowright'], repeatable: true },
  { id: 'goStart', label: 'Start', category: 'Playback', defaults: ['home'] },
  { id: 'goEnd', label: 'End', category: 'Playback', defaults: ['end'] },
  { id: 'prevCut', label: 'Prev cut', category: 'Playback', defaults: ['alt+j'] },
  { id: 'nextCut', label: 'Next cut', category: 'Playback', defaults: ['alt+l'] },

  { id: 'split', label: 'Split', category: 'Timeline', defaults: ['ctrl+b', 'ctrl+shift+b'] },
  { id: 'bladeMode', label: 'Split tool', category: 'Timeline', defaults: ['b'] },
  { id: 'selectMode', label: 'Select', category: 'Timeline', defaults: ['a'] },
  { id: 'trimLeft', label: 'Trim left', category: 'Timeline', defaults: ['q'] },
  { id: 'trimRight', label: 'Trim right', category: 'Timeline', defaults: ['w'] },
  { id: 'delete', label: 'Delete', category: 'Timeline', defaults: ['delete', 'backspace'] },
  { id: 'moveLeft', label: 'Move left', category: 'Timeline', defaults: ['alt+arrowleft'], repeatable: true },
  { id: 'moveRight', label: 'Move right', category: 'Timeline', defaults: ['alt+arrowright'], repeatable: true },
  { id: 'mark', label: 'Mark', category: 'Timeline', defaults: ['m'] },

  { id: 'cut', label: 'Cut', category: 'Clips', defaults: ['ctrl+x'] },
  { id: 'copy', label: 'Copy', category: 'Clips', defaults: ['ctrl+c'] },
  { id: 'paste', label: 'Paste', category: 'Clips', defaults: ['ctrl+v'] },
  { id: 'duplicate', label: 'Duplicate', category: 'Clips', defaults: ['ctrl+d'] },
  { id: 'selectAll', label: 'Select all', category: 'Clips', defaults: ['ctrl+a'] },
  { id: 'undo', label: 'Undo', category: 'Clips', defaults: ['ctrl+z'] },
  { id: 'redo', label: 'Redo', category: 'Clips', defaults: ['ctrl+shift+z', 'ctrl+y'] },

  { id: 'zoomIn', label: 'Zoom in', category: 'View', defaults: ['ctrl+='], repeatable: true },
  { id: 'zoomOut', label: 'Zoom out', category: 'View', defaults: ['ctrl+-'], repeatable: true },
  { id: 'zoomFit', label: 'Fit', category: 'View', defaults: ['shift+z'] },
  { id: 'import', label: 'Import', category: 'View', defaults: ['ctrl+i'] },
  { id: 'export', label: 'Export', category: 'View', defaults: ['ctrl+e', 'ctrl+s'] },
  { id: 'shortcuts', label: 'Keys', category: 'View', defaults: ['shift+?'] },
];

const STORAGE_KEY = 'keyframe.keybinds.v1';

export function defaultKeybinds(): KeybindMap {
  return Object.fromEntries(KEYBIND_DEFS.map((d) => [d.id, [...d.defaults]])) as KeybindMap;
}

export function loadKeybinds(): KeybindMap {
  const base = defaultKeybinds();
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return base;
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') return base;
    const record = parsed as Record<string, unknown>;
    for (const def of KEYBIND_DEFS) {
      const value = record[def.id];
      if (Array.isArray(value) && value.every((v): v is string => typeof v === 'string')) {
        base[def.id] = value
          .map((v) => (v === ' ' ? ' ' : v.trim().toLowerCase()))
          .filter((v, i, arr) => v.length > 0 && arr.indexOf(v) === i);
      }
    }
    // Recover Play binding dropped by an earlier .trim() bug that turned ' ' into ''.
    if (
      base.playPause.length === 0 &&
      !KEYBIND_DEFS.some((d) => d.id !== 'playPause' && base[d.id].includes(' '))
    ) {
      base.playPause = [' '];
    }
  } catch {
    return base;
  }
  return base;
}

export function saveKeybinds(map: KeybindMap): boolean {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(map));
    return true;
  } catch {
    return false;
  }
}

export function isModified(def: KeybindDef, current: string[]): boolean {
  if (def.defaults.length !== current.length) return true;
  return def.defaults.some((v, i) => v !== current[i]);
}

export function eventToCombo(e: KeyboardEvent): string | null {
  const raw = e.key;
  if (raw === 'Control' || raw === 'Shift' || raw === 'Alt' || raw === 'Meta' || raw === 'Unidentified') {
    return null;
  }
  const k = e.code === 'Space' ? ' ' : raw.toLowerCase();
  const plus = k === '+';
  return (
    (e.ctrlKey || e.metaKey ? 'ctrl+' : '') +
    (e.altKey ? 'alt+' : '') +
    (e.shiftKey && !plus ? 'shift+' : '') +
    (plus ? '=' : k)
  );
}

const KEY_LABELS: Record<string, string> = {
  ' ': 'Space',
  arrowleft: '←',
  arrowright: '→',
  arrowup: '↑',
  arrowdown: '↓',
  '=': '+',
  '-': '−',
  backspace: 'Backspace',
  delete: 'Del',
  escape: 'Esc',
  enter: 'Enter',
  tab: 'Tab',
  home: 'Home',
  end: 'End',
  pageup: 'PgUp',
  pagedown: 'PgDn',
  ctrl: 'Ctrl',
  alt: 'Alt',
  shift: 'Shift',
};

export function comboTokens(combo: string): string[] {
  if (!combo) return [];
  if (combo === ' ') return ['Space'];
  const parts: string[] = [];
  let rest = combo;
  for (const mod of ['ctrl+', 'alt+', 'shift+']) {
    if (rest.startsWith(mod)) {
      parts.push(KEY_LABELS[mod.slice(0, -1)]);
      rest = rest.slice(mod.length);
    }
  }
  if (rest === '?' && parts.length === 1 && parts[0] === 'Shift') {
    return ['?'];
  }
  parts.push(KEY_LABELS[rest] ?? (rest.length === 1 ? rest.toUpperCase() : rest[0].toUpperCase() + rest.slice(1)));
  return parts;
}

export function formatCombo(combo: string): string {
  return comboTokens(combo).join('+');
}

export function findAction(map: KeybindMap, combo: string): KeybindDef | undefined {
  return KEYBIND_DEFS.find((def) => map[def.id].includes(combo));
}
