import type {UI} from './context';
import type {Document} from './model';

export const initialUI: UI = {page:'storyboard', selected:''};

export function readRoute(location: Pick<Location, 'hash'>, previous?: UI) {
  const [path, query] = location.hash.slice(1).split('?');
  const match = /^\/modules\/([^/]+)(?:\/[^/]+)?\/?$/.exec(path);
  if (!match) return;
  let id: string;
  try { id = decodeURIComponent(match[1]); } catch { return; }
  const storyboardPhase = new URLSearchParams(query).get('phase') ?? undefined;
  return {id, ui:{...initialUI, ...previous, storyboardPhase}};
}

export function editorURL(doc: Document, ui: UI) {
  const phase = doc.phases.find(row => row.id === ui.storyboardPhase) ?? doc.phases[0];
  return '/modules/' + encodeURIComponent(doc.id) + '/storyboard' + (phase ? '?' + new URLSearchParams({phase:phase.id}) : '');
}

const browserURL = () => window.location.pathname + window.location.search + window.location.hash;

export class EditorHistory {
  private index = window.history.state?.editorIndex ?? 0;
  private url = browserURL();

  atCurrentEntry() {
    return this.url === browserURL() && this.index === window.history.state?.editorIndex;
  }

  commit(url: string, mode: 'push' | 'replace', ui?: UI) {
    url = window.location.pathname + window.location.search + (url === '/' ? '' : '#' + url);
    const history = window.history;
    const push = mode === 'push' && url !== browserURL();
    this.index = (history.state?.editorIndex ?? this.index) + (push ? 1 : 0);
    this.url = url;
    const state = {editorIndex:this.index, ui};
    if (push) history.pushState(state, '', url);
    else history.replaceState(state, '', url);
  }

  // popstate fires after the browser has moved. Undo a refused move without losing either entry.
  restore() {
    const index = window.history.state?.editorIndex;
    if (typeof index === 'number' && index !== this.index) window.history.go(this.index - index);
    else window.history.replaceState({editorIndex:this.index}, '', this.url);
  }
}
