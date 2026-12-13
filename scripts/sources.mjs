import { parseHTML } from 'linkedom';
import { createHash } from 'node:crypto';

export const normalize = value => String(value).replace(/\s+/gu, ' ').trim();
const host = value => new URL(value).hostname.replace(/^www\./, '');

export function sourceText(html) {
  const { document } = parseHTML(html);
  const links = [...document.querySelectorAll('a[href]')].map(a => ({ href: a.getAttribute('href'), text: normalize(a.textContent) }));
  document.querySelectorAll('script,style,noscript,svg,template').forEach(node => node.remove());
  document.querySelectorAll('br,p,div,li,td,th,h1,h2,h3,h4,section,article,header,footer,a,label').forEach(node => node.appendChild(document.createTextNode(' ')));
  const text = normalize((document.body?.textContent || document.documentElement?.textContent || ''));
  return { text, links };
}

export async function fetchSource(url, allowedHosts, fetcher = fetch) {
  try {
    let current = url;
    let response;
    // Check every redirect before requesting it, including redirects to login hosts.
    for (let hop = 0; hop < 5; hop++) {
      const parsed = new URL(current);
      if (!['https:', 'http:'].includes(parsed.protocol) || parsed.username || parsed.password || !allowedHosts.has(host(current))) throw new Error('Redirect outside configured official hosts');
      response = await fetcher(current, { redirect: 'manual', signal: AbortSignal.timeout(20000), headers: { 'User-Agent': 'OINARI-Fashion-Calendar/1.0 (public event dates and press registration)' } });
      if (![301, 302, 303, 307, 308].includes(response.status)) break;
      const location = response.headers.get('location');
      if (!location || hop === 4) throw new Error('Redirect limit');
      current = new URL(location, current).href;
    }
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    const contentType = response.headers.get('content-type') || '';
    if (!/text\/html|application\/xhtml\+xml|text\/plain/i.test(contentType)) throw new Error('Unsupported content type');
    const chunks = [];
    let size = 0;
    for await (const chunk of response.body) {
      size += chunk.length;
      if (size > 2000000) throw new Error('Page exceeds 2 MB');
      chunks.push(chunk);
    }
    const bytes = Buffer.concat(chunks);
    const charset = contentType.match(/charset=["']?([^\s;"']+)/i)?.[1] || bytes.toString('latin1',0,1500).match(/charset=["']?([^\s;"'/>]+)/i)?.[1] || 'utf-8';
    const { text, links } = sourceText(new TextDecoder(charset).decode(bytes));
    if (text.length < 100 || /just a moment|verify you are human|access denied|enable javascript and cookies/i.test(text.slice(0,3000))) throw new Error('Page unavailable without interactive access');
    return { url, finalUrl: current, ok: true, text, links, sha256: createHash('sha256').update(text).digest('hex') };
  } catch (error) {
    return { url, ok: false, error: error.message };
  }
}

export async function collectSources(urls, mode, fetcher = fetch) {
  const allowedHosts = new Set(urls.map(host));
  const pages = [];
  const seen = new Set();
  const queue = [...new Set(urls)];
  // Daily: accreditation links. Weekly: also discover official schedule/news links.
  const relevant = mode === 'full' ? /accredit|press|photograph|register|schedule|calendar|202[7-9]|登録|取材|日程|プレス|미디어|프레스/i : /accredit|press|photograph|register|登録|取材|プレス|미디어|프레스/i;
  for (let i = 0; i < queue.length && pages.length < urls.length + 3; i++) {
    const url = queue[i];
    if (seen.has(url)) continue;
    seen.add(url);
    const page = await fetchSource(url, allowedHosts, fetcher);
    pages.push(page);
    if (!page.ok) continue;
    for (const a of page.links) {
      try {
        const target = new URL(a.href, page.finalUrl);
        target.hash = '';
        if (['https:', 'http:'].includes(target.protocol) && allowedHosts.has(host(target.href)) && relevant.test(a.text + ' ' + target.pathname) && !seen.has(target.href) && queue.length < urls.length + 3) queue.push(target.href);
      } catch { /* Ignore non-URL links. */ }
    }
  }
  return pages.map(({ links, ...page }) => page);
}
