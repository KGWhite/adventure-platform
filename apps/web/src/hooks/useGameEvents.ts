import { useEffect, useRef, useState } from 'react';
import type { GameEvent } from '../types/battle.js';

const RECONNECT_MS = 3_000;
// The server sends a heartbeat every 10 seconds. After this long without a
// message the connection is dead, even if the browser has not noticed.
const SILENCE_LIMIT_MS = 25_000;

// Follows a station's events. Every connection starts with `screen.snapshot`,
// which replaces what was shown before; connected is true from then on.
export function useGameEvents(displayId: string, onEvent: (event: GameEvent) => void) {
  const [connected, setConnected] = useState(false);
  const onEventRef = useRef(onEvent);
  onEventRef.current = onEvent;

  useEffect(() => {
    let ws: WebSocket | null = null;
    let reconnectTimer: ReturnType<typeof setTimeout> | undefined;
    let silenceTimer: ReturnType<typeof setTimeout> | undefined;

    // Lets go of the current connection, so it can never deliver again
    const disconnect = () => {
      clearTimeout(reconnectTimer);
      clearTimeout(silenceTimer);
      if (ws) {
        ws.onmessage = null;
        ws.onclose = null;
        ws.close();
        ws = null;
      }
    };

    const expectMessage = () => {
      clearTimeout(silenceTimer);
      silenceTimer = setTimeout(() => {
        setConnected(false);
        connect();
      }, SILENCE_LIMIT_MS);
    };

    const connect = () => {
      disconnect();
      const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      ws = new WebSocket(
        `${protocol}//${window.location.host}/ws?displayId=${encodeURIComponent(displayId)}`,
      );
      expectMessage();

      ws.onmessage = (message) => {
        expectMessage();
        const event: GameEvent | { type: 'heartbeat' } = JSON.parse(message.data);
        if (event.type === 'heartbeat') return;
        if (event.type === 'screen.snapshot') setConnected(true);
        onEventRef.current(event);
      };

      ws.onclose = () => {
        setConnected(false);
        clearTimeout(silenceTimer);
        reconnectTimer = setTimeout(connect, RECONNECT_MS);
      };
    };

    connect();
    return disconnect;
  }, [displayId]);

  return { connected };
}
