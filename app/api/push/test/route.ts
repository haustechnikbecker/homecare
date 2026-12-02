import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '@supabase/supabase-js';
import { configureWebPush, createAdminSupabase } from '@/lib/pushServer';

export const runtime = 'nodejs';

export async function POST(request: NextRequest) {
  try {
    const authorization = request.headers.get('authorization') || '';
    const accessToken = authorization.startsWith('Bearer ') ? authorization.slice(7) : '';
    if (!accessToken) return NextResponse.json({ error: 'Anmeldung fehlt.' }, { status: 401 });

    const url = process.env.SUPABASE_URL || process.env.NEXT_PUBLIC_SUPABASE_URL;
    const publishableKey = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
    if (!url || !publishableKey) return NextResponse.json({ error: 'Supabase-Konfiguration fehlt.' }, { status: 500 });

    const authClient = createClient(url, publishableKey, { auth: { autoRefreshToken: false, persistSession: false } });
    const { data: userData, error: userError } = await authClient.auth.getUser(accessToken);
    if (userError || !userData.user) return NextResponse.json({ error: 'Anmeldung ist abgelaufen. Bitte erneut anmelden.' }, { status: 401 });

    const admin = createAdminSupabase();
    const { data: subscriptions, error: subscriptionError } = await admin
      .from('push_subscriptions').select('id,subscription').eq('user_id', userData.user.id);
    if (subscriptionError) throw subscriptionError;
    if (!subscriptions?.length) return NextResponse.json({ error: 'Für dieses Konto ist noch kein Gerät registriert.' }, { status: 404 });

    const push = configureWebPush();
    const payload = JSON.stringify({
      title: 'HomeCare ist bereit! 🎉',
      body: 'Test erfolgreich: Push-Erinnerungen sind auf diesem Gerät eingerichtet.',
      url: '/',
      tag: 'homecare-test'
    });

    const results = await Promise.allSettled(subscriptions.map(async (row) => {
      try {
        await push.sendNotification(row.subscription, payload);
      } catch (error: any) {
        if (error?.statusCode === 404 || error?.statusCode === 410) {
          await admin.from('push_subscriptions').delete().eq('id', row.id);
        }
        throw error;
      }
    }));
    const succeeded = results.filter((result) => result.status === 'fulfilled').length;
    if (!succeeded) {
      const firstError = results.find((result): result is PromiseRejectedResult => result.status === 'rejected');
      throw firstError?.reason || new Error('Push-Versand fehlgeschlagen.');
    }
    return NextResponse.json({ ok: true, sent: succeeded });
  } catch (error: any) {
    console.error('HomeCare push test failed:', error);
    return NextResponse.json({ error: error?.message || 'Push-Test fehlgeschlagen.' }, { status: 500 });
  }
}
