import { useSearchParams } from 'next/navigation';
import { useEffect } from 'react';
import { AnalysisPage } from './AnalysisPage';
import { Comparison } from './Comparison';
import { Library, StorageProblem } from './Library';
import { NewAnalysis } from './NewAnalysis';
import { useAnalyses } from './place';
import './motion.css';

export function MotionScreen() {
  const params = useSearchParams(), id = params.get('id'), view = params.get('view');
  const analyses = useAnalyses();
  useEffect(() => { scrollTo(0, 0); }, [id, view]);
  if (id) return <AnalysisPage key={id} id={id} />;
  if (view === 'new') return <NewAnalysis />;
  if (analyses === 'unreadable') return <StorageProblem />;
  if (view === 'compare') return <Comparison analyses={analyses} a={params.get('a')} b={params.get('b')} />;
  return <Library analyses={analyses} />;
}
