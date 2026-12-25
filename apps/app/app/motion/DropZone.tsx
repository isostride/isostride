import { useRef, useState } from 'react';
import { t } from '@isostride/core/i18n';
import { go } from './place';
import { Icon } from './icons';
import { clearTask } from './task';

/**
 * The video chosen for a new analysis and the part of it to analyse: chosen on the first page, taken over by the page of
 * the new analysis, and still there when another screen was looked at meanwhile or this one was drawn anew.
 */
export interface Draft { file: File; range: { from: number; to: number; length: number } | null }
let draft: Draft | null = null;
export const keptDraft = () => draft;
export const keepDraft = (next: Draft | null) => { draft = next; };

export function DropZone({ onFile, text }: { onFile?: (file: File) => void; text?: string }) {
  const input = useRef<HTMLInputElement>(null);
  const [over, setOver] = useState(false);
  const give = (file: File | undefined) => {
    if (!file) return;
    if (onFile) onFile(file);
    else { clearTask(); keepDraft({ file, range: null }); go('new'); }
  };
  return (
    <div className={`drop${over ? ' over' : ''}`}
      onDragOver={e => { e.preventDefault(); setOver(true); }} onDragLeave={() => setOver(false)}
      onDrop={e => { e.preventDefault(); setOver(false); give(e.dataTransfer.files[0]); }}>
      <Icon of="video" size={28} />
      <button type="button" className="btn primary" onClick={() => input.current!.click()}>{text ?? t('Choose a video')}</button>
      <small>{t('or drop it here · MP4, MOV, WebM, MKV')}</small>
      <input ref={input} type="file" accept="video/*,.mov,.mkv" hidden
        onChange={e => { give(e.target.files?.[0]); e.target.value = ''; }} />
    </div>
  );
}
