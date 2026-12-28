import {
  clearCustomDirectoryHandle,
  loadCustomDirectoryHandle,
  saveCustomDirectoryHandle,
} from './storage';

export type WellKnownImportFolder = 'downloads' | 'documents' | 'desktop';

export interface SavedImportPathConfig {
  mode: WellKnownImportFolder | 'custom';
  customLabel?: string;
}

const IMPORT_PATH_PREF_KEY = 'badminton_match_coach_import_path_v1';

interface OpenFilePickerOptions {
  multiple?: boolean;
  excludeAcceptAllOption?: boolean;
  startIn?: WellKnownImportFolder | FileSystemHandle;
  types?: Array<{
    description?: string;
    accept: Record<string, string[]>;
  }>;
}

interface DirectoryPickerOptions {
  mode?: 'read' | 'readwrite';
  startIn?: WellKnownImportFolder | FileSystemHandle;
}

type WindowWithFS = Window & {
  showOpenFilePicker?: (
    options?: OpenFilePickerOptions
  ) => Promise<FileSystemFileHandle[]>;
  showDirectoryPicker?: (
    options?: DirectoryPickerOptions
  ) => Promise<FileSystemDirectoryHandle>;
};

export function supportsOpenFilePicker(): boolean {
  return (
    typeof window !== 'undefined' &&
    typeof (window as WindowWithFS).showOpenFilePicker === 'function'
  );
}

export function supportsDirectoryPicker(): boolean {
  return (
    typeof window !== 'undefined' &&
    typeof (window as WindowWithFS).showDirectoryPicker === 'function'
  );
}

export function loadSavedImportPathConfig(): SavedImportPathConfig {
  try {
    const raw = localStorage.getItem(IMPORT_PATH_PREF_KEY);
    if (!raw) return { mode: 'downloads' };
    const parsed = JSON.parse(raw) as Partial<SavedImportPathConfig>;
    if (
      parsed.mode === 'downloads' ||
      parsed.mode === 'documents' ||
      parsed.mode === 'desktop' ||
      parsed.mode === 'custom'
    ) {
      return {
        mode: parsed.mode,
        customLabel:
          typeof parsed.customLabel === 'string'
            ? parsed.customLabel
            : undefined,
      };
    }
  } catch {
    // Ignore
  }
  return { mode: 'downloads' };
}

export function saveImportPathConfig(config: SavedImportPathConfig): void {
  try {
    localStorage.setItem(IMPORT_PATH_PREF_KEY, JSON.stringify(config));
  } catch {
    // Ignore
  }
}

export async function getSavedCustomDirectoryHandle(): Promise<FileSystemDirectoryHandle | null> {
  return loadCustomDirectoryHandle();
}

export async function resetImportPathToDownloads(): Promise<void> {
  saveImportPathConfig({ mode: 'downloads' });
  await clearCustomDirectoryHandle();
}

const MATCH_FILE_ACCEPT =
  'application/octet-stream,application/json,.bmcmatch,.BMCMatch,.bmc,.json';

function pickFileViaInput(): Promise<{ file: File | null; cancelled: boolean }> {
  return new Promise((resolve) => {
    const input = document.createElement('input');
    input.type = 'file';
    input.multiple = false;
    // Non-media accept types make Android and iOS skip the Photo/Video chooser
    // and open the Files/Downloads browser directly while matching .BMCMatch/.bmc/.json.
    input.accept = MATCH_FILE_ACCEPT;
    input.style.position = 'fixed';
    input.style.left = '-9999px';
    input.style.opacity = '0';
    document.body.appendChild(input);

    let settled = false;
    const cleanup = () => {
      window.removeEventListener('focus', handleFocusBack);
      if (input.parentNode) {
        input.parentNode.removeChild(input);
      }
    };

    const finish = (file: File | null, cancelled: boolean) => {
      if (settled) return;
      settled = true;
      cleanup();
      resolve({ file, cancelled });
    };

    const handleFocusBack = () => {
      window.setTimeout(() => {
        if (!settled && (!input.files || input.files.length === 0)) {
          finish(null, true);
        }
      }, 450);
    };

    input.addEventListener('change', () => {
      const file = input.files?.[0] ?? null;
      finish(file, !file);
    });

    input.addEventListener('cancel', () => {
      finish(null, true);
    });

    window.addEventListener('focus', handleFocusBack, { once: true });
    input.click();
  });
}

