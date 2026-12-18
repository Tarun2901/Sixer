export async function mockExternalSupabase(target) {
  await target.route('**/rest/v1/rpc/**', async (route) => {
    const url = route.request().url();
    if (url.includes('report_missing_answer')) {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ ok: false }),
      });
      return;
    }
    if (url.includes('record_daily_score') || url.includes('get_daily_leaderboard')) {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          date_key: new Date().toISOString().slice(0, 10),
          total_players: 0,
          rank: null,
          percentile: null,
          leaderboard: [],
        }),
      });
      return;
    }
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: 'null',
    });
  });

  await target.routeWebSocket(/realtime\/v1\/websocket/, (ws) => {
    ws.onMessage((raw) => {
      if (typeof raw !== 'string') return;
      try {
        const [joinRef, ref, topic, event] = JSON.parse(raw);
        if (event === 'heartbeat') {
          ws.send(JSON.stringify([joinRef, ref, 'phoenix', 'phx_reply', { status: 'ok', response: {} }]));
          return;
        }
        if (event === 'phx_join') {
          ws.send(JSON.stringify([joinRef, ref, topic, 'phx_reply', { status: 'ok', response: {} }]));
          ws.send(JSON.stringify([null, null, topic, 'presence_state', {}]));
          return;
        }
        if (event === 'presence' || event === 'phx_leave') {
          ws.send(JSON.stringify([joinRef, ref, topic, 'phx_reply', { status: 'ok', response: {} }]));
        }
      } catch {
        // Ignore malformed test frames
      }
    });
  });
}
