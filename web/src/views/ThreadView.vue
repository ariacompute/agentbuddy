<script setup>
import { ref, computed, watch, onMounted, onUnmounted } from 'vue'
import { getThread, postThreadMessage, subscribeThreadEvents, dropRouterSubscription, listResources, uploadFile, fileContentUrl } from '../lib/api.js'
import { filesLimit } from '../lib/files-limit.js'
import { useWorkbenchStore } from '../lib/workbench-store.js'
import { useAuthStore } from '../lib/auth-store.js'
import { useCopy } from '../lib/use-copy.js'
import { errorMessage } from '../lib/errors.js'
import { formatTime, resourceLabel } from '../lib/format.js'
import BaseDialog from '../components/BaseDialog.vue'
import PersonaAvatar from '../components/PersonaAvatar.vue'
import VoiceRecorder from '../components/VoiceRecorder.vue'
import TaskCard from '../components/TaskCard.vue'
import SuggestionCard from '../components/SuggestionCard.vue'
import StateDot from '../components/StateDot.vue'
import { Send, AtSign, ArrowLeft, Trash2, Paperclip } from 'lucide-vue-next'
import { assetMarker, messageAssets, browserActionOf } from '../lib/thread-message.js'

const props = defineProps({ id: { type: String, required: true } })
const { t } = useCopy('thread')
const { t: th } = useCopy('hub')
const { t: to } = useCopy('ops')
const { t: ts } = useCopy('shell')
const workbench = useWorkbenchStore()
const auth = useAuthStore()

const thread = ref(null)
const messages = ref([])
const draft = ref('')
const sending = ref(false)
const error = ref('')
const showClearConfirm = ref(false)
const clearing = ref(false)
// Set while an agent is expected to answer: a delegated/routed task is in flight.
const awaitingReply = ref(false)
// Agent replies on screen when the current send started. A later increase is the
// reply we are waiting for, so an unrelated history replay cannot clear the wait.
const replyWatermark = ref(0)
// A localized reason the send produced no reply (no agent, refused delegation).
const notice = ref('')
let sub = null
// Replay cursor for the thread stream. The frames carry no `seq` today, so it
// stays 0; it is kept here because this screen re-subscribes after each send.
let threadSeq = 0
// Timers that poll a fresh GET for asynchronously routed replies.
const refreshTimers = new Set()
// Counter behind the ids of echoed rows, so a send has a row to hang its status
// under before the server has minted one.
let echoSeq = 0

const relatedTasks = computed(() => workbench.tasks.filter((task) => task.contextId === props.id))

// F15.2: suggestions stay in the conversation. A rejected one disappears for
// this visit (there is no server-side dismissal store yet); an accepted one
// stays with a chip so the reader can see it was acted on.
const dismissedIdeas = ref(new Set())
const acceptedIdeas = ref(new Set())
const acceptingIdea = ref('')
const ideas = computed(() => messages.value.filter(
  (m) => m.Suggestion && !dismissedIdeas.value.has(m.ID),
))

// F12.2: the file picker behind the paperclip. `uploading` disables it while a
// clip is in flight, exactly like the shared-files screen.
const attachInput = ref(null)
const uploading = ref(false)
// F19.4: the ceiling is the server's `maxBytes`, read once per app run through
// the same cache the shared-files screen fills, so a clip that is too large is
// refused here instead of being uploaded and rejected on the last byte. 0 means
// "no limit known" (the files feature is off or the read failed) and falls
// through to the server. `onAttachPicked` asks again before it compares: a pick
// that lands before the mount read finished must not be measured against 0.
const maxBytes = ref(0)

async function loadFileLimit() {
  maxBytes.value = await filesLimit()
}

// The conversation's live status: sending the POST first, then why nothing came
// back or which agent we are still waiting on. It renders under the newest
// message the user posted, so it reads as that message's outcome.
const statusText = computed(() => {
  if (sending.value) return t('sending')
  if (notice.value) return notice.value
  if (awaitingReply.value) return t('replying')
  return ''
})

