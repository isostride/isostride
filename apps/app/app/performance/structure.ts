import { FITNESS_TABS, type FitnessTab, type FitnessView } from '@isostride/core/load';

/** The tabs and views of the Performance screen (core/load/views: the MCP server names them too), and their links. */
export const TABS = FITNESS_TABS;
export type Tab = FitnessTab;
export type View = FitnessView;

/** The link of a tab and view of the Performance screen. */
// i18n-ignore
export const performanceHref = (tab: string, view?: string) => `/performance${tab === 'overview' ? '' : `?tab=${tab}${view ? `&view=${view}` : ''}`}`;
