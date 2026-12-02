'use client';

import { FormEvent, useCallback, useEffect, useMemo, useState } from 'react';
import {
  Bell, CalendarDays, Check, ChevronDown, Clock3, Home, Leaf, Plus, Search,
  SlidersHorizontal, Sparkles, Wrench, Waves, CarFront, Brush, Users, X,
  MoreHorizontal, CalendarCheck, LogOut, Mail, Copy, ShieldCheck,
  LoaderCircle, LockKeyhole, RefreshCw, Trash2
} from 'lucide-react';
import { createClient } from '@/lib/supabase';

type Category = 'Haus' | 'Garten' | 'Pool' | 'Technik' | 'Fahrzeuge' | 'Haushalt';
type Unit = 'days' | 'weeks' | 'months' | 'quarters' | 'years';
type Cadence = 'after' | 'fixed';
type Assignee = 'Beide' | 'Mathias' | 'Vivian';
type Task = {
  id: string;
  title: string;
  category: Category;
  interval: number;
  unit: Unit;
  nextDue: string;
  lastDone?: string | null;
  assignee: Assignee;
  description?: string | null;
  cadence: Cadence;
};
type HistoryEntry = {
  id: string;
  task_id: string;
  completed_at: string;
  due_date: string;
  completed_by?: string | null;
  title: string;
  category: Category;
};
type Session = NonNullable<Awaited<ReturnType<NonNullable<ReturnType<typeof createClient>>['auth']['getSession']>>['data']['session']>;

const icons: Record<Category, any> = {
  Haus: Home, Garten: Leaf, Pool: Waves, Technik: Wrench, Fahrzeuge: CarFront, Haushalt: Brush,
};
const categoryList: Category[] = ['Haus', 'Garten', 'Pool', 'Technik', 'Fahrzeuge', 'Haushalt'];
const unitLabels: Record<Unit, string> = {
  days: 'Tage', weeks: 'Wochen', months: 'Monate', quarters: 'Quartale', years: 'Jahre',
};

function localDay(offset = 0) {
  const d = new Date();
  d.setHours(12, 0, 0, 0);
  d.setDate(d.getDate() + offset);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}
function addInterval(date: string, n: number, unit: Unit) {
  const d = new Date(`${date}T12:00:00`);
  if (unit === 'days') d.setDate(d.getDate() + n);
  if (unit === 'weeks') d.setDate(d.getDate() + 7 * n);
  if (unit === 'months') d.setMonth(d.getMonth() + n);
  if (unit === 'quarters') d.setMonth(d.getMonth() + 3 * n);
  if (unit === 'years') d.setFullYear(d.getFullYear() + n);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}
function fmt(date: string) {
  return new Intl.DateTimeFormat('de-DE', { day: '2-digit', month: 'short' }).format(new Date(`${date.slice(0, 10)}T12:00:00`));
}
function labelInterval(t: Task) { return `Alle ${t.interval} ${unitLabels[t.unit]}`; }
function toTask(row: any): Task {
  return {
    id: row.id, title: row.title, category: row.category, interval: row.interval_value,
    unit: row.interval_unit, nextDue: row.next_due, lastDone: row.last_done,
    assignee: row.assignee, cadence: row.cadence, description: row.description,
  };
}
function getErrorMessage(error: any) {
  return error?.message || error?.error_description || 'Es ist ein unbekannter Fehler aufgetreten.';
}

function urlBase64ToUint8Array(base64String: string): Uint8Array {
  const padding = '='.repeat((4 - base64String.length % 4) % 4);
  const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/');
  const rawData = window.atob(base64);
  const output = new Uint8Array(rawData.length);
  for (let i = 0; i < rawData.length; i += 1) output[i] = rawData.charCodeAt(i);
  return output;
}

