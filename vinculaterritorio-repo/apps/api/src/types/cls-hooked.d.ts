declare module 'cls-hooked' {
  export interface Namespace<T> {
    run<R>(fn: () => R): R;
    runAndReturn<R>(fn: () => R): R;
    set(key: string, value: any): void;
    get(key: string): any;
    exit(fn: () => void): void;
    active: any;
  }

  export function createNamespace<T>(name: string): Namespace<T>;
}
