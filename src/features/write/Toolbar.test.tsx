import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, test } from 'bun:test';
import { renderToStaticMarkup } from 'react-dom/server';
import { Toolbar } from './Toolbar';

const BUTTON_LABELS = [
  '제목 1',
  '제목 2',
  '제목 3',
  '제목 4',
  '굵게',
  '기울임',
  '취소선',
  '인용구',
  '링크',
  '이미지',
  '코드 블록',
] as const;

const ICON_PATHS: Record<(typeof BUTTON_LABELS)[number], string | null> = {
  '제목 1': null,
  '제목 2': null,
  '제목 3': null,
  '제목 4': null,
  굵게: 'M15.6 10.79c.97-.67 1.65-1.77 1.65-2.79 0-2.26-1.75-4-4-4H7v14h7.04c2.09 0 3.71-1.7 3.71-3.79 0-1.52-.86-2.82-2.15-3.42zM10 6.5h3c.83 0 1.5.67 1.5 1.5s-.67 1.5-1.5 1.5h-3v-3zm3.5 9H10v-3h3.5c.83 0 1.5.67 1.5 1.5s-.67 1.5-1.5 1.5z',
  기울임: 'M10 4v3h2.21l-3.42 8H6v3h8v-3h-2.21l3.42-8H18V4z',
  취소선: 'M10 19h4v-3h-4v3zM5 4v3h5v3h4V7h5V4H5zM3 14h18v-2H3v2z',
  인용구: 'M6 17h3l2-4V7H5v6h3zm8 0h3l2-4V7h-6v6h3z',
  링크: 'M3.9 12c0-1.71 1.39-3.1 3.1-3.1h4V7H7c-2.76 0-5 2.24-5 5s2.24 5 5 5h4v-1.9H7c-1.71 0-3.1-1.39-3.1-3.1zM8 13h8v-2H8v2zm9-6h-4v1.9h4c1.71 0 3.1 1.39 3.1 3.1s-1.39 3.1-3.1 3.1h-4V17h4c2.76 0 5-2.24 5-5s-2.24-5-5-5z',
  이미지: 'M21 19V5c0-1.1-.9-2-2-2H5c-1.1 0-2 .9-2 2v14c0 1.1.9 2 2 2h14c1.1 0 2-.9 2-2zM8.5 13.5l2.5 3.01L14.5 12l4.5 6H5l3.5-4.5z',
  '코드 블록': 'M9.4 16.6L4.8 12l4.6-4.6L8 6l-6 6 6 6 1.4-1.4zm5.2 0l4.6-4.6-4.6-4.6L16 6l6 6-6 6-1.4-1.4z',
};

function buttonMarkup(html: string, label: string): string {
  const match = html.match(new RegExp(`<button\\b[^>]*\\baria-label="${label}"[^>]*>[\\s\\S]*?</button>`));
  expect(match, `button[aria-label="${label}"]`).not.toBeNull();
  return match?.[0] ?? '';
}

describe('write Toolbar icons', () => {
  test('renders classic Velog material icons on each formatting button', () => {
    const html = renderToStaticMarkup(<Toolbar onCommand={() => {}} onImageFile={() => {}} />);

    expect(html).not.toContain('lucide-');

    for (const label of BUTTON_LABELS) {
      const button = buttonMarkup(html, label);
      const path = ICON_PATHS[label];
      if (!path) continue;
      expect(button).toContain('<svg');
      expect(button).toContain('viewBox="0 0 24 24"');
      expect(button).toContain('fill="currentColor"');
      expect(button).toContain(path);
    }
  });

  test('굵게 and 코드 블록 use the velog-client path prefixes', () => {
    const html = renderToStaticMarkup(<Toolbar onCommand={() => {}} onImageFile={() => {}} />);
    expect(buttonMarkup(html, '굵게')).toContain('M15.6 10.79');
    expect(buttonMarkup(html, '코드 블록')).toContain('M9.4 16.6');
  });

  test('Toolbar source does not import lucide-react', () => {
    const source = readFileSync(join(import.meta.dir, 'Toolbar.tsx'), 'utf8');
    expect(source).not.toContain('lucide-react');
  });
});