export default function HomePage() {
  const [supabase] = useState(() => createClient());
  const [session, setSession] = useState<any>(null);
  const [authReady, setAuthReady] = useState(false);
  const [authMode, setAuthMode] = useState<'login' | 'signup'>('login');
  const [authEmail, setAuthEmail] = useState('');
  const [authPassword, setAuthPassword] = useState('');
  const [authName, setAuthName] = useState('');
  const [authMessage, setAuthMessage] = useState('');
  const [authError, setAuthError] = useState('');
  const [authBusy, setAuthBusy] = useState(false);

  const [householdId, setHouseholdId] = useState<string | null>(null);
  const [householdName, setHouseholdName] = useState('Unser Zuhause');
  const [needsHousehold, setNeedsHousehold] = useState(false);
  const [setupError, setSetupError] = useState('');
  const [bootstrapping, setBootstrapping] = useState(false);
  const [tasks, setTasks] = useState<Task[]>([]);
  const [history, setHistory] = useState<HistoryEntry[]>([]);
  const [filter, setFilter] = useState('Alle');
  const [query, setQuery] = useState('');
  const [modal, setModal] = useState(false);
  const [editing, setEditing] = useState<Task | null>(null);
  const [inviteModal, setInviteModal] = useState(false);
  const [inviteEmail, setInviteEmail] = useState('');
  const [inviteLink, setInviteLink] = useState('');
  const [inviteBusy, setInviteBusy] = useState(false);
  const [view, setView] = useState<'Übersicht' | 'Aufgaben' | 'Verlauf'>('Übersicht');
  const [toast, setToast] = useState('');
  const [menu, setMenu] = useState(false);
  const [busyTask, setBusyTask] = useState<string | null>(null);
  const [pendingInvite, setPendingInvite] = useState<string | null>(null);
  const [pushEnabled, setPushEnabled] = useState(false);
  const [pushBusy, setPushBusy] = useState(false);

  const userName = session?.user?.user_metadata?.full_name || session?.user?.email?.split('@')[0] || 'Willkommen';
  const userInitial = String(userName).trim().charAt(0).toUpperCase() || 'H';

  const notify = useCallback((message: string) => {
    setToast(message);
    window.setTimeout(() => setToast(''), 3200);
  }, []);

  const refreshData = useCallback(async (targetHouseholdId: string) => {
    if (!supabase) return;
    const [taskResult, historyResult] = await Promise.all([
      supabase.from('tasks').select('*').eq('household_id', targetHouseholdId).eq('is_archived', false).order('next_due', { ascending: true }),
      supabase.from('completions').select('id,task_id,completed_at,due_date,completed_by,tasks(title,category)').eq('household_id', targetHouseholdId).order('completed_at', { ascending: false }).limit(100),
    ]);
    if (taskResult.error) throw taskResult.error;
    if (historyResult.error) throw historyResult.error;
    setTasks((taskResult.data || []).map(toTask));
    setHistory((historyResult.data || []).map((row: any) => ({
      id: row.id, task_id: row.task_id, completed_at: row.completed_at,
      due_date: row.due_date, completed_by: row.completed_by,
      title: row.tasks?.title || 'Gelöschte Aufgabe', category: row.tasks?.category || 'Haus',
    })));
  }, [supabase]);

  const loadHousehold = useCallback(async (currentSession: any) => {
    if (!supabase || !currentSession) return;
    setBootstrapping(true);
    setSetupError('');
    try {
      let membershipQuery = await supabase.from('household_members')
        .select('household_id,role,households(id,name)')
        .eq('user_id', currentSession.user.id)
        .limit(1);
      if (membershipQuery.error) throw membershipQuery.error;

      let member = membershipQuery.data?.[0];
      const inviteFromUrl = new URLSearchParams(window.location.search).get('invite');
      if (inviteFromUrl) {
        const { data: acceptedId, error: inviteError } = await supabase.rpc('accept_household_invite', { invite_token: inviteFromUrl });
        if (inviteError) throw inviteError;
        window.history.replaceState({}, '', window.location.pathname);
        setPendingInvite(null);
        const refreshed = await supabase.from('household_members')
          .select('household_id,role,households(id,name)')
          .eq('user_id', currentSession.user.id)
          .eq('household_id', acceptedId)
          .maybeSingle();
        if (refreshed.error) throw refreshed.error;
        member = refreshed.data || member;
        notify('Einladung angenommen. Ihr seid jetzt gemeinsam organisiert.');
      }

      if (!member) {
        setHouseholdId(null);
        setNeedsHousehold(true);
        setTasks([]);
        setHistory([]);
        return;
      }
      const relatedHousehold: any = member.households;
      const id = member.household_id;
      setHouseholdId(id);
      setHouseholdName(relatedHousehold?.name || 'Unser Zuhause');
      setNeedsHousehold(false);
      await refreshData(id);
    } catch (error: any) {
      setSetupError(getErrorMessage(error));
      setNeedsHousehold(true);
    } finally {
      setBootstrapping(false);
    }
  }, [supabase, refreshData, notify]);

  useEffect(() => {
    if (!supabase) {
      setAuthReady(true);
      setAuthError('Die Supabase-Konfiguration fehlt. Bitte NEXT_PUBLIC_SUPABASE_URL und NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY setzen.');
      return;
    }
    const invite = new URLSearchParams(window.location.search).get('invite');
    if (invite) setPendingInvite(invite);
    supabase.auth.getSession().then(({ data }) => {
      setSession(data.session);
      setAuthReady(true);
    }).catch(() => setAuthReady(true));
    const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, nextSession) => {
      setSession(nextSession);
      setAuthReady(true);
    });
    return () => subscription.unsubscribe();
  }, [supabase]);

  useEffect(() => {
    if (!authReady || !session) {
      setHouseholdId(null);
      setNeedsHousehold(false);
      setTasks([]);
      setHistory([]);
      return;
    }
    loadHousehold(session);
  }, [authReady, session, loadHousehold]);

  useEffect(() => {
    if (!session || typeof window === 'undefined' || !('serviceWorker' in navigator)) {
      setPushEnabled(false);
      return;
    }
    let cancelled = false;
    navigator.serviceWorker.getRegistration('/').then(async (registration) => {
      if (!registration) return;
      const existing = await registration.pushManager.getSubscription();
      if (!cancelled) setPushEnabled(Boolean(existing));
    }).catch(() => undefined);
    return () => { cancelled = true; };
  }, [session?.user?.id]);

  const today = localDay();
  const overdue = tasks.filter(t => t.nextDue < today);
  const due = tasks.filter(t => t.nextDue <= today);
  const visible = useMemo(() => tasks.filter(t =>
    (filter === 'Alle' || t.category === filter) && t.title.toLowerCase().includes(query.toLowerCase())
  ).sort((a, b) => a.nextDue.localeCompare(b.nextDue)), [tasks, filter, query]);
  const visibleHistory = useMemo(() => history.filter(h =>
    (filter === 'Alle' || h.category === filter) && h.title.toLowerCase().includes(query.toLowerCase())
  ), [history, filter, query]);

  async function submitAuth(event: FormEvent) {
    event.preventDefault();
    if (!supabase) return;
    setAuthBusy(true); setAuthError(''); setAuthMessage('');
    try {
      if (authMode === 'signup') {
        const invite = new URLSearchParams(window.location.search).get('invite');
        const redirect = `${window.location.origin}/${invite ? `?invite=${invite}` : ''}`;
        const { data, error } = await supabase.auth.signUp({
          email: authEmail.trim(), password: authPassword,
          options: { data: { full_name: authName.trim() }, emailRedirectTo: redirect },
        });
        if (error) throw error;
        if (!data.session) {
          setAuthMessage('Fast geschafft! Bitte bestätige deine E-Mail-Adresse über den Link in deinem Postfach. Danach kannst du dich hier anmelden.');
        } else {
          setAuthMessage('Konto erstellt. HomeCare wird geöffnet …');
          setSession(data.session);
        }
      } else {
        const { data, error } = await supabase.auth.signInWithPassword({ email: authEmail.trim(), password: authPassword });
        if (error) throw error;
        setSession(data.session);
      }
    } catch (error: any) {
      setAuthError(getErrorMessage(error));
    } finally { setAuthBusy(false); }
  }

  async function createHousehold() {
    if (!supabase || !session) return;
    setBootstrapping(true); setSetupError('');
    const { data, error } = await supabase.rpc('create_household', { household_name: 'Unser Zuhause' });
    if (error) { setSetupError(getErrorMessage(error)); setBootstrapping(false); return; }
    await loadHousehold(session);
    notify('Euer gemeinsamer Bereich wurde erstellt.');
  }

  async function saveTask(task: Task) {
    if (!supabase || !householdId || !session) return;
    const values = {
      household_id: householdId, title: task.title, description: task.description || null,
      category: task.category, interval_value: task.interval, interval_unit: task.unit,
      next_due: task.nextDue, assignee: task.assignee, cadence: task.cadence,
      created_by: session.user.id,
    };
    const result = editing
      ? await supabase.from('tasks').update(values).eq('id', task.id).eq('household_id', householdId)
      : await supabase.from('tasks').insert(values);
    if (result.error) { notify(`Speichern fehlgeschlagen: ${getErrorMessage(result.error)}`); return; }
    setModal(false); setEditing(null);
    await refreshData(householdId);
    notify('Aufgabe gespeichert.');
  }

  async function completeTask(task: Task) {
    if (!supabase || !householdId) return;
    setBusyTask(task.id);
    const base = task.cadence === 'after' ? today : task.nextDue;
    let nextDue = addInterval(base, task.interval, task.unit);
    if (task.cadence === 'fixed') {
      let guard = 0;
      while (nextDue <= today && guard < 100) { nextDue = addInterval(nextDue, task.interval, task.unit); guard += 1; }
    }
    const { error } = await supabase.rpc('complete_task', { target_task: task.id, next_due_value: nextDue });
    if (error) notify(`Konnte nicht abhaken: ${getErrorMessage(error)}`);
    else { await refreshData(householdId); notify(`„${task.title}“ erledigt. Nächste Fälligkeit: ${fmt(nextDue)}.`); }
    setBusyTask(null);
  }

  async function deleteTask(task: Task) {
    if (!supabase || !householdId) return;
    setBusyTask(task.id);
    // Soft-delete: remove the task from active lists while preserving its completion history.
    const { error } = await supabase.from('tasks')
      .update({ is_archived: true })
      .eq('id', task.id)
      .eq('household_id', householdId);
    if (error) {
      notify(`Aufgabe konnte nicht gelöscht werden: ${getErrorMessage(error)}`);
      setBusyTask(null);
      return;
    }
    setModal(false);
    setEditing(null);
    await refreshData(householdId);
    notify(`„${task.title}“ wurde aus den aktiven Aufgaben entfernt. Der Verlauf bleibt erhalten.`);
    setBusyTask(null);
  }

  async function createInvite(event: FormEvent) {
    event.preventDefault();
    if (!supabase || !householdId) return;
    setInviteBusy(true); setInviteLink('');
    const { data, error } = await supabase.rpc('create_household_invite', {
      target_household: householdId, invite_email: inviteEmail.trim(),
    });
    if (error) notify(getErrorMessage(error));
    else setInviteLink(`${window.location.origin}/?invite=${data}`);
    setInviteBusy(false);
  }

  async function signOut() {
    if (!supabase) return;
    await supabase.auth.signOut();
    setSession(null); setMenu(false); notify('Du wurdest abgemeldet.');
  }

  async function enablePush() {
    if (!supabase || !session) return;
    if (pushBusy) return;
    setPushBusy(true);
    try {
      const isIOS = /iphone|ipad|ipod/i.test(navigator.userAgent);
      const isStandalone = window.matchMedia('(display-mode: standalone)').matches
        || (navigator as Navigator & { standalone?: boolean }).standalone === true;
      if (isIOS && !isStandalone) {
        notify('Bitte HomeCare zuerst über Safari → Teilen → Zum Home-Bildschirm hinzufügen und dann über das HomeCare-Symbol öffnen.');
        return;
      }
      if (!('serviceWorker' in navigator) || !('PushManager' in window) || !('Notification' in window)) {
        notify('Dieser Browser unterstützt keine Web-Push-Mitteilungen. Bitte Safari auf dem iPhone oder einen aktuellen Chrome-/Edge-Browser verwenden.');
        return;
      }
      const vapidPublicKey = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY;
      if (!vapidPublicKey) {
        notify('Die Push-Funktion ist noch nicht vollständig konfiguriert. Der VAPID-Public-Key fehlt in Vercel.');
        return;
      }

      // iOS requires the permission prompt to follow a direct user gesture.
      const permission = await Notification.requestPermission();
      if (permission !== 'granted') {
        notify(permission === 'denied'
          ? 'Benachrichtigungen sind blockiert. Bitte in den iPhone-Einstellungen für HomeCare erlauben.'
          : 'Benachrichtigungen wurden noch nicht freigegeben.');
        return;
      }

      const registration = await navigator.serviceWorker.register('/sw.js', { scope: '/' });
      await navigator.serviceWorker.ready;
      let pushSubscription = await registration.pushManager.getSubscription();
      if (!pushSubscription) {
        pushSubscription = await registration.pushManager.subscribe({
          userVisibleOnly: true,
          applicationServerKey: urlBase64ToUint8Array(vapidPublicKey) as BufferSource,
        });
      }

      const { error: saveError } = await supabase.from('push_subscriptions').upsert({
        user_id: session.user.id,
        endpoint: pushSubscription.endpoint,
        subscription: pushSubscription.toJSON(),
      }, { onConflict: 'endpoint' });
      if (saveError) throw saveError;
      setPushEnabled(true);

      const { data: sessionData } = await supabase.auth.getSession();
      const response = await fetch('/api/push/test', {
        method: 'POST',
        headers: { Authorization: `Bearer ${sessionData.session?.access_token || session.access_token}` },
      });
      const result = await response.json();
      if (!response.ok) {
        notify(`Gerät registriert, aber Test-Push fehlgeschlagen: ${result.error || 'Unbekannter Fehler'}`);
      } else {
        notify('Push ist aktiviert! Eine Testbenachrichtigung wurde gesendet.');
      }
    } catch (error: any) {
      console.error('HomeCare push setup failed:', error);
      notify(`Push konnte nicht aktiviert werden: ${getErrorMessage(error)}`);
    } finally {
      setPushBusy(false);
    }
  }

  if (!authReady) return <div className="screen-state"><div className="loading-mark"><Home/></div><b>HomeCare wird geladen …</b></div>;

  if (!supabase) return <AuthShell><div className="auth-card"><div className="auth-brand"><div className="brand-mark"><Home size={21}/></div><div><b>HomeCare</b><span>DEIN ZUHAUSE. IM GRIFF.</span></div></div><div className="message error">{authError}</div><p className="auth-help">Die App ist bereits für dein Supabase-Projekt vorbereitet. Hinterlege die zwei öffentlichen Projektwerte in der lokalen Umgebungsdatei bzw. in den Vercel-Umgebungsvariablen.</p></div></AuthShell>;

  if (!session) return <AuthShell>
    <div className="auth-card">
      <div className="auth-brand"><div className="brand-mark"><Home size={21}/></div><div><b>HomeCare</b><span>DEIN ZUHAUSE. IM GRIFF.</span></div></div>
      <div className="auth-intro"><span className="eyebrow">GUT ORGANISIERT. ZUSAMMEN.</span><h1>{authMode === 'login' ? 'Schön, dass du da bist.' : 'Euer Zuhause. Euer Überblick.'}</h1><p>{authMode === 'login' ? 'Melde dich an, um eure Aufgaben zu verwalten.' : 'Erstelle euer HomeCare-Konto und verwalte wiederkehrende Aufgaben gemeinsam.'}</p></div>
      {pendingInvite && <div className="message info"><Mail size={16}/> Du hast einen Einladungslink erhalten. Registriere dich mit der eingeladenen E-Mail-Adresse.</div>}
      <form className="auth-form" onSubmit={submitAuth}>
        {authMode === 'signup' && <label>Dein Name<input value={authName} onChange={e => setAuthName(e.target.value)} placeholder="z. B. Mathias" autoComplete="name" required/></label>}
        <label>E-Mail-Adresse<input type="email" value={authEmail} onChange={e => setAuthEmail(e.target.value)} placeholder="name@beispiel.de" autoComplete="email" required/></label>
        <label>Passwort<input type="password" value={authPassword} onChange={e => setAuthPassword(e.target.value)} placeholder="Mindestens 6 Zeichen" autoComplete={authMode === 'login' ? 'current-password' : 'new-password'} minLength={6} required/></label>
        {authError && <div className="message error">{authError}</div>}
        {authMessage && <div className="message success">{authMessage}</div>}
        <button className="primary-btn auth-submit" disabled={authBusy}>{authBusy ? <LoaderCircle className="spin" size={17}/> : <LockKeyhole size={17}/>} {authMode === 'login' ? 'Anmelden' : 'Konto erstellen'}</button>
      </form>
      <div className="auth-switch">{authMode === 'login' ? 'Noch kein Konto?' : 'Du hast bereits ein Konto?'} <button onClick={() => {setAuthMode(authMode === 'login' ? 'signup' : 'login');setAuthError('');setAuthMessage('')}}>{authMode === 'login' ? 'Jetzt registrieren' : 'Anmelden'}</button></div>
      <p className="privacy-note"><ShieldCheck size={14}/> Eure Aufgaben bleiben auf euren Haushalt beschränkt.</p>
    </div>
  </AuthShell>;

  if (bootstrapping) return <div className="screen-state"><div className="loading-mark"><LoaderCircle className="spin"/></div><b>Euer Zuhause wird vorbereitet …</b></div>;

  if (needsHousehold || !householdId) return <AuthShell><div className="auth-card onboarding-card">
    <div className="auth-brand"><div className="brand-mark"><Home size={21}/></div><div><b>HomeCare</b><span>DEIN ZUHAUSE. IM GRIFF.</span></div></div>
    <div className="auth-intro"><span className="eyebrow">FAST GESCHAFFT</span><h1>Ein Zuhause für eure Aufgaben.</h1><p>Dein Konto ist eingerichtet. Erstelle jetzt euren gemeinsamen Bereich oder öffne den Einladungslink, den du erhalten hast.</p></div>
    {setupError && <div className="message error">{setupError}</div>}
    <button className="primary-btn auth-submit" onClick={createHousehold}><Home size={17}/> Unser Zuhause erstellen</button>
    <button className="secondary-btn full-width" onClick={() => loadHousehold(session)}><RefreshCw size={15}/> Einladung erneut prüfen</button>
    <button className="link-button" onClick={signOut}>Abmelden</button>
  </div></AuthShell>;

  return <main className="app-shell">
    <aside className="sidebar">
      <div className="brand"><div className="brand-mark"><Home size={21}/></div><div><b>HomeCare</b><span>DEIN ZUHAUSE. IM GRIFF.</span></div></div>
      <div className="house-switch"><div className="house-avatar">H</div><div><b>{householdName}</b><small>Gemeinsamer Bereich</small></div><ChevronDown size={16}/></div>
      <div className="nav-label">MENÜ</div>
      <nav>{(['Übersicht', 'Aufgaben', 'Verlauf'] as const).map((v, i) => <button key={v} className={'nav-item ' + (view === v ? 'active' : '')} onClick={() => setView(v)}>{i === 0 ? <Home size={18}/> : i === 1 ? <CalendarCheck size={18}/> : <Clock3 size={18}/>}<span>{v}</span>{v === 'Aufgaben' && <em>{tasks.length}</em>}</button>)}</nav>
      <div className="nav-label category-label">BEREICHE</div>
      <nav>{categoryList.map(c => { const I = icons[c]; return <button key={c} className={'nav-item ' + (filter === c ? 'active' : '')} onClick={() => {setFilter(filter === c ? 'Alle' : c);setView('Aufgaben')}}><I size={18}/><span>{c}</span><small>{tasks.filter(t => t.category === c).length}</small></button>; })}</nav>
      <div className="sidebar-bottom">
        <div className="help-card"><Sparkles size={17}/><b>Alles im Blick.</b><p>Gemeinsam kleine Aufgaben erledigen – damit das Zuhause läuft.</p></div>
        <button className="profile" onClick={() => setMenu(!menu)}><div className="avatar">{userInitial}</div><div><b>{userName}</b><small>{session.user.email}</small></div><MoreHorizontal size={18}/></button>
        {menu && <div className="profile-menu"><button onClick={() => {setInviteModal(true);setInviteLink('');setMenu(false)}}><Mail size={14}/> Person einladen</button><button onClick={signOut}><LogOut size={14}/> Abmelden</button></div>}
      </div>
    </aside>
    <section className="main-area">
      <header className="topbar"><div className="breadcrumb">{householdName} <span>/</span> {view}</div><div className="top-actions"><span className="sync-state"><i className="online-dot"/> Cloud synchronisiert</span><button className={"icon-btn" + (pushEnabled ? " push-active" : "")} aria-label={pushEnabled ? "Push-Benachrichtigungen aktiviert" : "Push-Benachrichtigungen aktivieren"} title={pushEnabled ? "Push-Benachrichtigungen aktiviert" : "Push-Benachrichtigungen aktivieren"} onClick={() => void enablePush()} disabled={pushBusy}>{pushBusy ? <LoaderCircle className="spin" size={19}/> : <Bell size={19}/>}</button><div className="top-avatar">{userInitial}</div></div></header>
      <div className="content">
        <div className="welcome-row"><div><div className="eyebrow">{new Intl.DateTimeFormat('de-DE', { weekday: 'long', day: '2-digit', month: 'long', year: 'numeric' }).format(new Date())}</div><h1>{view === 'Verlauf' ? 'Gut erledigt.' : view === 'Aufgaben' ? 'Alle Aufgaben' : `Hallo, ${userName} 👋`}</h1><p>{view === 'Verlauf' ? 'Hier findet ihr, was ihr bereits geschafft habt.' : view === 'Aufgaben' ? 'Alle wiederkehrenden Aufgaben an einem Ort.' : 'Was steht heute rund ums Haus an?'}</p></div><button className="primary-btn" onClick={() => {setEditing(null);setModal(true)}}><Plus size={18}/> Neue Aufgabe</button></div>
        {view !== 'Verlauf' && <div className="stats-grid"><div className="stat-card"><div className="stat-icon amber"><CalendarDays size={19}/></div><div><strong>{due.length}</strong><span>Heute fällig</span></div><small>inkl. überfälliger</small></div><div className="stat-card"><div className="stat-icon rose"><Clock3 size={19}/></div><div><strong>{overdue.length}</strong><span>Überfällig</span></div><small>bitte prüfen</small></div><div className="stat-card"><div className="stat-icon green"><Check size={19}/></div><div><strong>{history.length}</strong><span>Erledigt</span></div><small>letzte 100 Einträge</small></div><div className="stat-card"><div className="stat-icon violet"><Users size={19}/></div><div><strong>Gemeinsam</strong><span>Haushaltsbereich</span></div><small>mit Einladung teilbar</small></div></div>}
        {view === 'Übersicht' && <div className="section-grid">
          <section className="panel task-panel"><div className="panel-heading"><div><h2>Jetzt anpacken</h2><p>Das ist heute oder bereits vorher fällig.</p></div><button className="text-btn" onClick={() => setView('Aufgaben')}>Alle Aufgaben <span>→</span></button></div>
            {due.length === 0 ? <div className="empty"><div className="empty-icon"><Sparkles/></div><b>Alles erledigt!</b><p>Aktuell steht nichts an. Lege eure erste Aufgabe an.</p></div> : due.map(t => <TaskRow key={t.id} task={t} onDone={completeTask} onEdit={() => {setEditing(t);setModal(true)}} overdue={t.nextDue < today} busy={busyTask === t.id}/>)}
            <div className="panel-footer"><span><i className="legend-dot red"/> Überfällig</span><span><i className="legend-dot yellow"/> Heute fällig</span></div>
          </section>
          <section className="right-column"><div className="panel progress-panel"><div className="panel-heading"><div><h2>Euer Überblick</h2><p>Ein gutes Gefühl, wenn's läuft.</p></div><div className="progress-badge"><Sparkles size={15}/></div></div><div className="progress-number">{tasks.length ? Math.round((tasks.length - due.length) / tasks.length * 100) : 0}<small>%</small></div><p className="progress-caption">der Aufgaben aktuell nicht fällig</p><div className="progress-track"><i style={{width: `${tasks.length ? (tasks.length - due.length) / tasks.length * 100 : 0}%`}}/></div><div className="progress-foot"><span>{tasks.length - due.length} aktuell</span><span>{due.length} fällig</span></div></div>
            <div className="panel quick-panel"><div className="panel-heading"><div><h2>Bereiche</h2><p>Alles hat seinen Platz.</p></div><SlidersHorizontal size={18} color="#98a0ad"/></div><div className="category-grid">{categoryList.map(c => {const I = icons[c];return <button key={c} onClick={() => {setFilter(c);setView('Aufgaben')}}><span className={'category-icon ' + c.toLowerCase()}><I size={18}/></span><b>{c}</b><small>{tasks.filter(t => t.category === c).length} Aufgaben</small></button>})}</div></div>
          </section>
        </div>}
        {view === 'Aufgaben' && <section className="panel all-tasks"><div className="list-toolbar"><div className="search-box"><Search size={17}/><input placeholder="Aufgaben suchen …" value={query} onChange={e => setQuery(e.target.value)}/></div><select value={filter} onChange={e => setFilter(e.target.value)}><option>Alle</option>{categoryList.map(c => <option key={c}>{c}</option>)}</select></div>{visible.length === 0 ? <div className="empty"><div className="empty-icon"><CalendarCheck/></div><b>Noch keine Aufgaben vorhanden</b><p>Lege eure erste wiederkehrende Haus- oder Gartenaufgabe an.</p><button className="primary-btn" onClick={() => {setEditing(null);setModal(true)}}><Plus size={16}/> Aufgabe anlegen</button></div> : visible.map(t => <TaskRow key={t.id} task={t} onDone={completeTask} onEdit={() => {setEditing(t);setModal(true)}} overdue={t.nextDue < today} busy={busyTask === t.id}/>)}</section>}
        {view === 'Verlauf' && <section className="panel all-tasks"><div className="list-toolbar"><div className="search-box"><Search size={17}/><input placeholder="Verlauf durchsuchen …" value={query} onChange={e => setQuery(e.target.value)}/></div><select value={filter} onChange={e => setFilter(e.target.value)}><option>Alle</option>{categoryList.map(c => <option key={c}>{c}</option>)}</select></div>{visibleHistory.length === 0 ? <div className="empty"><div className="empty-icon"><Check/></div><b>Noch nichts erledigt</b><p>Hier erscheinen eure erledigten Aufgaben.</p></div> : visibleHistory.map(h => <div className="task-row" key={h.id}><div className="check-button checked"><Check size={16}/></div><div className={'task-category-icon ' + h.category.toLowerCase()}>{(() => {const I = icons[h.category];return <I size={17}/>})()}</div><div className="task-info"><b>{h.title}</b><div className="task-meta"><span>{h.category}</span><i/><span>Fällig war {fmt(h.due_date)}</span></div></div><div className="task-due"><span className="completed-text">Erledigt</span><small>{fmt(h.completed_at.slice(0, 10))}</small></div></div>)}</section>}
        <footer className="page-footer">HomeCare <span>·</span> Gemeinsam gut organisiert <span>·</span> Cloud-Synchronisierung aktiv</footer>
      </div>
    </section>
    {modal && <TaskModal initial={editing} onClose={() => {setModal(false);setEditing(null)}} onSave={saveTask} onDelete={deleteTask} deleting={Boolean(editing && busyTask === editing.id)}/>}
    {inviteModal && <div className="modal-backdrop" onMouseDown={e => {if(e.target === e.currentTarget) setInviteModal(false)}}><div className="modal"><div className="modal-head"><div><span className="eyebrow">GEMEINSAM ORGANISIERT</span><h2>Person einladen</h2></div><button className="icon-btn" onClick={() => setInviteModal(false)}><X size={19}/></button></div>
      {!inviteLink ? <form onSubmit={createInvite}><p className="modal-description">Erstelle einen persönlichen Einladungslink. Deine Frau muss sich mit genau dieser E-Mail-Adresse registrieren. Der Link ist 14 Tage gültig.</p><label>E-Mail-Adresse<input type="email" required placeholder="vivian@beispiel.de" value={inviteEmail} onChange={e => setInviteEmail(e.target.value)}/></label><div className="modal-actions"><button type="button" className="secondary-btn" onClick={() => setInviteModal(false)}>Abbrechen</button><button className="primary-btn" disabled={inviteBusy}>{inviteBusy ? <LoaderCircle className="spin" size={16}/> : <Mail size={16}/>} Einladungslink erstellen</button></div></form> : <div className="invite-success"><div className="success-icon"><Check/></div><h3>Einladung erstellt</h3><p>Schicke diesen Link an die eingeladene Person. Sie kann damit ein Konto erstellen und eurem Haushalt beitreten.</p><div className="invite-link">{inviteLink}</div><button className="primary-btn full-width" onClick={() => {navigator.clipboard.writeText(inviteLink);notify('Einladungslink kopiert.')}}><Copy size={16}/> Link kopieren</button><button className="secondary-btn full-width" onClick={() => {setInviteModal(false);setInviteLink('')}}>Fertig</button></div>}
    </div></div>}
    {toast && <div className="toast"><Check size={17}/>{toast}<button onClick={() => setToast('')}><X size={15}/></button></div>}
  </main>;
}

