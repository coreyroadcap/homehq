import { verifyAccess, type AccessEnv } from './access'
import {
  advanceHouseholdSetup, deleteCalendarEvent, getDevice, getEvents, getHousehold, getMembers, initializeHousehold,
  saveCalendarEvent, saveDevice, saveHouseholdDetails, saveHouseholdMembers, saveMemberIdle, saveMemberTabs, UserError, type Db, type Value,
} from './store'
import { getWeather, saveHouseholdLocation, searchPlaces } from './weather'
import { getQuestionnaire, saveFeatureVote } from './questionnaire'
import { deletePushSubscription, readSubscription, runScheduledPush, savePushSubscription, sendTestPush, vapidKeys } from './push'
import { deleteProject, getProjects, readProjectInput, saveProject } from './projects'
import {
  addReading, completeItem, deleteAsset, deleteGroup, deleteItem, deleteLogEntry, deletePart, deleteReading, getMaintenance,
  readAssetInput, readCompletion, readGroupInput, readItemInput, readPartInput, readReadingInput, saveAsset, saveGroup, saveItem,
  savePart, spreadGroup,
} from './maintenance'
import {
  createTask, deleteTask, editTask, getTasks, planTask, readNewTask, readTaskEdit, readTaskPlan, reorderTasks,
  promoteTaskToProject, setTaskDone, setTaskDropped,
} from './tasks'

interface Env extends AccessEnv {
  DB: D1Database
  ASSETS: Fetcher
}

function d1(database: D1Database): Db {
  return {
    async all<T>(sql: string, ...params: Value[]) {
      return (await database.prepare(sql).bind(...params).all<T>()).results
    },
    async batch(statements) {
      if (statements.length) await database.batch(statements.map(({ sql, params }) => database.prepare(sql).bind(...params)))
    },
  }
}

const json = (body: unknown, status = 200) => Response.json(body, {
  status, headers: { 'Cache-Control': 'no-store' },
})

type Args = Record<string, unknown>
const text = (args: Args, key: string) => {
  const value = args[key]
  if (typeof value !== 'string') throw new UserError(`Missing ${key}.`)
  return value
}
const optional = (args: Args, key: string) => (typeof args[key] === 'string' ? args[key] as string : null)

const outbound = (url: string) => fetch(url, { headers: { Accept: 'application/json' } })