// Index of the row the status hangs under: the last user message. `-1` means
// none is on screen yet (a first send in an empty thread), which falls back to
// a trailing line at the end of the stream.
const lastUserIndex = computed(() => {
  for (let i = messages.value.length - 1; i >= 0; i -= 1) {
    if (messages.value[i].AuthorType === 'user') return i
  }
  return -1
})

// The agent catalogue agentbuddy reads straight from agenthub's registry.
// Opening the picker takes a fresh snapshot; the workspace poll in the store
// keeps the rest of the workbench (and this list) current between openings.
const liveAgents = ref([])

/**
 * Re-reads agenthub's agent catalogue
 * (`GET /api/resources?kind=agent&discoverable=true`). The server applies the
 * same Discoverable gate as /api/workspace and the playground, so the client
 * renders the answer as-is and never filters by status. A failure deliberately
 * keeps the last good list: the workspace poll still carries approved agents,
 * and a transient 500 must not turn into an empty picker or a send error.
 */
async function syncAgentCatalog() {
  try {
    const data = await listResources('agent', { discoverable: true })
    // Both the wrapped and the bare array shape are accepted; either way the
    // curation decision has already been made on the server.
    liveAgents.value = Array.isArray(data) ? data : data?.resources || []
  } catch {
    // The composer owns the draft, not connectivity reporting.
  }
}

// Merge by resource id: a registry entry read when the picker opened replaces
// the poll's older copy, so renames and new registrations show immediately,
// while agents the poll alone knows about stay in the list.
const agentCatalog = computed(() => {
  const byId = new Map()
  for (const agent of [...workbench.agents, ...liveAgents.value]) {
    if (agent?.id) byId.set(agent.id, agent)
  }
  return [...byId.values()]
})

// Mention candidates come from exactly one place: the catalogue, which is
// already filtered to approved resources this caller may see and invoke — the
// same set the playground offers. Thread history and declared participants may
// contribute a *name* an agent used before a rename, but never an address of
// their own: an agent the registry hides (draft, pending, or no grant) must not
// be offerable here, because the server will refuse that delegation anyway.
const mentionCandidates = computed(() => {
  const known = new Set(agentCatalog.value.map((agent) => agent.id))
  const aliases = new Map()
  for (const m of messages.value) {
    if (m.AuthorType === 'user') continue
    const id = m.ResourceID || m.AuthorID
    if (!id || !m.AuthorName || !known.has(id)) continue
    if (!aliases.has(id)) aliases.set(id, new Set())
    aliases.get(id).add(m.AuthorName)
  }
  return agentCatalog.value.map((agent) => ({
    id: agent.id,
    token: agent.name || agent.id,
    // A catalogue entry may carry only its id. Showing an empty row would make
    // an addressable agent invisible, so the id itself is the last label.
    label: resourceLabel(agent) || agent.id,
    aliases: [...(aliases.get(agent.id) || [])],
  }))
})

// The token being typed after the last space, or null when the caret is not in a
// mention. Reading it off the draft keeps the picker in step with typing without
// a second piece of state to keep in sync.
const mentionQuery = computed(() => {
  const match = draft.value.match(/(?:^|\s)@([^\s@]*)$/)
  if (!match) return null
  return match[1].toLowerCase()
})

const mentionMatches = computed(() => {
  const q = mentionQuery.value
  if (q === null) return []
  return mentionCandidates.value
    .filter((c) => c.label.toLowerCase().includes(q) ||
      c.token.toLowerCase().includes(q) ||
      c.aliases.some((alias) => alias.toLowerCase().includes(q)))
    .slice(0, 6)
})

// Row the keyboard is on, and whether Escape dismissed the picker for the token
// being typed. Both reset whenever the query changes, so typing always reopens.
const mentionIndex = ref(0)
const mentionDismissed = ref(false)

// Open while a token is being typed. A corpus with no agents at all still says
// so; once any agent exists the picker lists matches instead of empty text.
const mentionOpen = computed(
  () => !mentionDismissed.value &&
    mentionQuery.value !== null &&
    (mentionMatches.value.length > 0 || mentionCandidates.value.length === 0),
)

// Only a popover that lists rows can take the keys: the empty-corpus message has
// nothing to pick, so Enter still has to reach the composer.
const mentionActive = computed(() => mentionOpen.value && mentionMatches.value.length > 0)

