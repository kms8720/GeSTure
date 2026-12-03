import fs from 'node:fs';
import path from 'node:path';
import { CloudSentence, EMPTY_WORD_CLOUD, WordCloudState, sentenceText, sentenceWords } from '../shared/wordCloud.js';
import { isAllowedOutput } from './wordCorrection.js';
import { createFallbackSentence, schoolFallbackSentences, SentenceOptions, validateModelSentence } from './sentenceComposition.js';
import { repeatsRecentForm } from './schoolPoetry.js';
import { EXHIBITION_THEME, ExhibitionProfile, SCHOOL_THEME } from '../shared/exhibitionTheme.js';
export { generateCloudSentence } from './sentenceComposition.js';

const MAX_WORDS = 50;
const MAX_SENTENCES = 80;
const RECENT_SCHOOL_LINES = 12;

type Options = {
  file: string;
  profile?: ExhibitionProfile;
  onChange?: (state: WordCloudState) => void;
  generate?: (words: string[], signal: AbortSignal, options: SentenceOptions & { avoidSentences: string[] }) => Promise<CloudSentence | null>;
  debounceMs?: number;
  random?: () => number;
  autoGenerateMs?: number;
};

/** 새 입력은 반드시 포함하고, 나머지는 전체 기록에서 중복 없이 같은 확률로 뽑는다. */
export function chooseSentenceWords(words: string[], requiredWord?: string, random = Math.random): string[]
{
  const pool = [...new Set(words)];
  if (pool.length < 2) return [];
  const picked: string[] = [];
  if (requiredWord && pool.includes(requiredWord)) picked.push(...pool.splice(pool.indexOf(requiredWord), 1));
  while (picked.length < 2) picked.push(...pool.splice(Math.floor(random() * pool.length), 1));
  return picked;
}

export class WordCloud
{
  private state: WordCloudState = structuredClone(EMPTY_WORD_CLOUD);
  private timer?: ReturnType<typeof setTimeout>;
  private controller?: AbortController;
  private revision = 0;
  private autoTimer?: ReturnType<typeof setInterval>;
  private lastFinishedAt = 0;
  private pairPool: string[][] = [];
  private pairPoolWords = '';
  private lastPair = '';
  private removedTexts = new Set<string>();

  private poetryTurn = 0;

  private get themeId(): string
  {
    return this.options.profile === 'school' ? SCHOOL_THEME.id : EXHIBITION_THEME.id;
  }

  constructor(private options: Options)
  {
    if (!fs.existsSync(options.file)) return;
    try
    {
      const saved = JSON.parse(fs.readFileSync(options.file, 'utf8'));
      if (![1, 2].includes(saved.version) || !Array.isArray(saved.words) || !Array.isArray(saved.sentences)) throw new Error('잘못된 저장 형식');
      if (saved.sentenceTheme !== this.themeId && (saved.sentenceTheme === SCHOOL_THEME.id || this.options.profile === 'school'))
        throw new Error('다른 전시의 저장 파일입니다. 전시별 파일 경로를 확인하세요.');
      const words: string[] = [...new Set<string>(saved.words.filter((word: unknown) => typeof word === 'string' && isAllowedOutput(word)))].slice(-MAX_WORDS);
      const seedsOnly = this.options.profile === 'school' && saved.latestWord === '';
      const latestWord = seedsOnly || words.includes(saved.latestWord) ? saved.latestWord : words[words.length - 1] ?? '';
      this.state = { ...this.state, words, latestWord };
      this.state.sentenceRevision = Number.isSafeInteger(saved.sentenceRevision) && saved.sentenceRevision >= 0 ? saved.sentenceRevision : 0;
      this.poetryTurn = this.state.sentenceRevision;
      const sentences: CloudSentence[] = [];
      if (saved.version === 1)
      {
        this.ensureFallbackSentence();
        // 기존 고정 틀 문장은 따로 보존하고 전시 후보에서는 제외한다. 단어 기록은 이어 간다.
        const backup = `${options.file}.v1-backup`;
        if (!fs.existsSync(backup)) fs.copyFileSync(options.file, backup, fs.constants.COPYFILE_EXCL);
      }
      else if (saved.sentenceTheme !== this.themeId)
      {
        // 주제 검토를 거치지 않은 이전 문장은 보관만 하고 새 전시에서는 재생하지 않는다.
        this.ensureFallbackSentence();
        const backup = `${options.file}.before-${EXHIBITION_THEME.id}`;
        if (!fs.existsSync(backup)) fs.copyFileSync(options.file, backup, fs.constants.COPYFILE_EXCL);
      }
      else
      {
        let filteredSchoolLines = false;
        for (const entry of saved.sentences)
        {
          if (!Array.isArray(entry?.parts) || !entry.parts.every((piece: unknown) => piece && typeof (piece as { text?: unknown }).text === 'string' && typeof (piece as { source?: unknown }).source === 'string')) continue;
          let rebuilt: CloudSentence | null;
          if (entry.origin === 'template')
          {
            const sources = sentenceWords(entry);
            if (sources.length !== 2 || new Set(sources).size !== 2 || !sources.every((word) => words.includes(word))) continue;
            rebuilt = this.options.profile === 'school'
              ? schoolFallbackSentences(sources).find((line) => sentenceText(line) === sentenceText(entry)) ?? null
              : createFallbackSentence(sources);
            // 기본 문장은 명시적인 단어 위치로 복원한다. '장면'처럼 본문에도 있는 입력을 중복 노드로 읽지 않는다.
            if (rebuilt && sentenceText(rebuilt) !== sentenceText(entry)) rebuilt = null;
          }
          else if (entry.origin === 'model') rebuilt = validateModelSentence({ text: sentenceText(entry), words: sentenceWords(entry) }, words, this.options.profile);
          else continue;
          if (this.options.profile === 'school' && (!rebuilt || (saved.schoolDictionVersion !== 1 &&
              repeatsRecentForm(rebuilt, sentences.slice(-RECENT_SCHOOL_LINES)))))
          {
            filteredSchoolLines = true;
            continue;
          }
          if (!rebuilt) continue;
          if (!sentences.some((sentence) => sentence.id === rebuilt.id)) sentences.push(rebuilt);
        }
        if (filteredSchoolLines)
        {
          const backup = `${options.file}.before-school-diction`;
          try { fs.copyFileSync(options.file, backup, fs.constants.COPYFILE_EXCL); }
          catch (error) { if ((error as NodeJS.ErrnoException).code !== 'EEXIST') throw error; }
        }
      }
      if (saved.version === 2 && saved.sentenceTheme === this.themeId) this.state.sentences = sentences.slice(-MAX_SENTENCES);
      const latest = this.state.sentences[this.state.sentences.length - 1];
      if (latest) this.lastPair = this.pairKey(sentenceWords(latest));
    }
    catch (error)
    {
      this.state.storageAvailable = false;
      console.warn('단어 구름 기록을 읽지 못했습니다. 기존 파일은 보존합니다.', String(error));
    }
  }

