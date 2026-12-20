import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, test } from 'bun:test';
import { renderToString } from 'react-dom/server';
import { ToggleSwitch } from './ToggleSwitch';

describe('ToggleSwitch', () => {
  test('renders an accessible switch button', () => {
    const on = renderToString(
      <ToggleSwitch value={true} onChange={() => {}} name="notification" aria-label="댓글 알림" />,
    );
    const off = renderToString(
      <ToggleSwitch value={false} onChange={() => {}} aria-label="벨로그 업데이트 소식" />,
    );

    expect(on).toContain('type="button"');
    expect(on).toContain('role="switch"');
    expect(on).toContain('aria-checked="true"');
    expect(on).toContain('aria-label="댓글 알림"');
    expect(on).toContain('name="notification"');
    expect(off).toContain('aria-checked="false"');
    expect(off).not.toContain('type="checkbox"');
  });

  test('styles a sliding thumb without framer-motion', () => {
    const css = readFileSync(join(import.meta.dir, 'ToggleSwitch.module.css'), 'utf8');

    expect(css).toContain('width: 46px');
    expect(css).toContain('height: 24px');
    expect(css).toContain('border-radius: 18px');
    expect(css).toContain('padding: 2px');
    expect(css).toContain('#868e96');
    expect(css).toContain('var(--primary2)');
    expect(css).toContain('width: 20px');
    expect(css).toContain('height: 20px');
    expect(css).toContain('translateX(22px)');
    expect(css).toContain('transition: transform 200ms ease');
    expect(css).not.toContain('framer-motion');
  });
});
