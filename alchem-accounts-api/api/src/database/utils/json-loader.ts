import { existsSync, readFileSync } from 'fs';
import { resolve } from 'path';

export class JsonLoader {
  /**
   * Loads a JSON configuration file.
   * Throws if the file does not exist or contains invalid JSON.
   */
  static load<T>(relativePath: string): T {
    const filePath = resolve(process.cwd(), relativePath);

    if (!existsSync(filePath)) {
      throw new Error(`JSON file not found: ${filePath}`);
    }

    try {
      const contents = readFileSync(filePath, 'utf8');
      return JSON.parse(contents) as T;
    } catch (error: any) {
      throw new Error(
        `Failed to parse JSON file '${filePath}'. ${error.message}`,
      );
    }
  }

  /**
   * Returns true if JSON file exists.
   */
  static exists(relativePath: string): boolean {
    return existsSync(resolve(process.cwd(), relativePath));
  }
}