import { NCERT_CLASSES } from './ncertCatalog';
import type { FormulaSubject } from '../lib/studyApi';

export interface PcmChapterOption {
  id: string;
  classNum: number;
  subject: FormulaSubject;
  bookTitle: string;
  chapterNumber: number;
  title: string;
}

const SCIENCE_SUBJECT_RULES: Array<{ subject: FormulaSubject | 'Biology'; keywords: RegExp }> = [
  {
    subject: 'Biology',
    keywords:
      /\b(living|nutrition|respiration|transportation|reproduction|life processes|control and coordination|heredity|tissues|fundamental unit of life|crop production|microorganisms|conservation of plants|adolescence|forests|improvement in food|our environment|mindful eating|wastewater|wonderful world of science|nature's treasures)\b/i,
  },
  {
    subject: 'Chemistry',
    keywords:
      /\b(chemical|acids?|bases?|salts?|metals?|carbon|matter|atoms?|molecules?|coal|petroleum|combustion|flame|materials|states of water|separation|physical and chemical|chemical effects)\b/i,
  },
  {
    subject: 'Physics',
    keywords:
      /\b(motion|force|gravitation|work and energy|sound|light|human eye|electricity|electric current|magnetic|heat|pressure|friction|natural phenomena|magnets|measurement|temperature|beyond earth)\b/i,
  },
];

function classifyScienceChapter(chapterTitle: string): FormulaSubject | null {
  for (const rule of SCIENCE_SUBJECT_RULES) {
    if (rule.keywords.test(chapterTitle)) {
      return rule.subject === 'Biology' ? null : rule.subject;
    }
  }
  return null;
}

export const PCM_CLASSES = [12, 11, 10, 9, 8, 7, 6] as const;

export const PCM_CHAPTERS: PcmChapterOption[] = (() => {
  const result: PcmChapterOption[] = [];

  for (const cls of NCERT_CLASSES) {
    if (cls.classNum < 6) continue;
    for (const book of cls.books) {
      if (book.subject === 'Physics' || book.subject === 'Chemistry' || book.subject === 'Maths') {
        book.chapters.forEach((title, idx) => {
          result.push({
            id: `${book.id}-${idx + 1}`,
            classNum: cls.classNum,
            subject: book.subject as FormulaSubject,
            bookTitle: book.title,
            chapterNumber: idx + 1,
            title,
          });
        });
      } else if (book.subject === 'Science') {
        book.chapters.forEach((title, idx) => {
          const mapped = classifyScienceChapter(title);
          if (mapped) {
            result.push({
              id: `${book.id}-${idx + 1}`,
              classNum: cls.classNum,
              subject: mapped,
              bookTitle: book.title,
              chapterNumber: idx + 1,
              title,
            });
          }
        });
      }
    }
  }

  return result;
})();

export function getPcmChaptersFor(subject: FormulaSubject, classNum: number): PcmChapterOption[] {
  return PCM_CHAPTERS.filter((c) => c.subject === subject && c.classNum === classNum);
}

export const FORMULA_SUBJECT_COUNTS: Record<FormulaSubject, number> = {
  Physics: PCM_CHAPTERS.filter((c) => c.subject === 'Physics').length,
  Chemistry: PCM_CHAPTERS.filter((c) => c.subject === 'Chemistry').length,
  Maths: PCM_CHAPTERS.filter((c) => c.subject === 'Maths').length,
};
