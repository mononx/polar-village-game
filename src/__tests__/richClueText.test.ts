import { describe, expect, it } from 'vitest';
import { parseClueRichText, stripClueFormatting } from '../components/RichClueText';
import { PUZZLE_REGISTRY } from '../puzzles/registry';
import { PHYSICAL_PUZZLES } from '../data/physicalPuzzles';
import { OFFICIAL_THINK_FIRST_RIDDLES } from '../data/officialSecretRiddles';

describe('RichClueText formatting parser', () => {
  it('parses bold, italic, green tags, and preserves plain text', () => {
    const sample =
      '一般文字 *斜體引文* **粗體線索** {{green|【解答：誰？】}} 結尾 *未閉合';
    const segs = parseClueRichText(sample);
    expect(segs).toEqual([
      { type: 'text', content: '一般文字 ' },
      { type: 'italic', content: '斜體引文' },
      { type: 'text', content: ' ' },
      { type: 'bold', content: '粗體線索' },
      { type: 'text', content: ' ' },
      { type: 'green', content: '【解答：誰？】' },
      { type: 'text', content: ' 結尾 *未閉合' },
    ]);
    expect(stripClueFormatting(sample)).toBe(
      '一般文字 斜體引文 粗體線索 【解答：誰？】 結尾 *未閉合',
    );
  });

  it('keeps formatted clue strings balanced across registry, physical puzzles, and riddles', () => {
    const allTexts = [
      ...PUZZLE_REGISTRY.map((p) => p.postSolveClue ?? ''),
      ...PHYSICAL_PUZZLES.map((p) => p.postSolveClue ?? ''),
      ...OFFICIAL_THINK_FIRST_RIDDLES.map((r) => r.clueBody ?? ''),
    ].filter(Boolean);

    for (const txt of allTexts) {
      const stripped = stripClueFormatting(txt);
      expect(stripped).not.toContain('{{green|');
      expect(stripped).not.toContain('}}');
      expect(stripped).not.toContain('**');
    }

    const taoR12 = PUZZLE_REGISTRY.find((p) => p.slug === 'tao-r1-2')!;
    expect(taoR12.postSolveClue).toContain('**【線索：逃生時機在 R4 降臨】');

    const blk01 = PHYSICAL_PUZZLES.find((p) => p.slug === 'blk-01')!;
    expect(blk01.postSolveClue).toContain('{{green|【解答：你們以往做過甚麼？】}}');

    const riddleBlk01 = OFFICIAL_THINK_FIRST_RIDDLES.find((r) => r.id === 'riddle_blk01')!;
    expect(riddleBlk01.clueBody).toContain('{{green|【解答：你們以往做過甚麼？】}}');

    const riddleBlk03 = OFFICIAL_THINK_FIRST_RIDDLES.find((r) => r.id === 'riddle_blk03')!;
    expect(riddleBlk03.clueBody).toContain('**【線索：力量為何匯聚煙囪屋？】');
  });
});
