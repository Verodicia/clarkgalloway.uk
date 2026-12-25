// Public Supabase project configuration for The Chase Realtime rooms.
// Only the publishable key is exposed here (never a service_role/secret key).
// Uses ephemeral Realtime Broadcast channels only — no DB tables required.
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.49.1';

export const SUPABASE_URL = 'https://tnvdcskjhavhtrtfzddf.supabase.co';
export const SUPABASE_PUBLISHABLE_KEY = 'sb_publishable_zg-_JT72F96run8WRch6wA_l9CgfHdQ';

let _client = null;
export function getSupabaseClient() {
  if (!_client) {
    _client = createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, {
      auth: { persistSession: false, autoRefreshToken: false },
      realtime: { params: { eventsPerSecond: 30 } },
    });
  }
  return _client;
}

export function normalizeRoomCode(raw) {
  return String(raw || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6);
}

export function generateRoomCode(len = 4) {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let out = '';
  for (let i = 0; i < len; i++) {
    out += alphabet[Math.floor(Math.random() * alphabet.length)];
  }
  return out;
}

export function makeClientId(prefix = 'c') {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `${prefix}-${crypto.randomUUID().slice(0, 8)}`;
  }
  return `${prefix}-${Math.random().toString(36).slice(2, 10)}`;
}

export function joinChaseRoom(roomCode, handlers = {}) {
  const code = normalizeRoomCode(roomCode);
  const client = getSupabaseClient();
  const channel = client.channel(`thechase:${code}`, {
    config: { broadcast: { self: false, ack: false } },
  });

  if (handlers.onCommand) {
    channel.on('broadcast', { event: 'cmd' }, ({ payload }) => {
      if (payload && payload.from && payload.msg) {
        handlers.onCommand(payload.from, payload.msg);
      }
    });
  }
  if (handlers.onState) {
    channel.on('broadcast', { event: 'state' }, ({ payload }) => {
      if (!payload) return;
      if (payload.to && handlers.clientId && payload.to !== handlers.clientId) return;
      handlers.onState(payload.data);
    });
  }
  if (handlers.onDirect) {
    channel.on('broadcast', { event: 'direct' }, ({ payload }) => {
      if (!payload) return;
      if (payload.to && handlers.clientId && payload.to !== handlers.clientId) return;
      handlers.onDirect(payload.data);
    });
  }
  if (handlers.onEvent) {
    channel.on('broadcast', { event: 'event' }, ({ payload }) => {
      if (payload) handlers.onEvent(payload);
    });
  }

  channel.subscribe((status) => {
    if (handlers.onStatus) handlers.onStatus(status);
  });

  return {
    code,
    channel,
    sendCommand(from, msg) {
      return channel.send({ type: 'broadcast', event: 'cmd', payload: { from, msg } });
    },
    sendState(to, data) {
      return channel.send({ type: 'broadcast', event: 'state', payload: { to, data } });
    },
    sendDirect(to, data) {
      return channel.send({ type: 'broadcast', event: 'direct', payload: { to, data } });
    },
    sendEvent(data) {
      return channel.send({ type: 'broadcast', event: 'event', payload: data });
    },
    close() {
      try { client.removeChannel(channel); } catch {}
    },
  };
}
