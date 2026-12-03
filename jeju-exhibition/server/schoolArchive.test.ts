import assert from 'node:assert/strict';
import { test } from 'node:test';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { prepareSchoolArchive, schoolStartingWords } from './schoolArchive.js';
import { isAllowedOutput } from './wordCorrection.js';

test('학교 전시 첫 시작에만 단어 다섯 개를 넣고 기존 관객 기록을 보존한다', () =>
{
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'gesture-school-archive-'));
  const file = path.join(dir, 'school', 'cloud.json');
  try
  {
    prepareSchoolArchive(file);
    const saved = JSON.parse(fs.readFileSync(file, 'utf8'));
    assert.deepEqual(saved.words, schoolStartingWords);
    assert.equal(new Set(saved.words).size, 5);
    assert.ok(schoolStartingWords.every(word => isAllowedOutput(word)));
    assert.deepEqual(fs.readdirSync(path.dirname(file)), ['cloud.json']);
    assert.equal(saved.latestWord, '');
    for (const words of [['구름'], []])
    {
      const changed = JSON.stringify({ ...saved, words, latestWord: words[0] ?? '' });
      fs.writeFileSync(file, changed);
      prepareSchoolArchive(file);
      assert.equal(fs.readFileSync(file, 'utf8'), changed);
    }
    for (const invalid of ['{', JSON.stringify({ ...saved, sentenceTheme: 'jeju-open-senses-v2' })])
    {
      fs.writeFileSync(file, invalid);
      assert.throws(() => prepareSchoolArchive(file));
      assert.equal(fs.readFileSync(file, 'utf8'), invalid);
    }
  }
  finally { fs.rmSync(dir, { recursive: true, force: true }); }
});