export async function pickMatchFileFromDevice(options?: {
  startIn?: WellKnownImportFolder;
  directoryHandle?: FileSystemDirectoryHandle | null;
  forceNativeInput?: boolean;
}): Promise<{ file: File | null; cancelled: boolean }> {
  const w = window as WindowWithFS;
  if (!options?.forceNativeInput && typeof w.showOpenFilePicker === 'function') {
    try {
      const handles = await w.showOpenFilePicker({
        multiple: false,
        excludeAcceptAllOption: false,
        startIn: options?.directoryHandle ?? options?.startIn ?? 'downloads',
        types: [
          {
            description: 'Badminton Match Coach File (.BMCMatch)',
            accept: {
              'application/octet-stream': ['.bmcmatch', '.bmc', '.json'],
              'application/json': ['.json'],
            },
          },
        ],
      });
      const handle = handles[0];
      if (!handle) return { file: null, cancelled: true };
      const file = await handle.getFile();
      return { file, cancelled: false };
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') {
        return { file: null, cancelled: true };
      }
      // Fall back to standard <input type="file"> when blocked in WebView/mobile
    }
  }

  return pickFileViaInput();
}

export async function pickCustomDirectoryFromDevice(
  startIn: WellKnownImportFolder = 'downloads'
): Promise<{
  handle: FileSystemDirectoryHandle | null;
  cancelled: boolean;
}> {
  const w = window as WindowWithFS;
  if (typeof w.showDirectoryPicker !== 'function') {
    return { handle: null, cancelled: false };
  }
  try {
    const handle = await w.showDirectoryPicker({
      mode: 'read',
      startIn,
    });
    await saveCustomDirectoryHandle(handle);
    saveImportPathConfig({ mode: 'custom', customLabel: handle.name });
    return { handle, cancelled: false };
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') {
      return { handle: null, cancelled: true };
    }
    return { handle: null, cancelled: false };
  }
}

export interface DirectoryMatchFileEntry {
  name: string;
  size: number;
  lastModified: number;
  handle: FileSystemFileHandle;
}

type PermissionCapableDirHandle = FileSystemDirectoryHandle & {
  queryPermission?: (desc: { mode: 'read' }) => Promise<PermissionState>;
  requestPermission?: (desc: { mode: 'read' }) => Promise<PermissionState>;
  values?: () => AsyncIterableIterator<FileSystemHandle>;
};

export async function listMatchFilesInDirectory(
  handle: FileSystemDirectoryHandle,
  requestIfNeeded: boolean = false
): Promise<{ files: DirectoryMatchFileEntry[]; permissionDenied: boolean }> {
  const dir = handle as PermissionCapableDirHandle;
  try {
    if (typeof dir.queryPermission === 'function') {
      let state = await dir.queryPermission({ mode: 'read' });
      if (state !== 'granted' && requestIfNeeded && typeof dir.requestPermission === 'function') {
        state = await dir.requestPermission({ mode: 'read' });
      }
      if (state !== 'granted') {
        return { files: [], permissionDenied: true };
      }
    }

    const entries: DirectoryMatchFileEntry[] = [];
    if (typeof dir.values === 'function') {
      for await (const entry of dir.values()) {
        if (entry.kind === 'file') {
          const lower = entry.name.toLowerCase();
          if (
            lower.endsWith('.bmcmatch') ||
            lower.endsWith('.json') ||
            lower.endsWith('.bmc')
          ) {
            const fileHandle = entry as FileSystemFileHandle;
            try {
              const file = await fileHandle.getFile();
              entries.push({
                name: entry.name,
                size: file.size,
                lastModified: file.lastModified,
                handle: fileHandle,
              });
            } catch {
              // Skip unreadable file
            }
          }
        }
      }
    }

    entries.sort((a, b) => b.lastModified - a.lastModified);
    return { files: entries, permissionDenied: false };
  } catch {
    return { files: [], permissionDenied: true };
  }
}
