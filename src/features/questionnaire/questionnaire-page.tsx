import { useState } from 'react'
import { useSearchParams } from 'react-router'
import { ErrorMessage, Loading } from '@/components/ui/async-state'
import { cn } from '@/lib/utils'
import {
  choices, otherIdeasId, questionCount, sections, type Choice, type FeatureVote, type Question, type QuestionnaireData,
} from '@shared/questionnaire'
import {
  answeredCount, choiceLabel, compareVotes, nameFromEmail, useQuestionnaire, useSaveVote, type Agreement, type Comparison,
} from './questionnaire'

export function QuestionnairePage() {
  const query = useQuestionnaire()
  const [params, setParams] = useSearchParams()
  const view = params.get('view') === 'compare' ? 'compare' : 'answer'

  return (
    <div className="mx-auto max-w-2xl space-y-6">
      <header className="space-y-2">
        <h1 className="text-2xl font-semibold sm:text-3xl">What should HomeHQ do?</h1>
        <p className="text-muted-foreground">
          Each of you answers on your own. Then open Compare to see where you agree and what to talk about.
        </p>
      </header>
      <div role="tablist" aria-label="Questionnaire" className="grid grid-cols-2 rounded-lg border border-border bg-muted p-1">
        {(['answer', 'compare'] as const).map((tab) => (
          <button key={tab} type="button" role="tab" aria-selected={view === tab}
            className={cn('min-h-11 rounded-md text-sm font-medium text-muted-foreground',
              view === tab && 'bg-card text-foreground shadow-sm')}
            onClick={() => setParams(tab === 'compare' ? { view: 'compare' } : {}, { replace: true })}>
            {tab === 'answer' ? 'My answers' : 'Compare'}
          </button>
        ))}
      </div>
      {query.isPending ? <Loading>Loading the questions…</Loading>
        : query.error ? <ErrorMessage message={`The questionnaire could not be loaded. ${query.error.message}`} retry={() => void query.refetch()} />
          : view === 'answer' ? <AnswerView data={query.data} /> : <CompareView data={query.data} />}
    </div>
  )
}

function AnswerView({ data }: { data: QuestionnaireData }) {
  const mine = new Map(data.votes.filter((v) => v.email === data.me).map((v) => [v.question_id, v]))
  const answered = answeredCount(data)
  return (
    <div className="space-y-8">
      <div className="sticky top-[calc(3.5rem+env(safe-area-inset-top))] z-10 -mx-1 rounded-lg bg-background/95 px-1 py-2 backdrop-blur sm:top-20">
        <div className="flex items-baseline justify-between text-sm">
          <span className="font-medium">{answered} of {questionCount} answered</span>
          <span className="text-muted-foreground">Saves as you go</span>
        </div>
        <div className="mt-1.5 h-2 overflow-hidden rounded-full bg-muted" aria-hidden="true">
          <div className="h-full rounded-full bg-primary transition-all" style={{ width: `${(answered / questionCount) * 100}%` }} />
        </div>
      </div>
      {sections.map((section) => (
        <section key={section.id} aria-labelledby={`section-${section.id}`} className="space-y-3">
          <div>
            <h2 id={`section-${section.id}`} className="text-xl font-semibold">{section.title}</h2>
            <p className="text-sm text-muted-foreground">{section.intro}</p>
          </div>
          {section.questions.map((question) => (
            <QuestionCard key={question.id} question={question} vote={mine.get(question.id)} />
          ))}
        </section>
      ))}
      <section className="panel space-y-3" aria-labelledby="other-ideas">
        <h2 id="other-ideas" className="text-xl font-semibold">Anything else?</h2>
        <p className="text-sm text-muted-foreground">Ideas that aren’t on the list, or anything that bugs you about the app today.</p>
        <NoteField questionId={otherIdeasId} choice={null} initial={mine.get(otherIdeasId)?.comment ?? ''} label="Other ideas" rows={4} />
      </section>
      <p className="text-center text-sm text-muted-foreground">
        All done? <a className="font-medium text-primary underline" href="/questionnaire?view=compare">Compare answers</a>
      </p>
    </div>
  )
}

function QuestionCard({ question, vote }: { question: Question; vote: FeatureVote | undefined }) {
  const save = useSaveVote()
  const [noteOpen, setNoteOpen] = useState(Boolean(vote?.comment))
  const choice = save.isPending ? save.variables.choice : vote?.choice ?? null
  return (
    <fieldset className="panel space-y-3">
      <legend className="sr-only">{question.title}</legend>
      <div aria-hidden="true">
        <h3 className="font-semibold">{question.title}</h3>
        <p className="mt-0.5 text-sm text-muted-foreground">{question.detail}</p>
      </div>
      <div className="grid grid-cols-3 gap-2">
        {choices.map((option) => (
          <label key={option.value}
            className={cn('flex min-h-11 cursor-pointer items-center justify-center rounded-md border px-2 text-center text-sm font-medium has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-ring',
              choice === option.value ? choiceStyle[option.value] : 'border-input bg-background hover:bg-muted')}>
            <input type="radio" className="sr-only" name={question.id} value={option.value} checked={choice === option.value}
              onChange={() => save.mutate({ questionId: question.id, choice: option.value, comment: vote?.comment ?? null })} />
            {option.label}
          </label>
        ))}
      </div>
      {save.error && <p role="alert" className="text-sm text-red-700 dark:text-red-300">Not saved. {save.error.message}</p>}
      {noteOpen ? (
        <NoteField questionId={question.id} choice={vote?.choice ?? null} initial={vote?.comment ?? ''} label={`Note on ${question.title}`} />
      ) : (
        <button type="button" className="min-h-11 text-sm font-medium text-primary underline-offset-4 hover:underline" onClick={() => setNoteOpen(true)}>
          Add a note
        </button>
      )}
    </fieldset>
  )
}

