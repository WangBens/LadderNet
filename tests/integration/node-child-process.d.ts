declare module 'node:child_process' {
  export interface ExecFileSyncStringOptions {
    input?: string;
    encoding: 'utf8';
    maxBuffer?: number;
  }

  export function execFileSync(
    file: string,
    args: ReadonlyArray<string>,
    options: ExecFileSyncStringOptions,
  ): string;
}