// Id of the armed option, wired to the textarea as aria-activedescendant.
const activeMentionId = computed(() => (mentionActive.value ? `mention-option-${mentionIndex.value}` : null))

// A new query re-filters the list, so the cursor goes back to the first row and a
// dismissed picker opens again. Opening it (rather than every keystroke) also
// re-reads agenthub, so a registration, removal or rename lands without waiting
// for the next workspace poll; the poll keeps the list live while it stays open.
watch(mentionQuery, (query, previous) => {
  mentionIndex.value = 0
  mentionDismissed.value = false
  if (query !== null && previous === null) syncAgentCatalog()
})

// The workspace poll replaces `agents` on every tick. While the picker is open,
// follow it with a fresh registry read so a registration, removal or rename on
// agenthub is reflected automatically rather than only at the next opening.
watch(() => workbench.agents, () => {
  if (mentionQuery.value !== null) syncAgentCatalog()
})

/**
 * Moves the armed row, wrapping at both ends so ArrowUp from the first row is the
 * last. Only reached while rows exist (see `mentionActive`), so never divides by
 * an empty list.
 */
function moveMention(delta) {
  const total = mentionMatches.value.length
  mentionIndex.value = (mentionIndex.value + delta + total) % total
}

/** Completes the half-typed token with the armed row; a cursor past a shrunk list does nothing. */
function acceptMention() {
  const candidate = mentionMatches.value[mentionIndex.value]
  if (candidate) insertMention(candidate)
}

/**
 * Composer keys. While the picker lists rows it owns ArrowUp/ArrowDown (move),
 * Enter/Tab (complete) and Escape (dismiss); every other key falls through, so a
 * bare Enter still sends and Shift+Enter still inserts a newline.
 */
function onComposerKeydown(event) {
  if (mentionActive.value) {
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault()
      moveMention(event.key === 'ArrowUp' ? -1 : 1)
      return
    }
    if (event.key === 'Enter' || event.key === 'Tab') {
      event.preventDefault()
      acceptMention()
      return
    }
    if (event.key === 'Escape') {
      event.preventDefault()
      mentionDismissed.value = true
      return
    }
  }
  if (event.key === 'Enter' && !event.shiftKey && !event.ctrlKey && !event.metaKey && !event.altKey) {
    event.preventDefault()
    send()
  }
}

/** Replaces the half-typed token with a complete handle. */
function insertMention(candidate) {
  draft.value = draft.value.replace(/(^|\s)@[^\s@]*$/, (_, lead) => `${lead}@${candidate.token} `)
  draft.value = draft.value.replace(/^\s+/, '')
}

/**
 * The @ button seeds the token. Typing after it narrows the picker, which is why
 * it appends rather than opening a modal: the caret has to stay in the textarea.
 * A trailing space is preserved so the token stays separate from the text before
 * it, and a draft that starts with the button never begins with whitespace.
 */
function addMentions() {
  draft.value = (draft.value + ' @').trimStart()
}

/**
 * Maps every `@token` in the draft back to a resource id. A token may match the
 * inserted token, the display label, the id or a handle the agent used before a
 * rename, so a hand-typed mention still resolves. Returns unique ids in
 * first-seen order.
 */
function resolveMentions(body) {
  const ids = []
  const seen = new Set()
  for (const match of body.matchAll(/(?:^|\s)@([^\s@]+)/g)) {
    const token = match[1].toLowerCase()
    const hit = mentionCandidates.value.find(
      (c) => c.token.toLowerCase() === token ||
        c.label.toLowerCase() === token ||
        c.id.toLowerCase() === token ||
        c.aliases.some((alias) => alias.toLowerCase() === token),
    )
    if (hit && !seen.has(hit.id)) {
      seen.add(hit.id)
      ids.push(hit.id)
    }
  }
  return ids
}

/** The agent a plain (unmentioned) message goes to: latest *catalogued* speaker,
 *  last catalogued participant, then the first catalogued agent. History and
 *  declared participants are hints about who is in the conversation, never a
 *  way around the catalogue's approval and grant filter. */
