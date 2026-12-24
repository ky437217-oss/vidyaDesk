export interface NcertBook {
  id: string;
  title: string;
  subject: string;
  medium?: string;
  chapters: string[];
}

export interface NcertClassLevel {
  classNum: number;
  label: string;
  stage: 'Primary' | 'Middle' | 'Secondary' | 'Senior Secondary';
  books: NcertBook[];
}
