// The feature questionnaire: each adult says which planned features HomeHQ should have.
// Question ids are stored with answers, so keep them stable once released.

export const choices = [
  { value: 'want', label: 'Want it' },
  { value: 'maybe', label: 'Maybe' },
  { value: 'skip', label: 'Don’t need' },
] as const

export type Choice = (typeof choices)[number]['value']

export interface Question {
  id: string
  title: string
  detail: string
}

export interface QuestionSection {
  id: string
  title: string
  intro: string
  questions: Question[]
}

export const sections: QuestionSection[] = [
  {
    id: 'built',
    title: 'Already in HomeHQ',
    intro: 'These are built. Say if they are worth keeping as they are.',
    questions: [
      { id: 'built-calendar', title: 'Family calendar', detail: 'Monthly and weekly calendar with event text in each day, colors, and tagging which family members an event is for.' },
      { id: 'built-recurring', title: 'Repeating events', detail: 'Events that repeat (weekly practice, monthly appointments), with the choice to change one date or the whole series.' },
      { id: 'built-weather', title: 'Weather on the home screen', detail: 'Today’s forecast in 6-hour blocks with feels-like and rain, plus a 7-day weather page.' },
      { id: 'built-profiles', title: 'Family profiles', detail: 'Switch between family members on a device so the screen shows whose view it is.' },
      { id: 'built-theme', title: 'Automatic day and night look', detail: 'The app turns dark in the evening and light in the morning on its own.' },
      { id: 'built-idle-home', title: 'Go back to home when idle', detail: 'After 5 minutes untouched, a display returns to the home screen.' },
    ],
  },
  {
    id: 'tasks',
    title: 'Tasks and planning',
    intro: 'Next up. A shared to-do system for the two of you.',
    questions: [
      { id: 'tasks-capture', title: 'Quick capture', detail: 'Jot down a task in a couple of seconds and sort it out later.' },
      { id: 'tasks-backlog', title: 'Backlog', detail: 'One list of everything that needs doing but isn’t scheduled yet.' },
      { id: 'tasks-owner', title: 'Task owner', detail: 'Optionally assign a task to one of you. Either of you can still mark it done.' },
      { id: 'tasks-daily', title: 'Daily plan', detail: 'Pick today’s tasks, drag them into order, add time estimates and see the total for the day.' },
      { id: 'tasks-weekly', title: 'Weekly commitments', detail: 'A short list of what you want done this week, optionally pinned to a day.' },
      { id: 'tasks-subtasks', title: 'Subtasks', detail: 'Break a task into steps you check off one by one.' },
      { id: 'tasks-templates', title: 'Task templates', detail: 'Reusable checklists, like “Pack for a trip” or “Get ready for winter”.' },
      { id: 'tasks-actual-time', title: 'How long it really took', detail: 'When you finish, it asks how long it took (prefilled with the estimate), so estimates get better.' },
      { id: 'tasks-unfinished', title: 'Decide on unfinished tasks', detail: 'At the end of the day, choose what happens to anything not done, instead of it rolling over silently.' },
      { id: 'tasks-suggestions', title: 'Suggestions', detail: 'The app suggests what to work on and warns about clashes with events. You always decide.' },
      { id: 'tasks-undo', title: 'Edit and undo past tasks', detail: 'Fix a task marked done by mistake, or change its date or time later.' },
    ],
  },
  {
    id: 'maintenance',
    title: 'House, vehicles and maintenance',
    intro: 'Remembering, preparing for and recording upkeep on the house, cars and equipment.',
    questions: [
      { id: 'maint-assets', title: 'List of house systems and equipment', detail: 'HVAC, water heater, well, septic, softener, vehicles, mowers and so on, with model, serial number and photos.' },
      { id: 'maint-schedules', title: 'Service schedules', detail: 'Reminders by date, mileage or hours, or season, whichever comes first (for example, oil change every 5,000 miles or 6 months).' },
      { id: 'maint-meters', title: 'Mileage and hours log', detail: 'Record odometer readings and mower or leaf blower hours, even without a meter on the machine.' },
      { id: 'maint-due-tasks', title: 'Automatic tasks when service is due', detail: 'A heads-up when service is coming, and a task added to the backlog when it is due.' },
      { id: 'maint-parts', title: 'Parts for each job', detail: 'The exact filter, oil or part a job needs, marked On hand, Need to buy or Not sure.' },
      { id: 'maint-history', title: 'Service history', detail: 'A record of what was done, when, by whom, with notes and photos.' },
    ],
  },
  {
    id: 'family',
    title: 'Family coordination',
    intro: 'Small ways to keep each other in the loop at home.',
    questions: [
      { id: 'family-status', title: 'Status cards for the two of you', detail: 'Set where you are or what you’re up to (busy, out, available), with an optional end time.' },
      { id: 'family-checkin', title: '“Ya aight?” check-ins', detail: 'Tap the other person’s card to ask how they’re doing. They answer from a short scale, from “All good” to “Gonna lose it”.' },
      { id: 'family-feelings', title: 'Kids’ feelings', detail: 'Kids pick an emoji for how they feel. It clears overnight.' },
      { id: 'family-stickers', title: 'Stickers for kids', detail: 'Playful stickers kids can add. Not a reward chart or behavior score.' },
      { id: 'family-rocking-chair', title: 'Rocking Chair timer', detail: 'A calm-down timer for a child, which alerts at zero and lets a parent end it. Can also be logged afterwards.' },
    ],
  },
  {
    id: 'meeting',
    title: 'Weekly meeting',
    intro: 'A short Sunday check-in, guided by the app.',
    questions: [
      { id: 'meeting-guided', title: 'Guided 5-minute Sunday meeting', detail: 'Walks you through the week ahead: events, maintenance coming up, and what you want to get done.' },
      { id: 'meeting-stats', title: 'Last week in review', detail: 'How much planned and unplanned work got done, and how many weekly commitments were kept.' },
    ],
  },
  {
    id: 'ready',
    title: 'Displays, alerts and reliability',
    intro: 'What makes it dependable day to day.',
    questions: [
      { id: 'ready-displays', title: 'Kitchen and office displays', detail: 'Always-on screens showing the home page, set up so they stay signed in safely.' },
      { id: 'ready-notifications', title: 'Phone notifications', detail: 'Alerts for event reminders you set, check-ins, the timer and the Sunday meeting. Ordinary tasks don’t notify.' },
      { id: 'ready-live', title: 'Live updates', detail: 'A change on one phone shows up on the other phone and displays right away.' },
      { id: 'ready-offline', title: 'Works offline (view only)', detail: 'See the last loaded calendar and tasks when the internet is down, clearly labeled as out of date.' },
      { id: 'ready-backups', title: 'Automatic backups', detail: 'Regular backups so nothing is lost, with restore tested.' },
    ],
  },
  {
    id: 'left-out',
    title: 'Left out on purpose',
    intro: 'These were ruled out of the plan. Say if any should come back.',
    questions: [
      { id: 'out-shopping', title: 'Shopping or grocery list', detail: 'A shared list for the store.' },
      { id: 'out-chores', title: 'Routine chores', detail: 'Recurring chores like trash day, with who did them.' },
      { id: 'out-notes', title: 'Household notes', detail: 'A place for codes, how-tos and other notes.' },
      { id: 'out-calendar-sync', title: 'Sync with Google or iPhone calendars', detail: 'Show HomeHQ events in your phone’s calendar, or the other way round.' },
      { id: 'out-meals', title: 'Meal planning', detail: 'Plan the week’s dinners.' },
      { id: 'out-money', title: 'Bills and money', detail: 'Due dates for bills, or simple spending notes.' },
    ],
  },
]

/** A free-text question at the end, saved like the others but with no choice. */
export const otherIdeasId = 'other-ideas'

export const questionIds = new Set([...sections.flatMap((section) => section.questions.map((q) => q.id)), otherIdeasId])
export const questionCount = questionIds.size - 1

export interface FeatureVote {
  email: string
  question_id: string
  choice: Choice | null
  comment: string | null
  updated_at: string
}

export interface QuestionnaireData {
  me: string
  votes: FeatureVote[]
}