function defaultAgentId() {
  const known = new Set(agentCatalog.value.map((agent) => agent.id))
  for (let i = messages.value.length - 1; i >= 0; i -= 1) {
    const m = messages.value[i]
    if (m.AuthorType === 'user') continue
    const id = m.ResourceID || m.AuthorID
    if (id && known.has(id)) return id
  }
  const declared = thread.value?.Participants || []
  for (let i = declared.length - 1; i >= 0; i -= 1) {
    if (known.has(declared[i])) return declared[i]
  }
  return agentCatalog.value[0]?.id || null
}

/**
 * Unsubscribes this thread from the router: new messages stop opening tickets.
 * A thread that was never subscribed answers not-found, which is the same outcome
 * the caller wanted, so it is not surfaced as an error.
 */
const unsubscribed = ref(false)
async function dropSubscription() {
  error.value = ''
  try {
    await dropRouterSubscription(props.id)
    unsubscribed.value = true
  } catch (e) {
    if (e.code === 'feature_unavailable' || e.code === 'not_found' || e.code === 'ticket_not_found') {
      unsubscribed.value = true
      return
    }
    error.value = e.message || String(e)
  }
}

/**
 * Adds one row, or merges into the row with the same id when it is already on
 * screen. The server writes an empty-bodied agent placeholder and fills the same
 * message id later; without the merge the reply would stay blank.
 */
function appendMessage(msg) {
  if (!msg || !msg.ID) return
  const index = messages.value.findIndex((m) => m.ID === msg.ID)
  if (index === -1) {
    messages.value.push(msg)
    return
  }
  const current = messages.value[index]
  messages.value[index] = { ...current, ...msg, Body: msg.Body || current.Body }
}

/** True while an agent message is a server placeholder waiting for its body. */
function pendingReply(msg) {
  return msg.AuthorType !== 'user' && Boolean(msg.TaskID) && !msg.Body
}

/** How many agent replies with a body are on screen right now. */
function agentReplyCount() {
  return messages.value.filter((m) => m.AuthorType !== 'user' && m.Body).length
}

/**
 * Clears the wait only when a reply newer than the send arrives. Plain history
 * frames (the user's own message, old replies) replay on every reconnect and must
 * not hide the "Replying…" status before the agent has actually answered.
 */
function settleIfReplied() {
  if (awaitingReply.value && agentReplyCount() > replyWatermark.value) awaitingReply.value = false
}

/** Opens the destructive confirmation; the trigger only exists with rows to lose. */
function askClear() {
  error.value = ''
  showClearConfirm.value = true
}

function cancelClear() {
  showClearConfirm.value = false
}

function clearRefreshTimers() {
  for (const timer of refreshTimers) clearInterval(timer)
  refreshTimers.clear()
}

/**
 * Re-reads the thread a bounded number of times after a send. The SSE stream
 * freezes its task-id list at connect time, so an asynchronously routed reply is
 * only visible through a fresh GET; the timer stops itself once nothing is
 * pending, and never runs longer than the cap.
 */
function scheduleRefresh() {
  clearRefreshTimers()
  let attempts = 0
  const timer = setInterval(async () => {
    attempts += 1
    try {
      const data = await getThread(props.id)
      for (const m of data.messages || []) appendMessage(m)
    } catch (e) {
      // A transient read failure must not break the conversation; the next tick retries.
    }
    settleIfReplied()
    // Reconnecting makes the server replay this thread and fill any placeholder
    // whose reply frame was persisted after our previous connection; the live
    // broker subscription only covers frames emitted while it was attached.
    if (awaitingReply.value) subscribe()
    // Stop on a reply, or hand back to the user when the window closes so a
    // spinner never dangles on a task the server stopped mentioning.
    if (attempts >= 6 || !awaitingReply.value) {
      awaitingReply.value = false
      clearInterval(timer)
      refreshTimers.delete(timer)
    }
  }, 3000)
  refreshTimers.add(timer)
}

/**
 * Clears the conversation on the server, drops every local row and rebuilds the
 * stream: the old SSE connection still follows tasks from a replay that predates
 * the delete, and would otherwise bring deleted rows back. The store normalises
 * refusals to a machine code; errors.js turns that code into the current language.
 */
