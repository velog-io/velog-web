import { visit } from 'unist-util-visit';
import type { Plugin } from 'unified';
import type { Root, Code } from 'mdast';
import Prism from 'prismjs';

import 'prismjs/components/prism-markup';
import 'prismjs/components/prism-css';
import 'prismjs/components/prism-clike';
import 'prismjs/components/prism-javascript';
import 'prismjs/components/prism-typescript';
import 'prismjs/components/prism-markup-templating';
import 'prismjs/components/prism-jsx';
import 'prismjs/components/prism-tsx';
import 'prismjs/components/prism-bash';
import 'prismjs/components/prism-json';
import 'prismjs/components/prism-python';
import 'prismjs/components/prism-sql';
import 'prismjs/components/prism-yaml';
import 'prismjs/components/prism-go';
import 'prismjs/components/prism-rust';
import 'prismjs/components/prism-java';
import 'prismjs/components/prism-c';
import 'prismjs/components/prism-cpp';
import 'prismjs/components/prism-diff';
import 'prismjs/components/prism-markdown';

// Loading the comment renderer must not re-highlight the entire article.
Prism.manual = true;

const LANGUAGE_ALIASES: Record<string, string> = {
  js: 'javascript',
  ts: 'typescript',
  py: 'python',
  sh: 'bash',
  shell: 'bash',
  zsh: 'bash',
  yml: 'yaml',
  md: 'markdown',
  'c++': 'cpp',
  rs: 'rust',
  golang: 'go',
};

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function resolveLanguage(lang?: string | null): string | null {
  if (!lang) return null;
  const normalized = lang.trim().toLowerCase();
  if (!/^[a-z0-9_+.-]+$/.test(normalized)) return null;
  return Object.hasOwn(LANGUAGE_ALIASES, normalized) ? LANGUAGE_ALIASES[normalized] : normalized;
}

export function highlightCode(node: Code) {
  const lang = resolveLanguage(node.lang);
  const grammar = lang && Object.hasOwn(Prism.languages, lang) ? Prism.languages[lang] : undefined;
  let highlighted: string;
  if (lang && grammar && typeof grammar === 'object') {
    try {
      highlighted = Prism.highlight(node.value, grammar, lang);
    } catch {
      highlighted = escapeHtml(node.value);
    }
  } else {
    highlighted = escapeHtml(node.value);
  }
  return `<pre><code class="language-${lang ?? 'text'}">${highlighted}</code></pre>`;
}

const prismPlugin: Plugin<[], Root> = () => {
  return (tree) => {
    visit(tree, 'code', (node: Code) => {
      const htmlNode = node as unknown as { type: string; value: string };
      htmlNode.value = highlightCode(node);
      htmlNode.type = 'html';
    });
  };
};

export default prismPlugin;