const actions: Record<string, (db: Db, args: Args, email: string, origin: string) => Promise<unknown>> = {
  initialize_household: (db, a) => initializeHousehold(db, text(a, 'p_name'), text(a, 'p_time_zone'), text(a, 'p_event_color')),
  save_household_details: (db, a) => saveHouseholdDetails(db, text(a, 'p_household_id'), text(a, 'p_name'),
    text(a, 'p_time_zone'), text(a, 'p_event_color')),
  save_household_members: (db, a) => {
    if (!Array.isArray(a.p_members)) throw new UserError('Missing p_members.')
    return saveHouseholdMembers(db, text(a, 'p_household_id'), a.p_members)
  },
  save_household_location: (db, a) => {
    if (a.p_name === null) return saveHouseholdLocation(db, text(a, 'p_household_id'), null)
    return saveHouseholdLocation(db, text(a, 'p_household_id'), {
      name: text(a, 'p_name'), latitude: Number(a.p_latitude), longitude: Number(a.p_longitude),
    })
  },
  advance_household_setup: (db, a) => advanceHouseholdSetup(db, text(a, 'p_household_id'), Number(a.p_step)),
  save_member_idle: (db, a) => saveMemberIdle(db, text(a, 'p_household_id'), text(a, 'p_member_id'), a.p_return_home),
  save_member_tabs: (db, a) => saveMemberTabs(db, text(a, 'p_household_id'), text(a, 'p_member_id'), a.p_tabs),
  save_device: (db, a) => saveDevice(db, {
    id: text(a, 'p_id'), householdId: text(a, 'p_household_id'), name: text(a, 'p_name'), behavior: text(a, 'p_behavior'),
    defaultMemberId: optional(a, 'p_default_member_id'), activeMemberId: optional(a, 'p_active_member_id'),
  }),
  save_calendar_event: (db, a) => {
    if (!a.p_data || typeof a.p_data !== 'object') throw new UserError('Missing p_data.')
    return saveCalendarEvent(db, {
      householdId: text(a, 'p_household_id'), newId: text(a, 'p_new_id'), data: a.p_data as never,
      scope: text(a, 'p_scope') as never, eventId: optional(a, 'p_event_id'),
      occurrence: optional(a, 'p_occurrence'), createdBy: optional(a, 'p_created_by'),
    })
  },
  delete_calendar_event: (db, a) => deleteCalendarEvent(db, {
    householdId: text(a, 'p_household_id'), eventId: text(a, 'p_event_id'), scope: text(a, 'p_scope') as never,
    occurrence: optional(a, 'p_occurrence'),
  }),
  save_house_project: (db, a, email) => saveProject(db, text(a, 'p_household_id'), readProjectInput(a.p_project), email),
  delete_house_project: (db, a) => deleteProject(db, text(a, 'p_household_id'), text(a, 'p_project_id')),
  create_task: (db, a, email) => createTask(db, text(a, 'p_household_id'), readNewTask(a.p_task), email),
  edit_task: (db, a) => editTask(db, text(a, 'p_household_id'), readTaskEdit(a.p_task)),
  plan_task: (db, a, email) => planTask(db, text(a, 'p_household_id'), readTaskPlan(a.p_plan), email),
  reorder_tasks: (db, a) => reorderTasks(db, text(a, 'p_household_id'), a.p_ids),
  set_task_done: (db, a, email) => setTaskDone(db, text(a, 'p_household_id'), text(a, 'p_task_id'), a.p_done === true, email),
  set_task_dropped: (db, a, email) => setTaskDropped(db, text(a, 'p_household_id'), text(a, 'p_task_id'), a.p_dropped === true, email),
  delete_task: (db, a) => deleteTask(db, text(a, 'p_household_id'), text(a, 'p_task_id')),
  promote_task_to_project: (db, a, email) => promoteTaskToProject(db, text(a, 'p_household_id'), text(a, 'p_task_id'),
    text(a, 'p_project_id'), email),
  save_maintenance_group: (db, a) => saveGroup(db, text(a, 'p_household_id'), readGroupInput(a.p_group)),
  delete_maintenance_group: (db, a) => deleteGroup(db, text(a, 'p_household_id'), text(a, 'p_group_id')),
  save_maintenance_item: (db, a) => saveItem(db, text(a, 'p_household_id'), readItemInput(a.p_item)),
  delete_maintenance_item: (db, a) => deleteItem(db, text(a, 'p_household_id'), text(a, 'p_item_id')),
  complete_maintenance_item: (db, a, email) => completeItem(db, text(a, 'p_household_id'), readCompletion(a.p_entry), email),
  delete_maintenance_entry: (db, a) => deleteLogEntry(db, text(a, 'p_household_id'), text(a, 'p_entry_id')),
  spread_maintenance_group: (db, a) => spreadGroup(db, text(a, 'p_household_id'), text(a, 'p_group_id'), a.p_start),
  save_asset: (db, a) => saveAsset(db, text(a, 'p_household_id'), readAssetInput(a.p_asset)),
  delete_asset: (db, a) => deleteAsset(db, text(a, 'p_household_id'), text(a, 'p_asset_id')),
  add_meter_reading: (db, a, email) => addReading(db, text(a, 'p_household_id'), readReadingInput(a.p_reading), email),
  delete_meter_reading: (db, a) => deleteReading(db, text(a, 'p_household_id'), text(a, 'p_reading_id')),
  save_maintenance_part: (db, a) => savePart(db, text(a, 'p_household_id'), readPartInput(a.p_part)),
  delete_maintenance_part: (db, a) => deletePart(db, text(a, 'p_household_id'), text(a, 'p_part_id')),
  save_push_subscription: (db, a, email) => savePushSubscription(db, readSubscription(a), email),
  delete_push_subscription: (db, a) => deletePushSubscription(db, a.p_endpoint),
  send_test_push: (db, a, _email, origin) => sendTestPush(db, a.p_endpoint, origin),
  save_feature_vote: (db, a, email) => saveFeatureVote(db, email, {
    questionId: text(a, 'p_question_id'), choice: a.p_choice, comment: a.p_comment,
  }),
}

