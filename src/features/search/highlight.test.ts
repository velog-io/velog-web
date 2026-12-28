import { expect, test } from 'bun:test';
import { createSearchMatcher } from './highlight';

function hits(query: string, text: string) {
  return createSearchMatcher(query)(text).map(({ start, end }) => text.slice(start, end));
}

test('matches all terms and preserves original spelling and offsets after emoji', () => {
  expect(hits('  react React Router ', '📝React 라우터 · ROUTER / reactjs')).toEqual(['React', 'ROUTER', 'react']);
  expect(hits('React ReactJS', 'ReactJS')).toEqual(['ReactJS']);
  expect(hits(' ', '공백')).toEqual([]);
});

test('recognizes punctuation, spacing and Korean initials without interpreting query syntax', () => {
  expect(hits('Node.js', 'nodejs / Node JS / Node-JS / NODE.JS')).toEqual(['nodejs', 'Node JS', 'Node-JS', 'NODE.JS']);
  expect(hits('상태관리', '상태 관리와 상태_관리')).toEqual(['상태 관리', '상태_관리']);
  expect(hits('ㅂㄹㄱ', '벨로그에 올린 글')).toEqual(['벨로그']);
  expect(hits('C++ .NET [x] (.*)', 'C++ C# .NET [x] (.*)')).toEqual(['C++', '.NET', '[x]', '(.*)']);
});

test('allows a single edit within a word while avoiding noisy partial and short matches', () => {
  expect(hits('react', 'Recat React ReActt Ract Reakt Redux')).toEqual(['Recat', 'React', 'ReAct', 'Ract', 'Reakt']);
  expect(hits('리액트', '리엑트 컴포넌트')).toEqual(['리엑트']);
  expect(hits('next node Vue 2026', 'text code due 2025')).toEqual([]);
  expect(hits('recat', 'React로 시작')).toEqual(['React']);
});
