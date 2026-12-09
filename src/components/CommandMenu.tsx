import { useNavigate } from '@tanstack/react-router';
import { useEffect, useMemo, useRef, useState } from 'react';
import { toggleTheme } from '../lib/prefs.ts';
import s from './CommandMenu.module.css';

interface Item {
  label: string;
  hint: string;
  keys?: string;
  run: () => void;
}

export default function CommandMenu({
  onClose,
  base,
  signedIn,
}: {
  onClose: () => void;
  base: string;
  signedIn: boolean;
}) {
  const navigate = useNavigate();
  const [q, setQ] = useState('');
  const [active, setActive] = useState(0);
  const input = useRef<HTMLInputElement>(null);
  const opener = useRef<Element | null>(document.activeElement);

  const items = useMemo<Item[]>(() => {
    const go = (to: string) => () => {
      void navigate({ to });
      onClose();
    };
    return [
      { label: 'Go to your year', hint: 'The four piles and the timeline', keys: 'G Y', run: go(base) },
      {
        label: 'Go to the Year Receipt',
        hint: 'Your review, with proof for every line',
        keys: 'G R',
        run: go(`${base}/receipt`),
      },
      {
        label: 'Go to Today’s Receipt',
        hint: 'Thirty seconds on yesterday',
        keys: 'G T',
        run: go(`${base}/today`),
      },
      {
        label: 'Export the receipt',
        hint: 'Copy, Markdown or PDF',
        run: () => {
          void navigate({ to: `${base}/receipt`, search: { export: 1 } as never });
          onClose();
        },
      },
      ...(signedIn
        ? [
            {
              label: 'Privacy and your data',
              hint: 'See it, disconnect, delete it',
              keys: 'G P',
              run: go('/app/privacy'),
            },
          ]
        : []),
      {
        label: 'Toggle light and dark',
        hint: 'Theme',
        run: () => {
          toggleTheme();
          onClose();
        },
      },
      ...(signedIn
        ? []
        : [
            {
              label: 'Connect GitHub',
              hint: 'Read-only, and you can delete everything',
              run: go('/connect'),
            },
          ]),
      { label: 'How Receipts is built', hint: 'Engineering notes', run: go('/engineering') },
      { label: 'Why Receipts exists', hint: 'Glue work and brag documents', run: go('/why') },
      { label: 'Home', hint: 'The front page', keys: 'G H', run: go('/') },
    ];
  }, [base, navigate, onClose, signedIn]);

  const shown = items.filter((i) => `${i.label} ${i.hint}`.toLowerCase().includes(q.toLowerCase()));

  useEffect(() => {
    input.current?.focus();
    const back = opener.current;
    return () => (back as HTMLElement | null)?.focus?.();
  }, []);
  useEffect(() => setActive(0), [q]);

  return (
    <div className={s.backdrop} onPointerDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className={s.panel} role="dialog" aria-modal="true" aria-label="Command menu">
        <input
          ref={input}
          className={s.input}
          placeholder="Where to?"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          role="combobox"
          aria-expanded="true"
          aria-controls="cmd-list"
          aria-activedescendant={shown[active] ? `cmd-${active}` : undefined}
          onKeyDown={(e) => {
            if (e.key === 'Escape') onClose();
            else if (e.key === 'ArrowDown') {
              e.preventDefault();
              setActive((a) => Math.min(shown.length - 1, a + 1));
            } else if (e.key === 'ArrowUp') {
              e.preventDefault();
              setActive((a) => Math.max(0, a - 1));
            } else if (e.key === 'Enter') shown[active]?.run();
            else if (e.key === 'Tab') e.preventDefault();
          }}
        />
        <ul id="cmd-list" role="listbox" className={s.list} aria-label="Commands">
          {shown.map((i, k) => (
            <li
              key={i.label}
              id={`cmd-${k}`}
              role="option"
              aria-selected={k === active}
              className={s.item}
              onPointerMove={() => setActive(k)}
              onClick={i.run}
            >
              <span>
                <span className={s.label}>{i.label}</span>
                <span className={s.hint}>{i.hint}</span>
              </span>
              {i.keys && <kbd className="kbd">{i.keys}</kbd>}
            </li>
          ))}
          {!shown.length && <li className={s.none}>Nothing matches “{q}”.</li>}
        </ul>
        <div className={s.foot}>
          <span>
            <kbd className="kbd">↑</kbd> <kbd className="kbd">↓</kbd> to move · <kbd className="kbd">↵</kbd>{' '}
            to go
          </span>
          <span>
            <kbd className="kbd">Esc</kbd> to close
          </span>
        </div>
      </div>
    </div>
  );
}
