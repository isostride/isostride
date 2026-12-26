import { useState } from 'react';
import { type Layers, LAYERS } from '@isostride/core/motion';
import { msg, t } from '@isostride/core/i18n';
import type { Text } from './text';
import { Icon } from './icons';
import { Menu } from './Menu';
import { readPref, writePref } from './prefs';

const LAYER_NAMES: Record<keyof Layers, Text> = {
  skeleton: msg('Skeleton'), angles: msg('Joint angles'), trunk: msg('Lean of the trunk'), ankleLean: msg('Lean of the whole body'),
};
const LAYERS_KEY = 'motion.layers';
function keptLayers(): Layers {
  const usual: Layers = { skeleton: true, angles: true, trunk: false, ankleLean: false };
  try { return { ...usual, ...JSON.parse(readPref(LAYERS_KEY) ?? '{}') as Partial<Layers> }; } catch { return usual; }
}

/** What is drawn over a video, kept in this browser between visits. */
export function useLayers(): [Layers, (next: Layers) => void] {
  const [layers, setLayers] = useState(keptLayers);
  return [layers, next => { setLayers(next); writePref(LAYERS_KEY, JSON.stringify(next)); }];
}

export function LayersMenu({ layers, onChange }: { layers: Layers; onChange: (next: Layers) => void }) {
  return (
    <Menu className="tool" title={<><Icon of="depth" size={16} />{t('Layers')}</>}>
      {LAYERS.map(l => (
        <label key={l} className="check"><input type="checkbox" checked={layers[l]} onChange={e => onChange({ ...layers, [l]: e.target.checked })} /><span>{t(LAYER_NAMES[l])}</span></label>
      ))}
    </Menu>
  );
}
