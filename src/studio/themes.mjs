/** Quiet Architecture: display pigments only; never part of RILL semantics. */
export const PALETTES = Object.freeze({
  paper: Object.freeze({
    bg:'#f1f3f0', ink:'#222725', muted:'#52605a', grid:'#b8c3bd',
    rail:'#303a36', railEdge:'#f9faf8', plate:'#e9ede8',
    brass:'#495650', drop:'#852d22', red:'#9e3528', blue:'#345e82', signal:'#a23528',
    outline:'#74817a', badge:'#fafbf9', zero:'#242b28', brassText:'#4d5a53',
    coolPlate:'#e3e9e9',
    locked:'#627069', atmosphereShade:'#a5b1a9', atmosphereLight:'#ffffff'
  }),
  dark: Object.freeze({
    bg:'#202722', ink:'#edf0e9', muted:'#b4c0b6', grid:'#485850',
    rail:'#d9e2d9', railEdge:'#272f2a', plate:'#2a352d',
    brass:'#b3c3b5', drop:'#ffb9a2', red:'#f39285', blue:'#9bc5e2', signal:'#f99e87',
    outline:'#85988a', badge:'#252d27', zero:'#eaf0eb', brassText:'#bccec0',
    coolPlate:'#2b3a3c',
    locked:'#99ada1', atmosphereShade:'#101611', atmosphereLight:'#9aa69f'
  })
});

export function getPalette(theme='paper') { return PALETTES[theme] || PALETTES.paper; }
