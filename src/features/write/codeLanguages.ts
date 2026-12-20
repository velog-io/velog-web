import { LanguageDescription } from '@codemirror/language';
import { languages } from '@codemirror/language-data';

/**
 * Resolve a fenced-code info string to a CodeMirror language.
 * Matches the catalog name and aliases, then file extensions such as `py` and `rs`.
 */
export function matchCodeLanguage(info: string): LanguageDescription | null {
  const token = /\S*/.exec(info)?.[0]?.toLowerCase() ?? '';
  if (!token) return null;
  return (
    LanguageDescription.matchLanguageName(languages, token) ??
    languages.find((language) => language.extensions.some((ext) => ext.toLowerCase() === token)) ??
    null
  );
}
