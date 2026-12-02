import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildToolExecutionBody,
  executeDataTool,
  fetchDataCatalog,
  fetchDataTools,
  fetchDataTool,
  submitDataQuery,
  pollDataQuery,
  listDataQueries,
  cancelDataQuery,
  fetchDatasetRows,
  systemDatasetFileUrl,
  systemExportUrl,
} from '../../app/research_web/ui/datahub-client.mjs';

test('buildToolExecutionBody prefers sessionId over scope and normalizes options', () => {
  assert.deepEqual(buildToolExecutionBody({ exchange: 'ALL' }, { scope: 'market', refresh: true }), {
    arguments: { exchange: 'ALL' },
    scope: 'market',
    refresh: true,
  });
  assert.deepEqual(buildToolExecutionBody({ feed: 'overview' }, { sessionId: 's1', scope: 'intel', callId: 'c1' }), {
    arguments: { feed: 'overview' },
    session_id: 's1',
    call_id: 'c1',
  });
  assert.deepEqual(buildToolExecutionBody('invalid'), { arguments: {} });
});

test('executeDataTool works with both api.request and raw fetcher, and enforces requireSuccess', async () => {
  const apiCalls = [];
  const api = {
    request: async (path, options) => {
      apiCalls.push({ path, options });
      return { data_success: true, status: 'complete', rows: [{ ok: 1 }] };
    },
  };
  const res = await executeDataTool(api, 'get_stock_quote', { exchange: 'ALL' }, { scope: 'market', refresh: true, key: 'k1', userAction: true });
  assert.equal(res.rows[0].ok, 1);
  assert.equal(apiCalls[0].path, '/data/tools/get_stock_quote/execute');
  assert.equal(apiCalls[0].options.method, 'POST');
  assert.equal(apiCalls[0].options.key, 'k1');
  assert.equal(apiCalls[0].options.userAction, true);

  const fetchCalls = [];
  const fetcher = async (url, options) => {
    fetchCalls.push({ url, options });
    return {
      ok: true,
      status: 200,
      json: async () => ({ data_success: false, status: 'failed', limitations: ['上游限流'], rows: [] }),
    };
  };
  await assert.rejects(
    executeDataTool(fetcher, 'get_intel_feed', { feed: 'overview' }, { scope: 'intel', requireSuccess: true }),
    /上游限流/,
  );
  assert.equal(fetchCalls[0].url, '/api/research/data/tools/get_intel_feed/execute');
  assert.equal(fetchCalls[0].options.credentials, 'same-origin');
});

test('DataHub helper functions construct canonical routes and export URLs', async () => {
  const seen = [];
  const api = { request: async (path, options) => { seen.push({ path, options }); return {}; } };
  await fetchDataCatalog(api);
  await fetchDataTools(api);
  await fetchDataTool(api, 'get_stock_quote');
  await submitDataQuery(api, { scope: 'market', tool_name: 'get_stock_quote', arguments: {} }, 'idem-1');
  await pollDataQuery(api, 'q 1');
  await listDataQueries(api, 'market');
  await cancelDataQuery(api, 'q 1');
  await fetchDatasetRows(api, 's 1', 'd 1', { offset: 20, limit: 50 });
  assert.deepEqual(seen.map(c => c.path), [
    '/data/catalog',
    '/data/tools',
    '/data/tools/get_stock_quote',
    '/data/queries',
    '/data/queries/q%201',
    '/data/queries?section=market',
    '/data/queries/q%201/cancel',
    '/sessions/s%201/datasets/d%201/rows?offset=20&limit=50',
  ]);
  assert.equal(systemDatasetFileUrl('market', 'did/1', 'rows.csv'), '/api/research/data/system/market/datasets/did%2F1/files/rows.csv');
  assert.equal(systemExportUrl('market', 'did 1'), '/api/research/data/system/market/did%201/export');
});
