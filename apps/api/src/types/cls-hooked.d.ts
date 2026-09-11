declare module 'cls-hooked' {
  // `_T` no se usa dentro: la forma la exige `createNamespace<T>`, que sí lo
  // recibe en la llamada (`createNamespace<{ ctx: RequestContext }>`).
  export interface Namespace<_T> {
    run<R>(fn: () => R): R;
    runAndReturn<R>(fn: () => R): R;
    set(key: string, value: any): void;
    get(key: string): any;
    exit(fn: () => void): void;
    active: any;
  }

  export function createNamespace<T>(name: string): Namespace<T>;
}
