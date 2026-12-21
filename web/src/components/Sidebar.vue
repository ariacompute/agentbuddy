<script setup>
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import { useRoute } from 'vue-router'
import { useAuthStore } from '../lib/auth-store.js'
import { useWorkbenchStore } from '../lib/workbench-store.js'
import { useCopy } from '../lib/use-copy.js'
import { getUpgrade, checkHealth } from '../lib/api.js'
import { formatTime } from '../lib/format.js'
import {
  LayoutDashboard, MessagesSquare, ListChecks, Network, Radio, Plug,
  Settings as Cog, Monitor, CalendarClock, BookOpen, UserRound, FolderOpen,
  PackageCheck, ArrowUpRight,
} from 'lucide-vue-next'
import BrandMark from './BrandMark.vue'

const { t, lang } = useCopy('shell')
const { t: th } = useCopy('hub')
const { t: to } = useCopy('ops')
const { t: ts } = useCopy('settings')
const auth = useAuthStore()
const workbench = useWorkbenchStore()
const route = useRoute()
const collapsed = ref(false)

// The desktop shell stamps its own version (`vX.Y.Z@<7-char commit>`) into
// index.html at request time; in a plain web build the global is absent and the
// footer version simply stays hidden. Same source/format as LoginView.
const appVersion = ref('')
// Runtime versions come from the server's /healthz cache, populated by
// agenthub from agent-cloud. Empty when the server has none yet. The payload
// also carries freshness and disagreement (`stale`, `mixed`, `updatedAt`, and
// the same fields under `runtimeVersions`); a stale cache or a mixed fleet is
// called out rather than passed off as one fresh answer.
const agentVersion = ref('')
const dshVersion = ref('')
const runtimeStale = ref(false)
const runtimeMixed = ref(false)
const runtimeUpdatedAt = ref('')
// The upgrade check stays one read on mount. Runtime versions are read on
// mount and then refreshed by a low-frequency poll, because agenthub updates
// its cache in the background and the sidebar is a sibling of <router-view />
// so navigation never remounts it.
const RUNTIME_VERSION_POLL_MS = 5 * 60 * 1000
let healthTimer = null
const upgradeAvailable = ref(false)
async function readUpgrade() {
  try {
    const state = await getUpgrade()
    upgradeAvailable.value = state?.status === 'available'
  } catch (e) { /* plain web build has no shell */ }
}
async function readHealth() {
  try {
    const health = await checkHealth()
    agentVersion.value = health?.agentVersion || ''
    dshVersion.value = health?.dshVersion || ''
    const runtime = health?.runtimeVersions || {}
    runtimeStale.value = Boolean(runtime.stale ?? health?.stale)
    runtimeMixed.value = Boolean(runtime.mixed ?? health?.mixed)
    runtimeUpdatedAt.value = runtime.updatedAt || health?.updatedAt || ''
  } catch (e) { /* health is optional; leave the version line as the shell stamp */ }
}
onMounted(() => {
  appVersion.value = window.__AGENTBUDDY_VERSION__ || ''
  void Promise.all([readUpgrade(), readHealth()])
  healthTimer = setInterval(readHealth, RUNTIME_VERSION_POLL_MS)
})
onBeforeUnmount(() => {
  clearInterval(healthTimer)
})

// Companion runtime versions. The version strings themselves are server data;
// the surrounding labels and freshness marks go through the 13-language copy
// table, and a missing value is left out.
const componentVersions = computed(() => {
  const parts = []
  if (agentVersion.value) parts.push(`${t('runtimeAgent')} ${agentVersion.value}`)
  if (dshVersion.value) parts.push(`${t('runtimeDsh')} ${dshVersion.value}`)
  if (!parts.length) return ''
  const marks = []
  if (runtimeMixed.value) marks.push(t('runtimeMixed'))
  if (runtimeStale.value) marks.push(t('runtimeStale'))
  const label = parts.join(' · ')
  return marks.length ? `${label} (${marks.join(', ')})` : label
})

const versionLabel = computed(() =>
  [appVersion.value, componentVersions.value].filter(Boolean).join(' · '))

// The visible line stays compact; the tooltip carries when the cached runtime
// versions were last refreshed, formatted in the current language.
const versionTitle = computed(() => {
  const updated = runtimeUpdatedAt.value
    ? `${t('runtimeUpdated')} ${formatTime(runtimeUpdatedAt.value, lang.value)}`
    : ''
  return [versionLabel.value, updated].filter(Boolean).join(' · ')
})

const links = computed(() => [
  { to: '/', label: t('navWorkspace'), icon: LayoutDashboard, badge: 0 },
  { to: '/threads', label: t('navThreads'), icon: MessagesSquare, badge: workbench.threads.length },
  { to: '/tasks', label: t('navTasks'), icon: ListChecks, badge: workbench.activeTasks.length },
  { to: '/org', label: t('navOrg'), icon: Network, badge: 0 },
  // Registering an agent and handing it its abilities are two steps of one
  // journey, so the entry sits next to the catalogue it reads from.
  { to: '/abilities', label: t('navAbilities'), icon: PackageCheck, badge: 0 },
  { to: '/channels', label: t('navChannels'), icon: Radio, badge: workbench.channels.length },
  { to: '/connectors', label: t('navConnectors'), icon: Plug, badge: workbench.connectors.length },
  { to: '/computers', label: th('navComputers'), icon: Monitor, badge: 0 },
  { to: '/schedules', label: th('navSchedules'), icon: CalendarClock, badge: 0 },
  { to: '/knowledge', label: to('navKnowledge'), icon: BookOpen, badge: 0 },
  { to: '/files', label: to('navFiles'), icon: FolderOpen, badge: 0 },
  // /persona has had a route and a screen since the persona slice landed; it was
  // reachable only by typing the URL, which is why it looked unbuilt.
  { to: '/persona', label: to('navPersona'), icon: UserRound, badge: 0 },
  { to: '/settings', label: t('navSettings'), icon: Cog, badge: 0 },
])
</script>

<template>
  <aside class="sidebar" :data-collapsed="collapsed" :collapsed="collapsed">
    <div class="brand">
      <BrandMark :size="34" />
      <div v-if="!collapsed">
        <div class="name">AgentBuddy</div>
        <div class="tag">{{ t('brandTagline') }}</div>
      </div>
    </div>

    <router-link
      v-for="link in links"
      :key="link.to"
      :to="link.to"
      class="nav-item"
      :class="{ 'is-active': route.path === link.to || (link.to !== '/' && route.path.startsWith(link.to)) }"
    >
      <component :is="link.icon" :size="18" />
      <span class="label">{{ link.label }}</span>
      <span v-if="link.badge > 0" class="badge">{{ link.badge }}</span>
    </router-link>

    <div class="sidebar-foot" v-if="!collapsed">
      <router-link v-if="upgradeAvailable" to="/settings" class="upgrade-banner" data-testid="upgrade-banner">
        <ArrowUpRight :size="14" />
        <span>{{ ts('upgradeBanner') }}</span>
      </router-link>
      <div>{{ auth.user?.displayName || auth.user?.email }}</div>
      <div v-if="versionLabel" class="sidebar-version" :title="versionTitle">{{ versionLabel }}</div>
    </div>
  </aside>
</template>