function AuthShell({ children }: { children: React.ReactNode }) {
  return <main className="auth-shell"><div className="auth-decoration auth-decoration-one"/><div className="auth-decoration auth-decoration-two"/><div className="auth-content">{children}<p className="auth-footer">HomeCare <span>·</span> Euer Zuhause. Im Griff.</p></div></main>;
}

function TaskRow({ task, onDone, onEdit, overdue, busy }: { task: Task; onDone: (t: Task) => void; onEdit: () => void; overdue: boolean; busy?: boolean }) {
  const I = icons[task.category];
  return <div className="task-row"><button className="check-button" onClick={() => onDone(task)} disabled={busy} aria-label="Als erledigt markieren">{busy ? <LoaderCircle className="spin" size={14}/> : null}</button><div className={'task-category-icon ' + task.category.toLowerCase()}><I size={17}/></div><div className="task-info"><b>{task.title}</b><div className="task-meta"><span>{task.category}</span><i/><span>{labelInterval(task)}</span><i/><span>{task.assignee}</span></div></div><div className="task-due"><span className={overdue ? 'overdue-text' : ''}>{overdue ? 'Überfällig' : task.nextDue === localDay() ? 'Heute' : fmt(task.nextDue)}</span><small>{task.cadence === 'after' ? 'ab Erledigung' : 'fester Rhythmus'}</small></div><button className="row-more" onClick={onEdit} aria-label="Aufgabe bearbeiten"><MoreHorizontal size={19}/></button></div>;
}

