import { useEffect, useMemo, useRef, useState, type RefObject } from 'react';
import { Check, Keyboard, RotateCcw, Search, X } from 'lucide-react';
import {
  comboTokens,
  defaultKeybinds,
  eventToCombo,
  formatCombo,
  isModified,
  KEYBIND_CATEGORIES,
  KEYBIND_DEFS,
  type ActionId,
  type KeybindCategory,
  type KeybindMap,
} from './keybinds';

type Props = {
  dialogRef: RefObject<HTMLDialogElement | null>;
  bindings: KeybindMap;
  onChange: (next: KeybindMap) => boolean;
};

type Filter = 'All' | KeybindCategory;

export default function KeybindDialog({ dialogRef, bindings, onChange }: Props) {
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState<Filter>('All');
  const [recording, setRecording] = useState<ActionId | null>(null);
  const [notice, setNotice] = useState<{ text: string; tone: 'ok' | 'warn' } | null>(null);
  const searchRef = useRef<HTMLInputElement>(null);

  const modifiedCount = useMemo(
    () => KEYBIND_DEFS.filter((def) => isModified(def, bindings[def.id])).length,
    [bindings],
  );

  const visibleGroups = useMemo(() => {
    const q = query.trim().toLowerCase();
    return KEYBIND_CATEGORIES.filter((cat) => category === 'All' || cat === category)
      .map((cat) => ({
        category: cat,
        items: KEYBIND_DEFS.filter((def) => {
          if (def.category !== cat) return false;
          if (!q) return true;
          const keysText = bindings[def.id]
            .map((c) => comboTokens(c).join(' ').toLowerCase())
            .join(' ');
          return (
            def.label.toLowerCase().includes(q) ||
            def.category.toLowerCase().includes(q) ||
            keysText.includes(q)
          );
        }),
      }))
      .filter((group) => group.items.length > 0);
  }, [bindings, category, query]);

  useEffect(() => {
    if (!notice) return;
    const id = window.setTimeout(() => setNotice(null), 2600);
    return () => window.clearTimeout(id);
  }, [notice]);

  useEffect(() => {
    if (!recording) return;
    const actionId = recording;
    function capture(e: KeyboardEvent) {
      e.preventDefault();
      e.stopPropagation();
      if (e.key === 'Escape' && !e.ctrlKey && !e.altKey && !e.metaKey) {
        setRecording(null);
        return;
      }
      const combo = eventToCombo(e);
      if (!combo) return;

      const targetDef = KEYBIND_DEFS.find((d) => d.id === actionId)!;
      const next: KeybindMap = Object.fromEntries(
        KEYBIND_DEFS.map((d) => [d.id, [...bindings[d.id]]]),
      ) as KeybindMap;

      const replaced: string[] = [];
      for (const def of KEYBIND_DEFS) {
        if (def.id === actionId) continue;
        if (next[def.id].includes(combo)) {
          next[def.id] = next[def.id].filter((c) => c !== combo);
          replaced.push(def.label);
        }
      }
      next[actionId] = [combo];
      const saved = onChange(next);
      setRecording(null);

      if (!saved) {
        setNotice({ text: 'Could not save to browser storage.', tone: 'warn' });
      } else if (replaced.length) {
        setNotice({
          text: `${formatCombo(combo)} moved from ${replaced.join(', ')} to ${targetDef.label} · Saved`,
          tone: 'warn',
        });
      } else {
        setNotice({
          text: `${targetDef.label} set to ${formatCombo(combo)} · Saved`,
          tone: 'ok',
        });
      }
    }
    window.addEventListener('keydown', capture, true);
    return () => window.removeEventListener('keydown', capture, true);
  }, [bindings, onChange, recording]);

  function resetOne(id: ActionId) {
    const def = KEYBIND_DEFS.find((d) => d.id === id)!;
    const next: KeybindMap = { ...bindings, [id]: [...def.defaults] };
    // Avoid duplicates when restoring a default that was moved to another action.
    for (const other of KEYBIND_DEFS) {
      if (other.id === id) continue;
      next[other.id] = next[other.id].filter((c) => !def.defaults.includes(c));
    }
    const saved = onChange(next);
    setRecording(null);
    setNotice(
      saved
        ? { text: `${def.label} reset · Saved`, tone: 'ok' }
        : { text: 'Could not save to browser storage.', tone: 'warn' },
    );
  }

  function unbind(id: ActionId) {
    const def = KEYBIND_DEFS.find((d) => d.id === id)!;
    const saved = onChange({ ...bindings, [id]: [] });
    setRecording(null);
    setNotice(
      saved
        ? { text: `${def.label} cleared · Saved`, tone: 'ok' }
        : { text: 'Could not save to browser storage.', tone: 'warn' },
    );
  }

  function resetAll() {
    const saved = onChange(defaultKeybinds());
    setRecording(null);
    setNotice(
      saved
        ? { text: 'All shortcuts reset to defaults · Saved', tone: 'ok' }
        : { text: 'Could not save to browser storage.', tone: 'warn' },
    );
  }

  function close() {
    setRecording(null);
    setQuery('');
    setCategory('All');
    dialogRef.current?.close();
  }

  return (
    <dialog
      ref={dialogRef}
      className="kb-dialog"
      onCancel={(e) => {
        if (recording) {
          e.preventDefault();
          setRecording(null);
          return;
        }
        setQuery('');
        setCategory('All');
      }}
      onClick={(e) => {
        if (e.target === dialogRef.current) close();
      }}
    >
      <div className="kb-shell">
        <div className="kb-head">
          <div className="kb-title">
            <span className="kb-icon">
              <Keyboard />
            </span>
            <div>
              <h3>Keyboard shortcuts</h3>
              <p>Click any shortcut to rebind · saves automatically</p>
            </div>
          </div>
          <button type="button" className="kb-close" aria-label="Close" onClick={close}>
            <X />
          </button>
        </div>

        <div className="kb-toolbar">
          <div className="kb-search">
            <Search />
            <input
              ref={searchRef}
              type="text"
              value={query}
              placeholder="Search actions or keys…"
              aria-label="Search shortcuts"
              onChange={(e) => setQuery(e.target.value)}
            />
            {query && (
              <button
                type="button"
                className="kb-clear-search"
                aria-label="Clear search"
                onClick={() => {
                  setQuery('');
                  searchRef.current?.focus();
                }}
              >
                <X />
              </button>
            )}
          </div>
          <div className="kb-tabs" role="tablist" aria-label="Shortcut categories">
            {(['All', ...KEYBIND_CATEGORIES] as Filter[]).map((tab) => (
              <button
                key={tab}
                type="button"
                role="tab"
                aria-selected={category === tab}
                className={category === tab ? 'on' : ''}
                onClick={() => setCategory(tab)}
              >
                {tab}
              </button>
            ))}
          </div>
        </div>

        <div className="kb-body">
          {visibleGroups.length === 0 ? (
            <div className="kb-empty">No shortcuts match “{query.trim()}”.</div>
          ) : (
            visibleGroups.map((group) => (
              <section key={group.category} className="kb-group">
                <h4>{group.category}</h4>
                <div className="kb-grid">
                  {group.items.map((def) => {
                    const combos = bindings[def.id];
                    const modified = isModified(def, combos);
                    const active = recording === def.id;
                    return (
                      <div
                        key={def.id}
                        className={`kb-row${active ? ' recording' : ''}${modified ? ' modified' : ''}`}
                      >
                        <span className="kb-label">
                          {modified && <i className="kb-dot" title="Customized" />}
                          {def.label}
                        </span>
                        <div className="kb-controls">
                          <button
                            type="button"
                            className="kb-bind"
                            aria-label={
                              active
                                ? `Press a key for ${def.label}`
                                : `Edit shortcut for ${def.label}`
                            }
                            onClick={() => setRecording(active ? null : def.id)}
                          >
                            {active ? (
                              <span className="kb-prompt">Press keys…</span>
                            ) : combos.length === 0 ? (
                              <span className="kb-unbound">Unbound</span>
                            ) : (
                              combos.map((combo, idx) => (
                                <span key={combo} className="kb-combo">
                                  {idx > 0 && <span className="kb-sep">/</span>}
                                  {comboTokens(combo).map((tok, ti) => (
                                    <span key={ti} className="kb-part">
                                      {ti > 0 && <span className="kb-plus">+</span>}
                                      <kbd>{tok}</kbd>
                                    </span>
                                  ))}
                                </span>
                              ))
                            )}
                          </button>
                          <div className="kb-actions">
                            {modified && (
                              <button
                                type="button"
                                className="kb-mini"
                                title={`Reset ${def.label}`}
                                aria-label={`Reset ${def.label}`}
                                onClick={() => resetOne(def.id)}
                              >
                                <RotateCcw />
                              </button>
                            )}
                            {combos.length > 0 && (
                              <button
                                type="button"
                                className="kb-mini"
                                title={`Clear ${def.label}`}
                                aria-label={`Clear ${def.label}`}
                                onClick={() => unbind(def.id)}
                              >
                                <X />
                              </button>
                            )}
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </section>
            ))
          )}
        </div>

        <div className="kb-foot">
          <span className={`kb-status${notice ? ` ${notice.tone}` : ''}`}>
            {recording ? (
              <>Press a key combination · Esc to cancel</>
            ) : notice ? (
              <>
                {notice.tone === 'ok' && <Check />}
                {notice.text}
              </>
            ) : modifiedCount > 0 ? (
              <>
                {modifiedCount} custom {modifiedCount === 1 ? 'binding' : 'bindings'} · Saved
              </>
            ) : (
              <>Default bindings · Changes save automatically</>
            )}
          </span>
          <div className="kb-foot-btns">
            <button
              type="button"
              className="soft"
              disabled={modifiedCount === 0}
              onClick={resetAll}
            >
              <RotateCcw />
              Reset all
            </button>
            <button type="button" className="primary" onClick={close}>
              Done
            </button>
          </div>
        </div>
      </div>
    </dialog>
  );
}
