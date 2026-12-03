import fs from 'node:fs';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { SCHOOL_THEME } from '../shared/exhibitionTheme.js';

export const schoolStartingWords = ['손짓', '파도', '숨', '등불', '대답'];

// Link a complete seed snapshot into place only on first use. A second launch
// must never replace participant words, including an intentionally emptied cloud.
export function prepareSchoolArchive(file: string): void
{
  if (!fs.existsSync(file))
  {
    fs.mkdirSync(path.dirname(file), { recursive: true });
    const temp = file + '.' + randomUUID() + '.tmp';
    const initial = { version: 2, sentenceTheme: SCHOOL_THEME.id, words: schoolStartingWords,
      latestWord: '', sentences: [], sentenceRevision: 0 };
    try
    {
      fs.writeFileSync(temp, JSON.stringify(initial), { flag: 'wx', mode: 0o600 });
      try { fs.linkSync(temp, file); }
      catch (error) { if ((error as NodeJS.ErrnoException).code !== 'EEXIST') throw error; }
    }
    finally { fs.rmSync(temp, { force: true }); }
  }
  const saved = JSON.parse(fs.readFileSync(file, 'utf8'));
  if (saved?.sentenceTheme !== SCHOOL_THEME.id || saved.version !== 2 ||
      !Array.isArray(saved.words) || !Array.isArray(saved.sentences))
    throw new Error('학교 전시 기록을 확인해 주세요: ' + file);
}
