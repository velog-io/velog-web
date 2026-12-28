import { optimizeImage, optimizeImagesFromPost } from '../optimizeImage';
import { visit, SKIP } from 'unist-util-visit';
import type { Root } from 'hast';
import { unified } from 'unified';
import remarkParse from 'remark-parse';
import remarkGfm from 'remark-gfm';
import remarkBreaks from 'remark-breaks';
import remarkMath from 'remark-math';
import remarkRehype from 'remark-rehype';
import rehypeRaw from 'rehype-raw';
import rehypeSlug from 'rehype-slug';
import rehypeKatex from 'rehype-katex';
import rehypeStringify from 'rehype-stringify';
import sanitizeHtml from 'sanitize-html';
import embedPlugin from './embedPlugin';
import prismPlugin from './prismPlugin';
import katexWhitelist from './katexWhitelist';

export type TocHeading = {
  id: string;
  text: string;
  level: number;
};

const previewBlocks = new Set(['h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'p', 'li', 'tr', 'pre', 'hr', 'div']);
const isSSR = import.meta.env.SSR ?? typeof window === 'undefined';
const ignoredSsrMathWarnings = new Set(['unicodeTextInMathMode', 'unknownSymbol', 'symbolNotInFont']);

// Reserve foreign elements and inline layout styles for generated math.
function restrictAuthorMarkup({ preview, nofollowLinks }: { preview: boolean; nofollowLinks: boolean }) {
  return (tree: Root) => {
    visit(tree, 'element', (node, index, parent) => {
      if (parent && index !== undefined && katexWhitelist.tags.includes(node.tagName)) {
        parent.children.splice(index, 1);
        return [SKIP, index];
      }
      // Reference-style images resolve only after Markdown parsing.
      if (node.tagName === 'img' && typeof node.properties.src === 'string') {
        node.properties.src = optimizeImage(node.properties.src);
      }
      if (nofollowLinks && node.tagName === 'a' && node.properties.href) {
        const rel = Array.isArray(node.properties.rel) ? node.properties.rel : [];
        node.properties.rel = ['ugc', 'nofollow', ...rel.filter(token => !/^(ugc|nofollow)$/i.test(String(token)))];
      }
      delete node.properties.style;
      if (preview) {
        // Only parser positions can supply scroll targets, never author HTML.
        delete node.properties.dataSourceLine;
        // Inline media belongs to the paragraph's sequence of line breaks.
        const media = (node.tagName === 'img' || node.tagName === 'iframe') && parent?.type === 'root';
        if (node.position && (media || previewBlocks.has(node.tagName))) {
          node.properties.dataSourceLine = node.position.start.line;
        }
      }
    });
  };
}

function stripTags(html: string): string {
  return html
    .replace(/<[^>]+>/g, '')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .trim();
}

function extractHeadings(html: string): TocHeading[] {
  const headings: TocHeading[] = [];
  const headingRegex = /<h([1-3])([^>]*)>([\s\S]*?)<\/h\1>/gi;
  let match: RegExpExecArray | null;

  while ((match = headingRegex.exec(html)) !== null) {
    const level = Number(match[1]);
    const attrs = match[2] ?? '';
    const idMatch = attrs.match(/\sid=["']([^"']+)["']/i);
    const text = stripTags(match[3] ?? '');
    if (!idMatch || !text) continue;
    headings.push({
      id: idMatch[1],
      text,
      level,
    });
  }

  return headings;
}

function wrapWideTables(html: string): string {
  return html.replace(/<table\b[\s\S]*?<\/table>/gi, (table) => `<div class="table-scroll">${table}</div>`);
}

export function sanitizeMarkdownHtml(html: string, preview = false): string {
  return sanitizeHtml(html, {
    allowedTags: [
      'h1',
      'h2',
      'h3',
      'h4',
      'h5',
      'h6',
      'blockquote',
      'p',
      'a',
      'ul',
      'ol',
      'nl',
      'li',
      'b',
      'i',
      'strong',
      'em',
      'strike',
      's',
      'del',
      'code',
      'hr',
      'br',
      'div',
      'table',
      'thead',
      'caption',
      'tbody',
      'tr',
      'th',
      'td',
      'pre',
      'iframe',
      'span',
      'img',
      'input',
      ...katexWhitelist.tags,
    ],
    transformTags: {
      img: sanitizeHtml.simpleTransform('img', { loading: 'lazy', decoding: 'async' }),
    },
    allowedAttributes: {
      a: ['href', 'name', 'target', 'rel'],
      img: ['src', 'alt', 'width', 'height', 'loading', 'decoding'],
      iframe: [
        'src',
        'allow',
        'allowfullscreen',
        'scrolling',
        'class',
        'sandbox',
        'frameborder',
        'allowtransparency',
        'title',
      ],
      '*': ['class', 'id', 'aria-hidden', ...(preview ? ['data-source-line'] : [])],
      span: ['style'],
      input: ['type'],
      ol: ['start'],
      ...katexWhitelist.attributes,
    },
    allowedStyles: {
      '*': {
        color: [
          /^#(0x)?[0-9a-f]+$/i,
          /^rgb\(\s*(\d{1,3})\s*,\s*(\d{1,3})\s*,\s*(\d{1,3})\s*\)$/,
        ],
        'text-align': [/^left$/, /^right$/, /^center$/],
      },
      span: {
        ...katexWhitelist.styles,
      },
    },
    allowedIframeHostnames: ['www.youtube.com', 'codesandbox.io', 'codepen.io'],
    allowedSchemes: ['http', 'https', 'ftp', 'mailto', 'blob'],
    disallowedTagsMode: 'discard',
  });
}

export async function renderMarkdown(
  markdown: string,
  { preview = false, nofollowLinks = false } = {},
): Promise<{ html: string; headings: TocHeading[] }> {
  const file = await unified()
    .use(remarkParse)
    .use(remarkGfm)
    .use(remarkBreaks)
    .use(remarkMath)
    .use(embedPlugin)
    .use(prismPlugin)
    .use(remarkRehype, { allowDangerousHtml: true })
    .use(rehypeRaw)
    .use(restrictAuthorMarkup, { preview, nofollowLinks })
    .use(rehypeSlug)
    .use(rehypeKatex, {
      strict(code) {
        return isSSR && ignoredSsrMathWarnings.has(code) ? 'ignore' : 'warn';
      },
    })
    .use(rehypeStringify, { allowDangerousHtml: true })
    .process(optimizeImagesFromPost(markdown));

  const html = wrapWideTables(sanitizeMarkdownHtml(String(file), preview));
  const headings = extractHeadings(html);

  return { html, headings };
}
