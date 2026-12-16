import { useEffect, useState } from 'react';

import { analysisWsClient } from '../services/wsClient.js';

export function useAnalysisWebSocket(enabled = true) {
  const [connected, setConnected] = useState(() => analysisWsClient.isConnected());
  const [lastEvent, setLastEvent] = useState(null);

  useEffect(() => {
    if (!enabled) {
      analysisWsClient.disconnect();
      return undefined;
    }

    const unsubscribeStatus = analysisWsClient.subscribeStatus(setConnected);
    const unsubscribeMessage = analysisWsClient.subscribe((event) => {
      setLastEvent(event);
    });

    analysisWsClient.connect();

    return () => {
      unsubscribeMessage();
      unsubscribeStatus();
    };
  }, [enabled]);

  return {
    connected,
    lastEvent,
    subscribe: analysisWsClient.subscribe,
    isConnected: analysisWsClient.isConnected,
  };
}
