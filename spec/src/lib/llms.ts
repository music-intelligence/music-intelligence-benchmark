// The specification as Markdown for language models (https://llmstxt.org).
import { getDocs, href, PARTS, VERSION, VERSION_DATE, APP, REPO, DISCORD, type Doc } from './nav';

export const SUMMARY =
  'The open specification of the Music Intelligence Benchmark (MIB), an independent benchmark of music AI: ten benchmark families in four areas, blind pairwise listening tests judged by people, Bradley–Terry rankings with 95% intervals, publication gates, and rules for independence from the providers it ranks.';

/** A page's Markdown, made readable on its own: MDX imports and figure components
 * removed, site-relative links made absolute. */
export function plain(doc: Doc, site: URL): string {
  return (doc.body ?? '')
    .replace(/^import .*$/gm, '')
    .replace(/^<[A-Z][\s\S]*?\/>\s*$/gm, '')
    .replace(/\]\((\/[^)]*)\)/g, (_, p) => `](${new URL(p, site).href})`)
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

export async function index(site: URL): Promise<string> {
  const docs = await getDocs();
  const lines = [
    '# Music Intelligence Benchmark: specification',
    '',
    `> ${SUMMARY}`,
    '',
    `Version ${VERSION}, ${VERSION_DATE}. A draft that changes in public: every change is in the [changelog](${new URL('/spec/changelog/', site).href}). The running benchmark, with live rankings and its own llms.txt, is at ${APP} (${APP}/llms.txt). Source: ${REPO}. Community: ${DISCORD}. Licence: the text is CC BY 4.0 (attribute as "Music Intelligence Benchmark (musicintelligence.xyz), CC BY 4.0"); the code is MIT.`,
    '',
    `The whole specification as one Markdown file: ${new URL('/llms-full.txt', site).href}`,
    '',
  ];
  for (const part of PARTS) {
    const inPart = docs.filter((d) => d.data.part === part.id);
    if (!inPart.length) continue;
    lines.push(`## ${part.label}`, '');
    for (const d of inPart) lines.push(`- [${d.data.code ? `${d.data.code} ` : ''}${d.data.title}](${new URL(href(d) + '/', site).href}): ${d.data.description}`);
    lines.push('');
  }
  return lines.join('\n');
}

export async function full(site: URL): Promise<string> {
  const docs = await getDocs();
  const out = [`# Music Intelligence Benchmark: specification ${VERSION} (${VERSION_DATE})`, '', `> ${SUMMARY}`, ''];
  for (const d of docs) {
    out.push(`---`, '', `# ${d.data.title}`, '', `Source: ${new URL(href(d) + '/', site).href}`, '', `> ${d.data.description}`, '', plain(d, site), '');
  }
  return out.join('\n');
}
