// U+11AF encodes a single final ㄹ in a decomposed Hangul syllable.
const FINAL_RIEUL = '\u11AF';

export function hasMalformedConjugation(text: string): boolean
{
  const line = text.normalize('NFC');
  if (/됬|[았었였]는다/u.test(line)) return true;

  // '-는다' attaches to consonant-final stems other than ㄹ. Open stems use
  // '-ㄴ다' (쏘다 → 쏜다); ㄹ drops (울다 → 운다). Inspect the attached syllable
  // only: standalone '는다' (늘다) and the modifier '쏘는' are both valid.
  for (const [, preceding] of line.matchAll(/([가-힣])는다/gu))
  {
    const final = preceding.normalize('NFD')[2];
    if (!final || final === FINAL_RIEUL) return true;
  }
  return false;
}
