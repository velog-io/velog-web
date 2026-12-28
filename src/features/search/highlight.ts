type Match = { start: number; end: number };

const initials = 'ㄱㄲㄴㄷㄸㄹㅁㅂㅃㅅㅆㅇㅈㅉㅊㅋㅌㅍㅎ';

function pattern(term: string) {
  if (term.length >= 2 && [...term].every(char => initials.includes(char))) {
    return [...term].map(char => {
      // Each leading consonant spans 21 vowels × 28 final consonants.
      const first = 0xac00 + initials.indexOf(char) * 588;
      return `[${char}${String.fromCharCode(first)}-${String.fromCharCode(first + 587)}]`;
    }).join('');
  }

  // Accept Node.js / nodejs and 상태관리 / 상태 관리. Keep punctuation in C++, .NET, etc.
  const compact = term.replace(/(?<=[\p{L}\p{N}])[._-](?=[\p{L}\p{N}])/gu, '');
  if (/^[\p{L}\p{N}]{3,}$/u.test(compact)) return [...compact].join('[\\s._-]?');
  return term.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

// Permit one insertion, deletion, substitution or adjacent transposition within a word.
function oneEdit(a: string, b: string) {
  if (Math.abs(a.length - b.length) > 1) return false;
  // Avoid false positives like "node" in "code" or "next" in "text".
  if (a.length === 4 && a[0] !== b[0]) return false;
  let i = 0;
  while (i < a.length && a[i] === b[i]) i++;
  if (a.length > b.length) return a.slice(i + 1) === b.slice(i);
  if (a.length < b.length) return a.slice(i) === b.slice(i + 1);
  return a.slice(i + 1) === b.slice(i + 1) ||
    (a[i] === b[i + 1] && a[i + 1] === b[i] && a.slice(i + 2) === b.slice(i + 2));
}

export function createSearchMatcher(query: string) {
  const terms = [...new Set(query.trim().toLowerCase().split(/\s+/).filter(Boolean))];
  const literal = new RegExp(terms.sort((a, b) => b.length - a.length).map(pattern).join('|'), 'giu');
  // Short words, numbers and versions are too ambiguous for typo correction.
  const fuzzy = terms.filter(term => /^[a-z]{4,}$|^[가-힣]{3,}$/.test(term))
    .map(term => term.normalize('NFD'));

  return (text: string): Match[] => {
    if (!terms.length) return [];
    const matches = Array.from(text.matchAll(literal), match => ({
      start: match.index, end: match.index + match[0].length,
    }));
    if (!fuzzy.length) return matches;

    for (const word of text.matchAll(/[a-z]+|[가-힣]+/gi)) {
      const start = word.index;
      const end = start + word[0].length;
      if (matches.some(hit => hit.start < end && hit.end > start)) continue;
      const candidate = word[0].toLowerCase().normalize('NFD');
      if (fuzzy.some(term => oneEdit(term, candidate))) matches.push({ start, end });
    }
    return matches.sort((a, b) => a.start - b.start);
  };
}
