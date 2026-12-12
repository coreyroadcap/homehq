import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { apiGet, apiRpc } from '@/lib/api'
import {
  choices, otherIdeasId, sections, type Choice, type FeatureVote, type Question, type QuestionnaireData,
} from '@shared/questionnaire'

export const questionnaireKey = ['questionnaire'] as const

export function useQuestionnaire() {
  return useQuery({ queryKey: questionnaireKey, queryFn: () => apiGet<QuestionnaireData>('questionnaire') })
}

export function useSaveVote() {
  const client = useQueryClient()
  return useMutation({
    mutationFn: (input: { questionId: string; choice: Choice | null; comment: string | null }) =>
      apiRpc<FeatureVote>('save_feature_vote', {
        p_question_id: input.questionId, p_choice: input.choice, p_comment: input.comment,
      }),
    onSuccess: (vote) => {
      client.setQueryData<QuestionnaireData>(questionnaireKey, (data) => data && {
        ...data,
        votes: [...data.votes.filter((v) => !(v.email === vote.email && v.question_id === vote.question_id)), vote],
      })
    },
  })
}

export const choiceLabel = (choice: Choice | null | undefined) =>
  choices.find((c) => c.value === choice)?.label ?? 'No answer'

/** A short name from an email address, such as "corey" from "corey@example.com". */
export function nameFromEmail(email: string) {
  return email.split('@')[0] || email
}

export type Agreement = 'agree' | 'differ' | 'waiting'

export interface Comparison {
  question: Question
  mine: FeatureVote | undefined
  theirs: FeatureVote | undefined
  agreement: Agreement
}

/** Pairs my answers with the other person's for every question. */
export function compareVotes(data: QuestionnaireData) {
  const partner = data.votes.find((v) => v.email !== data.me)?.email ?? null
  const lookup = new Map(data.votes.map((v) => [`${v.email}\n${v.question_id}`, v]))
  const get = (email: string | null, id: string) => (email ? lookup.get(`${email}\n${id}`) : undefined)
  const rows = sections.map((section) => ({
    section,
    rows: section.questions.map((question): Comparison => {
      const mine = get(data.me, question.id)
      const theirs = get(partner, question.id)
      const agreement: Agreement = !mine?.choice || !theirs?.choice ? 'waiting'
        : mine.choice === theirs.choice ? 'agree' : 'differ'
      return { question, mine, theirs, agreement }
    }),
  }))
  const all = rows.flatMap((s) => s.rows)
  return {
    partner,
    sections: rows,
    otherIdeas: { mine: get(data.me, otherIdeasId), theirs: get(partner, otherIdeasId) },
    counts: {
      bothWant: all.filter((r) => r.agreement === 'agree' && r.mine?.choice === 'want').length,
      bothSkip: all.filter((r) => r.agreement === 'agree' && r.mine?.choice === 'skip').length,
      agree: all.filter((r) => r.agreement === 'agree').length,
      differ: all.filter((r) => r.agreement === 'differ').length,
      waiting: all.filter((r) => r.agreement === 'waiting').length,
    },
  }
}

export function answeredCount(data: QuestionnaireData) {
  return data.votes.filter((v) => v.email === data.me && v.choice).length
}
