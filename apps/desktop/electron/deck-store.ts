import { randomUUID } from 'node:crypto';
import { deckSchema, type Deck } from '@edu/document-export';
import { z } from 'zod';
import type { LocalDb } from './local-db.js';

const now = () => new Date().toISOString();
const idSchema = z.string().uuid();

export interface DeckSummary { id: string; title: string; subject: string; grade: number | null; slideCount: number; updatedAt: string }

/** Kho bài trình chiếu cục bộ (SQLite), dùng được khi ngoại tuyến. */
export class DeckStore {
  constructor(private db: LocalDb) {}

  list(): DeckSummary[] {
    return this.db
      .all<{ id: string; title: string; subject: string; grade: number | null; slide_count: number; updated_at: string }>(
        'SELECT id, title, subject, grade, slide_count, updated_at FROM decks ORDER BY updated_at DESC',
      )
      .map((r) => ({ id: r.id, title: r.title, subject: r.subject, grade: r.grade, slideCount: r.slide_count, updatedAt: r.updated_at }));
  }

  get(id: unknown): { id: string; deck: Deck; updatedAt: string } {
    const r = this.db.all<{ id: string; data: string; updated_at: string }>('SELECT id, data, updated_at FROM decks WHERE id = ?', [idSchema.parse(id)])[0];
    if (!r) throw new Error('Không tìm thấy bài trình chiếu.');
    return { id: r.id, deck: deckSchema.parse(JSON.parse(r.data)), updatedAt: r.updated_at };
  }

  save(id: unknown, input: unknown): string {
    const deck = deckSchema.parse(input);
    const ids = new Set(deck.slides.map((s) => s.id));
    if (ids.size !== deck.slides.length) throw new Error('Mã slide bị trùng.');
    for (const s of deck.slides) if (s.layout === 'quiz' && s.quiz && s.quiz.answerIndex >= s.quiz.options.length) throw new Error(`Slide "${s.title || s.id}": đáp án nằm ngoài các phương án.`);
    const key = id === null || id === undefined ? randomUUID() : idSchema.parse(id);
    const t = now();
    this.db.tx((run) =>
      run(
        `INSERT INTO decks (id, title, subject, grade, slide_count, data, created_at, updated_at) VALUES (?,?,?,?,?,?,?,?)
         ON CONFLICT(id) DO UPDATE SET title=excluded.title, subject=excluded.subject, grade=excluded.grade, slide_count=excluded.slide_count,
           data=excluded.data, updated_at=excluded.updated_at`,
        [key, deck.title, deck.subject, deck.grade, deck.slides.length, JSON.stringify(deck), t, t],
      ),
    );
    return key;
  }

  delete(id: unknown): void {
    const key = idSchema.parse(id);
    this.db.tx((run) => run('DELETE FROM decks WHERE id = ?', [key]));
  }
}
