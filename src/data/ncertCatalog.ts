import type { NcertClassLevel } from './ncertCatalogTypes';
import { NCERT_PRIMARY } from './ncertPrimary';
import { NCERT_MIDDLE } from './ncertMiddle';
import { NCERT_SECONDARY } from './ncertSecondary';
import { NCERT_SENIOR } from './ncertSenior';

export type { NcertBook, NcertClassLevel } from './ncertCatalogTypes';

export const NCERT_CLASSES: NcertClassLevel[] = [
  ...NCERT_PRIMARY,
  ...NCERT_MIDDLE,
  ...NCERT_SECONDARY,
  ...NCERT_SENIOR,
];

export const NCERT_TOTAL_BOOKS = NCERT_CLASSES.reduce((sum, c) => sum + c.books.length, 0);
export const NCERT_TOTAL_CHAPTERS = NCERT_CLASSES.reduce(
  (sum, c) => sum + c.books.reduce((bSum, b) => bSum + b.chapters.length, 0),
  0
);
