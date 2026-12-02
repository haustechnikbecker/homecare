import { NextRequest, NextResponse } from 'next/server';
import { configureWebPush, createAdminSupabase, daysBetween, parisDate } from '@/lib/pushServer';

export const runtime = 'nodejs';
export const maxDuration = 60;

type TaskRow = {
  id: string;
  household_id: string;
  title: string;
  next_due: string;
  assignee: string;
};

export async function GET(request: NextRequest) {
  const cronSecret = process.env.CRON_SECRET;
  if (!cronSecret || request.headers.get('authorization') !== `Bearer ${cronSecret}`) {
    return NextResponse.json({ error: 'Nicht autorisiert.' }, { status: 401 });
  }

  try {
    const admin = createAdminSupabase();
    const push = configureWebPush();
    const today = parisDate();
    const { data: tasks, error: taskError } = await admin
      .from('tasks')
      .select('id,household_id,title,next_due,assignee')
      .eq('is_archived', false)
      .lte('next_due', today)
      .limit(500);
    if (taskError) throw taskError;
    if (!tasks?.length) return NextResponse.json({ ok: true, checked: 0, sent: 0, date: today });

    const householdIds = [...new Set((tasks as TaskRow[]).map((task) => task.household_id))];
    const { data: members, error: membersError } = await admin
      .from('household_members').select('household_id,user_id,display_name').in('household_id', householdIds);
    if (membersError) throw membersError;

    const userIds = [...new Set((members || []).map((member: any) => member.user_id))];
    if (!userIds.length) return NextResponse.json({ ok: true, checked: tasks.length, sent: 0, date: today });

    const { data: subscriptions, error: subscriptionsError } = await admin
      .from('push_subscriptions').select('id,user_id,subscription').in('user_id', userIds);
    if (subscriptionsError) throw subscriptionsError;

    const devicesByUser = new Map<string, any[]>();
    for (const subscription of subscriptions || []) {
      const items = devicesByUser.get(subscription.user_id) || [];
      items.push(subscription);
      devicesByUser.set(subscription.user_id, items);
    }

    const userCache = new Map<string, any>();
    let sent = 0;
    let removed = 0;
    for (const task of tasks as TaskRow[]) {
      const householdMembers = (members || []).filter((member: any) => member.household_id === task.household_id);
      if (!householdMembers.length) continue;

      // For a task assigned to one named person, match the entered first name.
      // If the household profile has no matching name yet, fall back to all household members.
      let recipients = householdMembers;
      if (task.assignee && task.assignee !== 'Beide') {
        const matching = [] as any[];
        for (const member of householdMembers) {
          let authUser = userCache.get(member.user_id);
          if (authUser === undefined) {
            const { data } = await admin.auth.admin.getUserById(member.user_id);
            authUser = data?.user || null;
            userCache.set(member.user_id, authUser);
          }
          const userName = [member.display_name, authUser?.user_metadata?.full_name, authUser?.email?.split('@')[0]]
            .filter(Boolean).join(' ').toLocaleLowerCase('de-DE');
          if (userName.includes(task.assignee.toLocaleLowerCase('de-DE'))) matching.push(member);
        }
        if (matching.length) recipients = matching;
      }

      for (const recipient of recipients) {
        const devices = devicesByUser.get(recipient.user_id) || [];
        if (!devices.length) continue;

        const { data: state, error: stateError } = await admin
          .from('push_reminder_state')
          .select('last_sent_on,send_count')
          .eq('task_id', task.id)
          .eq('user_id', recipient.user_id)
          .eq('due_date', task.next_due)
          .maybeSingle();
        if (stateError) throw stateError;

        const requiredGap = !state ? 0 : (state.send_count === 1 ? 2 : 3);
        if (state && daysBetween(state.last_sent_on, today) < requiredGap) continue;

        const overdueDays = Math.max(0, daysBetween(task.next_due, today));
        const body = overdueDays === 0
          ? `„${task.title}“ ist heute fällig.`
          : `„${task.title}“ ist seit ${overdueDays} ${overdueDays === 1 ? 'Tag' : 'Tagen'} überfällig.`;
        const payload = JSON.stringify({
          title: overdueDays === 0 ? 'HomeCare: Heute fällig' : 'HomeCare: Aufgabe überfällig',
          body,
          url: '/',
          tag: `homecare-${task.id}-${recipient.user_id}`
        });

        let successForUser = false;
        for (const device of devices) {
          try {
            await push.sendNotification(device.subscription, payload);
            successForUser = true;
            sent += 1;
          } catch (error: any) {
            if (error?.statusCode === 404 || error?.statusCode === 410) {
              await admin.from('push_subscriptions').delete().eq('id', device.id);
              removed += 1;
            } else {
              console.error('Push delivery failed:', task.id, recipient.user_id, error?.message || error);
            }
          }
        }

        if (successForUser) {
          const nextState = {
            task_id: task.id,
            user_id: recipient.user_id,
            due_date: task.next_due,
            last_sent_on: today,
            send_count: (state?.send_count || 0) + 1
          };
          const { error: saveStateError } = await admin
            .from('push_reminder_state').upsert(nextState, { onConflict: 'task_id,user_id,due_date' });
          if (saveStateError) throw saveStateError;
        }
      }
    }

    return NextResponse.json({ ok: true, checked: tasks.length, sent, removed, date: today });
  } catch (error: any) {
    console.error('HomeCare scheduled push failed:', error);
    return NextResponse.json({ error: error?.message || 'Geplanter Push-Versand fehlgeschlagen.' }, { status: 500 });
  }
}
