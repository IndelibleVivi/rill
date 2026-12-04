import { LEVELS, MASTERS } from '../fixtures.mjs';
import { CASES } from '../investigations.mjs';
import { STAGE_INSTRUMENTS } from './stage.mjs';

const collections = {
  stage: {path:'stage',entries:STAGE_INSTRUMENTS},
  campaign: {path:'play/campaign',entries:LEVELS},
  investigation: {path:'play/investigations',entries:CASES},
  master: {path:'explore/masterworks',entries:MASTERS},
};

export function workbenchLink(mode, entry) {
  if (mode === 'sketch') return '#explore/lab';
  return `#${collections[mode].path}/${entry.id}`;
}

export function readStudioRoute(hash) {
  const path = hash.slice(1);
  if (!path || path === 'stage') return {mode:'stage',entry:STAGE_INSTRUMENTS[0]};
  if (path === 'explore/lab') return {mode:'sketch',entry:null};
  if (path === 'play' || path === 'explore') return {section:path};
  for (const [mode, collection] of Object.entries(collections)) {
    if (path === collection.path) return {mode,entry:collection.entries[0]};
    if (!path.startsWith(collection.path + '/')) continue;
    const entry = collection.entries.find(item => item.id === path.slice(collection.path.length + 1));
    if(entry)return {mode,entry};
    return mode==='stage'?{mode,entry:collection.entries[0]}:{section:collection.path.split('/')[0]};
  }
  return {section:'home'};
}
