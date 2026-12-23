import './style.css';
import { renderUpdatePanel } from './ui/updatePanel.js';
import { renderDeployedPanel } from './ui/deployedPanel.js';
import { renderOneBitPanel } from './ui/onebitPanel.js';
import { renderRecursionPanel } from './ui/recursionPanel.js';
import { renderTwoBitPanel } from './ui/twobitPanel.js';
import { renderLimitPanel } from './ui/limitPanel.js';
import { mountLtHashChallenge } from './student-challenge.js';

type PanelKey = 'update' | 'deployed' | 'onebit' | 'recursion' | 'twobit' | 'limit' | 'challenge';

/** The Challenge hashes nothing until its tab is opened; everything else renders on first activation. */
const renderers: Record<PanelKey, (root: HTMLElement) => void> = {
  update: renderUpdatePanel,
  deployed: renderDeployedPanel,
  onebit: renderOneBitPanel,
  recursion: renderRecursionPanel,
  twobit: renderTwoBitPanel,
  limit: renderLimitPanel,
  challenge: (root) => {
    const mount = root.querySelector<HTMLElement>('#challenge');
    if (!mount) throw new Error('the Challenge mount point is missing');
    mountLtHashChallenge(mount);
  },
};

const rendered = new Set<PanelKey>();

function panelEl(key: PanelKey): HTMLElement {
  return document.getElementById(`panel-${key}`) as HTMLElement;
}

/**
 * Mount once and never again: a student's program, their results and their shared link all
 * live in the panel's own DOM, so redrawing it on a tab change would throw their work away.
 */
function ensureRendered(key: PanelKey): void {
  if (rendered.has(key)) return;
  renderers[key](panelEl(key));
  rendered.add(key);
}

function selectTab(key: PanelKey): void {
  const tabs = Array.from(document.querySelectorAll<HTMLButtonElement>('.tab-btn'));
  for (const tab of tabs) {
    const isActive = tab.dataset.panel === key;
    tab.setAttribute('aria-selected', String(isActive));
    tab.tabIndex = isActive ? 0 : -1;
    tab.classList.toggle('active', isActive);
    panelEl(tab.dataset.panel as PanelKey).hidden = !isActive;
  }
  ensureRendered(key);
}

/** Opening the Challenge by hand puts it in the address; any other tab takes it out again. */
const CHALLENGE_HASHES = ['#challenge', '#student-adversary', '#attack-challenge'];

function trackHash(key: PanelKey): void {
  if (key === 'challenge') {
    if (location.hash !== '#challenge' && !location.hash.startsWith('#share=')) {
      history.replaceState(null, '', `${location.pathname}${location.search}#challenge`);
    }
  } else if (CHALLENGE_HASHES.includes(location.hash) || location.hash.startsWith('#share=')) {
    history.replaceState(null, '', `${location.pathname}${location.search}`);
  }
}

function wireTabs(): void {
  const tabs = Array.from(document.querySelectorAll<HTMLButtonElement>('.tab-btn'));
  tabs.forEach((tab, i) => {
    tab.addEventListener('click', () => {
      const key = tab.dataset.panel as PanelKey;
      trackHash(key);
      selectTab(key);
      // A click also brings the panel's top to just under the sticky top bar (its scroll-margin-top).
      panelEl(key).scrollIntoView({ block: 'start' });
    });
    // Roving-tabindex arrow-key navigation across the tablist (WAI-ARIA pattern).
    tab.addEventListener('keydown', (e) => {
      let next = -1;
      if (e.key === 'ArrowRight') next = (i + 1) % tabs.length;
      else if (e.key === 'ArrowLeft') next = (i - 1 + tabs.length) % tabs.length;
      else if (e.key === 'Home') next = 0;
      else if (e.key === 'End') next = tabs.length - 1;
      if (next >= 0) {
        e.preventDefault();
        tabs[next].focus();
        const key = tabs[next].dataset.panel as PanelKey;
        trackHash(key);
        selectTab(key);
      }
    });
  });
}

/** The two older Challenge link names in the catalog, and a shared program, open this tab. */
function challengeFromHash(): PanelKey | null {
  if (location.hash === '#student-adversary' || location.hash === '#attack-challenge') {
    history.replaceState(null, '', `${location.pathname}${location.search}#challenge`);
    return 'challenge';
  }
  if (location.hash === '#challenge' || location.hash.startsWith('#share=')) return 'challenge';
  return null;
}

wireTabs();
selectTab(challengeFromHash() ?? 'update');
if (challengeFromHash() !== null) {
  // Mounted above, so the panel has its final height before the browser scrolls to it.
  document.getElementById('challenge')?.scrollIntoView({ block: 'start' });
}
window.addEventListener('hashchange', () => {
  if (challengeFromHash() === null) return;
  selectTab('challenge');
  document.getElementById('challenge')?.scrollIntoView({ block: 'start' });
});