async function confirmClear() {
  if (clearing.value) return
  clearing.value = true
  error.value = ''
  try {
    const code = await workbench.clearThreadMessages(props.id)
    if (code) {
      error.value = errorMessage(code) || errorMessage('internal_error')
      return
    }
    messages.value = []
    showClearConfirm.value = false
    subscribe()
  } finally {
    clearing.value = false
  }
}

// The server now says *why* a message could not be handed over. Keep the old
// generic copy for unknown reasons and for older servers that omit the field.
const failureCopy = {
  forbidden: 'delegateForbidden',
  not_approved: 'delegateNotApproved',
  delegate_failed: 'delegateUnavailable',
}

function failureNotice(res) {
  const reason = typeof res?.reason === 'string' ? res.reason : ''
  const fallback = res?.reasons && typeof res.reasons === 'object'
    ? Object.values(res.reasons).map((value) => failureCopy[value]).find(Boolean)
    : ''
  const key = failureCopy[reason] || fallback
  return key ? t(key) : t('delegateFailed')
}

async function send() {
  const body = draft.value.trim()
  if (!body) return
  error.value = ''
  notice.value = ''
  // Show "Sending" the instant the button is pressed: resolving a default agent
  // may await a workspace refresh, and a blank composer in that gap reads as a
  // dead button.
  sending.value = true
  // Echo the message into the stream before the round trip: the status line
  // needs a row to hang under, and waiting for the POST would leave the reader
  // staring at a conversation that ignored what they just typed.
  const echo = {
    ID: `local-${(echoSeq += 1)}`,
    AuthorType: 'user',
    AuthorName: auth.user?.displayName || '',
    Body: body,
    CreatedAt: new Date().toISOString(),
  }
  messages.value.push(echo)
  draft.value = ''
  try {
    // Mentions in the body win; otherwise hand the message to one default agent.
    // A typed @handle that resolves to nobody must NOT be handed to that default:
    // doing so used to make @google-adk answer from aria-agent-cloud's offline
    // mock with a digest instead of the content the person asked for. The server
    // resolves the handle against its own registry as a second chance.
    const hasHandles = /(?:^|\s)@[^\s@]+/.test(body)
    const mentions = resolveMentions(body)
    if (mentions.length === 0 && !hasHandles) {
      // A cold start can reach this point before the workspace poll has filled the
      // list; one refresh turns a silent no-op into a real delegation.
      if (workbench.agents.length === 0) await workbench.refreshWorkspace()
      const fallback = defaultAgentId()
      if (fallback) mentions.push(fallback)
    }
    const res = await postThreadMessage(props.id, body, mentions)
    // The event stream replays the history once when it connects and then follows
    // only the tasks from that snapshot: a message posted on this open page never
    // arrives as a frame. The POST already returns the persisted row, so put it on
    // screen now instead of making the user leave and re-enter the thread.
    appendMessage(res?.message)
    // The persisted row supersedes the echo in place. A response without a row
    // keeps it: the message did go out, only its id is missing.
    if (res?.message?.ID) messages.value = messages.value.filter((m) => m.ID !== echo.ID)
    const delegated = Array.isArray(res?.delegated) ? res.delegated : []
    const expectsReply = Boolean(res?.routed || delegated.length > 0)
    if (expectsReply) {
      replyWatermark.value = agentReplyCount()
      awaitingReply.value = true
      if (delegated.length > 0) await workbench.refreshTasks()
    } else if (mentions.length === 0) {
      // Nothing to hand the message to: it is still posted, but say why. An
      // unresolved @handle is an unreachable agent, not an empty workspace.
      notice.value = hasHandles ? failureNotice(res) : t('participantsEmpty')
    } else {
      // The message was posted but every mention failed to delegate: say so
      // rather than leave the composer looking like it ignored the user.
      notice.value = failureNotice(res)
    }
    // Reconnect so the fresh replay also carries any task this send started.
    subscribe()
    // Router-on replies arrive after the POST, so poll a fresh GET for a while.
    if (expectsReply) scheduleRefresh()
  } catch (e) {
    // Keep the echo, flagged: dropping it would hide which message failed, and
    // the row is where the reader looks for the outcome. The draft is already
    // consumed, so the text is not duplicated back into the composer.
    messages.value = messages.value.map((m) => (m.ID === echo.ID ? { ...m, Failed: true } : m))
    error.value = e.message || String(e)
  } finally {
    sending.value = false
  }
}

