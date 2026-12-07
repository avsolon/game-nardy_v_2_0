/// <reference types="vite/client" />

interface ImportMetaEnv {
  /** wss:// address of the dedicated server (server/server.mjs). Empty → serverless P2P mode. */
  readonly VITE_ONLINE_WS_URL?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
