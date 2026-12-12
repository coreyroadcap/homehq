// Feature questionnaire answers, run against the real migrations on in-memory SQLite.
import { readdirSync, readFileSync } from 'node:fs'
import { DatabaseSync } from 'node:sqlite'
import { describe, expect, it } from 'vitest'
import { getQuestionnaire, saveFeatureVote } from './questionnaire'
import type { Db, Value } from './store'
import { compareVotes } from '../src/features/questionnaire/questionnaire'

function sqliteDb(): Db {
  const raw = new DatabaseSync(':memory:')
  const dir = new URL('../migrations/', import.meta.url)
  for (const file of readdirSync(dir).filter((n) => n.endsWith('.sql')).sort()) raw.exec(readFileSync(new URL(file, dir), 'utf8'))
  return {
    async all<T>(sql: string, ...params: Value[]) { return raw.prepare(sql).all(...params) as T[] },
    async batch(statements) { for (const { sql, params } of statements) raw.prepare(sql).run(...params) },
  }
}

const a = 'adult-a@example.com'
const b = 'adult-b@example.com'

describe('feature questionnaire', () => {
  it('keeps one answer per person per question and updates it', async () => {
    const db = sqliteDb()
    await saveFeatureVote(db, a, { questionId: 'tasks-capture', choice: 'maybe', comment: ' ' })
    await saveFeatureVote(db, a, { questionId: 'tasks-capture', choice: 'want', comment: 'Yes please' })
    await saveFeatureVote(db, b, { questionId: 'tasks-capture', choice: 'want', comment: null })
    const data = await getQuestionnaire(db, a)
    expect(data.me).toBe(a)
    expect(data.votes.map((v) => [v.email, v.choice, v.comment])).toEqual([[a, 'want', 'Yes please'], [b, 'want', null]])
  })

  it('rejects unknown questions and answers', async () => {
    const db = sqliteDb()
    await expect(saveFeatureVote(db, a, { questionId: 'nope', choice: 'want', comment: null })).rejects.toThrow('does not exist')
    await expect(saveFeatureVote(db, a, { questionId: 'tasks-capture', choice: 'yes', comment: null })).rejects.toThrow('Pick one')
    await expect(saveFeatureVote(db, a, { questionId: 'tasks-capture', choice: null, comment: 'x'.repeat(1001) })).rejects.toThrow('1,000')
  })

  it('compares both people and flags differences', async () => {
    const db = sqliteDb()
    await saveFeatureVote(db, a, { questionId: 'tasks-capture', choice: 'want', comment: null })
    await saveFeatureVote(db, b, { questionId: 'tasks-capture', choice: 'want', comment: null })
    await saveFeatureVote(db, a, { questionId: 'family-stickers', choice: 'skip', comment: null })
    await saveFeatureVote(db, b, { questionId: 'family-stickers', choice: 'maybe', comment: null })
    await saveFeatureVote(db, a, { questionId: 'ready-backups', choice: 'want', comment: null })
    const result = compareVotes(await getQuestionnaire(db, a))
    expect(result.partner).toBe(b)
    const rows = result.sections.flatMap((s) => s.rows)
    expect(rows.find((r) => r.question.id === 'tasks-capture')?.agreement).toBe('agree')
    expect(rows.find((r) => r.question.id === 'family-stickers')?.agreement).toBe('differ')
    expect(rows.find((r) => r.question.id === 'ready-backups')?.agreement).toBe('waiting')
    expect(result.counts).toMatchObject({ bothWant: 1, agree: 1, differ: 1, waiting: rows.length - 2 })
  })
})
