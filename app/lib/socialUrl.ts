// Turns "@handle", "instagram.com/handle" or a full link into a working link.

const BASE: Record<string, { site: RegExp; url: string }> = {
  instagram: { site: /(^|\.)instagram\.com$/i, url: 'https://www.instagram.com/' },
  facebook: { site: /(^|\.)(facebook|fb)\.com$/i, url: 'https://www.facebook.com/' },
  tiktok: { site: /(^|\.)tiktok\.com$/i, url: 'https://www.tiktok.com/@' },
};

export function socialUrl(network: string, value: string): string {
  const v = value.trim();
  if (/^https?:\/\//i.test(v)) return v;
  const base = BASE[network.toLowerCase()];
  if (!base) return `https://${v.replace(/^@/, '')}`;
  // "instagram.com/handle" without the https in front.
  if (base.site.test(v.split('/')[0])) return `https://${v}`;
  return base.url + encodeURIComponent(v.replace(/^@+/, '').replace(/\/+$/, ''));
}
