import type { User } from '@supabase/supabase-js'
import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react'
import { supabase } from './supabase'

interface Session {
  ready: boolean
  user: User | null
  isAdmin: boolean
  saved: Set<string>
  toggleSaved: (id: string) => Promise<void>
}
const Context = createContext<Session | null>(null)

export function SessionProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null)
  const [authLoaded, setAuthLoaded] = useState(false)
  // Role and saved items belong to one user id, so a change of account can never show the last person's.
  const [extra, setExtra] = useState<{ id: string; isAdmin: boolean; saved: Set<string> } | null>(null)

  useEffect(() => {
    const { data } = supabase.auth.onAuthStateChange((_event, session) => {
      setUser((old) => (old?.id === session?.user.id && old?.updated_at === session?.user.updated_at ? old : session?.user ?? null))
      setAuthLoaded(true)
    })
    return () => data.subscription.unsubscribe()
  }, [])

  const id = user?.id
  useEffect(() => {
    if (!id) {
      setExtra(null)
      return
    }
    let live = true
    Promise.all([supabase.rpc('gig_is_admin'), supabase.from('saved_opportunities').select('opportunity_id')]).then(([admin, saved]) => {
      if (live) setExtra({ id, isAdmin: admin.data === true, saved: new Set((saved.data ?? []).map((r) => r.opportunity_id as string)) })
    })
    return () => { live = false }
  }, [id])

  const current = extra && extra.id === id ? extra : null
  const toggleSaved = useCallback(async (oppId: string) => {
    if (!id) return
    const has = current?.saved.has(oppId)
    const { error } = has
      ? await supabase.from('saved_opportunities').delete().eq('user_id', id).eq('opportunity_id', oppId)
      : await supabase.from('saved_opportunities').insert({ user_id: id, opportunity_id: oppId })
    if (error) throw error
    setExtra((e) => {
      if (!e || e.id !== id) return e
      const next = new Set(e.saved)
      if (has) next.delete(oppId)
      else next.add(oppId)
      return { ...e, saved: next }
    })
  }, [id, current])

  return (
    <Context.Provider value={{ ready: authLoaded && (!id || !!current), user, isAdmin: current?.isAdmin ?? false, saved: current?.saved ?? new Set(), toggleSaved }}>
      {children}
    </Context.Provider>
  )
}

export function useSession() {
  const value = useContext(Context)
  if (!value) throw new Error('SessionProvider missing')
  return value
}
