export interface DesktopEpubPayload {
  name: string;
  data: Uint8Array | ArrayBuffer;
}

export interface EpubDesktopApi {
  isElectron: boolean;
  platform: string;
  consumePendingEpubFiles: () => Promise<DesktopEpubPayload[]>;
  onOpenEpubFiles: (callback: (files: DesktopEpubPayload[]) => void) => () => void;
  openExternal: (url: string) => Promise<void>;
}

declare global {
  interface Window {
    epubDesktop?: EpubDesktopApi;
  }
}
