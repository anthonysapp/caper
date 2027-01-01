import { Signal } from '../signals';
import { AppTypeOverrides, deepMerge, DeepPartial } from '../utils';
import { Plugin } from './Plugin';

export type DataSchema = {
  [key: string]: any;
};

/**
 * Interface for the options of the DataAdapter.
 */
export interface IDataAdapterOptions {
  /** Starting in-memory game data merged on top of an empty store. @default {} */
  initial: Partial<AppTypeOverrides['Data']>;
  /** Prefix for localStorage keys when backing up data. @default app display name */
  namespace: string;
  /** On load, replace in-memory values with saved localStorage data when present. @default true */
  overrideWithLocalStorage: boolean;
  /** Persist every data key to localStorage on change. @default false */
  backupAll: boolean;
  /** Specific data keys to persist to localStorage. @default [] */
  backupKeys: Array<keyof AppTypeOverrides['Data']>;
}

export interface DataChangeSignalDetail {
  key?: any;
  value?: any;
  restore?: boolean;
  clear?: boolean;
}

type DataAdapterType = AppTypeOverrides['Data'];

export interface IDataAdapter {
  get(): DataAdapterType;
  get<K extends keyof DataAdapterType>(key: K): DataAdapterType[K] | undefined;
  set<K extends keyof DataAdapterType>(key: K, data: DataAdapterType[K]): DataAdapterType;
  set(data: DeepPartial<DataAdapterType>, merge?: boolean): DataAdapterType;
  clear(): void;
  clear<K extends keyof DataAdapterType>(key: K): void;
  increment<
    K extends keyof DataAdapterType &
      { [P in keyof DataAdapterType]: DataAdapterType[P] extends number ? P : never }[keyof DataAdapterType],
  >(
    key: K,
    amount?: number,
  ): DataAdapterType[K];
  concat<
    K extends keyof DataAdapterType &
      { [P in keyof DataAdapterType]: DataAdapterType[P] extends any[] ? P : never }[keyof DataAdapterType],
  >(
    key: K,
    value: DataAdapterType[K] extends (infer E)[] ? E | E[] : never,
  ): DataAdapterType[K];
  append<
    K extends keyof DataAdapterType &
      { [P in keyof DataAdapterType]: DataAdapterType[P] extends string ? P : never }[keyof DataAdapterType],
  >(
    key: K,
    value: string,
    separator?: string,
  ): DataAdapterType[K];
  snapshot(): DataAdapterType;
  snapshot<K extends keyof DataAdapterType>(key?: K): DataAdapterType[K];
  onDataChange: Signal<(detail: DataChangeSignalDetail) => void>;
  clearOnResume?: boolean;
}

export function defineData<T extends DataSchema>(data: T): T {
  return data;
}

/**
 * An in-memory game-data plugin with optional localStorage backup.
 *
 * Not `IStorageCapability` — its API (`get`/`set`/`increment`/...) is richer
 * than the generic save/load contract. Accessed directly via `app.data`.
 */
export class DataAdapter extends Plugin<Partial<IDataAdapterOptions>> implements IDataAdapter {
  public data: DataAdapterType;

  public onDataChange: Signal<(detail: DataChangeSignalDetail) => void> = new Signal();

  private backupKeys: Array<keyof DataAdapterType> = [];
  private backupAll: boolean = false;
  private namespace: string = '';
  private overrideWithLocalStorage: boolean = true;

  constructor(id: string = 'data') {
    super(id);
  }

  public getCoreSignals(): string[] {
    return ['onDataChange'];
  }

  destroy() {
    this.data = {} as DataAdapterType;
    super.destroy();
  }

  public initialize(options?: Partial<IDataAdapterOptions>): void {
    this.namespace = options?.namespace || this.app.appName;
    this.data = (options?.initial as DataAdapterType) || ({} as DataAdapterType);
    this.backupKeys = options?.backupKeys || [];
    this.backupAll = options?.backupAll || false;
    this.overrideWithLocalStorage = options?.overrideWithLocalStorage === false ? false : true;

    if (this.backupAll || this.backupKeys.length > 0) {
      if (this.overrideWithLocalStorage) {
        this.restoreFromLocalStorage(this.backupKeys);
      }
      this.backupToLocalStorage(this.backupKeys);
    }
  }

