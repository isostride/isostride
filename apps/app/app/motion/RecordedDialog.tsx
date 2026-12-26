import { useEffect, useState } from 'react';
import { t } from '@isostride/core/i18n';
import { localDay } from '@isostride/core/log';
import { getFile, recordedAt as timeInFile, setRecorded, type Summary } from '@isostride/core/motion';
import { Dialog } from './AnalysisPage';
import { usePlace } from './place';
import { notKept } from './words';

/** The time of day on this computer's clock, to the second, as a field of time holds it. */
const timeOf = (iso: string) => { const d = new Date(iso); return [d.getHours(), d.getMinutes(), d.getSeconds()].map(n => String(n).padStart(2, '0')).join(':'); };

/** A browser leaves out seconds that are 0. */
const full = (time: string) => time.length === 5 ? `${time}:00` : time;

/** The day of the recording, and the time where it is known: only by the time is the video set beside the watch. */
export function RecordedDialog({ summary, onClose }: { summary: Summary; onClose: () => void }) {
  const place = usePlace(), { id, recordedAt, recordedDay } = summary;
  // As it was opened: another tab may give the analysis another time meanwhile, which a Save of nothing leaves
  const [opened] = useState(() => ({ day: recordedAt ? localDay(recordedAt) : recordedDay ?? '', time: recordedAt ? timeOf(recordedAt) : '' }));
  const [day, setDay] = useState(opened.day), [time, setTime] = useState(opened.time);
  // What the camera wrote stays in the copy of the video, so a time changed by mistake can be taken from there again
  const [inFile, setInFile] = useState<string | null>(null);
  useEffect(() => {
    let live = true;
    void getFile(place, id, 'video').then(f => f ? timeInFile(f) : null).then(at => { if (live) setInFile(at); }, () => undefined);
    return () => { live = false; };
  }, [place, id]);
  const at = day && time ? new Date(`${day}T${time}`) : null, today = localDay(new Date().toISOString());
  const problem = time && !day ? t('Give the day as well.') : day > today || (at && at.getTime() > Date.now()) ? t('This is yet to come.') : null;
  const same = day === opened.day && time === opened.time;
  const save = async () => {
    // The seconds of the file's own time are finer than the field's
    try { if (!same) await setRecorded(place, id, at ? at.toISOString() : day || null); } catch { return notKept(); }
    onClose();
  };
  return (
    <Dialog title={t('When was it recorded?')} onClose={onClose}>
      {/* A field half filled in or out of its limits is told by the browser itself */}
      <form className="recorded" onSubmit={e => { e.preventDefault(); if (!problem) void save(); }}>
        <div className="recorded-fields">
          <label className="field"><span>{t('Day')}</span>
            <input type="date" className="input" min="2000-01-01" max={today} value={day} onChange={e => setDay(e.target.value)} /></label>
          <label className="field"><span>{t('Time, if you know it')}</span>
            <input type="time" className="input" step="1" value={time} onChange={e => setTime(full(e.target.value))} /></label>
        </div>
        {problem && <p className="warning" role="alert">{problem}</p>}
        <p className="note">{t('The day places the video in the calendar of the Log. By the time its run is found, and what the watch measured at that moment. A run you chose yourself stays.')}</p>
        {inFile && (day !== localDay(inFile) || time !== timeOf(inFile)) && (
          <button type="button" className="btn sm" onClick={() => { setDay(localDay(inFile)); setTime(timeOf(inFile)); }}>{t('Take the time from the file')}</button>
        )}
        <div className="dialog-foot">
          <button type="button" className="btn" onClick={onClose}>{t('Cancel')}</button>
          <button type="submit" className="btn primary" disabled={!!problem}>{t('Save')}</button>
        </div>
      </form>
    </Dialog>
  );
}
