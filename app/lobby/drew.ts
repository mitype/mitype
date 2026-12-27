// Has the club been drawn in this tab before? After its graphics crash twice, a
// browser keeps 3D away from the site until the member refreshes: that must not
// be mistaken for a device that cannot draw it. Loaded with the page: keep it small.

const KEY = 'seven_oaks_drew';
export function drewBefore(): boolean {
  try { return !!window.sessionStorage.getItem(KEY); } catch { return false; }
}
export function rememberDrew() {
  try { window.sessionStorage.setItem(KEY, '1'); } catch { /* ignore */ }
}

/** Consoles and TVs: their browsers get little memory, whatever the graphics chip. */
export function isConsole(agent: string): boolean {
  return /xbox|playstation|nintendo|smart-?tv|tizen|web0s|webos|bravia|\baft/i.test(agent);
}
