'use client';

import { useEffect, useRef } from 'react';
import { EditGlyph, useConfirm, useFocusTrap } from '@/components';
import { asRuleDefinition, shownName, type BlockDefinition, type Rule } from '@/lib/blocks';
import { useLocale } from '@/lib/client';
import { msg, t } from '@/lib/i18n';
import { RuleBuilder, type BuilderOptions } from './RuleBuilder';

/**
 * The one editor of a block (the runner's request of 22 Nov 2026: "nie chce tworzyc blokow na 5
 * roznych sposob"; requirement "One way to make a block"): which runs, the stretch of each, the
 * conditions, how many per run and the statistic, with the segments counted as it changes, and the
 * matching checks. A new block, one kept, a suggestion or one taken from a run all open here.
 */
export function BlockSheet({ def, kept, options, handle, onClose, onSave, onDelete, title = msg('Segment') }: {
  def: BlockDefinition;
  /** a block kept in the folder (it can be deleted), or one not kept yet */
  kept: boolean;
  options: BuilderOptions;
  handle: FileSystemDirectoryHandle;
  onClose: () => void;
  onSave: (d: BlockDefinition) => void;
  onDelete?: (d: BlockDefinition) => void;
  /** the kind of the editor, a key of the texts: "Segment", "New segment", "Suggested segment" */
  title?: string;
}) {
  // The editor follows a change of the language.
  useLocale();
  // One model: an older kind of block is edited as the rule it is.
  const one = asRuleDefinition(def);
  const { type: _type, ...rule } = one.params as Extract<BlockDefinition['params'], { type: 'rule' }>;
  // A name the app made, in the language in use; one typed, as it is.
  const name = def.name && shownName(def.name, rule as Rule);
  // The checks beside the rule (a route's radius, an older segment's own) are kept as they are: the editor's conditions are the rule's.
  const tol = one.tolerances;
  // Opened, the editor takes the focus; Esc closes it wherever the focus is.
  const box = useRef<HTMLDivElement>(null);
  useFocusTrap(box);
  const close = useRef(onClose);
  useEffect(() => { close.current = onClose; }, [onClose]);
  useEffect(() => {
    box.current?.focus();
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') close.current(); };
    window.addEventListener('keydown', esc);
    return () => window.removeEventListener('keydown', esc);
  }, []);
  const [confirmDialog, confirm] = useConfirm();
  const remove = async () => { if (onDelete && (await confirm({ title: t('Delete this segment?'), message: t('“{name}” and its efforts go. If it came from a suggestion, the suggestion is offered again.', { name }), confirm: t('Delete'), danger: true }))) onDelete(def); };
  return (
    // In the middle of the screen, as every editor of the app ("edit zawsze pokazuje popup na srodku ...
    // edytowane segmentow tez tam przenies"; ADR "One way to add, edit and delete"): Cancel or Esc closes it.
    <>
    <div className="edit-backdrop" onClick={onClose}>
      <div ref={box} tabIndex={-1} className="edit-dialog wide block-dialog" role="dialog" aria-modal="true" aria-label={t(title)} onClick={(e) => e.stopPropagation()}>
        <header className="edit-head">
          <EditGlyph kind="segment" />
          <div className="edit-head-text">
            <span className="edit-kind">{kept ? t('Segment') : t(title)}</span>
            <h2>{name || t('A segment of your rule')}</h2>
          </div>
          <button type="button" className="edit-close" aria-label={t('Close')} onClick={onClose}>✕</button>
        </header>
        <div className="edit-body">
        <RuleBuilder initial={rule as Rule} initialName={kept || def.name ? def.name : undefined} options={options} handle={handle} tolerances={tol} footer={(s) => (
          <>
            {/* Delete, Cancel and Save, the words of every editor of the app ("delete segment -> tekst ujednolic .. poprostu delete"; ADR "One way to add, edit and delete"). */}
            {kept && onDelete && <button type="button" className="btn danger edit-delete" onClick={remove}>{t('Delete')}</button>}
            <button type="button" className="btn" onClick={onClose}>{t('Cancel')}</button>
            <button type="button" className="btn primary" disabled={!s.segments} onClick={() => onSave({ ...one, name: s.name, params: { type: 'rule', ...s.rule }, tolerances: tol })}>{t('Save')}</button>
          </>
        )} />
        </div>
      </div>
    </div>
    {/* Beside the editor, not in it: a click beside the confirmation does not close the editor too. */}
    {confirmDialog}
    </>
  );
}