function TaskModal({ initial, onClose, onSave, onDelete, deleting }: { initial: Task | null; onClose: () => void; onSave: (t: Task) => void; onDelete: (t: Task) => void; deleting?: boolean }) {
  const [title, setTitle] = useState(initial?.title || '');
  const [category, setCategory] = useState<Category>(initial?.category || 'Haus');
  const [interval, setInterval] = useState(initial?.interval || 1);
  const [unit, setUnit] = useState<Unit>(initial?.unit || 'weeks');
  const [assignee, setAssignee] = useState<Assignee>(initial?.assignee || 'Beide');
  const [nextDue, setNextDue] = useState(initial?.nextDue || localDay());
  const [cadence, setCadence] = useState<Cadence>(initial?.cadence || 'after');
  const [description, setDescription] = useState(initial?.description || '');
  return <div className="modal-backdrop" onMouseDown={e => {if(e.target === e.currentTarget) onClose()}}><div className="modal"><div className="modal-head"><div><span className="eyebrow">AUFGABENPLANER</span><h2>{initial ? 'Aufgabe bearbeiten' : 'Neue Aufgabe'}</h2></div><button className="icon-btn" onClick={onClose}><X size={19}/></button></div><form onSubmit={e => {e.preventDefault();if(!title.trim()) return;onSave({id: initial?.id || '', title: title.trim(), category, interval: Math.max(1, interval), unit, assignee, nextDue, cadence, description, lastDone: initial?.lastDone})}}><label>Aufgabenname<input required autoFocus placeholder="z. B. Poolfilter reinigen" value={title} onChange={e => setTitle(e.target.value)}/></label><div className="form-two"><label>Bereich<select value={category} onChange={e => setCategory(e.target.value as Category)}>{categoryList.map(c => <option key={c}>{c}</option>)}</select></label><label>Verantwortlich<select value={assignee} onChange={e => setAssignee(e.target.value as Assignee)}><option>Beide</option><option>Mathias</option><option>Vivian</option></select></label></div><label>Wiederholung</label><div className="repeat-fields"><input type="number" min="1" value={interval} onChange={e => setInterval(Number(e.target.value))}/><select value={unit} onChange={e => setUnit(e.target.value as Unit)}>{Object.entries(unitLabels).map(([v, label]) => <option key={v} value={v}>{label}</option>)}</select></div><label>Nächste Fälligkeit<input type="date" value={nextDue} onChange={e => setNextDue(e.target.value)}/></label><label>Berechnung des nächsten Termins<select value={cadence} onChange={e => setCadence(e.target.value as Cadence)}><option value="after">Intervall ab tatsächlicher Erledigung</option><option value="fixed">Fester Kalender-Rhythmus</option></select></label><label>Notiz <span className="optional">(optional)</span><textarea rows={3} placeholder="Was ist bei dieser Aufgabe zu beachten?" value={description} onChange={e => setDescription(e.target.value)}/></label><div className={'modal-actions' + (initial ? ' modal-actions-edit' : '')}>{initial && <button type="button" className="danger-btn" disabled={deleting} onClick={() => { const confirmed = window.confirm(`Möchtest du „${initial.title}“ wirklich löschen? Die Aufgabe wird aus den aktiven Aufgaben entfernt. Die bisherige Erledigungshistorie bleibt erhalten.`); if (confirmed) onDelete(initial); }}><Trash2 size={15}/> {deleting ? 'Wird gelöscht …' : 'Aufgabe löschen'}</button>}<div className="modal-action-right"><button type="button" className="secondary-btn" onClick={onClose}>Abbrechen</button><button className="primary-btn" type="submit" disabled={deleting}><Check size={17}/> Speichern</button></div></div></form></div></div>;
}
