/// <reference types="vite/client" />

interface ImportMetaEnv {
  /** Overrides the built-in GoatCounter site code; an empty string switches visit counting off. */
  readonly VITE_GOATCOUNTER_CODE?: string;
}
