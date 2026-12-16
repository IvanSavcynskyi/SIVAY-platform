import test from 'node:test';
import assert from 'node:assert/strict';

import { buildWebSocketUrl, createAnalysisWsClient } from '../src/services/wsClient.js';
import { waitForAnalysisCompletion } from '../src/services/analysisApi.js';

test('1. buildWebSocketUrl chooses ws:/wss: and appends token', () => {
  assert.equal(
    buildWebSocketUrl('jwt 123', { locationObj: { protocol: 'http:', host: 'localhost:5173' }, apiUrl: '' }),
    'ws://localhost:5173/api/v1/ws?token=jwt%20123'
  );
  assert.equal(
    buildWebSocketUrl('abc', { locationObj: { protocol: 'https:', host: 'sivay.tech' }, apiUrl: '' }),
    'wss://sivay.tech/api/v1/ws?token=abc'
  );
  assert.equal(
    buildWebSocketUrl('abc', { apiUrl: 'https://api.sivay.tech/' }),
    'wss://api.sivay.tech/api/v1/ws?token=abc'
  );
});

test('2. createAnalysisWsClient parses messages and reconnects on unexpected close', async () => {
  const createdSockets = [];

  class MockWebSocket {
    constructor(url) {
      this.url = url;
      this.readyState = 0;
      createdSockets.push(this);
    }
    close(code = 1000) {
      this.readyState = 3;
      this.onclose?.({ code });
    }
  }

  const received = [];
  const client = createAnalysisWsClient({
    getToken: () => 'tok_1',
    buildUrl: (token) => buildWebSocketUrl(token, { apiUrl: 'http://localhost:8000' }),
    WebSocketImpl: MockWebSocket,
    baseDelayMs: 20,
    maxDelayMs: 40,
    maxRetries: 2,
  });

  const unsub = client.subscribe((msg) => received.push(msg));
  client.connect();

  assert.equal(createdSockets.length, 1);
  createdSockets[0].readyState = 1;
  createdSockets[0].onopen?.();
  assert.equal(client.isConnected(), true);

  createdSockets[0].onmessage?.({ data: JSON.stringify({ stage: 'running_ml', analysis_id: 5 }) });
  assert.deepEqual(received, [{ stage: 'running_ml', analysis_id: 5 }]);

  // Unexpected drop (1006) triggers reconnect
  createdSockets[0].readyState = 3;
  createdSockets[0].onclose?.({ code: 1006 });
  assert.equal(client.isConnected(), false);

  await new Promise((r) => setTimeout(r, 45));
  assert.equal(createdSockets.length, 2);

  unsub();
  client.disconnect();
});

test('3. waitForAnalysisCompletion resolves from WebSocket completed event and reports stages', async () => {
  const listeners = new Set();
  const mockWs = {
    connect: () => {},
    isConnected: () => true,
    subscribe: (cb) => {
      listeners.add(cb);
      return () => listeners.delete(cb);
    },
  };

  const stages = [];
  const promise = waitForAnalysisCompletion(88, {
    wsClient: mockWs,
    onProgress: (ev) => stages.push(ev.stage),
    pollIntervalMs: 5000,
    timeoutMs: 2000,
  });

  listeners.forEach((cb) => cb({ analysis_id: 88, stage: 'fetching_prices', status: 'processing' }));
  listeners.forEach((cb) => cb({ analysis_id: 88, stage: 'running_ml', status: 'processing' }));
  listeners.forEach((cb) =>
    cb({
      analysis_id: 88,
      stage: 'completed',
      status: 'ok',
      result: { analysis_id: 88, status: 'ok', results: [{ crop_id: 'oat' }] },
    })
  );

  const result = await promise;
  assert.deepEqual(stages, ['fetching_prices', 'running_ml', 'completed']);
  assert.equal(result.analysis_id, 88);
  assert.equal(result.results[0].crop_id, 'oat');
});

test('4. waitForAnalysisCompletion falls back to polling when WebSocket is disconnected', async () => {
  const originalFetch = globalThis.fetch;
  const originalLocalStorage = globalThis.localStorage;
  globalThis.localStorage = { getItem: () => 'jwt_token', setItem: () => {}, removeItem: () => {} };

  let metaCalls = 0;
  globalThis.fetch = async (url) => {
    if (String(url).endsWith('/api/v1/analyses/91')) {
      metaCalls += 1;
      return new Response(
        JSON.stringify({ id: 91, status: metaCalls >= 1 ? 'ok' : 'processing' }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    }
    if (String(url).endsWith('/api/v1/analyses/91/detail')) {
      return new Response(
        JSON.stringify({ analysis_id: 91, status: 'ok', results: [] }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    }
    return new Response('Not found', { status: 404 });
  };

  try {
    const mockWs = {
      connect: () => {},
      isConnected: () => false,
      subscribe: () => () => {},
    };
    const res = await waitForAnalysisCompletion(91, {
      wsClient: mockWs,
      pollIntervalMs: 30,
      timeoutMs: 2000,
    });
    assert.equal(res.analysis_id, 91);
    assert.equal(res.status, 'ok');
    assert.ok(metaCalls >= 1);
  } finally {
    globalThis.fetch = originalFetch;
    globalThis.localStorage = originalLocalStorage;
  }
});