  snapshot(): WordCloudState { return structuredClone(this.state); }

  /** 서버 한 곳에서만 돌린다. 화면 수와 무관하며 관객의 단어 생성 중에는 시작하지 않는다. */
  startAutoGeneration(ready = () => true): void
  {
    if (this.autoTimer) return;
    const interval = this.options.autoGenerateMs ?? 10_000;
    if (!Number.isFinite(interval) || interval <= 0) throw new Error('문장 자동 생성 간격은 양수여야 합니다.');
    const advance = () =>
    {
      if (!ready() || this.timer || this.controller || this.state.words.length < 2 || !this.options.generate ||
          Date.now() - this.lastFinishedAt < interval) return;
      void this.regenerate(true);
    };
    this.autoTimer = setInterval(advance, Math.min(interval, 1000));
    this.autoTimer.unref();
    advance();
  }

  stopAutoGeneration(): void
  {
    clearInterval(this.autoTimer);
    this.autoTimer = undefined;
  }

  private pairKey(words: string[]): string { return words.slice().sort().join('|'); }

  private nextAutomaticPair(): string[]
  {
    const signature = this.state.words.join('|');
    if (signature !== this.pairPoolWords || !this.pairPool.length)
    {
      this.pairPoolWords = signature;
      this.pairPool = this.state.words.flatMap((word, index) => this.state.words.slice(index + 1).map((other) => [word, other]));
    }
    // 한 바퀴 동안 같은 조합을 다시 뽑지 않고, 경계에서도 직전 조합을 피한다.
    const alternatives = this.pairPool.filter((words) => this.pairKey(words) !== this.lastPair);
    const choices = alternatives.length ? alternatives : this.pairPool;
    const chosen = choices[Math.floor((this.options.random ?? Math.random)() * choices.length)];
    this.pairPool.splice(this.pairPool.indexOf(chosen), 1);
    return chosen;
  }

  addWord(word: string): void
  {
    if (!isAllowedOutput(word)) return;
    this.cancelGeneration();
    this.state.latestWord = word;
    if (!this.state.words.includes(word)) this.state.words.push(word);
    this.state.words = this.state.words.slice(-MAX_WORDS);
    this.state.sentences = this.state.sentences.filter((sentence) => sentenceWords(sentence).every((source) => this.state.words.includes(source)));
    const words = chooseSentenceWords(this.state.words, word, this.options.random);
    this.ensureFallbackSentence(words);
    this.publish(true);
    if (this.state.words.length >= 2 && this.options.generate)
    {
      this.timer = setTimeout(() => { this.timer = undefined; void this.enrich(words); }, this.options.debounceMs ?? 700);
      this.timer.unref();
    }
  }

  async regenerate(automatic = false): Promise<void>
  {
    this.cancelGeneration();
    if (this.state.words.length < 2 || !this.options.generate) return;
    const words = automatic ? this.nextAutomaticPair() : chooseSentenceWords(this.state.words, undefined, this.options.random);
    this.ensureFallbackSentence(words);
    this.publish(true);
    await this.enrich(words, automatic);
  }

