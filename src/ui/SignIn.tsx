import { t } from '../i18n'
import { createClient, type SupabaseClient } from '@supabase/supabase-js'
import { useState } from 'react'
import type { Root } from 'react-dom/client'
import { cloudRepository } from '../data/cloud'
import type { Repository } from '../data/repository'
import { BookMark } from './BookMark'

/** Shows the app to someone signed in, and the sign-in form to anyone else. */
export function signInFirst(root: Root, url: string, key: string, open: (repository: Repository) => void) {
  // The address after # belongs to the app, so sign-in links use the query instead.
  const client = createClient(url, key, { auth: { flowType: 'pkce' } })
  let shown: string | null | undefined
  client.auth.onAuthStateChange((_, session) => {
    const user = session?.user.id ?? null
    // This also runs whenever the session is renewed, which must not reload the app.
    if (user === shown) return
    // A different person must never see what is still in memory.
    if (shown) return location.reload()
    shown = user
    if (user) open(cloudRepository(client, user))
    else root.render(<SignIn client={client} />)
  })
}

/** Where the link in the email leads. A page opened as a file has no address to return to. */
const home = location.protocol === 'file:' ? undefined : location.origin

function SignIn({ client }: { client: SupabaseClient }) {
  const [creating, setCreating] = useState(false)
  const [message, setMessage] = useState<{ bad: boolean; text: string } | null>(null)
  const [busy, setBusy] = useState(false)
  const submit = async (form: FormData) => {
    const email = String(form.get('email'))
    const password = String(form.get('password'))
    setBusy(true)
    setMessage(null)
    const { data, error } = creating
      ? await client.auth.signUp({ email, password, options: { emailRedirectTo: home } })
      : await client.auth.signInWithPassword({ email, password })
    setBusy(false)
    if (error) setMessage({ bad: true, text: error.message })
    else if (!data.session) {
      setCreating(false)
      setMessage({ bad: false, text: t('Open the link sent to {name}, then sign in here.', { name: email }) })
    }
  }
  return (
    <main className="sign-in">
      <form
        onSubmit={(e) => {
          e.preventDefault()
          void submit(new FormData(e.currentTarget))
        }}
      >
        <BookMark width={64} />
        <h1>{t('Canon')}</h1>
        <label>
          {t('Email')}
          <input name="email" type="email" autoComplete="email" required autoFocus />
        </label>
        <label>
          {t('Password')}
          <input name="password" type="password" autoComplete={creating ? 'new-password' : 'current-password'} minLength={creating ? 8 : undefined} required />
        </label>
        <button type="submit" disabled={busy}>{creating ? t('Create account') : t('Sign in')}</button>
        <button type="button" className="text" onClick={() => setCreating(!creating)}>
          {creating ? t('Sign in to an existing account') : t('Create an account')}
        </button>
        {message && <p role="status" className={message.bad ? 'error' : undefined}>{message.text}</p>}
      </form>
    </main>
  )
}
