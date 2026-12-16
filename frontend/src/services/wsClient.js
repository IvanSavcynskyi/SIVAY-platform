import { getStoredToken } from '../components/AuthModal/authApi.js';

const WS_OPEN = 1;
const WS_CONNECTING = 0;

export function buildWebSocketUrl(token, { locationObj, apiUrl } = {}) {
  const envApiUrl =
    apiUrl ??
    ((typeof import.meta !== 'undefined' && import.meta.env?.VITE_API_URL) || '');
  const trimmedApiUrl = String(envApiUrl || '').trim().replace(/\/+$/, '');

  let baseUrl = '';
  if (trimmedApiUrl) {
    baseUrl = trimmedApiUrl.replace(/^http(s?):\/\//i, (_, s) => (s ? 'wss://' : 'ws://'));
  } else {
    const loc = locationObj ?? (typeof window !== 'undefined' ? window.location : null);
    if (!loc?.host) return '';
    const wsProtocol = loc.protocol === 'https:' ? 'wss:' : 'ws:';
    baseUrl = `${wsProtocol}//${loc.host}`;
  }

  const query = token ? `?token=${encodeURIComponent(token)}` : '';
  return `${baseUrl}/api/v1/ws${query}`;
}

export function createAnalysisWsClient({
  getToken = getStoredToken,
  buildUrl = buildWebSocketUrl,
  WebSocketImpl = typeof WebSocket !== 'undefined' ? WebSocket : null,
  baseDelayMs = 1000,
  maxDelayMs = 15000,
  maxRetries = Infinity,
} = {}) {
  let socket = null;
  let reconnectTimer = null;
  let retryCount = 0;
  let intentionallyClosed = false;
  let connected = false;

  const messageListeners = new Set();
  const statusListeners = new Set();

  const notifyStatus = (next) => {
    connected = next;
    statusListeners.forEach((cb) => {
      try {
        cb(next);
      } catch {
        // ignore listener errors
      }
    });
  };

  const clearTimer = () => {
    if (reconnectTimer != null) {
      clearTimeout(reconnectTimer);
      reconnectTimer = null;
    }
  };

  const scheduleReconnect = () => {
    if (intentionallyClosed || retryCount >= maxRetries) return;
    clearTimer();
    const delay = Math.min(baseDelayMs * 2 ** retryCount, maxDelayMs);
    retryCount += 1;
    reconnectTimer = setTimeout(() => {
      reconnectTimer = null;
      connect();
    }, delay);
  };

  const connect = () => {
    if (!WebSocketImpl) return;
    if (socket && (socket.readyState === WS_OPEN || socket.readyState === WS_CONNECTING)) {
      return;
    }

    const token = getToken?.();
    if (!token) return;

    const url = buildUrl(token);
    if (!url) return;

    intentionallyClosed = false;
    clearTimer();

    try {
      socket = new WebSocketImpl(url);
    } catch {
      scheduleReconnect();
      return;
    }

    socket.onopen = () => {
      retryCount = 0;
      notifyStatus(true);
    };

    socket.onmessage = (event) => {
      let parsed = null;
      try {
        parsed = typeof event?.data === 'string' ? JSON.parse(event.data) : event?.data;
      } catch {
        return;
      }
      if (!parsed || typeof parsed !== 'object') return;
      messageListeners.forEach((cb) => {
        try {
          cb(parsed);
        } catch {
          // ignore listener errors
        }
      });
    };

    socket.onerror = () => {
      // onclose handles reconnect
    };

    socket.onclose = (event) => {
      socket = null;
      notifyStatus(false);
      // 1000 = normal closure, 1008 = policy/auth failure
      if (!intentionallyClosed && event?.code !== 1000 && event?.code !== 1008) {
        scheduleReconnect();
      }
    };
  };

  const disconnect = () => {
    intentionallyClosed = true;
    clearTimer();
    retryCount = 0;
    if (socket) {
      try {
        socket.close(1000, 'Client closed');
      } catch {
        // ignore
      }
      socket = null;
    }
    notifyStatus(false);
  };

  const subscribe = (listener) => {
    if (typeof listener !== 'function') return () => {};
    messageListeners.add(listener);
    return () => {
      messageListeners.delete(listener);
    };
  };

  const subscribeStatus = (listener) => {
    if (typeof listener !== 'function') return () => {};
    statusListeners.add(listener);
    return () => {
      statusListeners.delete(listener);
    };
  };

  const isConnected = () => connected && socket?.readyState === WS_OPEN;

  return {
    connect,
    disconnect,
    subscribe,
    subscribeStatus,
    isConnected,
  };
}

export const analysisWsClient = createAnalysisWsClient();