async function handleApi(request: Request, env: Env, url: URL, email: string) {
  const db = d1(env.DB)
  const parts = url.pathname.split('/').filter(Boolean).slice(1).map(decodeURIComponent) // drop "api"

  if (request.method === 'GET') {
    if (parts.length === 1 && parts[0] === 'me') return json({ email })
    if (parts.length === 1 && parts[0] === 'household') return json(await getHousehold(db))
    if (parts.length === 1 && parts[0] === 'questionnaire') return json(await getQuestionnaire(db, email))
    if (parts.length === 2 && parts[0] === 'push' && parts[1] === 'key') {
      return json({ public_key: (await vapidKeys(db, url.origin)).publicKey })
    }
    if (parts.length === 1 && parts[0] === 'places') return json(await searchPlaces(url.searchParams.get('q') ?? '', outbound))
    if (parts[0] === 'households' && parts[1]) {
      if (parts.length === 3 && parts[2] === 'members') return json(await getMembers(db, parts[1]))
      if (parts.length === 3 && parts[2] === 'events') return json(await getEvents(db, parts[1]))
      if (parts.length === 3 && parts[2] === 'tasks') return json(await getTasks(db, parts[1]))
      if (parts.length === 3 && parts[2] === 'maintenance') return json(await getMaintenance(db, parts[1]))
      if (parts.length === 3 && parts[2] === 'projects') return json(await getProjects(db, parts[1]))
      if (parts.length === 3 && parts[2] === 'weather') return json(await getWeather(db, parts[1], outbound))
      if (parts.length === 4 && parts[2] === 'devices') return json(await getDevice(db, parts[1], parts[3]))
    }
  }

  if (request.method === 'POST' && parts.length === 2 && parts[0] === 'rpc') {
    const action = actions[parts[1]]
    if (!action) return json({ error: 'Not found.' }, 404)
    let args: unknown
    try {
      args = await request.json()
    } catch {
      return json({ error: 'Send the request as JSON.' }, 400)
    }
    if (!args || typeof args !== 'object') return json({ error: 'Send the request as JSON.' }, 400)
    return json({ data: (await action(db, args as Args, email, url.origin)) ?? null })
  }

  return json({ error: 'Not found.' }, 404)
}

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url)
    if (!url.pathname.startsWith('/api/')) return env.ASSETS.fetch(request)

    const access = await verifyAccess(request, env, ctx as never)
    if (url.pathname === '/api/access-check') {
      // Says whether sign-in was accepted, and why not, without returning any data.
      return json({ ok: 'email' in access, reason: 'refused' in access ? access.refused : null })
    }
    if ('refused' in access) {
      console.warn(`Access check refused: ${access.refused}`)
      return json({ error: 'Sign in to HomeHQ.' }, 403)
    }
    try {
      return await handleApi(request, env, url, access.email)
    } catch (error) {
      if (error instanceof UserError) return json({ error: error.message }, 400)
      if (error instanceof Error && /constraint/i.test(error.message)) {
        return json({ error: 'Some details are not valid. Check the form and try again.' }, 400)
      }
      console.error(error)
      return json({ error: 'Something went wrong. Try again.' }, 500)
    }
  },
  // Every minute: event reminders and the morning upkeep summary (see worker/push.ts).
  async scheduled(_controller, env, ctx) {
    ctx.waitUntil(runScheduledPush(d1(env.DB)).catch((error: unknown) => console.error('Scheduled push failed', error)))
  },
} satisfies ExportedHandler<Env>