/**
 * F10.4 / P3-7: a message's agent, so the row can render its persona avatar
 * rather than only initials. `ResourceID` is the agent on replies; a user row
 * carries a user id, which simply finds nothing.
 */
function personaFor(msg) {
  const id = msg?.ResourceID || msg?.AuthorID
  if (!id) return null
  // The registry entry is not the persona: the component reads its fields
  // (avatar_ref) directly, so hand it the nested object.
  return agentCatalog.value.find((agent) => agent.id === id)?.persona || null
}

function pickAttach() {
  if (uploading.value) return
  attachInput.value?.click()
}

async function onAttachPicked(event) {
  const file = event.target?.files?.[0]
  // Reset first: choosing the same file twice must still fire a change event.
  if (event.target) event.target.value = ''
  if (!file) return
  // Same pre-flight as `/files` (`FilesView.send`): the whole point of the
  // limit is not to ship the bytes first and be told no. Ask again when the
  // mount-time read has not landed yet — a pick during that window used to see
  // 0 and upload a file the server would then refuse.
  if (maxBytes.value <= 0) await loadFileLimit()
  if (maxBytes.value > 0 && file.size > maxBytes.value) {
    error.value = errorMessage('file_too_large')
    return
  }
  uploading.value = true
  error.value = ''
  try {
    const stored = await uploadFile(file)
    // An empty 2xx body is a store that accepted the bytes but did not answer
    // with the row; without an id there is nothing to link the message to.
    if (!stored?.id) {
      error.value = errorMessage('file_store_error')
      return
    }
    // The marker is the attachment: it is stored with the message, so the link
    // survives a reload and reaches the other participants. The readable name
    // after it gives the row something to show without a second lookup.
    const name = stored.name || file.name || stored.id
    const body = `${name} ${assetMarker(stored.id, name)}`
    const res = await postThreadMessage(props.id, body, [])
    appendMessage(res?.message || {
      ID: `local-asset-${(echoSeq += 1)}`,
      AuthorType: 'user',
      AuthorName: auth.user?.displayName || '',
      Body: body,
      CreatedAt: new Date().toISOString(),
    })
    subscribe()
  } catch (e) {
    error.value = errorMessage(e.code) || e.message || String(e)
  } finally {
    uploading.value = false
  }
}

/**
 * F15.2: accepting posts the (possibly edited) idea as a normal turn, so the
 * agent answers it exactly like typed text. `acceptingIdea` is the card id:
 * one acceptance at a time, and only that card shows as busy.
 */
async function acceptIdea(msg, text) {
  if (!text || acceptingIdea.value) return
  acceptingIdea.value = msg.ID
  error.value = ''
  try {
    const res = await postThreadMessage(props.id, text, [])
    appendMessage(res?.message)
    acceptedIdeas.value = new Set([...acceptedIdeas.value, msg.ID])
    subscribe()
  } catch (e) {
    error.value = errorMessage(e.code) || e.message || String(e)
  } finally {
    acceptingIdea.value = ''
  }
}

function rejectIdea(msg) {
  dismissedIdeas.value = new Set([...dismissedIdeas.value, msg.ID])
}

async function load() {
  const data = await getThread(props.id)
  thread.value = data.thread
  messages.value = data.messages || []
  // Replies already on screen at load time are not the answer to a send.
  replyWatermark.value = agentReplyCount()
  awaitingReply.value = messages.value.some(pendingReply)
  subscribe()
}

function subscribe() {
  if (sub) sub.close()
  const receive = (msg) => {
    // Today's thread frames carry no `seq`: the server resends the whole history
    // on every connect and `appendMessage` merges by id. Tracking the cursor
    // here only keeps it correct across this screen's own re-subscribes (and
    // starts sending `since` if the hub ever numbers thread frames).
    const frameSeq = Number(msg?.seq ?? msg?.Seq)
    if (Number.isFinite(frameSeq) && frameSeq > threadSeq) threadSeq = frameSeq
    appendMessage(msg)
    settleIfReplied()
  }
  sub = subscribeThreadEvents(props.id, threadSeq, {
    message: receive,
    agent: receive,
  })
}