  removeWord(word: string): void
  {
    this.cancelGeneration();
    this.state.words = this.state.words.filter((entry) => entry !== word);
    this.state.sentences = this.state.sentences.filter((sentence) => !sentenceWords(sentence).includes(word));
    if (this.state.latestWord === word) this.state.latestWord = this.state.words[this.state.words.length - 1] ?? '';
    this.publish(true);
  }

  removeSentence(id: string): void
  {
    this.cancelGeneration();
    const removed = this.state.sentences.find((sentence) => sentence.id === id);
    if (removed) this.removedTexts.add(sentenceText(removed));
    if (this.removedTexts.size > MAX_SENTENCES) this.removedTexts.delete(this.removedTexts.values().next().value!);
    this.state.sentences = this.state.sentences.filter((sentence) => sentence.id !== id);
    this.publish(true);
  }

  cancelGeneration(): void
  {
    this.revision++;
    clearTimeout(this.timer);
    this.timer = undefined;
    this.controller?.abort();
    this.controller = undefined;
    if (this.state.generating) { this.state.generating = false; this.publish(false); }
  }

  private fallbackFor(words: string[], turn: number): CloudSentence | undefined
  {
    if (this.options.profile !== 'school') return createFallbackSentence(words);
    const choices = schoolFallbackSentences(words);
    const recent = this.state.sentences.slice(-RECENT_SCHOOL_LINES);
    for (let i = 0; i < choices.length; i++)
    {
      const choice = choices[(turn + i) % choices.length];
      if (!this.removedTexts.has(sentenceText(choice)) && !repeatsRecentForm(choice, recent)) return choice;
    }
  }

  private ensureFallbackSentence(words = chooseSentenceWords(this.state.words, this.state.latestWord, this.options.random)): void
  {
    if (this.state.sentences.some((sentence) => sentence.origin === 'model')) return;
    if (this.options.profile === 'school' && this.state.sentences.length) return;
    const fallback = words.length === 2 ? this.fallbackFor(words, this.poetryTurn) : undefined;
    this.state.sentences = fallback ? [fallback] : [];
  }

  private appendSentence(sentence: CloudSentence): void
  {
    // 새 결과를 마지막으로 옮겨 같은 문장이 다시 나와도 이번 입력의 결과를 먼저 보여 준다.
    this.state.sentences = this.state.sentences.filter((entry) =>
      entry.id !== sentence.id && (this.options.profile === 'school' || entry.origin === 'model'));
    this.state.sentences.push(sentence);
    this.state.sentences = this.state.sentences.slice(-MAX_SENTENCES);
    this.state.sentenceRevision++;
  }

  private async enrich(words: string[], automatic = false): Promise<void>
  {
    const revision = this.revision;
    const controller = new AbortController();
    this.controller = controller;
    this.lastPair = this.pairKey(words);
    this.pairPool = this.pairPool.filter((pair) => this.pairKey(pair) !== this.lastPair);
    this.state.generating = true;
    this.publish(false);
    const school = this.options.profile === 'school';
    const turn = this.poetryTurn++;
    const recent = school ? this.state.sentences.slice(-RECENT_SCHOOL_LINES) : [];
    let result: CloudSentence | null = null;
    try
    {
      const avoidSentences = [...this.state.sentences.map(sentenceText), ...this.removedTexts].filter((text) => words.every((word) => text.includes(word)));
      const generated = await this.options.generate!([...words], controller.signal, { avoidSentences, profile: this.options.profile, recent, turn });
      if (revision !== this.revision || controller.signal.aborted) return;
      result = generated && validateModelSentence({ text: sentenceText(generated), words: sentenceWords(generated) }, words, this.options.profile);
      if (result && (avoidSentences.includes(sentenceText(result)) || (school && repeatsRecentForm(result, recent)))) result = null;
    }
    catch { /* 실패해도 선택한 두 단어는 바꾸지 않고 함께 표현하는 기본 문장을 쓴다. */ }
    finally
    {
      if (revision === this.revision)
      {
        if (result) this.appendSentence(result);
        else if (!automatic || !this.state.sentences.length || school)
        {
          const fallback = this.fallbackFor(words, turn);
          if (fallback) this.appendSentence(fallback);
        }
        this.controller = undefined;
        this.state.generating = false;
        this.lastFinishedAt = Date.now();
        this.publish(true);
      }
    }
  }

  private publish(save: boolean): void
  {
    if (save && this.state.storageAvailable)
    {
      try
      {
        fs.mkdirSync(path.dirname(this.options.file), { recursive: true });
        fs.writeFileSync(`${this.options.file}.tmp`, JSON.stringify({ version: 2, sentenceTheme: this.themeId,
          schoolDictionVersion: this.options.profile === 'school' ? 1 : undefined, ...this.state, generating: false }), { mode: 0o600 });
        fs.renameSync(`${this.options.file}.tmp`, this.options.file);
      }
      catch (error) { this.state.storageAvailable = false; console.warn('단어 구름 기록 저장 실패:', String(error)); }
    }
    this.options.onChange?.(this.snapshot());
  }
}
