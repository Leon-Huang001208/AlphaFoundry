/** Shared frontend DataHub client for `/api/research/data/*` endpoints. */

const API_ROOT = '/api/research';
const segment = (value) => encodeURIComponent(String(value ?? ''));

export function buildToolExecutionBody(argumentsObj = {}, { scope, sessionId, refresh, callId } = {}) {
  const body = { arguments: argumentsObj && typeof argumentsObj === 'object' && !Array.isArray(argumentsObj) ? argumentsObj : {} };
  if (sessionId) body.session_id = sessionId;
  else if (scope) body.scope = scope;
  if (refresh !== undefined) body.refresh = Boolean(refresh);
  if (callId) body.call_id = callId;
  return body;
}

async function callTransport(transport, path, { method = 'GET', body, signal, key, userAction = false, readOnly = false } = {}) {
  if (transport && typeof transport.request === 'function') {
    return transport.request(path, { method, body, signal, key, userAction, readOnly });
  }
  const fetcher = typeof transport === 'function' ? transport : globalThis.fetch.bind(globalThis);
  const headers = { Accept: 'application/json' };
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  if (key) headers['Idempotency-Key'] = key;
  if (userAction) headers['X-Research-User-Action'] = '?1';
  const response = await fetcher(`${API_ROOT}${path}`, {
    method,
    signal,
    credentials: 'same-origin',
    cache: 'no-store',
    headers,
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  let data;
  try {
    data = response.status === 204 ? {} : await response.json();
  } catch {
    throw new Error(`服务响应格式异常（HTTP ${response.status}），请检查后端日志。`);
  }
  if (!response.ok) {
    const error = new Error(data?.error?.message || data?.detail?.message || `请求失败（HTTP ${response.status}）`);
    error.code = data?.error?.code || data?.detail?.code || 'request_failed';
    error.status = response.status;
    throw error;
  }
  return data;
}

export async function executeDataTool(transport, toolName, argumentsObj = {}, { scope, sessionId, refresh = false, callId, signal, key, userAction = false, requireSuccess = false } = {}) {
  if (typeof toolName !== 'string' || !toolName.trim()) throw new TypeError('toolName is required');
  const body = buildToolExecutionBody(argumentsObj, { scope, sessionId, refresh, callId });
  const result = await callTransport(transport, `/data/tools/${segment(toolName)}/execute`, {
    method: 'POST',
    body,
    signal,
    key,
    userAction,
  });
  if (requireSuccess && result && typeof result === 'object' && !Array.isArray(result) && result.data_success === false) {
    const reason = Array.isArray(result.limitations) && result.limitations.length ? result.limitations[0] : (result.status || 'failed');
    const error = new Error(`数据获取未完成（${reason}）`);
    error.code = String(reason);
    throw error;
  }
  return result;
}

export function fetchDataCatalog(transport, options = {}) {
  return callTransport(transport, '/data/catalog', options);
}

export function fetchDataTools(transport, options = {}) {
  return callTransport(transport, '/data/tools', options);
}

export function fetchDataTool(transport, toolName, options = {}) {
  return callTransport(transport, `/data/tools/${segment(toolName)}`, options);
}

export function submitDataQuery(transport, body, key, options = {}) {
  return callTransport(transport, '/data/queries', { ...options, method: 'POST', body, key });
}

export function pollDataQuery(transport, queryId, options = {}) {
  return callTransport(transport, `/data/queries/${segment(queryId)}`, options);
}

export function listDataQueries(transport, section = '', options = {}) {
  return callTransport(transport, `/data/queries${section ? `?section=${segment(section)}` : ''}`, options);
}

export function cancelDataQuery(transport, queryId, options = {}) {
  return callTransport(transport, `/data/queries/${segment(queryId)}/cancel`, { ...options, method: 'POST', body: {} });
}

export function fetchDatasetRows(transport, sessionId, datasetId, { offset = 0, limit = 200, ...options } = {}) {
  return callTransport(transport, `/sessions/${segment(sessionId)}/datasets/${segment(datasetId)}/rows?offset=${segment(offset)}&limit=${segment(limit)}`, options);
}

export function systemDatasetFileUrl(scopeKey, datasetId, name = 'rows.csv') {
  return `${API_ROOT}/data/system/${segment(scopeKey)}/datasets/${segment(datasetId)}/files/${segment(name)}`;
}

export function systemExportUrl(scopeKey, datasetId) {
  return `${API_ROOT}/data/system/${segment(scopeKey)}/${segment(datasetId)}/export`;
}
