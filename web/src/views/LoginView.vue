<script setup>
import { ref, computed, onMounted } from 'vue'
import { useRouter, useRoute } from 'vue-router'
import { useAuthStore } from '../lib/auth-store.js'
import { useCopy } from '../lib/use-copy.js'
import { errorMessage } from '../lib/errors.js'
import BrandMark from '../components/BrandMark.vue'
import LanguageSwitcher from '../components/LanguageSwitcher.vue'
import ThemeToggle from '../components/ThemeToggle.vue'

const { t } = useCopy('shell')
const auth = useAuthStore()
const router = useRouter()
const route = useRoute()

/** Only a single-slash, in-app path may be used after login. */
function safeNext(raw) {
  const next = typeof raw === 'string' ? raw : ''
  return next.startsWith('/') && !next.startsWith('//') && !/[\\\u0000-\u001f]/.test(next)
    ? next
    : '/'
}

const mode = ref('signin')
const email = ref('')
const password = ref('')
const confirm = ref('')
const displayName = ref('')
const errorCode = ref(null)
// The desktop shell stamps its own version (`vX.Y.Z@<7-char commit>`) into
// index.html at request time; in a plain web build the global is absent and the
// footer simply stays hidden.
const appVersion = ref('')

const canSubmit = computed(() => {
  if (!email.value || !password.value) return false
  if (mode.value === 'signup') return confirm.value === password.value && displayName.value.length > 0
  return true
})

async function submit() {
  errorCode.value = null
  // The submit button is disabled while the form is incomplete, but pressing
  // Enter in a field submits the form anyway — so the guard has to live here too,
  // otherwise a sign-up with two different passwords goes to the server.
  if (!canSubmit.value || auth.busy) return
  const res = mode.value === 'signup'
    ? await auth.register(email.value, password.value, displayName.value)
    : await auth.login(email.value, password.value)
  if (res.ok) router.push(safeNext(route.query.next))
  else errorCode.value = res.code
}

// A template expression cannot touch `window`: the compiled render function
// resolves it on the component instance, so `window.open` threw a TypeError the
// instant an OAuth provider was clicked. Keeping the call in the script also
// gives the provider button one place to add guards later.
function openProvider(url) {
  if (!url) return
  window.open(url, '_self')
}

onMounted(() => {
  auth.loadConfig()
  appVersion.value = window.__AGENTBUDDY_VERSION__ || ''
})
</script>

<template>
  <div class="login-shell">
    <div class="login-head">
      <LanguageSwitcher />
      <ThemeToggle />
    </div>
    <div class="login-card card">
      <div class="login-brand">
        <BrandMark :size="44" />
        <div>
          <h1>{{ t('loginTitle') }}</h1>
        </div>
      </div>

      <form class="stack" @submit.prevent="submit">
        <div v-if="mode === 'signup'" class="field">
          <label>{{ t('loginName') }}</label>
          <input type="text" v-model="displayName" autocomplete="name" />
        </div>
        <div class="field">
          <label>{{ t('loginEmail') }}</label>
          <input type="email" v-model="email" autocomplete="email" />
        </div>
        <div class="field">
          <label>{{ t('loginPassword') }}</label>
          <input type="password" v-model="password" autocomplete="current-password" />
        </div>
        <div v-if="mode === 'signup'" class="field">
          <label>{{ t('loginConfirm') }}</label>
          <input type="password" v-model="confirm" autocomplete="new-password" />
        </div>

        <div v-if="errorCode" class="banner">
          <span>{{ errorMessage(errorCode) || errorMessage('internal_error') }}</span>
        </div>

        <button class="btn btn-primary" type="submit" :disabled="!canSubmit || auth.busy">
          {{ mode === 'signup' ? t('loginSignUp') : t('loginSignIn') }}
        </button>
      </form>

      <div class="divider">{{ t('loginOAuth') }}</div>

      <div class="oauth-row">
        <button
          v-for="p in auth.oauthProviders"
          :key="p.id"
          class="btn btn-ghost"
          @click="openProvider(p.url)"
        >
          {{ p.name }}
        </button>
        <p v-if="auth.oauthProviders.length === 0" class="muted" style="font-size:12px;text-align:center">
          —
        </p>
      </div>

      <button class="btn btn-ghost btn-sm" @click="mode = mode === 'signup' ? 'signin' : 'signup'">
        {{ mode === 'signup' ? t('loginToggleSignIn') : t('loginToggleSignUp') }}
      </button>
    </div>

    <div class="login-version" v-if="appVersion">{{ appVersion }}</div>
  </div>
</template>