const choiceStyle: Record<Choice, string> = {
  want: 'border-primary bg-primary text-primary-foreground',
  maybe: 'border-amber-500 bg-amber-100 text-amber-950 dark:bg-amber-900/60 dark:text-amber-50',
  skip: 'border-zinc-500 bg-zinc-200 text-zinc-900 dark:bg-zinc-700 dark:text-zinc-50',
}

function NoteField({ questionId, choice, initial, label, rows = 2 }: {
  questionId: string; choice: Choice | null; initial: string; label: string; rows?: number
}) {
  const save = useSaveVote()
  const [text, setText] = useState(initial)
  const dirty = text.trim() !== initial.trim()
  return (
    <div className="space-y-1">
      <label className="sr-only" htmlFor={`note-${questionId}`}>{label}</label>
      <textarea id={`note-${questionId}`} className="control w-full" rows={rows} maxLength={1000} value={text}
        placeholder="Optional note" onChange={(event) => setText(event.target.value)}
        onBlur={() => { if (dirty) save.mutate({ questionId, choice, comment: text }) }} />
      <p className="text-xs text-muted-foreground" aria-live="polite">
        {save.isPending ? 'Saving…' : save.error ? `Not saved. ${save.error.message}` : save.isSuccess && !dirty ? 'Saved' : ''}
      </p>
    </div>
  )
}

const agreementStyle: Record<Agreement, { label: string; className: string }> = {
  agree: { label: 'Agree', className: 'bg-primary/15 text-primary' },
  differ: { label: 'Talk about it', className: 'bg-amber-100 text-amber-950 dark:bg-amber-900/60 dark:text-amber-50' },
  waiting: { label: 'Waiting', className: 'bg-muted text-muted-foreground' },
}

function CompareView({ data }: { data: QuestionnaireData }) {
  const result = compareVotes(data)
  const [onlyDiffer, setOnlyDiffer] = useState(false)
  const partnerName = result.partner ? nameFromEmail(result.partner) : 'Your partner'
  return (
    <div className="space-y-6">
      {!result.partner && (
        <p className="panel text-sm">
          No answers from your partner yet. Send them this page’s link: <strong className="break-all">{window.location.origin}/questionnaire</strong>
        </p>
      )}
      <dl className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        {[
          ['Both want', result.counts.bothWant],
          ['Both don’t need', result.counts.bothSkip],
          ['Talk about it', result.counts.differ],
          ['Not answered by both', result.counts.waiting],
        ].map(([label, value]) => (
          <div key={label} className="panel !p-3">
            <dt className="text-xs text-muted-foreground">{label}</dt>
            <dd className="text-2xl font-semibold">{value}</dd>
          </div>
        ))}
      </dl>
      <label className="check">
        <input type="checkbox" checked={onlyDiffer} onChange={(event) => setOnlyDiffer(event.target.checked)} />
        Only show where you differ
      </label>
      {result.sections.map(({ section, rows }) => {
        const shown = onlyDiffer ? rows.filter((row) => row.agreement === 'differ') : rows
        if (!shown.length) return null
        return (
          <section key={section.id} className="space-y-3" aria-labelledby={`compare-${section.id}`}>
            <h2 id={`compare-${section.id}`} className="text-xl font-semibold">{section.title}</h2>
            <ul className="space-y-3">
              {shown.map((row) => <CompareRow key={row.question.id} row={row} partnerName={partnerName} />)}
            </ul>
          </section>
        )
      })}
      {onlyDiffer && result.counts.differ === 0 && <p className="text-muted-foreground">No differences so far.</p>}
      {(result.otherIdeas.mine?.comment || result.otherIdeas.theirs?.comment) && (
        <section className="panel space-y-2">
          <h2 className="text-xl font-semibold">Other ideas</h2>
          {result.otherIdeas.mine?.comment && <Note who="You" text={result.otherIdeas.mine.comment} />}
          {result.otherIdeas.theirs?.comment && <Note who={partnerName} text={result.otherIdeas.theirs.comment} />}
        </section>
      )}
    </div>
  )
}

function CompareRow({ row, partnerName }: { row: Comparison; partnerName: string }) {
  const badge = agreementStyle[row.agreement]
  return (
    <li className="panel space-y-2">
      <div className="flex items-start justify-between gap-3">
        <h3 className="font-semibold">{row.question.title}</h3>
        <span className={cn('shrink-0 rounded-full px-2.5 py-0.5 text-xs font-medium', badge.className)}>{badge.label}</span>
      </div>
      <dl className="grid grid-cols-2 gap-2 text-sm">
        <Answer who="You" vote={row.mine} />
        <Answer who={partnerName} vote={row.theirs} />
      </dl>
      {row.mine?.comment && <Note who="You" text={row.mine.comment} />}
      {row.theirs?.comment && <Note who={partnerName} text={row.theirs.comment} />}
    </li>
  )
}

function Answer({ who, vote }: { who: string; vote: FeatureVote | undefined }) {
  return (
    <div className="min-w-0 rounded-md bg-muted px-3 py-2">
      <dt className="truncate text-xs text-muted-foreground">{who}</dt>
      <dd className={cn('font-medium', !vote?.choice && 'text-muted-foreground')}>{choiceLabel(vote?.choice)}</dd>
    </div>
  )
}

function Note({ who, text }: { who: string; text: string }) {
  return <p className="text-sm whitespace-pre-line"><span className="font-medium">{who}:</span> {text}</p>
}
