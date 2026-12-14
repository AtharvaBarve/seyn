import { useCallback, useLayoutEffect, useRef, useState } from 'react';
import type { KeyboardEvent, MouseEventHandler, ReactNode } from 'react';
import { defaultRangeExtractor, useVirtualizer, type Range } from '@tanstack/react-virtual';

interface Props {
  rows: readonly { key: string }[];
  render: (index: number) => ReactNode;
  onClick: MouseEventHandler<HTMLDivElement>;
}

function indexOf(target: EventTarget) {
  return Number((target as Element).closest<HTMLElement>('[data-index]')?.dataset.index);
}

export function VirtualList({ rows, render, onClick }: Props) {
  const list = useRef<HTMLDivElement>(null);
  const [margin, setMargin] = useState(0);
  const [focused, setFocused] = useState(-1);
  const [dragged, setDragged] = useState(-1);
  const pending = useRef<{ index: number; column: number } | null>(null);
  const velocity = useRef(0);
  const viewport = () => list.current?.closest<HTMLElement>('.view-root') ?? null;

  useLayoutEffect(() => {
    const root = viewport()!;
    const node = list.current!;
    const measure = () => setMargin(node.getBoundingClientRect().top - root.getBoundingClientRect().top + root.scrollTop);
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(root);
    observer.observe(node.parentElement!);
    return () => observer.disconnect();
  }, []);

  // Chromium cancels a native drag if its source unmounts. Keep focus alive for the same reason.
  const rangeExtractor = useCallback((range: Range) => {
    const indices = defaultRangeExtractor(range);
    for (const index of [focused, dragged]) {
      if (index >= 0 && index < range.count && !indices.includes(index)) indices.push(index);
    }
    return indices.sort((a, b) => a - b);
  }, [focused, dragged]);

  const virtual = useVirtualizer({
    count: rows.length, getScrollElement: viewport, scrollMargin: margin,
    getItemKey: useCallback((index: number) => rows[index].key, [rows]),
    estimateSize: () => 58, gap: 3, overscan: 5, rangeExtractor,
  });
  const items = virtual.getVirtualItems();

  useLayoutEffect(() => {
    if (!pending.current) return;
    const { index, column } = pending.current;
    const row = list.current?.querySelector<HTMLElement>(`[data-index="${index}"]`);
    if (!row) return;
    pending.current = null;
    const button = row.querySelectorAll<HTMLButtonElement>('button')[column];
    (button && !button.disabled ? button : row.querySelector<HTMLButtonElement>('[data-play]'))?.focus();
  });

  function moveFocus(event: KeyboardEvent<HTMLDivElement>) {
    if (event.altKey || event.ctrlKey || event.metaKey) return;
    const index = indexOf(event.target);
    if (!Number.isInteger(index)) return;
    const button = event.target as HTMLButtonElement;
    const row = button.closest<HTMLElement>('[data-index]')!;
    const buttons = Array.from(row.querySelectorAll('button'));
    let column = buttons.indexOf(button);
    let target = index;
    const page = Math.max(1, Math.floor((viewport()?.clientHeight ?? 0) / 61));
    switch (event.key) {
      case 'Tab': {
        const enabled = buttons.filter(b => !b.disabled);
        if (event.shiftKey ? button !== enabled[0] : button !== enabled.at(-1)) return;
        target += event.shiftKey ? -1 : 1;
        if (target < 0 || target >= rows.length) return;
        column = event.shiftKey ? buttons.length - 1 : 0;
        break;
      }
      case 'Home': target = 0; break;
      case 'End': target = rows.length - 1; break;
      case 'ArrowDown': target++; break;
      case 'ArrowUp': target--; break;
      case 'PageDown': target += page; break;
      case 'PageUp': target -= page; break;
      default: return;
    }
    event.preventDefault();
    target = Math.max(0, Math.min(rows.length - 1, target));
    if (target === index) return;
    pending.current = { index: target, column };
    setFocused(target);
    virtual.scrollToIndex(target, { align: 'auto' });
  }

  useLayoutEffect(() => {
    if (dragged < 0) return;
    const root = viewport()!;
    let frame: number;
    const scroll = () => {
      if (velocity.current) root.scrollTop += velocity.current;
      frame = requestAnimationFrame(scroll);
    };
    frame = requestAnimationFrame(scroll);
    return () => { cancelAnimationFrame(frame); velocity.current = 0; };
  }, [dragged]);

  function finishDrag() { setDragged(-1); }

  return <div ref={list} className="list virtual-list" role="list" data-count={rows.length}
    style={{ height: virtual.getTotalSize() }} onClick={onClick} onKeyDown={moveFocus}
    onFocus={e => setFocused(indexOf(e.target))} onBlur={() => setFocused(-1)}
    onDragStart={e => setDragged(indexOf(e.target))} onDragEnd={finishDrag} onDrop={finishDrag}
    onDragOver={e => {
      if (dragged < 0) return;
      const rect = viewport()!.getBoundingClientRect();
      velocity.current = e.clientY < rect.top + 45 ? -12 : e.clientY > rect.bottom - 45 ? 12 : 0;
    }}
    onDragLeave={e => {
      if (!e.currentTarget.contains(e.relatedTarget as Node | null)) velocity.current = 0;
    }}>
    {items.map(item => (
      <div key={item.key} ref={virtual.measureElement} data-index={item.index} role="listitem"
        aria-posinset={item.index + 1} aria-setsize={rows.length}
        style={{ transform: `translateY(${item.start - margin}px)` }}>
        {render(item.index)}
      </div>
    ))}
  </div>;
}
