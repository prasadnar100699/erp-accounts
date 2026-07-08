export interface Seeder {
  readonly name: string;
  readonly order: number;

  seed(): Promise<void>;
  execute?(): Promise<void>;
}