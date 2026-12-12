// Saves and reads feature questionnaire answers. Answers belong to the signed-in email, not a household.
import { questionIds, otherIdeasId, type Choice, type FeatureVote, type QuestionnaireData } from '../shared/questionnaire'
import { UserError, type Db } from './store'

const validChoices = new Set<string>(['want', 'maybe', 'skip'])

export async function getQuestionnaire(db: Db, email: string): Promise<QuestionnaireData> {
  const votes = await db.all<FeatureVote>(
    'select email, question_id, choice, comment, updated_at from feature_votes order by email, question_id')
  return { me: email, votes }
}

export async function saveFeatureVote(
  db: Db, email: string, input: { questionId: string; choice: unknown; comment: unknown },
) {
  if (!questionIds.has(input.questionId)) throw new UserError('That question does not exist.')
  let choice: Choice | null = null
  if (input.choice !== null && input.choice !== undefined) {
    if (typeof input.choice !== 'string' || !validChoices.has(input.choice)) throw new UserError('Pick one of the answers.')
    choice = input.choice as Choice
  }
  if (input.questionId === otherIdeasId) choice = null
  const comment = typeof input.comment === 'string' && input.comment.trim() ? input.comment.trim() : null
  if (comment && comment.length > 1000) throw new UserError('Keep the note under 1,000 characters.')
  const updatedAt = new Date().toISOString()
  await db.batch([{
    sql: `insert into feature_votes (id, email, question_id, choice, comment, updated_at) values (?, ?, ?, ?, ?, ?)
      on conflict (email, question_id) do update set choice = excluded.choice, comment = excluded.comment,
      updated_at = excluded.updated_at`,
    params: [crypto.randomUUID(), email, input.questionId, choice, comment, updatedAt],
  }])
  return { email, question_id: input.questionId, choice, comment, updated_at: updatedAt } satisfies FeatureVote
}
