import { LEVELS, MASTERS } from '../fixtures.mjs';
import { CASES } from '../investigations.mjs';

const collections = {
  campaign: {path:'play/campaign',entries:LEVELS},
  investigation: {path:'play/investigations',entries:CASES},
  master: {path:'explore/masterworks',entries:MASTERS},
};

export function workbenchLink(mode, entry) {
  if (mode === 'sketch') return '#explore/lab';
  return `#${collections[mode].path}/${entry.id}`;
}

export function readStudioRoute(hash, startOnHome) {
  const path = hash.slice(1);
  if (!path && !startOnHome) return {mode:'campaign',entry:LEVELS[0]};
  if (path === 'explore/lab') return {mode:'sketch',entry:null};
  if (path === 'play' || path === 'explore') return {section:path};
  for (const [mode, collection] of Object.entries(collections)) {
    if (path === collection.path) return {mode,entry:collection.entries[0]};
    if (!path.startsWith(collection.path + '/')) continue;
    const entry = collection.entries.find(item => item.id === path.slice(collection.path.length + 1));
    return entry ? {mode,entry} : {section:collection.path.split('/')[0]};
  }
  return {section:'home'};
}