  set<K extends keyof DataAdapterType>(key: K, data: DataAdapterType[K]): DataAdapterType;
  set(data: DeepPartial<DataAdapterType>, merge?: boolean): DataAdapterType;
  set<K extends keyof DataAdapterType>(
    keyOrData: K | DeepPartial<DataAdapterType>,
    dataOrMerge?: DataAdapterType[K] | boolean,
  ): DataAdapterType {
    if (typeof keyOrData === 'string' || typeof keyOrData === 'number' || typeof keyOrData === 'symbol') {
      const key = keyOrData;
      const data = dataOrMerge as DataAdapterType[K];

      this.data[key] = data;
      if (this.backupAll || this.backupKeys.includes(key)) {
        this.backupToLocalStorage([key]);
      }
      this.onDataChange.emit({ key, value: data });
      return this.data;
    }

    const data = keyOrData as DeepPartial<DataAdapterType>;
    const merge = (dataOrMerge as boolean) ?? true;

    if (merge) {
      this.data = deepMerge({ ...this.data }, data);
    } else {
      this.data = data as DataAdapterType;
    }

    if (this.backupAll || this.backupKeys.length > 0) {
      this.backupToLocalStorage(this.backupKeys);
    }

    this.onDataChange.emit({
      key: Object.keys(data)?.length === 1 ? Object.keys(data)[0] : Object.keys(data),
      value: data[Object.keys(data)[0]] as DataAdapterType[keyof DataAdapterType],
    });

    return this.data;
  }

  get(): DataAdapterType;
  get<K extends keyof DataAdapterType>(key?: K): DataAdapterType[K] | undefined;
  get<K extends keyof DataAdapterType>(key?: K): DataAdapterType[K] | DataAdapterType | undefined {
    if (key === undefined) {
      return this.data;
    }
    return this.data[key];
  }

  increment<
    K extends keyof DataAdapterType &
      { [P in keyof DataAdapterType]: DataAdapterType[P] extends number ? P : never }[keyof DataAdapterType],
  >(key: K, amount: number = 1): DataAdapterType[K] {
    const currentValue = this.data[key] || 0;
    const newValue = currentValue + amount;
    this.set({ [key]: newValue } as DeepPartial<DataAdapterType>);
    return newValue as DataAdapterType[K];
  }

  concat<
    K extends keyof DataAdapterType &
      { [P in keyof DataAdapterType]: DataAdapterType[P] extends any[] ? P : never }[keyof DataAdapterType],
  >(key: K, value: DataAdapterType[K] extends (infer E)[] ? E | E[] : never): DataAdapterType[K] {
    const currentValue = this.data[key];
    const newValue = [...currentValue, ...(Array.isArray(value) ? value : [value])];
    this.set({ [key]: newValue } as DeepPartial<DataAdapterType>);
    return newValue as DataAdapterType[K];
  }

  append<
    K extends keyof DataAdapterType &
      { [P in keyof DataAdapterType]: DataAdapterType[P] extends string ? P : never }[keyof DataAdapterType],
  >(key: K, value: string, separator: string = ''): DataAdapterType[K] {
    const currentValue = this.data[key];
    let newValue = value;
    if ((currentValue as string)?.length > 0) {
      newValue = currentValue + separator + value;
    }
    this.set({ [key]: newValue } as DeepPartial<DataAdapterType>);
    return newValue as DataAdapterType[K];
  }

  clear(): void;
  clear<K extends keyof DataAdapterType>(key?: K): void {
    if (key === undefined) {
      this.data = {} as DataAdapterType;
      const prefix = `${this.namespace}-`;
      for (const storageKey of Object.keys(localStorage).filter((k) => k.startsWith(prefix))) {
        localStorage.removeItem(storageKey);
      }
      this.onDataChange.emit({ key, clear: true });
    } else {
      delete this.data[key];
      localStorage.removeItem(`${this.namespace}-${key as string}`);
      this.onDataChange.emit({ clear: true });
    }
  }

  snapshot(): DataAdapterType;
  snapshot<K extends keyof DataAdapterType>(key?: K): DataAdapterType[K];
  snapshot<K extends keyof DataAdapterType>(key?: K): DataAdapterType[K] | DataAdapterType {
    if (key === undefined) {
      return JSON.parse(JSON.stringify(this.data));
    }
    return JSON.parse(JSON.stringify(this.data[key]));
  }

  private backupToLocalStorage(keys?: Array<keyof DataAdapterType>): void {
    const dataToBackup =
      keys && keys?.length > 0 ? Object.fromEntries(keys.map((key) => [key, this.data[key]])) : this.data;

    for (const key in dataToBackup) {
      localStorage.setItem(`${this.namespace}-${key}`, JSON.stringify(dataToBackup[key]));
    }
  }

  private restoreFromLocalStorage(keys?: Array<keyof DataAdapterType>): void {
    const keysToRestore = keys && keys?.length > 0 ? keys : (Object.keys(this.data) as Array<keyof DataAdapterType>);
    keysToRestore.forEach((key) => {
      try {
        const loadedData = localStorage.getItem(`${this.namespace}-${String(key)}`);
        if (loadedData !== null) {
          try {
            const parsedData = JSON.parse(loadedData);
            this.data[key] = parsedData;
          } catch {
            console.warn(
              `Failed to parse data for key "${String(key)}" in namespace "${this.namespace}". Using default value.`,
            );
          }
        }
      } catch (storageError) {
        console.error(
          `Error accessing localStorage for key "${String(key)}" in namespace "${this.namespace}":`,
          storageError,
        );
      }
    });
    this.onDataChange.emit({ restore: true });
  }
}