onMounted(() => { load(); loadFileLimit(); workbench.refreshTasks() })
onUnmounted(() => {
  if (sub) sub.close()
  clearRefreshTimers()
})
</script>

<template>
  <div class="thread-page">
    <RouterLink class="btn btn-ghost thread-back" to="/threads">
      <ArrowLeft :size="16" class="thread-back-icon" aria-hidden="true" />
      {{ t('backToThreads') }}
    </RouterLink>
    <div class="thread" v-if="thread">
      <div class="thread-main">
        <div class="messages">
          <div v-if="messages.length === 0 && !statusText" class="empty">{{ t('messagesEmpty') }}</div>
          <template v-for="(msg, index) in messages" :key="msg.ID">
            <div
              class="msg"
              :class="msg.AuthorType === 'user' ? 'from-user' : 'from-agent'"
            >
              <PersonaAvatar :name="msg.AuthorName || msg.AuthorID" :persona="personaFor(msg)" :size="32" />
              <div>
                <div class="msg-meta">
                  <span>{{ msg.AuthorName || msg.AuthorID }}</span>
                  <span v-if="msg.Origin && msg.Origin.startsWith('agent:')" class="chip chip-mono">agent</span>
                  <span>{{ formatTime(msg.CreatedAt) }}</span>
                </div>
                <!-- F12.3: a browser-labelled turn reads as an action card, not
                     as a JSON blob. Its body is still visible as plain text when
                     the hub sent no structured shape. -->
                <div v-if="browserActionOf(msg)" class="browser-action stack" style="gap:4px">
                  <div class="row" style="gap:6px;flex-wrap:wrap">
                    <span class="chip chip-mono">{{ t('browserAction') }}</span>
                    <strong>{{ browserActionOf(msg).action || '—' }}</strong>
                    <span v-if="browserActionOf(msg).status" class="chip">{{ browserActionOf(msg).status }}</span>
                  </div>
                  <code v-if="browserActionOf(msg).url" class="mono">{{ browserActionOf(msg).url }}</code>
                </div>
                <div v-else class="msg-body pre-wrap">
                  <span v-if="messageAssets(msg.Body).text">{{ messageAssets(msg.Body).text }}</span>
                  <span v-else-if="pendingReply(msg)" class="msg-pending">
                    <StateDot state="working" :label="false" />
                    <span>{{ t('replying') }}</span>
                  </span>
                  <!-- F12.2: the stored marker becomes a download link, so a
                       file shared here is still there after a reload. -->
                  <div
                    v-if="messageAssets(msg.Body).assets.length"
                    class="row"
                    style="gap:6px;flex-wrap:wrap;margin-top:6px"
                  >
                    <a
                      v-for="asset in messageAssets(msg.Body).assets"
                      :key="asset.id"
                      class="btn btn-ghost btn-sm"
                      :href="fileContentUrl(asset.id)"
                      download
                    >
                      {{ asset.name || asset.id }} · {{ t('download') }}
                    </a>
                  </div>
                </div>
              </div>
            </div>
            <!-- A refused send keeps its row and says so right under it, where
                 the outcome of that message belongs. -->
            <p v-if="msg.Failed" class="messages-status from-user" role="status">
              {{ t('sendFailed') }}
            </p>
            <!-- The live status hangs under the message the user just posted, on
                 the same side, so it reads as that message's outcome. -->
            <p
              v-if="statusText && index === lastUserIndex"
              class="messages-status from-user"
              role="status"
              aria-live="polite"
            >
              <StateDot v-if="sending || awaitingReply" state="working" :label="false" />
              <span>{{ statusText }}</span>
            </p>
          </template>
          <!-- A first send has no user row yet; trail the stream until it lands. -->
          <p v-if="statusText && lastUserIndex === -1" class="messages-status" role="status" aria-live="polite">
            <StateDot v-if="sending || awaitingReply" state="working" :label="false" />
            <span>{{ statusText }}</span>
          </p>
        </div>

        <div class="composer">
          <div class="line">
            <textarea
              v-model="draft"
              :placeholder="t('composerPlaceholder')"
              aria-autocomplete="list"
              aria-controls="mention-listbox"
              :aria-expanded="mentionActive"
              :aria-activedescendant="activeMentionId"
              @keydown="onComposerKeydown"
            />
          </div>
          <!-- Mention picker: agents already in this thread first, then the agent
               catalogue synced from agenthub. It shows only while a `@token` is
               being typed; the arrow keys move the armed row, Enter/Tab complete. -->
          <div
            v-if="mentionOpen"
            id="mention-listbox"
            class="mention-pop"
            role="listbox"
            :aria-label="to('mentionTitle')"
          >
            <p v-if="mentionMatches.length === 0" class="muted" style="font-size:12px;padding:6px 8px">
              {{ t('participantsEmpty') }}
            </p>
            <button
              v-for="(candidate, index) in mentionMatches"
              :id="`mention-option-${index}`"
              :key="candidate.id"
              class="mention-item"
              :class="{ 'is-active': index === mentionIndex }"
              role="option"
              :aria-selected="index === mentionIndex"
              @click="insertMention(candidate)"
            >
              <PersonaAvatar :name="candidate.label" :size="20" />
              <span class="truncate">{{ candidate.label }}</span>
            </button>
          </div>
          <div class="composer-foot">
            <button class="voice-btn" :aria-label="to('mentionTitle')" @click="addMentions">
              <AtSign :size="17" />
            </button>
            <button
              class="voice-btn"
              :aria-label="t('attach')"
              :disabled="uploading"
              @click="pickAttach"
            >
              <Paperclip :size="17" />
            </button>
            <input ref="attachInput" class="files-input" type="file" @change="onAttachPicked" />
            <VoiceRecorder :thread-id="id" />
            <span class="spacer" />
            <span class="muted" style="font-size:12px">{{ t('mentionHint') }}</span>
            <button class="btn btn-primary" :disabled="!draft.trim() || sending" @click="send">
              <Send :size="15" /> {{ t('send') }}
            </button>
          </div>
        </div>
      </div>

      <div class="thread-side">
        <h3 class="card-title">{{ th('suggestionTitle') }}</h3>
        <div v-if="ideas.length === 0" class="muted" style="font-size:12px">{{ t('tasksPanelEmpty') }}</div>
        <SuggestionCard
          v-for="m in ideas"
          :key="m.ID"
          :suggestion="m.Suggestion"
          :busy="acceptingIdea === m.ID"
          :accepted="acceptedIdeas.has(m.ID)"
          @accept="(text) => acceptIdea(m, text)"
          @reject="rejectIdea(m)"
        />

        <h3 class="card-title" style="margin-top:16px">{{ t('tasksPanel') }}</h3>
        <div v-if="relatedTasks.length === 0" class="muted" style="font-size:12px">{{ t('tasksPanelEmpty') }}</div>
        <TaskCard v-for="task in relatedTasks" :key="task.id" :task="task" dense />

        <div v-if="!unsubscribed" class="row" style="gap:8px;margin-top:16px">
          <button class="btn btn-ghost btn-sm" @click="dropSubscription">{{ to('subscriptionDrop') }}</button>
        </div>
        <div v-if="messages.length > 0" class="row" style="gap:8px;margin-top:16px">
          <button class="btn btn-ghost btn-sm thread-clear" :disabled="clearing" @click="askClear">
            <Trash2 :size="15" aria-hidden="true" /> {{ t('clearMessages') }}
          </button>
        </div>
        <p v-if="error" class="muted" style="font-size:12px">{{ error }}</p>
      </div>
    </div>

    <BaseDialog
      v-model="showClearConfirm"
      :title="t('clearMessagesTitle')"
      :close-label="ts('actionClose')"
    >
      <p>{{ t('clearMessagesConfirm') }}</p>
      <p v-if="error" class="banner banner-error">{{ error }}</p>
      <template #footer>
        <button class="btn btn-ghost btn-sm" :disabled="clearing" @click="cancelClear">
          {{ ts('actionCancel') }}
        </button>
        <button class="btn btn-danger btn-sm" :disabled="clearing" @click="confirmClear">
          {{ ts('actionDelete') }}
        </button>
      </template>
    </BaseDialog>
  </div>
</template>
